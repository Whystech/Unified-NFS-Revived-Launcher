'use strict';

const { app, BrowserWindow, dialog, session, shell } = require('electron');
const path = require('node:path');
const { navigation } = require('./catalog');

function configureGraphics(mode) {
  if (process.platform !== 'linux') return;
  app.commandLine.appendSwitch('ozone-platform', 'x11');
  if (mode === 'steam-deck') {
    app.commandLine.appendSwitch('enable-unsafe-webgpu');
    app.commandLine.appendSwitch('use-angle', 'vulkan');
    app.commandLine.appendSwitch('enable-features', 'Vulkan,VulkanFromANGLE');
  }
}

const isolated = { sandbox: true, contextIsolation: true, nodeIntegration: false, spellcheck: false };

function playbackSession(profile) {
  const browser = session.fromPath(profile);
  browser.setUserAgent(browser.getUserAgent().replace(/\s+\S+\/[\d.]+(?=\s+Chrome\/)/, '')
    .replace(/\s+Electron\/[\d.]+/, ''));
  const allowed = new Set(['fullscreen', 'pointerLock']);
  browser.setPermissionCheckHandler((_contents, permission) => allowed.has(permission));
  browser.setPermissionRequestHandler((_contents, permission, callback) => callback(allowed.has(permission)));
  return browser;
}

async function play(game, url, profile, link, shutdown) {
  const browser = playbackSession(profile);
  const windows = new Set();
  const main = new BrowserWindow({
    title: game.title, width: 1200, height: 760, backgroundColor: '#0e121b',
    show: false, autoHideMenuBar: true, webPreferences: { ...isolated, session: browser }
  });
  main.removeMenu();
  let stopping = false;
  let notice = false;
  let httpError = 0;
  function reportFailure(message) {
    link.send('failure', message).catch(error => console.error(error));
  }

  async function stop() {
    if (stopping) return;
    stopping = true;
    for (const window of windows) window.destroy();
    try {
      browser.flushStorageData();
      await browser.cookies.flushStore();
      link.close();
      app.quit();
    } catch (error) {
      reportFailure(`Browser storage could not be flushed: ${error.message}`);
      app.exit(1);
    }
  }

  async function unreachable(message) {
    if (stopping || notice || main.isDestroyed()) return;
    notice = true;
    try {
      const { response } = await dialog.showMessageBox(main, {
        type: 'error', title: 'Game unavailable', message: `${game.title} could not open.`,
        detail: `${message}\nCheck your connection or try again later.`,
        buttons: ['Retry', 'Return to Library'], cancelId: 1
      });
      if (response === 1) return stop();
    } finally {
      notice = false;
    }
    return open();
  }

  function protect(window) {
    windows.add(window);
    const contents = window.webContents;
    function decide(event, destination, mainFrame = true) {
      const action = navigation(destination);
      if (action === 'allow' || (action === 'external' && !mainFrame)) return;
      event.preventDefault();
      if (action === 'external') {
        shell.openExternal(destination).catch(error => reportFailure(error.message));
      }
    }
    contents.on('will-frame-navigate', details => decide(details, details.url, details.isMainFrame));
    contents.on('will-redirect', details => decide(details, details.url, details.isMainFrame));
    contents.setWindowOpenHandler(({ url: target }) => {
      const action = navigation(target);
      if (action === 'external') shell.openExternal(target).catch(error => reportFailure(error.message));
      if (action !== 'allow') return { action: 'deny' };
      return { action: 'allow', overrideBrowserWindowOptions: {
        autoHideMenuBar: true, webPreferences: { ...isolated, session: browser }
      } };
    });
    contents.on('did-create-window', popup => { popup.removeMenu(); protect(popup); });
    contents.on('before-input-event', (event, input) => {
      if (input.type !== 'keyDown') return;
      if (input.key === 'F11') {
        event.preventDefault();
        window.setFullScreen(!window.isFullScreen());
      } else if (input.control && input.key.toLowerCase() === 'w') {
        event.preventDefault();
        window.close();
      }
    });
    contents.on('render-process-gone', (_event, { reason }) => {
      if (stopping || reason === 'clean-exit') return;
      reportFailure(`A game renderer stopped (${reason}). Try launching the game again.`);
      void stop();
    });
    window.on('closed', () => windows.delete(window));
  }

  protect(main);
  main.on('closed', () => void stop());
  shutdown.signal.addEventListener('abort', () => void stop(), { once: true });
  if (shutdown.signal.aborted) return stop();
  browser.webRequest.onHeadersReceived({ urls: ['https://*/*'] }, (details, callback) => {
    if (details.resourceType === 'mainFrame' && !main.isDestroyed() &&
        details.webContentsId === main.webContents.id && details.statusCode >= 400) {
      httpError = details.statusCode;
    }
    callback({});
  });

  async function open() {
    httpError = 0;
    let message;
    try {
      await main.loadURL(url);
      if (httpError) message = `The website responded with HTTP ${httpError}.`;
    } catch (error) {
      if (!stopping) message = error.message.replace(/ loading .*$/s, '');
    }
    if (message) await unreachable(message);
  }

  main.show();
  main.focus();
  await link.send('shown');
  await open();
}

async function scanAdapter() {
  if (!navigator.gpu) return { status: 'WebGPU API unavailable' };
  const adapter = await navigator.gpu.requestAdapter({ powerPreference: 'high-performance' });
  if (!adapter) return { status: 'No WebGPU adapter' };
  const { vendor, architecture, device, description, isFallbackAdapter } = adapter.info;
  const identity = { vendor, architecture, device, description, isFallbackAdapter };
  try {
    const gpuDevice = await adapter.requestDevice();
    const buffer = gpuDevice.createBuffer({ size: 4, usage: GPUBufferUsage.COPY_DST });
    gpuDevice.queue.writeBuffer(buffer, 0, new Uint32Array([1]));
    await gpuDevice.queue.onSubmittedWorkDone();
    buffer.destroy();
    gpuDevice.destroy();
    return { status: 'WebGPU device usable', identity, features: [...adapter.features].sort() };
  } catch (error) {
    return { status: `WebGPU adapter found but device test failed: ${error.message}`, identity };
  }
}

async function graphics() {
  const window = new BrowserWindow({ show: false, webPreferences: isolated });
  let timer;
  try {
    await window.loadFile(path.join(__dirname, 'probe.html'));
    const result = await Promise.race([
      Promise.all([
        window.webContents.executeJavaScript(`(${scanAdapter.toString()})()`),
        app.getGPUInfo('complete')
      ]),
      new Promise((_resolve, reject) => {
        timer = setTimeout(() => reject(new Error('The graphics probe timed out.')), 12000);
      })
    ]);
    const [webgpu, gpu] = result;
    const chromium = app.getGPUFeatureStatus();
    const renderer = String(gpu.auxAttributes?.glRenderer ?? '');
    const software = webgpu.identity?.isFallbackAdapter === true ||
      /swiftshader|llvmpipe|softpipe|software rasterizer|basic render driver/i.test(
        `${webgpu.identity?.architecture ?? ''} ${webgpu.identity?.description ?? ''}`
      );
    return {
      webgpu, software, renderer, vulkan: chromium.vulkan ?? 'not reported by Chromium',
      gpu, chromium, electron: process.versions.electron, chrome: process.versions.chrome
    };
  } finally {
    clearTimeout(timer);
    window.destroy();
  }
}

module.exports = { configureGraphics, playbackSession, play, graphics };

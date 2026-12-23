'use strict';

const { app, BrowserWindow, dialog, ipcMain, shell } = require('electron');
const fs = require('node:fs/promises');
const { mkdirSync, readFileSync } = require('node:fs');
const { spawn } = require('node:child_process');
const readline = require('node:readline');
const path = require('node:path');
const { catalogue, gameById, launchUrl, customLaunchUrl } = require('./catalog');
const {
  APP_NAME, atomicJson, loadConfig, storageRoot, ensureStorage, initializeStorage,
  migrateStorage, profilePath, resetProfile, usage
} = require('./storage');
const { configureGraphics, playbackSession, play, graphics } = require('./browser');
const { openLink, connectLink } = require('./worker-link');

app.setName(APP_NAME);
app.enableSandbox();
const [role, gameId, launchChoice = ''] = process.argv.slice(app.isPackaged ? 1 : 2);
const worker = ['--game-worker', '--cache-worker', '--diagnostics-worker'].includes(role);
const configDir = worker && process.env.NFS_WORKER_CONFIG
  ? process.env.NFS_WORKER_CONFIG : app.getPath('userData');
const configFile = path.join(configDir, 'config.json');
const journal = path.join(configDir, 'active-browser.json');
app.on('window-all-closed', () => {});

if (worker) {
  const workerData = path.join(configDir, 'browser-runtime');
  mkdirSync(workerData, { recursive: true, mode: 0o700 });
  app.setPath('userData', workerData);
  app.setPath('sessionData', workerData);
  try {
    const { graphics: mode } = JSON.parse(readFileSync(configFile, 'utf8'));
    configureGraphics(mode);
  } catch (error) {
    console.error(`Could not read the graphics configuration: ${error.message}`);
  }
  void browserWorker();
} else if (app.requestSingleInstanceLock()) {
  configureGraphics('default');
  void launcher().catch(error => {
    console.error(error);
    dialog.showErrorBox(APP_NAME, `The launcher could not start: ${error.message}`);
    app.exit(1);
  });
} else {
  app.quit();
}

async function browserWorker() {
  const shutdown = new AbortController();
  let link;
  try {
    link = await connectLink(error => {
      if (error) console.error(error);
      shutdown.abort();
    });
    const config = await loadConfig(configFile);
    if (role === '--diagnostics-worker') {
      await app.whenReady();
      await link.send('result', await graphics());
      link.close();
      app.quit();
      return;
    }
    const game = gameById(gameId);
    const profile = await profilePath(config.storage, game.id, role === '--game-worker');
    if (!profile) throw new Error('This game has no browser cache yet.');
    await app.whenReady();
    if (role === '--game-worker') {
      await play(game, launchUrl(game, launchChoice, config.urls), profile, link, shutdown);
    } else {
      await playbackSession(profile).clearCache();
      await link.send('result', 'HTTP cache cleared. Site storage and saves were not reset.');
      link.close();
      app.quit();
    }
  } catch (error) {
    if (link && !shutdown.signal.aborted) {
      await link.send('failure', error.message).catch(reason => console.error(reason));
      link.close();
    }
    console.error(error.message);
    app.exit(1);
  }
}

async function launcher() {
  await app.whenReady();
  await fs.mkdir(configDir, { recursive: true, mode: 0o700 });
  const logs = [];
  let config;
  let configError;
  let active;
  let busy = false;
  let exiting = false;
  let diagnostics;
  let activity = '';

  function log(message) {
    logs.push(`${new Date().toISOString()} ${message}`);
    if (logs.length > 100) logs.shift();
    console.error(message);
  }

  try {
    config = await loadConfig(configFile);
  } catch (error) {
    configError = 'The configuration could not be read. Choose your original folder to recover existing profiles, or select a new folder.';
    log(error.message);
  }

  const window = new BrowserWindow({
    title: APP_NAME, width: 1200, height: 780, minWidth: 480, minHeight: 420,
    autoHideMenuBar: true, backgroundColor: '#0e121b',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'), sandbox: true, contextIsolation: true, nodeIntegration: false
    }
  });
  window.removeMenu();
  window.webContents.on('will-frame-navigate', event => event.preventDefault());
  window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  app.on('second-instance', () => {
    if (active && !window.isVisible()) return;
    if (window.isMinimized()) window.restore();
    window.show();
    window.focus();
  });
  app.on('before-quit', event => {
    if (busy || active) {
      event.preventDefault();
      exiting = true;
      active?.stop();
    }
  });
  window.on('close', event => {
    if (active || busy) {
      event.preventDefault();
      exiting = true;
      active?.stop();
    }
  });
  window.on('closed', () => app.quit());

  function refresh() {
    if (!window.isDestroyed()) window.webContents.send('launcher:refresh');
  }

  async function checkJournal() {
    let previous;
    try {
      previous = JSON.parse(await fs.readFile(journal, 'utf8'));
    } catch (error) {
      if (error.code === 'ENOENT') return;
      throw new Error('The browser activity record could not be read. See the recovery instructions.', { cause: error });
    }
    if (!Number.isSafeInteger(previous?.pid) || previous.pid < 1) throw new Error('The browser activity record is invalid.');
    try {
      process.kill(previous.pid, 0);
    } catch (error) {
      if (error.code !== 'ESRCH') throw error;
      await fs.unlink(journal);
      return;
    }
    throw new Error('A previous browser process is still running. Wait for it to close or restart the device.');
  }

  async function runWorker(args, label) {
    await checkJournal();
    const entry = process.env.NFS_FLATPAK_ENTRY;
    let failure;
    let result;
    let timeout;
    const control = await openLink(({ type, data }) => {
      clearTimeout(timeout);
      if (type === 'shown' && !exiting && process.platform !== 'win32') window.hide();
      if (type === 'failure') failure = data;
      if (type === 'result') result = data;
    }, error => log(`Browser connection: ${error.message}`));
    active = control;
    const child = spawn(entry || process.execPath, entry || app.isPackaged ? args : [app.getAppPath(), ...args],
      { stdio: ['ignore', 'ignore', 'pipe'],
        env: { ...process.env, NFS_WORKER_CONFIG: configDir, ...control.env } });
    activity = label;
    refresh();
    const errors = readline.createInterface({ input: child.stderr });
    errors.on('line', line => log(line.slice(0, 1000)));
    const completion = new Promise(resolve => {
      child.once('error', error => { failure = error.message; });
      child.once('close', (code, signal) => resolve({ code, signal }));
    });
    let journalWritten = false;
    try {
      if (child.pid) {
        await atomicJson(journal, { pid: child.pid });
        journalWritten = true;
        if (!exiting) {
          timeout = setTimeout(() => {
            failure = 'The Chromium worker did not respond. Check the Flatpak runtime and graphics settings.';
            child.kill();
          }, 30000);
          control.start();
        } else {
          await control.close();
        }
      }
      const { code, signal } = await completion;
      await control.drained();
      if (failure || code !== 0) throw new Error(failure ?? `The browser exited unexpectedly (${signal ?? code}).`);
      return result;
    } finally {
      clearTimeout(timeout);
      if (!journalWritten) child.kill();
      await completion;
      active = null;
      activity = '';
      if (!exiting && !window.isDestroyed()) { window.show(); window.focus(); }
      try {
        await control.close();
        if (journalWritten) await fs.unlink(journal);
      } finally {
        refresh();
      }
    }
  }

  async function exclusive(label, operation) {
    if (busy || active) throw new Error('Wait for the current operation or game to close.');
    busy = true;
    activity = label;
    refresh();
    try {
      return await operation();
    } finally {
      busy = false;
      activity = '';
      if (exiting) app.quit();
      else refresh();
    }
  }

  async function save(next) {
    if (configError) await fs.copyFile(configFile, `${configFile}.${Date.now()}.invalid`);
    await atomicJson(configFile, next);
    config = next;
    configError = undefined;
  }

  async function pickStorage() {
    await checkJournal();
    const selected = await dialog.showOpenDialog(window, {
      title: 'Choose Storage Folder', properties: ['openDirectory', 'createDirectory']
    });
    if (selected.canceled || !selected.filePaths.length) return null;
    const root = await storageRoot(selected.filePaths[0], configDir, config?.storage);
    if (root === config?.storage?.root) {
      await ensureStorage(config.storage, true);
      return 'Storage reconnected.';
    }
    let storage;
    if (config?.storage) {
      const { response } = await dialog.showMessageBox(window, {
        type: 'question', title: 'Change game storage', message: 'What should happen to the current data?',
        detail: 'Copy & Switch verifies the copy and keeps the original as a backup. Use New Folder leaves all existing data where it is.',
        buttons: ['Copy & Switch', 'Use New Folder', 'Cancel'], defaultId: 2, cancelId: 2
      });
      if (response === 2) return null;
      if (response === 0) {
        activity = 'Copying and verifying game data\u2026';
        refresh();
        storage = await migrateStorage(config.storage, root);
      }
    }
    const migrated = Boolean(storage);
    storage ??= await initializeStorage(root);
    await save({ schema: 1, graphics: config?.graphics ?? 'steam-deck', ...config, storage });
    return migrated ? 'Storage switched. The original profiles were kept as a backup.' : 'Storage location saved.';
  }

  async function state() {
    let storageError;
    if (config?.storage) {
      try {
        await ensureStorage(config.storage);
      } catch (error) {
        storageError = `Game storage location unavailable. Reconnect the original drive or choose another folder.\n${error.message}`;
      }
    }
    return { catalogue, config, configError, storageError, activity,
      version: app.getVersion(), electron: process.versions.electron, chrome: process.versions.chrome };
  }

  const actions = {
    state,
    choose: () => exclusive('Choosing game storage\u2026', pickStorage),
    play: ({ id, choice = '' }) => exclusive('Starting game\u2026', async () => {
      const game = gameById(id);
      launchUrl(game, choice, config?.urls);
      await ensureStorage(config?.storage);
      return runWorker(['--game-worker', id, choice], `Playing ${game.title}`);
    }),
    gameUrl: ({ id, url }) => exclusive('Saving game URL\u2026', async () => {
      gameById(id);
      if (!config) throw new Error('Set up the launcher before changing game URLs.');
      const urls = { ...config.urls };
      if (url === null) delete urls[id];
      else urls[id] = customLaunchUrl(url);
      await save({ ...config, urls });
      return url === null ? 'Original game URL restored.' : 'Game URL saved.';
    }),
    usage: async () => {
      const games = await ensureStorage(config?.storage);
      const rows = {};
      for (const { id } of catalogue) {
        const profile = await profilePath(config.storage, id);
        rows[id] = profile ? await usage(profile) : 0;
      }
      return { rows, total: await usage(games) };
    },
    open: async ({ id }) => {
      await ensureStorage(config?.storage);
      const folder = id === undefined ? config.storage.root : await profilePath(config.storage, id);
      if (!folder) throw new Error('This game does not have a profile yet.');
      const error = await shell.openPath(folder);
      if (error) throw new Error(error);
    },
    cache: ({ id }) => exclusive('Clearing the game HTTP cache\u2026', async () => {
      const game = gameById(id);
      const { response } = await dialog.showMessageBox(window, {
        type: 'question', message: `Clear the HTTP cache for ${game.title}?`,
        detail: 'The site may fetch some files again. IndexedDB, OPFS, Cache Storage, cookies and saves are not reset.',
        buttons: ['Cancel', 'Clear HTTP Cache'], defaultId: 0, cancelId: 0
      });
      if (response === 1) return runWorker(['--cache-worker', id], 'Clearing the game HTTP cache\u2026');
    }),
    reset: ({ id }) => exclusive('Resetting game data\u2026', async () => {
      const game = gameById(id);
      await checkJournal();
      const { response } = await dialog.showMessageBox(window, {
        type: 'warning', message: `Reset ${game.title}?`,
        detail: 'The next launch starts with an empty profile. Downloaded assets and saves are moved to a backup, not deleted.',
        buttons: ['Cancel', 'Back Up and Reset'], defaultId: 0, cancelId: 0
      });
      if (response === 1) return `Profile backed up to ${await resetProfile(config?.storage, id)}.`;
    }),
    graphicsMode: ({ mode }) => exclusive('Saving graphics preferences\u2026', async () => {
      if (!config || !['steam-deck', 'default'].includes(mode)) throw new Error('Invalid graphics setting.');
      await save({ ...config, graphics: mode });
      diagnostics = undefined;
      return 'Graphics setting saved for the next game launch.';
    }),
    diagnostics: () => exclusive('Checking graphics\u2026', async () => {
      if (!config) throw new Error('Set up storage before running diagnostics.');
      // The separate process uses exactly the same flags as a game window.
      diagnostics = await runWorker(['--diagnostics-worker'], 'Checking graphics\u2026');
      return diagnostics;
    }),
    export: () => exclusive('Exporting diagnostics\u2026', async () => {
      const { canceled, filePath } = await dialog.showSaveDialog(window, {
        defaultPath: 'unified-nfs-diagnostics.json', filters: [{ name: 'JSON', extensions: ['json'] }]
      });
      if (canceled) return null;
      await fs.writeFile(filePath, JSON.stringify({
        application: APP_NAME, version: app.getVersion(), electron: process.versions.electron,
        chromium: process.versions.chrome, platform: process.platform, graphicsMode: config?.graphics,
        diagnostics, sessionLog: logs
      }, null, 2), { mode: 0o600 });
      return 'Diagnostics exported. Review the file for local paths before sharing.';
    })
  };
  ipcMain.handle('launcher:action', async (event, action, payload = {}) => {
    try {
      if (event.sender !== window.webContents || event.senderFrame !== window.webContents.mainFrame ||
          !Object.hasOwn(actions, action)) throw new Error('Invalid launcher request.');
      return { value: await actions[action](payload) };
    } catch (error) {
      log(error.message);
      return { error: error.message };
    }
  });
  await window.loadFile(path.join(__dirname, 'index.html'));
}

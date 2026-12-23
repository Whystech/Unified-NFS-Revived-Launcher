'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const { mkdtempSync } = require('node:fs');
const path = require('node:path');
const { app, BrowserWindow, dialog } = require('electron');

const root = process.env.NFS_RELEASE_SMOKE;
const role = process.argv[1];
assert.ok(app.isPackaged);
if (role === '--game-worker') {
  app.on('session-created', browser => {
    if (browser.storagePath?.endsWith('browser-profile')) {
      browser.protocol.handle('https', () => new Response('<title>Release test</title>', {
        headers: { 'content-type': 'text/html' }
      }));
    }
  });
  app.on('browser-window-created', (_event, window) => {
    window.webContents.once('did-finish-load', async () => {
      try {
        const previous = await window.webContents.executeJavaScript(`(() => {
          const previous = localStorage.getItem('saved');
          localStorage.setItem('saved', 'yes');
          return previous;
        })()`);
        await fs.appendFile(path.join(root, 'evidence'), `${JSON.stringify({ previous, visible: window.isVisible() })}\n`);
        window.close();
      } catch (error) {
        console.error(error);
        app.exit(1);
      }
    });
  });
  require('../src/main');
} else {
  void run().catch(error => { console.error(error); app.exit(1); });
}

async function waitFor(probe) {
  for (let attempt = 0; attempt < 160; attempt++) {
    const value = await probe();
    if (value) return value;
    await new Promise(resolve => setTimeout(resolve, 125));
  }
  throw new Error('Packaged launcher did not reach the expected screen.');
}

async function run() {
  const config = mkdtempSync(path.join(root, 'config-'));
  const storage = mkdtempSync(path.join(root, 'storage-'));
  app.setPath('userData', config);
  app.setPath('sessionData', config);
  dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [storage] });
  require('../src/main');
  const window = await waitFor(() => BrowserWindow.getAllWindows()[0]);
  const js = code => window.webContents.executeJavaScript(code);
  await waitFor(() => js(`Boolean(document.querySelector('[data-focus="choose"]'))`));
  await js(`document.querySelector('[data-focus="choose"]').click()`);
  await waitFor(() => js(`document.querySelectorAll('.card').length === 11`));
  assert.equal(await js(`document.body.textContent.includes('Unified game library')`), false);
  assert.equal(await js(`document.body.textContent.includes('Profile:')`), false);
  assert.equal(await js(`document.body.textContent.includes('Move: stick')`), false);
  await js(`message('')`);
  assert.equal(await js(`getComputedStyle(document.querySelector('footer')).display`), 'none');
  assert.equal(await js(`state.activity = 'Playing Need for Speed Revived'; render(false);
    document.querySelector('#view').textContent.includes('Playing Need for Speed Revived')`), false);
  assert.equal(await js(`state.activity = 'Checking graphics'; render(false);
    document.querySelector('#view').textContent.includes('Checking graphics')`), true);
  await js(`state.activity = ''; render(false); message('Test error', true)`);
  assert.notEqual(await js(`getComputedStyle(document.querySelector('footer')).display`), 'none');
  await js(`message('')`);
  const edit = `document.querySelector('[data-focus="options-nfsupu"]').click();
    [...document.querySelectorAll('#game-actions button')].find(item => item.textContent === 'Edit Game URL').click();`;
  await js(`${edit} document.querySelector('#game-url').value = 'https://example.com/new';
    document.querySelector('#url-dialog form').requestSubmit();`);
  await waitFor(() => js(`document.body.textContent.includes('example.com (custom URL)')`));
  await js(`${edit} document.querySelector('#reset-url').click();`);
  await waitFor(() => js(`!document.querySelector('#url-dialog').open &&
    document.querySelector('[data-focus="play-nfsupu"]').closest('.card').textContent.includes('nfspu.online')`));
  for (let i = 0; i < 2; i++) {
    let hidden = false;
    const watch = setInterval(() => { hidden ||= !window.isVisible(); }, 20);
    const result = await js(`launcher.action('play', {id: 'nfsu2'})`);
    clearInterval(watch);
    assert.equal(result.error, undefined);
    assert.equal(hidden, false, 'The library should stay visible while the Windows game opens.');
  }
  assert.deepEqual((await fs.readFile(path.join(root, 'evidence'), 'utf8')).trim().split('\n').map(JSON.parse),
    [null, 'yes'].map(previous => ({ previous, visible: true })));
  await fs.writeFile(path.join(root, 'passed'), 'Packaged URL edits, visible Windows launcher and game windows, and save persistence passed.');
  app.quit();
}

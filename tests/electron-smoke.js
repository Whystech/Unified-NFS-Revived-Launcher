'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { app, BrowserWindow, dialog } = require('electron');

const root = process.env.NFS_SMOKE_ROOT;
const evidence = path.join(root, 'evidence.jsonl');
const role = process.argv[2];

function fail(error) {
  console.error(error);
  app.exit(1);
}

if (role === '--game-worker') {
  app.on('session-created', browser => {
    if (!browser.storagePath?.endsWith('browser-profile')) return;
    browser.protocol.handle('https', request => {
      if (new URL(request.url).hostname === 'nfs2se.xyz') return Response.redirect('https://nfsu2.xyz/');
      return new Response('<!doctype html><title>Local storage fixture</title>', {
        headers: { 'content-type': 'text/html' }
      });
    });
  });
  app.on('browser-window-created', (_event, window) => {
    window.webContents.once('did-finish-load', async () => {
      try {
        const result = await window.webContents.executeJavaScript(`(async () => {
          const before = localStorage.getItem('save');
          const sandboxed = typeof require === 'undefined' && typeof launcher === 'undefined';
          const db = await new Promise((resolve, reject) => {
            const request = indexedDB.open('fixture', 1);
            request.onupgradeneeded = () => request.result.createObjectStore('saves');
            request.onsuccess = () => resolve(request.result);
            request.onerror = () => reject(request.error);
          });
          const previousSave = await new Promise((resolve, reject) => {
            const transaction = db.transaction('saves', 'readwrite');
            const store = transaction.objectStore('saves');
            const saved = store.get('slot1');
            store.put('persisted', 'slot1');
            transaction.oncomplete = () => resolve(saved.result ?? null);
            transaction.onerror = () => reject(transaction.error);
          });
          db.close();
          const disk = await navigator.storage.getDirectory();
          let previousFile;
          try {
            previousFile = await (await (await disk.getFileHandle('save.txt')).getFile()).text();
          } catch (error) {
            if (error.name !== 'NotFoundError') throw error;
            previousFile = null;
          }
          const file = await (await disk.getFileHandle('save.txt', { create: true })).createWritable();
          await file.write('persisted');
          await file.close();
          localStorage.setItem('save', 'persisted');
          return { before, previousFile, previousSave, sandboxed, host: location.hostname };
        })()`);
        await fs.appendFile(evidence, `${JSON.stringify(result)}\n`);
        window.close();
      } catch (error) { fail(error); }
    });
  });
  require('../src/main');
} else if (role) {
  require('../src/main');
} else {
  void smoke().catch(fail);
}

async function until(description, check) {
  for (let attempt = 0; attempt < 160; attempt++) {
    const result = await check();
    if (result) return result;
    await new Promise(resolve => setTimeout(resolve, 125));
  }
  throw new Error(`Timed out: ${description}`);
}

async function smoke() {
  const configDir = path.join(root, 'app config');
  const storageDir = path.join(root, 'selected storage');
  const migrationDir = path.join(root, 'migration target');
  await Promise.all([configDir, storageDir, migrationDir].map(dir => fs.mkdir(dir)));
  app.setPath('userData', configDir);
  app.setPath('sessionData', configDir);
  let selected = storageDir;
  dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [selected] });
  dialog.showMessageBox = async (_window, options) => ({
    response: options.title === 'Change game storage' ? 0 : 1
  });
  dialog.showErrorBox = (title, message) => fail(new Error(`${title}: ${message}`));
  require('../src/main');
  const window = await until('launcher window', () => BrowserWindow.getAllWindows()[0]);
  const js = code => window.webContents.executeJavaScript(code);
  await until('first-launch wizard', () => js(`typeof launcher !== 'undefined' &&
    document.querySelector('[data-focus="choose"]')?.textContent === 'Choose Storage Folder'`));
  await js(`document.querySelector('[data-focus="choose"]').click()`);
  await until('eleven cards after choosing storage', () => js(`document.querySelectorAll('.card').length === 11`));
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
  for (const id of ['nfsu2', 'nfsu2', 'nfs2se']) {
    const result = await js(`launcher.action('play', { id: '${id}' })`);
    assert.equal(result.error, undefined);
  }
  selected = migrationDir;
  const migration = await js(`launcher.action('choose')`);
  assert.match(migration.value, /Storage switched/);
  const cache = await js(`launcher.action('cache', { id: 'nfsu2' })`);
  assert.match(cache.value, /HTTP cache cleared/);
  const resumed = await js(`launcher.action('play', { id: 'nfsu2' })`);
  assert.equal(resumed.error, undefined);
  const records = (await fs.readFile(evidence, 'utf8')).trim().split('\n').map(JSON.parse);
  assert.deepEqual(records, [null, 'persisted', null, 'persisted'].map(before => ({
    before, previousFile: before, previousSave: before, sandboxed: true, host: 'nfsu2.xyz'
  })));
  const usage = await js(`launcher.action('usage')`);
  assert.ok(usage.value.rows.nfsu2 > 0 && usage.value.rows.nfs2se > 0);
  const result = await js(`launcher.action('diagnostics')`);
  assert.equal(result.error, undefined);
  assert.equal(typeof result.value.webgpu.status, 'string');
  assert.equal(typeof result.value.vulkan, 'string');
  console.log(`Graphics probe: ${result.value.webgpu.status}; Vulkan: ${result.value.vulkan}`);
  console.log('Electron smoke passed: wizard, 11 cards, isolated profiles, OPFS/IndexedDB/localStorage persistence, verified migration, HTTP cache clear, storage usage, graphics probe.');
  app.quit();
}

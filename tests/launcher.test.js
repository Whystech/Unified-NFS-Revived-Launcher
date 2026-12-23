'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { test } = require('node:test');
const { catalogue, gameById, launchUrl, customLaunchUrl, navigation } = require('../src/catalog');
const {
  APP_NAME, atomicJson, loadConfig, storageRoot, ensureStorage, initializeStorage,
  migrateStorage, profilePath, resetProfile, usage
} = require('../src/storage');

async function fixture(t) {
  const tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'unified-nfs-test-'));
  t.after(() => fs.rm(tmp, { recursive: true, force: true }));
  const config = path.join(tmp, 'config');
  const source = path.join(tmp, 'internal storage');
  const target = path.join(tmp, 'external card');
  await Promise.all([config, source, target].map(dir => fs.mkdir(dir)));
  return { config, source: await storageRoot(source, config), target: await storageRoot(target, config) };
}

test('registry retains the 11 specified sites and verified Revived entry', () => {
  assert.deepEqual(catalogue.map(game => game.hostname), [
    'nfsu2.xyz', 'nfs2se.xyz', 'nfs3.xyz', 'nfs4.xyz', 'nfscrb.xyz',
    'nfsrevived.com', 'nfsuc.fyi', 'nfsu.yurasm.com', 'nfsps.fyi', 'nfshp2.fyi', 'nfspu.online'
  ]);
  const mostWanted = gameById('nfsrevived');
  assert.equal(launchUrl(mostWanted, ''), 'https://nfsrevived.com/mw/');
  assert.equal(mostWanted.choices, undefined);
  assert.equal(launchUrl(gameById('nfsu2'), ''), 'https://nfsu2.xyz/');
  assert.throws(() => launchUrl(gameById('nfsu2'), 'mw'), /listed game entry/);
  assert.throws(() => gameById('../other'), /game from the library/);
  assert.equal(navigation('file:///etc/passwd'), 'deny');
  assert.equal(navigation('https://discord.gg/example'), 'external');
  assert.equal(navigation('https://nfsrevived.com/mw/'), 'allow');
});

test('a saved HTTPS override replaces only the selected game and does not change its profile ID', async t => {
  const { config } = await fixture(t);
  const file = path.join(config, 'config.json');
  const game = gameById('nfsupu');
  const url = customLaunchUrl(' https://example.com/new/play ');
  assert.equal(launchUrl(game, ''), 'https://nfspu.online/');
  await atomicJson(file, { ...(await loadConfig(file)), urls: { [game.id]: url } });
  const saved = await loadConfig(file);
  assert.equal(launchUrl(game, '', saved.urls), 'https://example.com/new/play');
  assert.equal(launchUrl(gameById('nfsu2'), '', saved.urls), 'https://nfsu2.xyz/');
  assert.equal(launchUrl(game, '', {}), 'https://nfspu.online/');
  for (const invalid of ['http://example.com', 'file:///tmp/file', 'https://user@example.com/']) {
    assert.throws(() => customLaunchUrl(invalid), /HTTPS|https/);
  }
});

test('first run and restart validate persistent storage and reject a swapped disk', async t => {
  const { config, source, target } = await fixture(t);
  const file = path.join(config, 'config.json');
  const first = await loadConfig(file);
  assert.equal(first.storage, null);
  const storage = await initializeStorage(source);
  await atomicJson(file, { ...first, storage });
  assert.deepEqual((await loadConfig(file)).storage, storage);
  const original = path.join(source, APP_NAME);
  await fs.rename(original, path.join(target, APP_NAME));
  await assert.rejects(ensureStorage(storage), /Not an accessible directory/);
  const replacement = await initializeStorage(source);
  assert.notEqual(replacement.id, storage.id);
  await assert.rejects(ensureStorage(storage), /expected game storage/);
  assert.deepEqual((await loadConfig(file)).storage, storage);
  await fs.writeFile(file, '{ invalid');
  await assert.rejects(loadConfig(file), SyntaxError);
});

test('profiles are lazy, separate and reset leaves the other game untouched', async t => {
  const { source } = await fixture(t);
  const storage = await initializeStorage(source);
  assert.equal(await profilePath(storage, 'nfsu2'), null);
  const first = await profilePath(storage, 'nfsu2', true);
  const second = await profilePath(storage, 'nfs2se', true);
  await fs.writeFile(path.join(first, 'save'), 'first');
  await fs.writeFile(path.join(second, 'save'), 'second');
  assert.equal(await usage(first), 5);
  const backup = await resetProfile(storage, 'nfsu2');
  assert.equal(await profilePath(storage, 'nfsu2'), null);
  assert.equal(await fs.readFile(path.join(backup, 'save'), 'utf8'), 'first');
  assert.equal(await fs.readFile(path.join(second, 'save'), 'utf8'), 'second');
  await assert.rejects(resetProfile(storage, '..'), /game from the library/);
});

test('migration copies a full profile, retains source data and never overwrites a destination', async t => {
  const { source, target } = await fixture(t);
  const storage = await initializeStorage(source);
  const profile = await profilePath(storage, 'nfsu2', true);
  const indexedDB = path.join(profile, 'IndexedDB');
  await fs.mkdir(indexedDB);
  const data = Buffer.from([1, 200, 3, 0, 5]);
  await fs.writeFile(path.join(indexedDB, 'origin.db'), data);
  const migrated = await migrateStorage(storage, target);
  assert.deepEqual(migrated, { ...storage, root: target });
  const copy = await profilePath(migrated, 'nfsu2');
  assert.deepEqual(await fs.readFile(path.join(copy, 'IndexedDB', 'origin.db')), data);
  assert.deepEqual(await fs.readFile(path.join(indexedDB, 'origin.db')), data);
  await assert.rejects(migrateStorage(storage, target), /already has launcher data/);
  await assert.rejects(migrateStorage(storage, profile), /outside the existing launcher data/);
});

test('unexpected linked directories cannot redirect profile or migration operations', async t => {
  const { source, target } = await fixture(t);
  const storage = await initializeStorage(source);
  const games = await ensureStorage(storage);
  await fs.symlink(target, path.join(games, 'nfsu2'), 'junction');
  await assert.rejects(profilePath(storage, 'nfsu2', true), /Not an accessible directory/);
  await assert.rejects(migrateStorage(storage, target), /Cannot migrate a linked or special file/);
  assert.deepEqual(await fs.readdir(target), []);
  assert.equal(await ensureStorage(storage), games);
});

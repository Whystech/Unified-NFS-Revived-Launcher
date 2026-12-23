'use strict';

const fs = require('node:fs/promises');
const path = require('node:path');
const { createReadStream } = require('node:fs');
const { createHash, randomUUID } = require('node:crypto');
const { gameById, customLaunchUrl } = require('./catalog');

const APP_NAME = 'Unified NFS Revived Launcher';
const MIN_FREE = 64 * 1024 * 1024;
const UUID = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const DEFAULTS = { schema: 1, storage: null, graphics: 'steam-deck' };

async function stat(file) {
  try {
    return await fs.lstat(file);
  } catch (error) {
    if (error.code === 'ENOENT') return null;
    throw error;
  }
}

async function directory(dir, create = false) {
  if (create) {
    try {
      await fs.mkdir(dir, { mode: 0o700 });
    } catch (error) {
      if (error.code !== 'EEXIST') throw error;
    }
  }
  if (!(await stat(dir))?.isDirectory()) throw new Error(`Not an accessible directory: ${dir}`);
  return dir;
}

async function atomicJson(file, data) {
  const temp = `${file}.${randomUUID()}.tmp`;
  const handle = await fs.open(temp, 'wx', 0o600);
  try {
    try {
      await handle.writeFile(`${JSON.stringify(data, null, 2)}\n`);
      await handle.sync();
    } finally {
      await handle.close();
    }
    await fs.rename(temp, file);
  } catch (error) {
    await fs.rm(temp, { force: true });
    throw error;
  }
}

async function loadConfig(file) {
  try {
    const config = JSON.parse(await fs.readFile(file, 'utf8'));
    const { storage } = config ?? {};
    if (config?.schema !== 1 || !['steam-deck', 'default'].includes(config.graphics) ||
        (storage !== null && (!storage || typeof storage.root !== 'string' || !path.isAbsolute(storage.root) ||
          typeof storage.id !== 'string' || !UUID.test(storage.id)))) {
      throw new Error('Unrecognized launcher configuration.');
    }
    if (config.urls !== undefined) {
      if (!config.urls || typeof config.urls !== 'object' || Array.isArray(config.urls)) {
        throw new Error('Unrecognized game URL overrides.');
      }
      for (const [id, url] of Object.entries(config.urls)) {
        gameById(id);
        customLaunchUrl(url);
      }
    }
    return config;
  } catch (error) {
    if (error.code === 'ENOENT') return { ...DEFAULTS };
    throw error;
  }
}

function managed(root) {
  return path.join(root, APP_NAME);
}

function isWithin(parent, child) {
  const relative = path.relative(parent, child);
  return relative === '' || (!path.isAbsolute(relative) && relative !== '..' && !relative.startsWith(`..${path.sep}`));
}

async function probe(root) {
  await directory(root);
  await fs.readdir(root);
  const probeFile = path.join(root, `.nfs-revived-probe-${randomUUID()}`);
  const handle = await fs.open(probeFile, 'wx', 0o600);
  try {
    await handle.writeFile('write check\n');
  } finally {
    await handle.close();
    await fs.unlink(probeFile);
  }
}

async function marker(location) {
  const file = path.join(location, 'storage.json');
  if (!(await stat(file))?.isFile()) throw new Error('This folder is missing a valid launcher storage marker.');
  const data = JSON.parse(await fs.readFile(file, 'utf8'));
  if (data?.schema !== 1 || typeof data.id !== 'string' || !UUID.test(data.id)) {
    throw new Error('The game storage marker is invalid.');
  }
  return data;
}

async function ensureStorage(storage, write = false) {
  if (!storage) throw new Error('Choose a storage location first.');
  const { root, id } = storage;
  if (await fs.realpath(root) !== root) throw new Error('The selected storage path no longer resolves to the same folder.');
  const location = await directory(managed(root));
  if ((await marker(location)).id !== id) {
    throw new Error('The selected disk does not contain the expected game storage. Reconnect the original disk.');
  }
  const games = await directory(path.join(location, 'games'));
  if (write) await probe(games);
  return games;
}

async function storageRoot(selected, configDir, current) {
  const root = await fs.realpath(selected);
  const configRoot = await fs.realpath(configDir);
  if (path.dirname(root) === root || isWithin(configRoot, root) || isWithin(managed(root), configRoot)) {
    throw new Error('Choose a folder other than a disk root or the launcher configuration directory.');
  }
  if (current && isWithin(managed(current.root), root)) {
    throw new Error('Choose a folder outside the current managed game files.');
  }
  return root;
}

async function withStaging(root, build) {
  const staged = await fs.mkdtemp(path.join(root, '.nfs-revived-staging-'));
  let published = false;
  try {
    const data = await build(staged);
    const destination = managed(root);
    if (await stat(destination)) throw new Error('The new folder already has launcher data. Choose another destination.');
    await fs.rename(staged, destination);
    published = true;
    return data;
  } finally {
    if (!published) await fs.rm(staged, { recursive: true, force: true });
  }
}

async function initializeStorage(root) {
  await probe(root);
  if (await stat(managed(root))) {
    const { id } = await marker(await directory(managed(root)));
    const storage = { root, id };
    await ensureStorage(storage, true);
    return storage;
  }
  return withStaging(root, async staged => {
    const id = randomUUID();
    await directory(path.join(staged, 'games'), true);
    await atomicJson(path.join(staged, 'storage.json'), { schema: 1, id });
    return { root, id };
  });
}

async function freeBytes(root) {
  const { bavail, bsize } = await fs.statfs(root, { bigint: true });
  return bavail * bsize;
}

async function profilePath(storage, id, create = false) {
  gameById(id);
  const games = await ensureStorage(storage, create);
  if (create && await freeBytes(games) < BigInt(MIN_FREE)) {
    throw new Error('Game storage has less than 64 MiB free. Free up space before launching.');
  }
  const gameDir = path.join(games, id);
  const profile = path.join(gameDir, 'browser-profile');
  if (create || await stat(gameDir)) await directory(gameDir, create);
  if (create || await stat(profile)) return directory(profile, create);
  return null;
}

async function files(dir, visit, onDirectory = async () => {}) {
  for (const entry of await fs.readdir(dir, { withFileTypes: true })) {
    const file = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      await onDirectory(file);
      await files(file, visit, onDirectory);
    } else {
      await visit(file, entry);
    }
  }
}

async function usage(dir) {
  let bytes = 0;
  await files(dir, async (file, entry) => {
    if (entry.isFile()) {
      const info = await stat(file);
      if (info?.isFile()) bytes += info.size;
    }
  });
  return bytes;
}

async function digest(file) {
  const hash = createHash('sha256');
  for await (const chunk of createReadStream(file)) hash.update(chunk);
  return hash.digest('hex');
}

async function migrateStorage(storage, root) {
  const source = managed(storage.root);
  if (isWithin(source, root) || isWithin(managed(root), source)) {
    throw new Error('Choose a destination outside the existing launcher data.');
  }
  await ensureStorage(storage);
  await probe(root);
  if (await stat(managed(root))) throw new Error('The destination already has launcher data. It will not be overwritten.');
  const total = await usage(source);
  if (await freeBytes(root) < BigInt(total) + BigInt(MIN_FREE)) {
    throw new Error('Not enough free space to copy and verify the existing profiles.');
  }
  return withStaging(root, async staged => {
    await files(source, async (file, entry) => {
      if (!entry.isFile()) throw new Error(`Cannot migrate a linked or special file: ${path.relative(source, file)}`);
      const target = path.join(staged, path.relative(source, file));
      await fs.copyFile(file, target);
      await fs.chmod(target, (await fs.stat(file)).mode & 0o777);
      if (await digest(file) !== await digest(target)) {
        throw new Error(`Verification failed: ${path.relative(source, file)}`);
      }
    }, dir => directory(path.join(staged, path.relative(source, dir)), true));
    if ((await marker(staged)).id !== storage.id) throw new Error('The source storage changed during migration.');
    return { root, id: storage.id };
  });
}

async function resetProfile(storage, id) {
  const profile = await profilePath(storage, id);
  if (!profile) throw new Error('This game has no profile to reset.');
  const backup = path.join(path.dirname(profile), `reset-backup-${randomUUID()}`);
  await fs.rename(profile, backup);
  return backup;
}

module.exports = {
  APP_NAME, atomicJson, loadConfig, storageRoot, ensureStorage, initializeStorage,
  migrateStorage, profilePath, resetProfile, usage
};

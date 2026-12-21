'use strict';

const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');

async function run(electron) {
  if (!electron) throw new Error('Pass the path to the Electron 45.8.2 executable.');
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'unified-nfs-electron-'));
  const source = path.resolve(__dirname, '..');
  const staging = path.join(root, 'app');
  try {
    await fs.mkdir(staging);
    for (const dir of ['src', 'config', 'tests']) {
      await fs.cp(path.join(source, dir), path.join(staging, dir), { recursive: true });
    }
    const pkg = JSON.parse(await fs.readFile(path.join(source, 'package.json'), 'utf8'));
    await fs.writeFile(path.join(staging, 'package.json'), JSON.stringify({ ...pkg, main: 'tests/electron-smoke.js' }));
    await new Promise((resolve, reject) => {
      const child = spawn(path.resolve(electron), [staging], {
        stdio: 'inherit', env: { ...process.env, NFS_SMOKE_ROOT: root }
      });
      const timer = setTimeout(() => child.kill(), 70000);
      child.once('error', error => { clearTimeout(timer); reject(error); });
      child.once('close', (code, signal) => {
        clearTimeout(timer);
        if (code === 0) resolve();
        else reject(new Error(`Electron smoke exited with ${signal ?? code}.`));
      });
    });
  } finally {
    await fs.rm(root, { recursive: true, force: true, maxRetries: 8, retryDelay: 125 });
  }
}

run(process.argv[2]).catch(error => { console.error(error); process.exitCode = 1; });

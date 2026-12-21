'use strict';

const { randomUUID } = require('node:crypto');
const fs = require('node:fs/promises');
const net = require('node:net');
const os = require('node:os');
const path = require('node:path');
const readline = require('node:readline');
const { once } = require('node:events');

async function openLink(onMessage, onError) {
  const token = randomUUID();
  const dir = process.platform === 'win32' ? null : await fs.mkdtemp(path.join(os.tmpdir(), 'nfs-ipc-'));
  const address = dir ? path.join(dir, 'worker') : `\\\\.\\pipe\\unified-nfs-${randomUUID()}`;
  const sockets = new Set();
  let peer;
  let drained;
  let closing;
  let started = false;
  let stopped = false;
  const server = net.createServer(socket => {
    if (stopped) { socket.destroy(); return; }
    sockets.add(socket);
    socket.once('close', () => sockets.delete(socket));
    socket.on('error', onError);
    const reader = readline.createInterface({ input: socket });
    reader.once('line', line => {
      if (line !== token || peer) { socket.destroy(); return; }
      peer = socket;
      drained = new Promise(resolve => socket.once('close', resolve));
      reader.on('line', line => {
        try {
          onMessage(JSON.parse(line));
        } catch (error) {
          onError(error);
        }
      });
      if (started) peer.write('start\n');
    });
  });
  server.listen(address);
  try {
    await once(server, 'listening');
  } catch (error) {
    if (dir) await fs.rmdir(dir);
    throw error;
  }
  server.on('error', onError);
  return {
    env: { NFS_WORKER_ADDRESS: address, NFS_WORKER_TOKEN: token },
    start() { started = true; peer?.write('start\n'); },
    drained: () => drained,
    stop() {
      stopped = true;
      for (const socket of sockets) socket.destroy();
    },
    close() {
      this.stop();
      closing ??= new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve()))
        .then(() => dir ? fs.rmdir(dir) : undefined);
      return closing;
    }
  };
}

async function connectLink(onDisconnect) {
  const { NFS_WORKER_ADDRESS: address, NFS_WORKER_TOKEN: token } = process.env;
  if (!address || !token) throw new Error('The browser worker must be started by the launcher.');
  const socket = net.createConnection(address);
  let connected = false;
  await new Promise((resolve, reject) => {
    socket.once('connect', () => socket.write(`${token}\n`));
    socket.on('error', error => connected ? onDisconnect(error) : reject(error));
    socket.once('close', () => {
      if (connected) onDisconnect();
      else reject(new Error('The launcher disconnected before starting the game.'));
    });
    const input = readline.createInterface({ input: socket });
    input.once('line', line => {
      if (line !== 'start') {
        socket.destroy(new Error('Unexpected browser worker message.'));
        return;
      }
      connected = true;
      resolve();
    });
  });
  return {
    send(type, data) {
      return new Promise((resolve, reject) => {
        socket.write(`${JSON.stringify({ type, data })}\n`, error => error ? reject(error) : resolve());
      });
    },
    close() { socket.end(); }
  };
}

module.exports = { openLink, connectLink };

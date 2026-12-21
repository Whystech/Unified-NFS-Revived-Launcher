'use strict';

const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('launcher', {
  action: (name, payload) => ipcRenderer.invoke('launcher:action', name, payload),
  onRefresh: handler => ipcRenderer.on('launcher:refresh', () => handler())
});

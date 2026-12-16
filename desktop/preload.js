const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('mfDesktop', {
  version: process.versions.electron,
  store: { get: k => ipcRenderer.invoke('store:get', String(k)), set: (k, v) => ipcRenderer.invoke('store:set', String(k), String(v)), remove: k => ipcRenderer.invoke('store:del', String(k)) },
  sicofSync: (desde, hasta) => ipcRenderer.invoke('sicof:sync', String(desde), String(hasta))
});

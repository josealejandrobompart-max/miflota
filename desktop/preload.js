const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('mfDesktop', {
  version: process.versions.electron,
  sicofSync: (desde, hasta) => ipcRenderer.invoke('sicof:sync', String(desde), String(hasta))
});

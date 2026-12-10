const { contextBridge } = require('electron');
contextBridge.exposeInMainWorld('mfDesktop', true);

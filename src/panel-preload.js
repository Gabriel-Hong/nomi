// 히스토리 팝업 창 브리지.
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('workmonPanel', {
  list: () => ipcRenderer.invoke('history:list'),
  restore: (id) => ipcRenderer.invoke('history:restore', id),
  remove: (id) => ipcRenderer.invoke('history:delete', id),
  onUpdate: (cb) => ipcRenderer.on('history:update', (_e, items) => cb(items)),
  onI18n: (cb) => ipcRenderer.on('history:i18n', (_e, s) => cb(s)),
  close: () => ipcRenderer.send('history:close'),
});

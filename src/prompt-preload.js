// 이름 변경 프롬프트 창 브리지.
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('workmonPrompt', {
  ready: () => ipcRenderer.send('prompt:ready'),
  onInit: (cb) => ipcRenderer.on('prompt:init', (_e, data) => cb(data)),
  submit: (value) => ipcRenderer.send('prompt:submit', value),
  cancel: () => ipcRenderer.send('prompt:cancel'),
});

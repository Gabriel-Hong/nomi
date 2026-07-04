// 커스텀 우클릭 컨텍스트 메뉴 창 브리지.
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('workmonCtx', {
  onItems: (cb) => ipcRenderer.on('ctx:items', (_e, payload) => cb(payload)),
  action: (id) => ipcRenderer.send('ctx:action', id),
  resize: (h) => ipcRenderer.send('ctx:resize', h),
  close: () => ipcRenderer.send('ctx:close'),
});

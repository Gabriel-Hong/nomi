const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('workmon', {
  // main → renderer
  onLand: (cb) => ipcRenderer.on('land', () => cb()),
  onFx: (cb) => ipcRenderer.on('fx', (_e, f) => cb(f)),
  onMoving: (cb) => ipcRenderer.on('moving', (_e, m) => cb(m)),
  onHop: (cb) => ipcRenderer.on('hop', (_e, y) => cb(y)),
  onSprite: (cb) => ipcRenderer.on('sprite', (_e, s) => cb(s)),
  onVisible: (cb) => ipcRenderer.on('visible', (_e, v) => cb(v)),

  // renderer → main
  ready: () => ipcRenderer.send('renderer-ready'),
  showContextMenu: () => ipcRenderer.send('context-menu'),
  dragStart: () => ipcRenderer.send('drag-start'),
  dragMove: (x, y) => ipcRenderer.send('drag-move', { x, y }),
  dragEnd: () => ipcRenderer.send('drag-end'),
});

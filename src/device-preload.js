// 디지바이스 런처 창 전용 브리지.
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('workmonDevice', {
  // { characters: [sprite...], activeId } 반환
  list: () => ipcRenderer.invoke('device:list'),
  // 캐릭터 선택(활성화) → 창 숨김은 main이 처리
  select: (id) => ipcRenderer.send('device:select', id),
  close: () => ipcRenderer.send('device:close'),
});

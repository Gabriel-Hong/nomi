const { app, BrowserWindow, ipcMain, screen, nativeImage, Menu } = require('electron');
const path = require('path');

const isMac = process.platform === 'darwin';

const petState = require('./pet-state');
const clipboardHistory = require('./clipboard-history');
const characters = require('./characters');
const i18n = require('./i18n');
const { renderSpriteIcon } = require('./sprite-render');
const { createTray } = require('./menu');

// clawd식 DIP 고정: 배율과 무관하게 창을 이 DIP 크기로 유지.
// (물리 크기는 모니터 배율에 따라 달라짐 — 100% 모니터에선 작게 보이는 것을 수용.
//  배율별 리사이즈는 fractional-DPI 래칫을 유발하므로 하지 않음.)
const winW = 180;
const winH = 160;

let win = null;
let deviceWin = null;    // 디지바이스 런처 창
let panelWin = null;     // 클립보드 히스토리 팝업 창
let promptWin = null;    // 이름 변경 프롬프트 창
let ctxWin = null;       // 커스텀 우클릭 메뉴 창
let tray = null;
let trayApi = null;
let hopTimeout = null;   // 다음 홉까지 대기(쉬는 중엔 이것만 존재)
let hopInterval = null;  // 홉 진행 중에만 도는 인터벌
let throwInterval = null; // 던지기 물리 루프
let metricsTimer = null; // display-metrics-changed 디바운스
let hitTimer = null;     // 커서 폴링(클릭 통과 판정)
let petInteractive = false; // 현재 창이 클릭을 받는 상태인지
let curHopLift = 0;      // 현재 홉으로 캐릭터가 떠 있는 높이(히트 보정용)

// ── roam(배회) 상태 — 화면 안을 2D로 자유롭게 이동 ──
const roam = {
  mode: 'idle',     // 'idle' | 'hopping'
  dirX: 1,          // 진행 방향(헤딩) 단위벡터
  dirY: 0,
  startTime: 0,
  dur: 0,
  startX: 0,
  startY: 0,
  targetX: 0,
  targetY: 0,
  height: 0,        // 홉 바운스 높이(캔버스 내부 오프셋)
  nextAt: 0,
  dragging: false,
  lastX: null,      // 마지막으로 실제 설정한 창 위치 (중복 이동 스킵용)
  lastY: null,
  moving: false,    // 홉/드래그로 창이 움직이는 중인지 (렌더 fps 힌트)
};

function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }

function createWindow() {
  const primary = screen.getPrimaryDisplay();
  win = new BrowserWindow({
    width: winW,
    height: winH,
    show: false,                   // 시작 시 숨김 — 런처에서 캐릭터 선택해야 등장
    frame: false,
    transparent: true,
    backgroundColor: '#00000000', // 완전 투명 — 이동 시 배경 플래시 방지
    resizable: false,
    hasShadow: false,
    skipTaskbar: true,
    alwaysOnTop: true,
    fullscreenable: false,
    maximizable: false,
    minimizable: false,
    focusable: false,             // 작업 포커스를 뺏지 않음(몰래 컨셉) + clawd와 동일
    enableLargerThanScreen: true, // 화면 경계에서 이동 매끄럽게
    icon: path.join(__dirname, '..', 'assets', 'icon.png'),
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      backgroundThrottling: false, // 이동 중에도 렌더러 풀레이트 유지 → 깜빡임 방지(핵심)
    },
  });

  win.setFocusable(false);
  win.setAlwaysOnTop(true, 'screen-saver');
  // macOS: 모든 Space/전체화면 위에도 펫이 보이도록
  if (isMac) win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  win.loadFile(path.join(__dirname, 'index.html'));

  // 기본은 클릭 통과. 히트 판정은 메인이 커서를 폴링해서 하므로 forward는 쓰지 않는다
  // (forward:true 는 hide→show 후 끊기는 Windows 버그가 있어 드래그가 막혔음).
  win.setIgnoreMouseEvents(true);

  const wa = primary.workArea;
  const startX = Math.round(wa.x + wa.width * 0.6);
  const startY = wa.y + wa.height - winH - 4;
  win.setBounds({ x: startX, y: startY, width: winW, height: winH });
  roam.lastX = startX; roam.lastY = startY;

  // 자동 표시하지 않음: 런처에서 캐릭터를 선택할 때(startPet) 비로소 등장.
  win.on('closed', () => { win = null; });
}

// 펫 창 최초 표시(포커스 안 뺏게 showInactive). 클릭 통과/최상위 등은 createWindow에서 설정됨.
function showPetWindow() {
  if (!win || win.isDestroyed()) return;
  win.showInactive();
}

// 앱 메뉴 — macOS는 텍스트 입력(이름 변경 등)에서 Cmd+C/V/X/A/Z가 Edit 롤 메뉴에 의존하므로 최소 메뉴 제공.
// Windows/Linux는 프레임리스 트레이 앱이라 메뉴바 제거.
function setupAppMenu() {
  if (!isMac) { Menu.setApplicationMenu(null); return; }
  Menu.setApplicationMenu(Menu.buildFromTemplate([
    { role: 'appMenu' },
    {
      label: 'Edit',
      submenu: [
        { role: 'undo' }, { role: 'redo' }, { type: 'separator' },
        { role: 'cut' }, { role: 'copy' }, { role: 'paste' }, { role: 'selectAll' },
      ],
    },
  ]));
}

// ── 클릭 통과 판정: 메인이 커서 위치를 폴링해 캐릭터(불투명 픽셀) 위면 클릭을 받게 한다 ──
// 렌더러 layout()과 동일한 식으로 캐릭터의 창-로컬 사각형을 계산.
function spriteRect() {
  const s = currentSprite();
  const COLS = s.cols, ROWS = s.rows, W = winW, H = winH;
  let SCALE = Math.round(W / (COLS + 9));
  SCALE = Math.min(SCALE, Math.floor((H * 0.78) / ROWS), Math.floor(W / COLS));
  SCALE = Math.max(1, SCALE);
  const SPRITE_W = COLS * SCALE, SPRITE_H = ROWS * SCALE;
  const ORIGIN_X = Math.round((W - SPRITE_W) / 2);
  const PIVOT_Y = Math.round(H - H * 0.1625);
  const ORIGIN_Y = PIVOT_Y - SPRITE_H;
  return { SCALE, ORIGIN_X, ORIGIN_Y, COLS, ROWS, grid: s.grid };
}

// 창-로컬 (lx,ly)가 캐릭터 불투명 픽셀 위인지. 홉으로 떠 있는 높이(curHopLift) 보정.
function spriteHit(lx, ly) {
  const r = spriteRect();
  const col = Math.floor((lx - r.ORIGIN_X) / r.SCALE);
  const row = Math.floor((ly + curHopLift - r.ORIGIN_Y) / r.SCALE);
  if (row < 0 || row >= r.ROWS || col < 0 || col >= r.COLS) return false;
  return r.grid[row][col] !== '.';
}

function setPetInteractive(on) {
  if (on === petInteractive) return;
  petInteractive = on;
  if (win && !win.isDestroyed()) win.setIgnoreMouseEvents(!on); // on이면 클릭 수신
}

function pollHit() {
  if (!win || win.isDestroyed() || !win.isVisible() || petHidden) return;
  if (roam.dragging) { setPetInteractive(true); return; } // 드래그 중엔 항상 상호작용
  let pt;
  try { pt = screen.getCursorScreenPoint(); } catch { return; }
  const b = win.getBounds();
  setPetInteractive(spriteHit(pt.x - b.x, pt.y - b.y));
}

// 숨기기/보이기 — 창의 표시/위치를 절대 바꾸지 않는다(hide()/show()·이동 모두 입력 상태를 깨뜨림).
// 대신 렌더러가 캔버스를 비우고(=투명, 안 보임) 창을 클릭 통과로 둔다. 창 상태는 평상시와 100% 동일.
let petHidden = false;

function hidePet() {
  if (!win || win.isDestroyed() || petHidden) return;
  petHidden = true;
  if (hopInterval) { clearInterval(hopInterval); hopInterval = null; }
  if (hopTimeout) { clearTimeout(hopTimeout); hopTimeout = null; }
  if (throwInterval) { clearInterval(throwInterval); throwInterval = null; }
  roam.mode = 'idle'; setMoving(false);
  setPetInteractive(false); // 클릭 통과 — 폴링은 petHidden 동안 멈춤
  if (alive()) win.webContents.send('visible', false); // 렌더러: 캔버스 비우고 그리기 중단
}

function showPet() {
  if (!win || win.isDestroyed()) return;
  petHidden = false;
  if (alive()) win.webContents.send('visible', true); // 렌더러: 그리기 재개
  scheduleNextHop();
}

// 펫을 화면에 등장시키고 배회 루프 시작(최초 선택 시 1회).
let petStarted = false;
function startPet() {
  if (!win || win.isDestroyed()) return;
  if (petHidden) { showPet(); petStarted = true; return; } // 숨김 상태였으면 복귀 + 배회 재개
  if (!win.isVisible()) showPetWindow();                   // 최초 등장(실제 show)
  if (!petStarted) { petStarted = true; scheduleNextHop(); }
}

// ── 디지바이스 런처 창 (캐릭터 선택/추가) ──
function createDeviceWindow() {
  deviceWin = new BrowserWindow({
    width: 300,
    height: 205,
    frame: false,
    transparent: true,
    backgroundColor: '#00000000',
    resizable: false,
    maximizable: false,
    fullscreenable: false,
    title: 'nomi',
    icon: path.join(__dirname, '..', 'assets', 'icon.png'),
    webPreferences: {
      preload: path.join(__dirname, 'device-preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });
  deviceWin.setMenuBarVisibility(false);
  deviceWin.loadFile(path.join(__dirname, 'device.html'));
  deviceWin.on('closed', () => { deviceWin = null; });
}

function showDevice() {
  if (!deviceWin || deviceWin.isDestroyed()) createDeviceWindow();
  deviceWin.show();
  deviceWin.focus();
}

function hideDevice() {
  if (deviceWin && !deviceWin.isDestroyed()) deviceWin.hide();
}

// ── 클립보드 히스토리 팝업 창 ──
function createPanelWindow() {
  panelWin = new BrowserWindow({
    width: 320,
    height: 440,
    frame: false,
    transparent: true,
    backgroundColor: '#00000000',
    resizable: false,
    maximizable: false,
    fullscreenable: false,
    skipTaskbar: true,
    alwaysOnTop: true,
    title: 'nomi',
    webPreferences: {
      preload: path.join(__dirname, 'panel-preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });
  panelWin.setMenuBarVisibility(false);
  panelWin.loadFile(path.join(__dirname, 'panel.html'));
  panelWin.on('closed', () => { panelWin = null; });
}

function panelVisible() { return panelWin && !panelWin.isDestroyed() && panelWin.isVisible(); }

function refreshPanel() {
  if (!panelWin || panelWin.isDestroyed()) return;
  const send = () => {
    if (!panelWin || panelWin.isDestroyed()) return;
    panelWin.webContents.send('history:i18n', {
      title: i18n.t('ctx.history', { name: currentSprite().name }),
      empty: i18n.t('panel.empty'),
      copied: i18n.t('panel.copied'),
      fail: i18n.t('panel.fail'),
    });
    panelWin.webContents.send('history:update', clipboardHistory.listForPanel());
  };
  // 재사용 창은 최초 1회만 스스로 로드하므로, 열 때마다 최신 목록을 밀어넣는다.
  if (panelWin.webContents.isLoading()) panelWin.webContents.once('did-finish-load', send);
  else send();
}

function showPanel() {
  if (!panelWin || panelWin.isDestroyed()) createPanelWindow();
  // 펫 근처(위쪽)에 배치, 작업영역 안으로 클램프
  const [pw, ph] = panelWin.getSize();
  const b = win && !win.isDestroyed() ? win.getBounds() : { x: 200, y: 200, width: winW, height: winH };
  const wa = currentWorkArea(b);
  let x = Math.round(b.x + b.width / 2 - pw / 2);
  let y = Math.round(b.y - ph - 6);
  x = Math.max(wa.x, Math.min(x, wa.x + wa.width - pw));
  y = Math.max(wa.y, Math.min(y, wa.y + wa.height - ph));
  panelWin.setBounds({ x, y, width: pw, height: ph });
  refreshPanel();
  panelWin.show();
  panelWin.focus();
}

// ── 이름 변경 프롬프트 창 ──
function openRenamePrompt(currentName) {
  if (promptWin && !promptWin.isDestroyed()) { promptWin.focus(); return; }
  promptWin = new BrowserWindow({
    width: 300,
    height: 150,
    frame: false,
    transparent: true,
    backgroundColor: '#00000000',
    resizable: false,
    maximizable: false,
    minimizable: false,
    fullscreenable: false,
    skipTaskbar: true,
    alwaysOnTop: true,
    title: 'nomi',
    webPreferences: {
      preload: path.join(__dirname, 'prompt-preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });
  promptWin.setMenuBarVisibility(false);
  promptWin._initValue = currentName; // prompt:ready 응답에 사용
  promptWin.loadFile(path.join(__dirname, 'prompt.html'));
  promptWin.on('closed', () => { promptWin = null; });
}

// ── 커스텀 우클릭 컨텍스트 메뉴 창 ──
function createCtxWindow() {
  ctxWin = new BrowserWindow({
    width: 252, height: 200,
    show: false, frame: false, transparent: true, backgroundColor: '#00000000',
    resizable: false, movable: false, minimizable: false, maximizable: false,
    fullscreenable: false, skipTaskbar: true, alwaysOnTop: true, hasShadow: false,
    title: 'nomi',
    webPreferences: {
      preload: path.join(__dirname, 'ctxmenu-preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });
  ctxWin.setMenuBarVisibility(false);
  ctxWin.loadFile(path.join(__dirname, 'ctxmenu.html'));
  ctxWin.on('blur', () => hideCtx());       // 바깥 클릭 → 닫힘
  ctxWin.on('closed', () => { ctxWin = null; });
}

function hideCtx() { if (ctxWin && !ctxWin.isDestroyed()) ctxWin.hide(); }

function showCtxMenu() {
  if (!ctxWin || ctxWin.isDestroyed()) createCtxWindow();
  const name = currentSprite().name;
  const visible = win ? win.isVisible() : false;
  const items = [
    { id: 'openDevice', label: i18n.t('ctx.select'), icon: 'grid' },
    { id: 'openHistory', label: i18n.t('ctx.history', { name }), icon: 'clip' },
    { id: 'renameActive', label: i18n.t('ctx.rename'), icon: 'edit' },
    { sep: true },
    { id: 'toggleShow', label: visible ? i18n.t('ctx.hide') : i18n.t('ctx.show'), icon: visible ? 'eyeoff' : 'eye' },
    {
      id: 'language', label: i18n.t('ctx.language'), icon: 'globe',
      submenu: i18n.LANGS.map((l) => ({ id: `lang:${l.id}`, label: l.label, check: l.id === i18n.getLang() })),
    },
    { id: 'quit', label: i18n.t('ctx.quit'), icon: 'power', danger: true },
  ];
  // 콘텐츠에서 대략적 크기 계산(css와 일치: padding 6, item 34, sep 11) — 이후 ctx:resize로 정밀 조정
  const rows = items.filter((i) => !i.sep).length;
  const seps = items.filter((i) => i.sep).length;
  const W = 252, Hh = 12 + rows * 34 + seps * 11;

  const pt = screen.getCursorScreenPoint();
  let wa;
  try { wa = screen.getDisplayNearestPoint(pt).workArea; } catch { wa = { x: 0, y: 0, width: 1920, height: 1080 }; }
  let x = pt.x, y = pt.y;
  if (x + W > wa.x + wa.width) x = wa.x + wa.width - W;
  if (y + Hh > wa.y + wa.height) y = wa.y + wa.height - Hh;
  x = Math.max(wa.x, x); y = Math.max(wa.y, y);
  ctxWin.setBounds({ x: Math.round(x), y: Math.round(y), width: W, height: Hh });

  const push = () => { if (ctxWin && !ctxWin.isDestroyed()) ctxWin.webContents.send('ctx:items', { items, back: i18n.t('ctx.back') }); };
  if (ctxWin.webContents.isLoading()) ctxWin.webContents.once('did-finish-load', push);
  else push();
  ctxWin.show();
  ctxWin.focus();
}

// ── 활성 캐릭터 스프라이트 ──
function currentSprite() {
  return characters.get(petState.getActiveCharacterId());
}

// 활성 스프라이트를 펫 렌더러에 보내고 트레이/앱 아이콘도 그에 맞게 교체
function broadcastSprite() {
  const s = currentSprite();
  if (alive()) win.webContents.send('sprite', s);
  try {
    const trayImg = nativeImage.createFromBuffer(renderSpriteIcon(s, 128, 0.04, 1.2));
    if (trayApi) trayApi.setImage(trayImg);
    if (win && !win.isDestroyed()) {
      win.setIcon(nativeImage.createFromBuffer(renderSpriteIcon(s, 256, 0.04, 1.2)));
    }
  } catch (e) {
    console.error('[main] 아이콘 갱신 실패:', e.message);
  }
}

// 창 중심이 놓인 디스플레이의 작업영역 (빈 디스플레이 레이스 대비 fallback)
function currentWorkArea(b) {
  try {
    const d = screen.getDisplayNearestPoint({ x: b.x + winW / 2, y: b.y + winH / 2 });
    if (d && d.workArea && d.workArea.width) return d.workArea;
  } catch {}
  try {
    const p = screen.getPrimaryDisplay();
    if (p && p.workArea && p.workArea.width) return p.workArea;
  } catch {}
  return { x: 0, y: 0, width: 1920, height: 1080 };
}

// 현재 위치를 가까운 작업영역으로 재클램프하고 고정 크기로 스냅백
// (sleep/wake·해상도 변경 시 드리프트 교정 — clawd handleDisplayMetricsChanged 대응)
function reclampToDisplay() {
  if (!win || win.isDestroyed() || roam.dragging || petHidden) return;
  const b = win.getBounds();
  const wa = currentWorkArea(b);
  const nx = Math.round(clamp(b.x, wa.x, wa.x + wa.width - winW));
  const ny = Math.round(clamp(b.y, wa.y, wa.y + wa.height - winH));
  win.setBounds({ x: nx, y: ny, width: winW, height: winH }); // 크기 명시 → 드리프트 스냅백
  roam.lastX = nx; roam.lastY = ny;
}

// ── roam 루프 (2D 자유 이동) ──
function startHop(now) {
  const b = win.getBounds();
  const wa = currentWorkArea(b); // 지금 있는 모니터에서 배회
  const minX = wa.x, maxX = wa.x + wa.width - winW;
  const minY = wa.y, maxY = wa.y + wa.height - winH;

  // 부드러운 워크(wander): 대개는 헤딩을 조금씩 틀되(자연스러움), 일정 확률로 완전 랜덤 재설정.
  //   넓은 축(좌우)은 벽에 잘 안 닿아 방향 관성이 남기 쉬운데, 이 재설정이 좌우/상하를 대칭으로 섞어
  //   "한 방향으로만 오래 가는" 편향을 없앤다.
  const MAX_TURN = 2.4;  // 평상시 홉당 전환 ±1.2rad(≈±69°)
  const RESET_P = 0.30;  // 이 확률로 헤딩을 완전 랜덤(360°) 재설정 → 방향 관성 끊기
  if ((roam.dirX === 0 && roam.dirY === 0) || Math.random() < RESET_P) {
    const ang = Math.random() * Math.PI * 2;
    roam.dirX = Math.cos(ang);
    roam.dirY = Math.sin(ang);
  } else {
    const ang = Math.atan2(roam.dirY, roam.dirX) + (Math.random() - 0.5) * MAX_TURN;
    roam.dirX = Math.cos(ang);
    roam.dirY = Math.sin(ang);
  }

  // 한 번에 뛰는 거리도 랜덤(16~72px)
  const dist = 16 + Math.random() * 56;
  let tx = b.x + roam.dirX * dist;
  let ty = b.y + roam.dirY * dist;
  // (4) 경계에 닿으면 기울기를 보존하지 않고, 벽에서 멀어지는 쪽으로 새 랜덤 각도를 재추첨
  //     → 거울처럼 반대 방향으로 쭉 가는 스트릭을 끊음. (이번 홉 목표는 벽에 붙임)
  const hitL = tx < minX, hitR = tx > maxX, hitT = ty < minY, hitB = ty > maxY;
  if (hitL || hitR || hitT || hitB) {
    const ang = Math.random() * Math.PI * 2;
    let dx = Math.cos(ang), dy = Math.sin(ang);
    if (hitL) dx = Math.abs(dx); else if (hitR) dx = -Math.abs(dx);
    if (hitT) dy = Math.abs(dy); else if (hitB) dy = -Math.abs(dy);
    roam.dirX = dx; roam.dirY = dy;
  }

  roam.startX = b.x; roam.startY = b.y;
  roam.targetX = clamp(tx, minX, maxX);
  roam.targetY = clamp(ty, minY, maxY);
  roam.height = 14 + Math.random() * 14; // 이동 중 살짝 튀는 홉 바운스
  roam.dur = 360 + Math.random() * 160;
  roam.startTime = now;
  roam.mode = 'hopping';
}

// 이동할 때마다 setBounds로 크기를 명시 고정 → 150% 배율에서 setPosition이 창을
// 조금씩 부풀리는 Windows/Electron 래칫 버그 방지(clawd #569/#408와 동일 대응).
function moveWin(x, y) {
  const ix = Math.round(x), iy = Math.round(y);
  if (ix === roam.lastX && iy === roam.lastY) return;
  roam.lastX = ix; roam.lastY = iy;
  win.setBounds({ x: ix, y: iy, width: winW, height: winH });
}

// 이벤트 기반 roam: 쉴 땐 타이머 없이 setTimeout 하나만 대기, 홉 동안만 짧게 인터벌.
function scheduleNextHop() {
  if (hopTimeout) { clearTimeout(hopTimeout); hopTimeout = null; }
  // 자주 이동해 화면을 자유롭게 돌아다니되(0.9~3.1s), 종종 짧게 연속 홉(0.25~0.6s)으로 방향 전환.
  const delay = Math.random() < 0.6 ? 900 + Math.random() * 2200 : 250 + Math.random() * 350;
  hopTimeout = setTimeout(beginHop, delay);
}

function beginHop() {
  hopTimeout = null;
  if (!win || win.isDestroyed()) return;
  if (roam.dragging) { scheduleNextHop(); return; }
  startHop(Date.now());
  setMoving(true);
  if (hopInterval) clearInterval(hopInterval);
  hopInterval = setInterval(hopStep, 16); // 홉 진행 중에만 도는 인터벌 (~60fps: clawd 수준 매끄러움)
}

function endHop() {
  if (hopInterval) { clearInterval(hopInterval); hopInterval = null; }
  roam.mode = 'idle';
  sendHop(0);
  setMoving(false);
  scheduleNextHop();
}

function sendHop(y) { curHopLift = y; if (alive()) win.webContents.send('hop', y); }

// ── 던지기 물리 (관성 + 중력 + 벽 반사 + 마찰 감속) ──
function startThrow(vx, vy) {
  if (throwInterval) clearInterval(throwInterval);
  if (hopInterval) { clearInterval(hopInterval); hopInterval = null; }
  if (hopTimeout) { clearTimeout(hopTimeout); hopTimeout = null; }
  roam.mode = 'throw';
  roam.tvx = vx; roam.tvy = vy;
  setMoving(true);
  throwInterval = setInterval(throwStep, 16);
}

function stopThrow() {
  if (throwInterval) { clearInterval(throwInterval); throwInterval = null; }
  roam.mode = 'idle';
  sendHop(0);
  if (alive()) win.webContents.send('land');
  setMoving(false);
  scheduleNextHop();
}

function throwStep() {
  if (!win || win.isDestroyed() || roam.dragging) { stopThrow(); return; }
  const b = win.getBounds();
  const wa = currentWorkArea(b);
  const minX = wa.x, maxX = wa.x + wa.width - winW;
  const minY = wa.y, maxY = wa.y + wa.height - winH;
  const GRAVITY = 0.7, AIR = 0.98, REST = 0.5, FLOOR_FRICTION = 0.7, DEADZONE = 3;

  roam.tvy += GRAVITY;              // 중력
  roam.tvx *= AIR; roam.tvy *= AIR; // 공기 저항(감속)
  let x = b.x + roam.tvx, y = b.y + roam.tvy;

  let floorHit = false, floorImpact = 0;
  if (x < minX) { x = minX; roam.tvx = -roam.tvx * REST; }
  else if (x > maxX) { x = maxX; roam.tvx = -roam.tvx * REST; }
  if (y < minY) { y = minY; roam.tvy = -roam.tvy * REST; }
  else if (y > maxY) {
    y = maxY; floorImpact = Math.abs(roam.tvy);
    // 데드존: 약한 수직속도는 튕기지 않고 0으로 → 바닥 미세바운스 무한반복 방지(정지 보장).
    if (floorImpact < DEADZONE) roam.tvy = 0; else roam.tvy = -roam.tvy * REST;
    roam.tvx *= FLOOR_FRICTION; floorHit = true;
  }

  moveWin(x, y);
  if (floorHit && floorImpact > 3 && alive()) win.webContents.send('land'); // 착지 스쿼시

  // 바닥에서 충분히 느려지면 정지 → 배회 재개
  if (y >= maxY - 1 && Math.hypot(roam.tvx, roam.tvy) < 0.7) stopThrow();
}

function hopStep() {
  if (!win || win.isDestroyed() || roam.dragging) { endHop(); return; }
  const t = (Date.now() - roam.startTime) / roam.dur;
  if (t >= 1) {
    moveWin(roam.targetX, roam.targetY);
    sendHop(0);
    if (alive()) win.webContents.send('land');
    endHop();
    return;
  }
  // 창을 2D로 이동(ease-out-quad), 위에 얹는 짧은 점프 바운스는 캔버스 내부 오프셋으로.
  const eased = t * (2 - t);
  const x = roam.startX + (roam.targetX - roam.startX) * eased;
  const y = roam.startY + (roam.targetY - roam.startY) * eased;
  moveWin(x, y);
  sendHop(roam.height * Math.sin(Math.PI * t));
}

// ── 브로드캐스트 ──
function alive() { return win && !win.isDestroyed() && win.webContents && !win.webContents.isDestroyed(); }

function sendFx(type, text) {
  if (alive() && win.isVisible()) win.webContents.send('fx', { type, text });
}

// 창이 움직이는 동안엔 렌더러가 매 이동마다 새 프레임을 그리도록 알림 (투명 창 이동 시 깜빡임 방지)
function setMoving(m) {
  if (m === roam.moving) return;
  roam.moving = m;
  if (alive()) win.webContents.send('moving', m);
}

// ── controller (메뉴/IPC 공용) ──
const controller = {
  toggleShow() {
    if (!win) return;
    if (petHidden) showPet();
    else if (win.isVisible()) hidePet();
    else showPetWindow();
    if (trayApi) trayApi.refresh();
  },
  isVisible() { return win ? (win.isVisible() && !petHidden) : false; },
  // ── 캐릭터 ──
  activeName() { return currentSprite().name; },
  selectCharacter(id) {
    petState.setActiveCharacter(id);
    broadcastSprite();
    startPet();          // 선택 시 비로소 펫이 바탕화면에 등장 + 배회 시작
    if (trayApi) trayApi.refresh();
    hideDevice();
  },
  openDevice() { showDevice(); },
  openHistory() { showPanel(); },
  setLanguage(l) {
    petState.setLang(l);
    i18n.setLang(l);
    if (trayApi) trayApi.refresh();
    if (tray && !tray.isDestroyed()) tray.setToolTip(i18n.t('tray.tip'));
    if (panelVisible()) refreshPanel();
  },
  renameActive() {
    const id = petState.getActiveCharacterId();
    openRenamePrompt(petState.getName(id) || currentSprite().name);
  },
  applyRename(name) {
    const id = petState.getActiveCharacterId();
    petState.setName(id, name);
    broadcastSprite();
    if (trayApi) trayApi.refresh();
    if (panelVisible()) panelWin.webContents.send('history:title', currentSprite().name);
  },
  quit() { app.quit(); },
};

// ── IPC ──
function setupIpc() {
  ipcMain.on('context-menu', () => { showCtxMenu(); });
  ipcMain.on('ctx:action', (_e, id) => {
    if (typeof id === 'string' && id.startsWith('lang:')) { hideCtx(); controller.setLanguage(id.slice(5)); return; }
    hideCtx();
    if (typeof controller[id] === 'function') controller[id]();
  });
  ipcMain.on('ctx:resize', (_e, h) => {
    if (!ctxWin || ctxWin.isDestroyed() || !h) return;
    const b = ctxWin.getBounds();
    let wa;
    try { wa = screen.getDisplayNearestPoint({ x: b.x, y: b.y }).workArea; } catch { wa = { x: 0, y: 0, width: 1920, height: 1080 }; }
    const hh = Math.round(h);
    let y = b.y;
    if (y + hh > wa.y + wa.height) y = Math.max(wa.y, wa.y + wa.height - hh);
    ctxWin.setBounds({ x: b.x, y, width: b.width, height: hh });
  });
  ipcMain.on('ctx:close', () => hideCtx());
  ipcMain.on('drag-start', () => {
    roam.dragging = true;
    if (hopInterval) { clearInterval(hopInterval); hopInterval = null; }
    if (hopTimeout) { clearTimeout(hopTimeout); hopTimeout = null; }
    if (throwInterval) { clearInterval(throwInterval); throwInterval = null; } // 날아가는 중 다시 잡기
    roam.mode = 'idle';
    roam.vx = 0; roam.vy = 0; roam.lastDragT = 0; // 던지기 속도 추적 초기화
    setMoving(true);
  });
  ipcMain.on('drag-move', (_e, pos) => {
    if (win && !win.isDestroyed() && roam.dragging) {
      const ix = Math.round(pos.x), iy = Math.round(pos.y);
      // 놓을 때 속도(던지기용): 최근 이동 속도를 지수 평활로 추적 (px/ms)
      const now = Date.now();
      if (roam.lastDragT) {
        const dt = now - roam.lastDragT;
        if (dt > 0) {
          const nvx = (ix - roam.lastDragX) / dt, nvy = (iy - roam.lastDragY) / dt;
          roam.vx = 0.55 * nvx + 0.45 * roam.vx;
          roam.vy = 0.55 * nvy + 0.45 * roam.vy;
        }
      }
      roam.lastDragX = ix; roam.lastDragY = iy; roam.lastDragT = now;
      win.setBounds({ x: ix, y: iy, width: winW, height: winH });
      roam.lastX = ix; roam.lastY = iy;
    }
  });
  ipcMain.on('drag-end', () => {
    roam.dragging = false;
    if (!win || win.isDestroyed()) return;
    const b = win.getBounds();
    const wa = currentWorkArea(b);
    const nx = clamp(b.x, wa.x, wa.x + wa.width - winW);
    const ny = clamp(b.y, wa.y, wa.y + wa.height - winH);
    win.setBounds({ x: nx, y: ny, width: winW, height: winH });
    roam.lastX = nx; roam.lastY = ny;
    roam.mode = 'idle';

    // 빠르게 휙 던지면 물리 발사. 정지 후 천천히 놓으면 그 자리에서 배회.
    const spd = Math.hypot(roam.vx || 0, roam.vy || 0); // px/ms
    const fresh = roam.lastDragT && (Date.now() - roam.lastDragT) < 90;
    if (fresh && spd > 0.35) {
      const MULT = 12, CAP = 22; // px/ms → px/frame, 최대 속도 제한
      let lvx = roam.vx * MULT, lvy = roam.vy * MULT;
      const ls = Math.hypot(lvx, lvy);
      if (ls > CAP) { lvx *= CAP / ls; lvy *= CAP / ls; }
      startThrow(lvx, lvy);
    } else {
      setMoving(false);
      scheduleNextHop();
    }
  });
  ipcMain.on('renderer-ready', () => {
    broadcastSprite(); // 시작 시 올바른 캐릭터 표시
  });

  // ── 디지바이스 런처 창 IPC ──
  ipcMain.handle('device:list', () => ({
    characters: characters.list(),
    activeId: petState.getActiveCharacterId(),
  }));
  ipcMain.on('device:select', (_e, id) => controller.selectCharacter(id));
  ipcMain.on('device:close', () => hideDevice());

  // ── 클립보드 히스토리 팝업 IPC ──
  ipcMain.handle('history:list', () => clipboardHistory.listForPanel());
  ipcMain.handle('history:restore', (_e, id) => clipboardHistory.restore(id));
  ipcMain.handle('history:delete', (_e, id) => clipboardHistory.remove(id));
  ipcMain.on('history:close', () => { if (panelWin && !panelWin.isDestroyed()) panelWin.hide(); });

  // ── 이름 변경 프롬프트 IPC ──
  ipcMain.on('prompt:ready', (e) => {
    const w = BrowserWindow.fromWebContents(e.sender);
    if (w) e.sender.send('prompt:init', {
      title: i18n.t('prompt.rename'),
      ok: i18n.t('prompt.ok'),
      cancel: i18n.t('prompt.cancel'),
      value: w._initValue || '',
    });
  });
  ipcMain.on('prompt:submit', (e, value) => {
    controller.applyRename(value);
    const w = BrowserWindow.fromWebContents(e.sender);
    if (w && !w.isDestroyed()) w.close();
  });
  ipcMain.on('prompt:cancel', (e) => {
    const w = BrowserWindow.fromWebContents(e.sender);
    if (w && !w.isDestroyed()) w.close();
  });
}

// ── 단일 인스턴스 ──
if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', () => {
    showDevice(); // 재실행 시 런처를 앞으로
  });

  app.whenReady().then(() => {
    petState.load();
    i18n.setLang(petState.getLang()); // 저장된 언어 적용
    characters.setNameResolver(petState.getName); // 커스텀 이름 반영
    setupAppMenu();  // macOS: 텍스트 입력 단축키용 Edit 롤 / Windows: 메뉴바 제거
    if (isMac && app.dock) app.dock.hide(); // Dock 아이콘 없는 메뉴바 앱(=Windows skipTaskbar)
    createWindow();
    createDeviceWindow(); // 시작 시 디지바이스 런처 표시
    setupIpc();


    const iconPath = path.join(__dirname, '..', 'assets', 'tray.png');
    trayApi = createTray(controller, iconPath);
    tray = trayApi.tray;
    broadcastSprite(); // 트레이 아이콘을 활성 캐릭터로

    // 배회는 런처에서 캐릭터를 선택할 때(startPet) 시작 — 시작 시 펫은 숨김.

    // 클립보드 자동 수집 시작 — 새로 복사할 때마다 "냠!" + (패널 열려 있으면) 라이브 갱신.
    clipboardHistory.start((item) => {
      sendFx('eat', i18n.t('fx.eat'));
      if (panelVisible()) refreshPanel();
    });

    // 디스플레이 변화 대응(clawd 방식): 배율/해상도 변경은 디바운스 후 재클램프+크기 스냅백,
    // 모니터 제거/추가는 즉시 재클램프로 펫 구제.
    screen.on('display-metrics-changed', () => {
      if (metricsTimer) clearTimeout(metricsTimer);
      metricsTimer = setTimeout(reclampToDisplay, 400);
    });
    screen.on('display-removed', reclampToDisplay);
    screen.on('display-added', reclampToDisplay);

    // 커서 폴링으로 클릭 통과 판정(캐릭터 위에서만 클릭 수신). forward에 의존 안 함 → hide/show 안정.
    hitTimer = setInterval(pollHit, 40);

    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) createWindow();
    });
  });

  app.on('window-all-closed', () => {
    // 트레이 앱: 창 닫혀도 유지. 종료는 메뉴에서.
  });

  app.on('before-quit', () => {
    clipboardHistory.stop();
    if (hopInterval) { clearInterval(hopInterval); hopInterval = null; }
    if (hopTimeout) { clearTimeout(hopTimeout); hopTimeout = null; }
    if (throwInterval) { clearInterval(throwInterval); throwInterval = null; }
    if (hitTimer) { clearInterval(hitTimer); hitTimer = null; }
    if (metricsTimer) { clearTimeout(metricsTimer); metricsTimer = null; }
    try { petState.save(); } catch {}
  });
}

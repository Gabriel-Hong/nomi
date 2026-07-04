// workmon 렌더러 — 캔버스에 활성 캐릭터 스프라이트를 그리고 상태에 반응.
// 스프라이트는 가변: 초기엔 window.SPRITE(너구리), 이후 main의 'sprite' IPC로 교체.
(() => {
  // 스프라이트 상태(가변) — applySprite로 교체됨
  let PALETTE, GRID, COLS, ROWS, EYES;

  const canvas = document.getElementById('stage');
  const ctx = canvas.getContext('2d');

  // 레이아웃/스프라이트는 창 크기에서 파생(모니터 배율에 따라 창 DIP 크기가 바뀜 → 물리 크기 일정).
  let W = 0, H = 0, dpr = 1;
  let SCALE = 6, SPRITE_W = 0, SPRITE_H = 0;
  let ORIGIN_X = 0, ORIGIN_Y = 0, PIVOT_X = 0, PIVOT_Y = 0, HEAD_X = 0;
  let EYE_L = { x: 0, y: 0 }, EYE_R = { x: 0, y: 0 };
  let starY = 22, k = 1; // k: SCALE6 기준 배율(이모지 등 크기 스케일)

  const base = document.createElement('canvas');
  const bctx = base.getContext('2d');
  function buildBase() {
    base.width = SPRITE_W; base.height = SPRITE_H;
    bctx.imageSmoothingEnabled = false;
    bctx.clearRect(0, 0, SPRITE_W, SPRITE_H);
    for (let r = 0; r < ROWS; r++) {
      const row = GRID[r];
      for (let c = 0; c < COLS; c++) {
        const color = PALETTE[row[c]];
        if (!color) continue;
        bctx.fillStyle = color;
        bctx.fillRect(c * SCALE, r * SCALE, SCALE, SCALE);
      }
    }
  }

  function layout() {
    dpr = window.devicePixelRatio || 1;
    W = window.innerWidth;
    H = window.innerHeight;
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    // 스프라이트 폭 기준 정수 스케일 → 물리 크기 일정. 너구리(COLS 21)는 W/30과 동일한 6.
    // 세로/가로 양쪽으로 클램프해 다른 크기의 캐릭터도 고정 창(180×160) 안에 들어오게 함.
    SCALE = Math.round(W / (COLS + 9));
    SCALE = Math.min(SCALE, Math.floor((H * 0.78) / ROWS), Math.floor(W / COLS));
    SCALE = Math.max(1, SCALE);
    k = SCALE / 6;
    SPRITE_W = COLS * SCALE;
    SPRITE_H = ROWS * SCALE;
    ORIGIN_X = Math.round((W - SPRITE_W) / 2);
    PIVOT_Y = Math.round(H - H * 0.1625); // 바닥선 (H160→134)
    ORIGIN_Y = PIVOT_Y - SPRITE_H;
    PIVOT_X = HEAD_X = W / 2;
    EYE_L = { x: ORIGIN_X + 5.5 * SCALE, y: ORIGIN_Y + 6.5 * SCALE };
    EYE_R = { x: ORIGIN_X + 14.5 * SCALE, y: ORIGIN_Y + 6.5 * SCALE };
    starY = Math.round(H * 0.14); // 별표 y (H160→22)
    buildBase();
  }
  window.addEventListener('resize', layout);

  // 스프라이트 적용/교체: 팔레트·그리드·크기·눈 좌표 갱신 → 재레이아웃 → 1회 강제 재그림
  function applySprite(s) {
    PALETTE = s.palette;
    GRID = s.grid;
    COLS = s.cols;
    ROWS = s.rows;
    EYES = s.eyes || null;
    layout();
    lastSig = '';
  }

  // ── 상태 ──
  let squashT = 0;         // 착지 스쿼시 (1→0)
  const fx = [];           // 떠오르는 텍스트 이펙트

  let moving = false; // 창 이동(수평) 중이면 매 프레임 그려 매끄럽게
  let hopY = 0;       // 점프 수직 오프셋(캔버스 내부, main이 전송) — 그림자는 지면 고정
  let blinkUntil = 0; // 눈 깜빡임이 끝나는 시각(ms)
  let nextBlink = 0;  // 다음 깜빡임 예정 시각(ms)
  let lastSig = '';   // 직전 프레임의 시각 상태 지문 — 변화 없으면 재그리기 생략(유휴 부하↓)

  // 초기 seed: window.SPRITE(너구리) — main의 'sprite' IPC 도착 전 첫 프레임용. 눈 좌표 포함.
  applySprite({
    palette: window.SPRITE.PALETTE,
    grid: window.SPRITE.GRID,
    cols: window.SPRITE.COLS,
    rows: window.SPRITE.ROWS,
    eyes: [{ x: 5, y: 6, w: 4, h: 2 }, { x: 12, y: 6, w: 4, h: 2 }],
  });
  window.workmon.onSprite(applySprite);

  function addFx(type, text) {
    fx.push({
      text: text || '',
      x: HEAD_X,
      y: ORIGIN_Y + 6,
      life: 0,
      max: 1.4,
    });
  }

  // ── IPC ──
  let hidden = false; // 숨김 상태면 캔버스를 비우고 그리기 중단(창은 그대로 두어 입력 상태 보존)
  window.workmon.onLand(() => { squashT = 1; });
  window.workmon.onFx((f) => { addFx(f.type, f.text); });
  window.workmon.onMoving((m) => { moving = m; });
  window.workmon.onHop((y) => { hopY = y; });
  window.workmon.onVisible((v) => {
    hidden = !v;
    if (hidden) { fx.length = 0; ctx.clearRect(0, 0, W, H); lastSig = ''; } // 즉시 비워서 안 보이게
  });

  // ── 그리기 (상시 루프: 유휴 ~30fps, 이동 중 매 프레임 → 창 이동마다 새 프레임) ──
  const IDLE_FRAME_MS = 33;
  let last = performance.now();
  function frame(now) {
    requestAnimationFrame(frame);
    if (hidden) return; // 숨김: 그리지 않음(캔버스는 비워진 상태 유지)
    // 모니터 이동으로 배율(DPR)이 바뀌면 캔버스 백킹 해상도만 갱신(선명도 유지). 창 DIP 크기는 고정.
    if (window.devicePixelRatio !== dpr) layout();
    if (!moving && now - last < IDLE_FRAME_MS) return;
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    const t = now / 1000;

    squashT = Math.max(0, squashT - dt * 5);

    // 숨쉬기: 유휴 시 완만한 정수픽셀 세로 bob (서브픽셀 scale은 픽셀 떨림 → 안 씀)
    const breathe = (!moving && squashT < 0.02 && Math.sin(t * 2.24) > 0) ? 1 : 0;
    const lift = hopY + breathe; // 스프라이트를 지면에서 띄우는 양(점프+숨쉬기)

    // 눈 깜빡임 스케줄
    if (nextBlink === 0) nextBlink = now + 2000;
    else if (now >= nextBlink) { blinkUntil = now + 120; nextBlink = now + 2600 + Math.random() * 3800; }
    const blinking = EYES && now < blinkUntil; // 눈 좌표가 있는 캐릭터만 깜빡임

    // 변화가 없으면(유휴) 재그리기 생략 → GPU/CPU 부하 최소화. 이동/스쿼시/이펙트 중엔 항상 그림.
    const animating = moving || squashT > 0.02 || fx.length > 0;
    const sig = `${animating ? 1 : 0}|${blinking ? 1 : 0}|${breathe}|${Math.round(hopY)}`;
    if (!animating && sig === lastSig) return;
    lastSig = sig;

    ctx.clearRect(0, 0, W, H);

    // ── 그림자 (지면 고정, 점프 높이에 따라 축소/옅어짐) ──
    const liftN = Math.min(1, Math.max(0, lift) / 46);
    const shW = (SPRITE_W * 0.42) * (1 - liftN * 0.45);
    ctx.save();
    ctx.globalAlpha = 0.32 * (1 - liftN * 0.55);
    ctx.fillStyle = '#000';
    ctx.beginPath();
    ctx.ellipse(HEAD_X, PIVOT_Y + 2 * k, shW, 4.5 * k, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // ── 스프라이트 (리프트 + 스쿼시) ──
    const sx = 1 + 0.20 * squashT;
    const sy = 1 - 0.20 * squashT;

    ctx.save();
    ctx.translate(PIVOT_X, PIVOT_Y - lift);
    ctx.scale(sx, sy);
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(base, -SPRITE_W / 2, -SPRITE_H, SPRITE_W, SPRITE_H);
    // 눈 깜빡임: 각 눈 영역 위에 눈꺼풀(마스크색) + 감은 눈 선 (EYES 좌표 기반)
    if (blinking) {
      const gx = -SPRITE_W / 2, gy = -SPRITE_H;
      for (const e of EYES) {
        ctx.fillStyle = '#3d3028';
        ctx.fillRect(gx + e.x * SCALE, gy + e.y * SCALE, e.w * SCALE, e.h * SCALE);
        ctx.fillStyle = '#1a1a1a';
        ctx.fillRect(gx + e.x * SCALE, gy + (e.y + 1) * SCALE, e.w * SCALE, Math.max(1, SCALE * 0.5));
      }
    }
    ctx.restore();

    // ── FX 텍스트 팝업 (떠오르며 사라짐, 이모지 없이 글자만) ──
    for (let i = fx.length - 1; i >= 0; i--) {
      const f = fx[i];
      f.life += dt;
      if (f.life >= f.max) { fx.splice(i, 1); continue; }
      const p = f.life / f.max;
      const alpha = p < 0.15 ? p / 0.15 : 1 - (p - 0.15) / 0.85; // 페이드 인/아웃
      const pop = p < 0.2 ? 0.8 + 0.2 * (p / 0.2) : 1;           // 살짝 팝
      const yy = f.y - p * 30 * k;
      if (!f.text) continue;
      ctx.save();
      ctx.globalAlpha = Math.max(0, alpha);
      ctx.font = `700 ${Math.round(15 * k * pop)}px "Apple SD Gothic Neo", "Malgun Gothic", "Segoe UI", sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.lineWidth = 4 * k;
      ctx.strokeStyle = 'rgba(0,0,0,0.9)';
      ctx.strokeText(f.text, f.x, yy);
      ctx.fillStyle = '#fff';
      ctx.fillText(f.text, f.x, yy);
      ctx.restore();
    }
  }
  requestAnimationFrame(frame);

  // ── 드래그 & 우클릭 ──
  // 클릭 통과(캐릭터 위에서만 클릭 수신)는 main이 커서 폴링으로 판정한다. 여기선 드래그만 처리.
  let grab = null;
  canvas.addEventListener('mousedown', (e) => {
    if (e.button !== 0) return;
    grab = { gx: e.clientX, gy: e.clientY };
    window.workmon.dragStart();
    document.body.classList.add('dragging');
  });
  window.addEventListener('mousemove', (e) => {
    if (grab) window.workmon.dragMove(e.screenX - grab.gx, e.screenY - grab.gy);
  });
  window.addEventListener('mouseup', (e) => {
    if (!grab) return;
    grab = null;
    window.workmon.dragEnd();
    document.body.classList.remove('dragging');
  });
  window.addEventListener('contextmenu', (e) => {
    e.preventDefault();
    window.workmon.showContextMenu();
  });

  window.workmon.ready();
})();

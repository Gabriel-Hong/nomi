// 디지바이스 런처 렌더러 — LCD에 선택된 캐릭터를 "살아있는" 애니메이션으로 표시.
(() => {
  const lcd = document.getElementById('lcd');
  const ctx = lcd.getContext('2d');

  let items = [];   // [sprite...]
  let index = 0;

  // 현재 스프라이트의 배치(스케일/오프셋) — 스프라이트 변경/리사이즈 시 재계산
  let placed = null;
  // 애니메이션 상태
  const hop = { nextAt: 0, startAt: 0, dur: 0, active: false };
  const blink = { until: 0, nextAt: 0 };

  function fitCanvas() {
    const dpr = window.devicePixelRatio || 1;
    const w = lcd.clientWidth, h = lcd.clientHeight;
    lcd.width = Math.round(w * dpr);
    lcd.height = Math.round(h * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    place();
  }

  function currentSprite() {
    return items[index] || null;
  }

  function place() {
    const s = currentSprite();
    if (!s) { placed = null; return; }
    const w = lcd.clientWidth, h = lcd.clientHeight;
    const padX = w * 0.13, padY = h * 0.13;
    const scale = Math.max(1, Math.floor(Math.min((w - padX * 2) / s.cols, (h - padY * 2) / s.rows)));
    const artW = s.cols * scale, artH = s.rows * scale;
    placed = {
      s, scale, artW, artH,
      ox: Math.round((w - artW) / 2),
      baseY: Math.round((h - artH) / 2), // 스프라이트 상단 y — LCD 세로 중앙 배치
    };
  }

  // LCD 배경 — 미세 스캔라인 질감만(캐릭터가 화면을 채우도록 지평선/하늘 제거)
  function drawScene(w, h) {
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = 'rgba(40,70,65,0.05)';
    for (let y = 2; y < h; y += 4) ctx.fillRect(0, y, w, 1);
  }

  function drawSprite(p, yLift, blinking) {
    const { s, scale, ox } = p;
    const oy = p.baseY - yLift;
    ctx.imageSmoothingEnabled = false;
    for (let r = 0; r < s.rows; r++) {
      const row = s.grid[r];
      for (let c = 0; c < s.cols; c++) {
        const color = s.palette[row[c]];
        if (!color) continue;
        ctx.fillStyle = color;
        ctx.fillRect(ox + c * scale, oy + r * scale, scale, scale);
      }
    }
    // 눈 깜빡임 (eyes 좌표가 있는 캐릭터만)
    if (blinking && Array.isArray(s.eyes)) {
      for (const e of s.eyes) {
        ctx.fillStyle = '#3d3028';
        ctx.fillRect(ox + e.x * scale, oy + e.y * scale, e.w * scale, e.h * scale);
        ctx.fillStyle = '#1a1a1a';
        ctx.fillRect(ox + e.x * scale, oy + (e.y + 1) * scale, e.w * scale, Math.max(1, scale * 0.5));
      }
    }
    // 발밑 그림자 (지면 고정: 스프라이트 하단)
    ctx.fillStyle = 'rgba(40,70,65,0.18)';
    const cx = ox + p.artW / 2, sy = p.baseY + p.artH + 2, sw = p.artW * 0.42 * (1 - Math.min(1, yLift / (scale * 3)) * 0.4);
    ctx.beginPath(); ctx.ellipse(cx, sy, sw, Math.max(1.5, scale * 0.5), 0, 0, Math.PI * 2); ctx.fill();
  }

  // ── 애니메이션 루프 ──
  let lastDraw = 0;
  function loop(now) {
    requestAnimationFrame(loop);
    if (now - lastDraw < 33) return; // ~30fps
    lastDraw = now;

    const w = lcd.clientWidth, h = lcd.clientHeight;
    drawScene(w, h);

    const it = items[index];
    if (!it) { return; }

    if (!placed || placed.s !== it) place();
    if (!placed) return;

    // 숨쉬기(항상) + 가끔 폴짝
    if (hop.nextAt === 0) hop.nextAt = now + 1500 + Math.random() * 2500;
    if (!hop.active && now >= hop.nextAt) {
      hop.active = true; hop.startAt = now; hop.dur = 420 + Math.random() * 180;
    }
    let yLift = 0;
    if (hop.active) {
      const t = (now - hop.startAt) / hop.dur;
      if (t >= 1) { hop.active = false; hop.nextAt = now + 1600 + Math.random() * 2800; }
      else yLift = Math.sin(Math.PI * t) * (placed.scale * 2.2);
    } else {
      // 완만한 숨쉬기 bob
      yLift = Math.max(0, Math.sin(now / 520)) * Math.max(1, placed.scale * 0.5);
    }

    // 깜빡임 스케줄
    if (blink.nextAt === 0) blink.nextAt = now + 2000;
    if (now >= blink.nextAt) { blink.until = now + 130; blink.nextAt = now + 2600 + Math.random() * 3600; }
    const blinking = now < blink.until;

    drawSprite(placed, Math.round(yLift), blinking);
  }

  // ── 로스터 ──
  async function reload(selectId) {
    const { characters, activeId } = await window.workmonDevice.list();
    items = [...characters];
    const want = selectId || activeId;
    const i = items.findIndex((c) => c.id === want);
    index = i >= 0 ? i : 0;
    place();
  }

  // ── 버튼 ──
  function next() {
    if (!items.length) return;
    index = (index + 1) % items.length;
    place();
    hop.nextAt = 0; hop.active = false; blink.nextAt = 0; // 새 캐릭터로 애니 리셋
  }

  function confirm() {
    if (!items.length) return;
    window.workmonDevice.select(items[index].id); // 활성화 → main이 펫 전환 + 창 숨김
  }

  function close() { window.workmonDevice.close(); }

  document.getElementById('btnA').addEventListener('click', next);
  document.getElementById('btnB').addEventListener('click', confirm);
  document.getElementById('btnC').addEventListener('click', close);
  window.addEventListener('keydown', (e) => {
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.key)) { next(); e.preventDefault(); }
    else if (e.key === 'Enter' || e.key === ' ') { confirm(); e.preventDefault(); }
    else if (e.key === 'Escape') { close(); }
  });
  window.addEventListener('resize', fitCanvas);

  fitCanvas();
  reload();
  requestAnimationFrame(loop);
})();

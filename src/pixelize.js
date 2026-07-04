// 이미지 → 레트로 픽셀아트 스프라이트 변환.
// jimp(순수 JS)로 디코드 → 배경 제거 → 크롭 → 저해상도 리사이즈 → median-cut 색상 양자화
//   → 그리드/팔레트 문자열로 emit. characters.save()가 저장하는 sprite 스키마를 반환.
const path = require('path');
const { Jimp, ResizeStrategy } = require('jimp');

const KEY_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
const STAGE_HUE = [0, -18, 25, 55];
const STAGE_NAMES = ['유년기', '성장기', '성숙기', '완전체'];

const DEFAULTS = {
  maxDim: 24,      // 리사이즈 후 긴 변 목표(px) — 레트로 저해상도
  maxCap: 48,      // 절대 상한(레지스트리 validate와 일치)
  numColors: 12,   // 팔레트 색 수
  alphaT: 128,     // 이 미만 알파는 투명('.')
  bgTol: 62,       // 배경 flood-fill 색상 허용오차(유클리드 거리)
};

function toHex(r, g, b) {
  const h = (v) => v.toString(16).padStart(2, '0');
  return `#${h(r)}${h(g)}${h(b)}`;
}
function dist2(ar, ag, ab, br, bg, bb) {
  const dr = ar - br, dg = ag - bg, db = ab - bb;
  return dr * dr + dg * dg + db * db;
}

// ── 배경 제거: 알파 없으면 가장자리에서 배경색 flood-fill → 알파 0 ──
function removeBackground(bmp, tol) {
  const { width: W, height: H, data } = bmp;
  const A = (x, y) => data[(y * W + x) * 4 + 3];
  const RGB = (x, y) => { const i = (y * W + x) * 4; return [data[i], data[i + 1], data[i + 2]]; };

  // 이미 유의미한 알파가 있으면 그대로 사용
  let hasAlpha = false;
  for (let i = 3; i < data.length; i += 4) { if (data[i] < 250) { hasAlpha = true; break; } }
  if (hasAlpha) return;

  const corners = [RGB(0, 0), RGB(W - 1, 0), RGB(0, H - 1), RGB(W - 1, H - 1)];
  const tol2 = tol * tol;
  // 네 모서리가 서로 근사할 때만 배경으로 간주(불일치 → 제거 생략)
  for (let i = 0; i < corners.length; i++)
    for (let j = i + 1; j < corners.length; j++)
      if (dist2(...corners[i], ...corners[j]) > tol2) return;

  const [br, bg, bb] = corners[0];
  const visited = new Uint8Array(W * H);
  const stack = [];
  const pushIfBg = (x, y) => {
    const p = y * W + x;
    if (visited[p]) return;
    const [r, g, b] = RGB(x, y);
    if (dist2(r, g, b, br, bg, bb) <= tol2) { visited[p] = 1; stack.push(p); }
  };
  for (let x = 0; x < W; x++) { pushIfBg(x, 0); pushIfBg(x, H - 1); }
  for (let y = 0; y < H; y++) { pushIfBg(0, y); pushIfBg(W - 1, y); }
  while (stack.length) {
    const p = stack.pop();
    const x = p % W, y = (p / W) | 0;
    data[p * 4 + 3] = 0; // 투명 처리
    if (x > 0) pushIfBg(x - 1, y);
    if (x < W - 1) pushIfBg(x + 1, y);
    if (y > 0) pushIfBg(x, y - 1);
    if (y < H - 1) pushIfBg(x, y + 1);
  }
}

// ── 불투명 픽셀의 바운딩 박스 ──
function opaqueBBox(bmp, alphaT) {
  const { width: W, height: H, data } = bmp;
  let minX = W, minY = H, maxX = -1, maxY = -1;
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      if (data[(y * W + x) * 4 + 3] >= alphaT) {
        if (x < minX) minX = x; if (x > maxX) maxX = x;
        if (y < minY) minY = y; if (y > maxY) maxY = y;
      }
    }
  }
  if (maxX < 0) return { x: 0, y: 0, w: W, h: H }; // 전부 투명 → 전체 사용
  return { x: minX, y: minY, w: maxX - minX + 1, h: maxY - minY + 1 };
}

// ── median-cut 색상 양자화 → 팔레트(hex 배열) ──
function medianCut(pixels, n) {
  if (pixels.length === 0) return ['#000000'];
  // 중복 제거로 실제 색 수 파악
  const uniq = new Map();
  for (const p of pixels) uniq.set((p[0] << 16) | (p[1] << 8) | p[2], p);
  if (uniq.size <= n) return [...uniq.values()].map((p) => toHex(p[0], p[1], p[2]));

  let boxes = [pixels];
  while (boxes.length < n) {
    // 채널 범위가 가장 큰 박스 선택
    let bi = -1, bestRange = -1, bestCh = 0;
    for (let i = 0; i < boxes.length; i++) {
      const box = boxes[i];
      if (box.length < 2) continue;
      for (let ch = 0; ch < 3; ch++) {
        let lo = 255, hi = 0;
        for (const p of box) { if (p[ch] < lo) lo = p[ch]; if (p[ch] > hi) hi = p[ch]; }
        const range = hi - lo;
        if (range > bestRange) { bestRange = range; bi = i; bestCh = ch; }
      }
    }
    if (bi < 0) break; // 더 못 쪼갬
    const box = boxes[bi].slice().sort((a, b) => a[bestCh] - b[bestCh]);
    const mid = box.length >> 1;
    boxes.splice(bi, 1, box.slice(0, mid), box.slice(mid));
  }
  return boxes.map((box) => {
    let r = 0, g = 0, b = 0;
    for (const p of box) { r += p[0]; g += p[1]; b += p[2]; }
    const k = box.length || 1;
    return toHex(Math.round(r / k), Math.round(g / k), Math.round(b / k));
  });
}

function slugify(s) {
  return (s || 'char').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 24) || 'char';
}
function shortHash(str) {
  let h = 5381;
  for (let i = 0; i < str.length; i++) h = ((h << 5) + h + str.charCodeAt(i)) >>> 0;
  return h.toString(36).slice(0, 5);
}

// input: 파일 경로 문자열 또는 Buffer. name: 표시 이름(없으면 파일명).
async function pixelize(input, opts = {}) {
  const o = { ...DEFAULTS, ...opts };
  const img = await Jimp.read(input);

  removeBackground(img.bitmap, o.bgTol);

  const box = opaqueBBox(img.bitmap, o.alphaT);
  const scale = Math.min(o.maxDim / box.w, o.maxDim / box.h);
  let cols = Math.max(1, Math.min(o.maxCap, Math.round(box.w * scale)));
  let rows = Math.max(1, Math.min(o.maxCap, Math.round(box.h * scale)));

  // 크롭 → 리사이즈(bilinear)
  const work = img.clone().crop({ x: box.x, y: box.y, w: box.w, h: box.h });
  work.resize({ w: cols, h: rows, mode: ResizeStrategy.BILINEAR });
  const { data } = work.bitmap;
  cols = work.bitmap.width; rows = work.bitmap.height;

  // 불투명 픽셀 수집 → 양자화
  const opaque = [];
  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3] >= o.alphaT) opaque.push([data[i], data[i + 1], data[i + 2]]);
  }
  const nColors = Math.min(o.numColors, KEY_ALPHABET.length);
  const hexes = medianCut(opaque, nColors);
  const pal = hexes.map((hx) => [parseInt(hx.slice(1, 3), 16), parseInt(hx.slice(3, 5), 16), parseInt(hx.slice(5, 7), 16)]);

  // 팔레트/그리드 구성
  const palette = { '.': null };
  const usedKey = new Array(pal.length).fill(null);
  const grid = [];
  for (let y = 0; y < rows; y++) {
    let row = '';
    for (let x = 0; x < cols; x++) {
      const i = (y * cols + x) * 4;
      if (data[i + 3] < o.alphaT) { row += '.'; continue; }
      // 최근접 팔레트색
      let best = 0, bd = Infinity;
      for (let k = 0; k < pal.length; k++) {
        const d = dist2(data[i], data[i + 1], data[i + 2], pal[k][0], pal[k][1], pal[k][2]);
        if (d < bd) { bd = d; best = k; }
      }
      if (usedKey[best] == null) {
        const key = KEY_ALPHABET[Object.keys(palette).length - 1]; // '.' 제외 인덱스
        usedKey[best] = key;
        palette[key] = hexes[best];
      }
      row += usedKey[best];
    }
    grid.push(row);
  }

  const base = typeof input === 'string' ? path.parse(input).name : 'character';
  const name = opts.name || base;
  const id = `${slugify(base)}-${shortHash(grid.join('') + name)}`;

  return {
    id, name, builtin: false, cols, rows, palette, grid,
    stageHue: STAGE_HUE, stageNames: STAGE_NAMES, eyes: null,
  };
}

module.exports = { pixelize, DEFAULTS };

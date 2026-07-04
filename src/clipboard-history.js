// 클립보드 히스토리 — 사용자가 Ctrl+C 한 텍스트/이미지를 자동 수집("먹는다")하고,
// 목록에서 골라 시스템 클립보드로 복원한다. (기존 stash.js 대체)
const fs = require('fs');
const path = require('path');
const { app, clipboard, nativeImage } = require('electron');

const POLL_MS = 700;
const MAX_ITEMS = 30;
const THUMB_W = 180;

let dir = null;
let indexPath = null;
let timer = null;
let lastText = '';       // 마지막으로 본 텍스트 (변화 감지 + 복원 루프 방지)
let lastImageSig = '';   // 마지막으로 본 이미지 서명

function historyDir() {
  if (!dir) {
    dir = path.join(app.getPath('userData'), 'history');
    fs.mkdirSync(dir, { recursive: true });
    indexPath = path.join(dir, 'index.json');
  }
  return dir;
}

function readIndex() {
  historyDir();
  try { return JSON.parse(fs.readFileSync(indexPath, 'utf8')); } catch { return []; }
}
function writeIndex(items) {
  historyDir();
  try { fs.writeFileSync(indexPath, JSON.stringify(items, null, 2)); } catch (e) { console.error('[history] index 저장 실패:', e.message); }
}

function newId() {
  return `${Date.now().toString(36)}-${Math.floor(Math.random() * 1e6).toString(36)}`;
}

// 이미지 서명: 크기 + 바이트 샘플 해시 → 큰 이미지도 O(1)
function imageSig(img) {
  const s = img.getSize();
  let buf;
  try { buf = img.toBitmap(); } catch { return `${s.width}x${s.height}`; }
  const n = buf.length;
  let h = 2166136261 >>> 0;
  const step = Math.max(1, Math.floor(n / 1024));
  for (let i = 0; i < n; i += step) { h = (h ^ buf[i]) >>> 0; h = Math.imul(h, 16777619) >>> 0; }
  return `${s.width}x${s.height}#${n}#${h.toString(36)}`;
}

function textSig(text) {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < text.length; i++) { h = (h ^ text.charCodeAt(i)) >>> 0; h = Math.imul(h, 16777619) >>> 0; }
  return `t${text.length}#${h.toString(36)}`;
}

function pushItem(item) {
  const items = readIndex();
  if (items[0] && items[0].sig === item.sig) return; // 최상단과 동일 → 스킵
  items.unshift(item);
  while (items.length > MAX_ITEMS) {
    const old = items.pop();
    if (old && old.file) { try { fs.unlinkSync(old.file); } catch {} }
  }
  writeIndex(items);
}

function captureText(text) {
  historyDir();
  const id = newId();
  const file = path.join(dir, `${id}.txt`);
  fs.writeFileSync(file, text, 'utf8');
  const preview = text.replace(/\s+/g, ' ').trim().slice(0, 60);
  const item = { id, type: 'text', ts: Date.now(), preview, sig: textSig(text), file };
  pushItem(item);
  return item;
}

function captureImage(img) {
  historyDir();
  const id = newId();
  const file = path.join(dir, `${id}.png`);
  fs.writeFileSync(file, img.toPNG());
  const item = { id, type: 'image', ts: Date.now(), preview: '[이미지]', sig: imageSig(img), file };
  pushItem(item);
  return item;
}

// 폴링 1회 — 변화가 있으면 수집하고 새 item 반환(없으면 null)
function tick(onCapture) {
  const text = clipboard.readText();
  if (text && text.length > 0) {
    if (text !== lastText) {
      lastText = text;
      lastImageSig = ''; // 텍스트가 활성 → 이미지 서명 무효화
      const item = captureText(text);
      if (item && onCapture) onCapture(item);
    } else {
      lastText = text;
    }
    return;
  }
  // 텍스트가 없을 때만 이미지 확인(비용 절감)
  lastText = '';
  const img = clipboard.readImage();
  if (img && !img.isEmpty()) {
    const sig = imageSig(img);
    if (sig !== lastImageSig) {
      lastImageSig = sig;
      const item = captureImage(img);
      if (item && onCapture) onCapture(item);
    }
  }
}

// 시작: 현재 클립보드로 마커만 세팅(수집 X) → 실행 전 내용은 안 먹음.
function start(onCapture) {
  historyDir();
  const t = clipboard.readText();
  if (t) { lastText = t; }
  else { const im = clipboard.readImage(); if (im && !im.isEmpty()) lastImageSig = imageSig(im); }
  timer = setInterval(() => {
    try { tick(onCapture); } catch (e) { console.error('[history] tick 실패:', e.message); }
  }, POLL_MS);
}

function stop() { if (timer) { clearInterval(timer); timer = null; } }

function list() { return readIndex(); }

// 패널용: 이미지 항목에 썸네일 dataURL 부여, 텍스트는 본문(≤2KB) 포함
function listForPanel() {
  return readIndex().map((it) => {
    if (it.type === 'image') {
      try {
        const thumb = nativeImage.createFromPath(it.file).resize({ width: THUMB_W }).toDataURL();
        return { id: it.id, type: it.type, ts: it.ts, thumb };
      } catch {
        return { id: it.id, type: it.type, ts: it.ts, thumb: null };
      }
    }
    let text = '';
    try { text = fs.readFileSync(it.file, 'utf8').slice(0, 2048); } catch {}
    return { id: it.id, type: it.type, ts: it.ts, preview: it.preview, text };
  });
}

// id 항목을 시스템 클립보드로 복원 + 마커 갱신(재수집 루프 방지)
function restore(id) {
  const items = readIndex();
  const item = items.find((i) => i.id === id);
  if (!item) return { ok: false, error: '항목을 찾을 수 없어요' };
  try {
    if (item.type === 'text') {
      const t = fs.readFileSync(item.file, 'utf8');
      clipboard.writeText(t);
      lastText = t; lastImageSig = '';
    } else {
      const ni = nativeImage.createFromPath(item.file);
      clipboard.writeImage(ni);
      lastImageSig = imageSig(ni); lastText = '';
    }
    return { ok: true, item };
  } catch (e) {
    return { ok: false, error: e.message };
  }
}

function remove(id) {
  const items = readIndex();
  const item = items.find((i) => i.id === id);
  if (item && item.file) { try { fs.unlinkSync(item.file); } catch {} }
  writeIndex(items.filter((i) => i.id !== id));
  return { ok: true };
}

function clear() {
  for (const it of readIndex()) { if (it.file) { try { fs.unlinkSync(it.file); } catch {} } }
  writeIndex([]);
  return { ok: true };
}

module.exports = { start, stop, list, listForPanel, restore, remove, clear, historyDir };

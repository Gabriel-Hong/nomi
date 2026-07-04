// 스프라이트(캐릭터) 레지스트리 — 메인 프로세스 전용(fs 소유).
// 내장 너구리 + 사용자 캐릭터(userData/characters/*.json)를 합쳐 관리.
const fs = require('fs');
const path = require('path');
const { app } = require('electron');
const SPRITE = require('./sprite-data');
const i18n = require('./i18n');

// 내장 너구리 → 공통 스프라이트 스키마로 래핑. sprite-data.js는 손대지 않음(하위호환).
// eyes: 렌더러 눈 깜빡임 좌표(그리드 셀). 기존 하드코딩 위치를 그대로 부여.
const RACCOON = {
  id: 'raccoon',
  name: '너구리', // 표시 이름은 applyName에서 현재 언어로 해석(너구리/tanuki). 이 값은 폴백.
  builtin: true,
  cols: SPRITE.COLS,
  rows: SPRITE.ROWS,
  palette: SPRITE.PALETTE,
  grid: SPRITE.GRID,
  stageHue: SPRITE.STAGE_HUE,
  stageNames: SPRITE.STAGE_NAMES,
  eyes: [{ x: 5, y: 6, w: 4, h: 2 }, { x: 12, y: 6, w: 4, h: 2 }],
};

function dir() {
  return path.join(app.getPath('userData'), 'characters');
}

function validate(s) {
  if (!s || typeof s !== 'object') return false;
  if (typeof s.id !== 'string' || !s.id) return false;
  if (!Number.isInteger(s.cols) || !Number.isInteger(s.rows)) return false;
  if (s.cols < 1 || s.cols > 48 || s.rows < 1 || s.rows > 48) return false;
  if (!Array.isArray(s.grid) || s.grid.length !== s.rows) return false;
  if (!s.palette || typeof s.palette !== 'object') return false;
  for (const row of s.grid) {
    if (typeof row !== 'string' || row.length !== s.cols) return false;
    for (const ch of row) {
      if (ch === '.') continue;
      const v = s.palette[ch];
      if (typeof v !== 'string' || !/^#[0-9a-fA-F]{6}$/.test(v)) return false;
    }
  }
  return true;
}

// 정규화: 누락 필드 기본값 채우기(가져온/외부 JSON 대비)
function normalize(s) {
  return {
    builtin: false,
    stageHue: RACCOON.stageHue,
    stageNames: RACCOON.stageNames,
    eyes: null,
    ...s,
    name: s.name || s.id,
  };
}

function loadUser() {
  let files;
  try {
    files = fs.readdirSync(dir()).filter((f) => f.endsWith('.json'));
  } catch {
    return []; // 폴더 없음
  }
  const out = [];
  for (const f of files) {
    try {
      const s = JSON.parse(fs.readFileSync(path.join(dir(), f), 'utf8'));
      if (validate(s)) out.push(normalize(s));
      else console.warn('[characters] 유효하지 않은 스프라이트 건너뜀:', f);
    } catch (e) {
      console.warn('[characters] 로드 실패:', f, e.message);
    }
  }
  return out;
}

// 이름 오버라이드 resolver(주입식) — pet-state와의 순환 require 회피.
let nameResolver = null;
function setNameResolver(fn) { nameResolver = fn; }
function applyName(c) {
  const o = nameResolver && nameResolver(c.id); // 사용자 커스텀 이름 우선
  if (o) return { ...c, name: o };
  if (c.builtin) return { ...c, name: i18n.t('char.raccoon') }; // 내장 캐릭터는 언어별 종 이름
  return c;
}

function list() {
  return [RACCOON, ...loadUser()].map(applyName);
}

function get(id) {
  const found = [RACCOON, ...loadUser()].find((c) => c.id === id) || RACCOON;
  return applyName(found);
}

function save(sprite) {
  if (!validate(sprite)) throw new Error('유효하지 않은 스프라이트');
  fs.mkdirSync(dir(), { recursive: true });
  fs.writeFileSync(path.join(dir(), `${sprite.id}.json`), JSON.stringify(sprite, null, 2));
  return sprite;
}

// (현재 UI에서 미사용 — 추후 재도입 대비 보존. jimp는 이때만 로드)
async function addFromImage(filePath, name) {
  const { pixelize } = require('./pixelize');
  const sprite = await pixelize(filePath, name ? { name } : {});
  return save(sprite);
}

module.exports = { RACCOON, dir, list, get, save, addFromImage, validate, setNameResolver };

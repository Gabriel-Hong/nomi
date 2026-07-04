// 최소 상태 영속: 활성 캐릭터 id + 캐릭터별 커스텀 이름. (게임 요소 제거됨)
const fs = require('fs');
const path = require('path');
const { app } = require('electron');

const DEFAULT_STATE = {
  activeCharacterId: 'raccoon', // 현재 선택된 캐릭터 id
  names: {},                    // { [characterId]: 커스텀 이름 }
  lang: 'ko',                   // UI 언어
  bornAt: 0,
};

let state = null;
let filePath = null;

function statePath() {
  if (!filePath) filePath = path.join(app.getPath('userData'), 'state.json');
  return filePath;
}

function load() {
  try {
    const raw = fs.readFileSync(statePath(), 'utf8');
    state = Object.assign({}, DEFAULT_STATE, JSON.parse(raw));
  } catch {
    state = Object.assign({}, DEFAULT_STATE);
  }
  if (!state.names || typeof state.names !== 'object') state.names = {};
  if (!state.bornAt) state.bornAt = Date.now();
  return state;
}

// 화이트리스트만 기록 → 이전 버전의 게임 잔여 키(hunger/exp/...)는 다음 저장에서 제거됨.
function save() {
  try {
    const out = {
      activeCharacterId: state.activeCharacterId,
      names: state.names,
      lang: state.lang,
      bornAt: state.bornAt,
    };
    fs.writeFileSync(statePath(), JSON.stringify(out, null, 2));
  } catch (e) {
    console.error('[pet-state] save 실패:', e.message);
  }
}

// ── 활성 캐릭터 ──
function getActiveCharacterId() { return state.activeCharacterId || 'raccoon'; }
function setActiveCharacter(id) { state.activeCharacterId = id; save(); }

// ── 언어 ──
function getLang() { return state.lang || 'ko'; }
function setLang(l) { state.lang = l; save(); }

// ── 캐릭터 이름 오버라이드 ──
function getName(id) { return (state.names && state.names[id]) || null; }
function setName(id, name) {
  const n = (name || '').trim();
  if (!n) delete state.names[id];
  else state.names[id] = n;
  save();
}

module.exports = {
  load, save,
  getActiveCharacterId, setActiveCharacter,
  getLang, setLang,
  getName, setName,
  get: () => state,
};

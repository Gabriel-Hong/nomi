// 간단한 다국어(i18n) — 메인 프로세스 모듈. 창(renderer)에는 main이 번역된 문자열을 전달한다.
let current = 'ko';

const DICT = {
  ko: {
    'char.raccoon': '너구리',
    'ctx.select': '캐릭터 선택',
    'ctx.history': '{name}는 무엇을 먹었을까?',
    'ctx.rename': '이름 바꾸기',
    'ctx.hide': '숨기기',
    'ctx.show': '보이기',
    'ctx.language': '언어',
    'ctx.back': '뒤로',
    'ctx.quit': '종료',
    'panel.empty': '아직 아무것도 안 먹었어요',
    'panel.copied': '복사됨! (Ctrl+V)',
    'panel.fail': '복원 실패',
    'prompt.rename': '이름 바꾸기',
    'prompt.ok': '확인',
    'prompt.cancel': '취소',
    'fx.eat': '냠',
    'tray.tip': 'nomi — 데스크탑 펫',
  },
  en: {
    'char.raccoon': 'tanuki',
    'ctx.select': 'Select character',
    'ctx.history': 'What did {name} eat?',
    'ctx.rename': 'Rename',
    'ctx.hide': 'Hide',
    'ctx.show': 'Show',
    'ctx.language': 'Language',
    'ctx.back': 'Back',
    'ctx.quit': 'Quit',
    'panel.empty': 'Nothing eaten yet',
    'panel.copied': 'Copied! (Ctrl+V)',
    'panel.fail': 'Restore failed',
    'prompt.rename': 'Rename',
    'prompt.ok': 'OK',
    'prompt.cancel': 'Cancel',
    'fx.eat': 'Yum',
    'tray.tip': 'nomi — desktop pet',
  },
};

// 언어 이름은 각 언어의 고유 표기로 항상 노출
const LANGS = [
  { id: 'ko', label: '한국어' },
  { id: 'en', label: 'English' },
];

function setLang(l) { if (DICT[l]) current = l; }
function getLang() { return current; }

function t(key, params) {
  let s = (DICT[current] && DICT[current][key]) || DICT.ko[key] || key;
  if (params) for (const k in params) s = s.split(`{${k}}`).join(params[k]);
  return s;
}

module.exports = { setLang, getLang, t, LANGS };

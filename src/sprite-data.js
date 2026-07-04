// 너구리 픽셀 스프라이트 — design-code-rag/tools/gen_raccoon.py 의 R 그리드(21×15) + COLORS 팔레트 이식.
// 각 행은 21글자 문자열. '.' = 투명, 나머지는 팔레트 키.

const PALETTE = {
  '.': null,        // 투명
  K: '#1a1a1a',     // 눈동자 / 코
  M: '#3d3028',     // 눈가 마스크
  D: '#6B5344',     // 진한 갈색 (귀 바깥)
  B: '#8B7355',     // 외곽선
  T: '#C4A882',     // 탠 (기본 털색)
  L: '#DCCBB0',     // 밝은색 (귀 안쪽 하이라이트)
  C: '#EDE3D4',     // 크림 (주둥이)
  W: '#FFFFFF',     // 흰색 (눈 하이라이트 / 줄무늬)
};

// 21 wide × 15 tall
const GRID = [
  '....BBB.......BBB....', // 0  귀 끝
  '...BDDDB.....BDDDB...', // 1  귀
  '...BDLDB.....BDLDB...', // 2  귀 안쪽
  '...BTTTTBBBBBTTTTB...', // 3  이마
  '...BTTTWTTTTTWTTTB...', // 4  이마 줄무늬
  '..BTMMMWMMLMMWMMMTB..', // 5  마스크
  '..BMMWWKKMTMKKWWMMB..', // 6  큰 눈 위
  '..BMMWWKKTTTKKWWMMB..', // 7  큰 눈 아래
  '..BTMMMMTTTTTMMMMTB..', // 8  마스크 아래
  '.BTTTTTCCCKCCCTTTTTB.', // 9  코 (볼 볼록)
  '.BTTTTTTCCCCCTTTTTTB.', // 10 코 아래
  '.BTTTTTTTTTTTTTTTTTB.', // 11 최대 볼
  '..BTTTTTTTTTTTTTTTB..', // 12 턱
  '...BBTTTTTTTTTTTBB...', // 13 턱 좁아짐
  '.....BBBBBBBBBBB.....', // 14 아래턱
];

const COLS = 21;
const ROWS = 15;

// 진화 단계별 색조(hue) 회전 각도(도). 단일 스프라이트를 톤만 바꿔 4단계 표현.
// 0: 유년기(원본), 1: 성장기, 2: 성숙기, 3: 완전체
const STAGE_HUE = [0, -18, 25, 55];
const STAGE_NAMES = ['유년기', '성장기', '성숙기', '완전체'];

const SPRITE = { PALETTE, GRID, COLS, ROWS, STAGE_HUE, STAGE_NAMES };

// main(CommonJS)과 renderer(브라우저 <script>) 양쪽에서 로드됨
if (typeof module !== 'undefined' && module.exports) module.exports = SPRITE;
if (typeof window !== 'undefined') window.SPRITE = SPRITE;

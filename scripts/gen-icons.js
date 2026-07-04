// 내장 너구리 그리드에서 트레이/앱 아이콘 PNG 생성. (렌더 로직은 src/sprite-render.js 공용)
const fs = require('fs');
const path = require('path');
const { renderSpriteIcon } = require('../src/sprite-render');
const SPRITE = require('../src/sprite-data');

// sprite-data.js를 sprite-render가 기대하는 스키마(grid/palette/cols/rows)로 매핑
const raccoon = {
  grid: SPRITE.GRID, palette: SPRITE.PALETTE, cols: SPRITE.COLS, rows: SPRITE.ROWS,
};

const outDir = path.join(__dirname, '..', 'assets');
fs.mkdirSync(outDir, { recursive: true });

// 스프라이트가 아이콘을 꽉 채우도록 타이트 렌더(긴 변이 캔버스를 가득 채움).
fs.writeFileSync(path.join(outDir, 'tray.png'), renderSpriteIcon(raccoon, 128, 0.04, 1.2));
fs.writeFileSync(path.join(outDir, 'icon.png'), renderSpriteIcon(raccoon, 512, 0.04, 1.2));

console.log('아이콘 생성 완료: assets/tray.png, assets/icon.png');

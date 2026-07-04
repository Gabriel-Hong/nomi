// 스프라이트 그리드 → PNG 버퍼. gen-icons(빌드 시)와 main(런타임 트레이/앱 아이콘) 공용.
const { PNG } = require('pngjs');

function hexToRgb(hex) {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

// sprite.grid/palette/cols/rows 를 scale배 확대해 size×size 정사각 PNG 중앙에 배치 → Buffer 반환.
function renderSpritePng(sprite, size, scale) {
  const { grid, palette, cols, rows } = sprite;
  const png = new PNG({ width: size, height: size });
  png.data.fill(0); // 투명 배경
  const artW = cols * scale;
  const artH = rows * scale;
  const offX = Math.floor((size - artW) / 2);
  const offY = Math.floor((size - artH) / 2);

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const color = palette[grid[r][c]];
      if (!color) continue;
      const [R, G, B] = hexToRgb(color);
      for (let dy = 0; dy < scale; dy++) {
        for (let dx = 0; dx < scale; dx++) {
          const x = offX + c * scale + dx;
          const y = offY + r * scale + dy;
          if (x < 0 || y < 0 || x >= size || y >= size) continue;
          const idx = (size * y + x) << 2;
          png.data[idx] = R;
          png.data[idx + 1] = G;
          png.data[idx + 2] = B;
          png.data[idx + 3] = 255;
        }
      }
    }
  }
  return PNG.sync.write(png);
}

// 스프라이트의 불투명 셀 바운딩 박스(내부 투명 여백 제거용)
function opaqueBounds(sprite) {
  const { grid, palette, cols, rows } = sprite;
  let minC = cols, minR = rows, maxC = -1, maxR = -1;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      if (palette[grid[r][c]]) {
        if (c < minC) minC = c; if (c > maxC) maxC = c;
        if (r < minR) minR = r; if (r > maxR) maxR = r;
      }
    }
  }
  if (maxC < 0) return { minC: 0, minR: 0, w: cols, h: rows };
  return { minC, minR, w: maxC - minC + 1, h: maxR - minR + 1 };
}

// 트레이/앱 아이콘용: 불투명 영역만 잘라 정사각 아이콘을 거의 꽉 채우도록 렌더 → Buffer.
// (긴 변이 캔버스를 채우고 짧은 변만 중앙 여백) → 다른 프로그램 아이콘처럼 큼직하게 보임.
// px는 넉넉히(예: 트레이 128) 줘야 정수 스케일에서도 채움률이 높다(OS가 트레이 크기로 축소).
// stretchY>1: 셀을 세로로 늘려(비정사각) 가로로 눌린 스프라이트의 비율을 교정(아이콘 전용).
function renderSpriteIcon(sprite, px, marginFrac = 0.04, stretchY = 1.0) {
  const { grid, palette } = sprite;
  const b = opaqueBounds(sprite);
  const margin = Math.round(px * marginFrac);
  const avail = px - margin * 2;
  const scale = Math.max(1, Math.floor(avail / Math.max(b.w, b.h * stretchY)));
  const cellW = scale;
  const cellH = Math.max(1, Math.round(scale * stretchY));
  const artW = b.w * cellW, artH = b.h * cellH;
  const offX = Math.floor((px - artW) / 2), offY = Math.floor((px - artH) / 2);

  const png = new PNG({ width: px, height: px });
  png.data.fill(0);
  for (let r = 0; r < b.h; r++) {
    for (let c = 0; c < b.w; c++) {
      const color = palette[grid[b.minR + r][b.minC + c]];
      if (!color) continue;
      const [R, G, B] = hexToRgb(color);
      for (let dy = 0; dy < cellH; dy++) {
        for (let dx = 0; dx < cellW; dx++) {
          const x = offX + c * cellW + dx, y = offY + r * cellH + dy;
          if (x < 0 || y < 0 || x >= px || y >= px) continue;
          const idx = (px * y + x) << 2;
          png.data[idx] = R; png.data[idx + 1] = G; png.data[idx + 2] = B; png.data[idx + 3] = 255;
        }
      }
    }
  }
  return PNG.sync.write(png);
}

module.exports = { renderSpritePng, renderSpriteIcon, hexToRgb };

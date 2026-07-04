// 트레이 + 우클릭 컨텍스트 메뉴 조립.
const { Menu, Tray, nativeImage } = require('electron');
const fs = require('fs');
const i18n = require('./i18n');

// controller: { openDevice, openHistory, renameActive, toggleShow, isVisible, quit,
//               activeName, setLanguage }
function buildTemplate(controller) {
  const name = controller.activeName();
  return [
    { label: name, enabled: false },
    { type: 'separator' },
    { label: i18n.t('ctx.select'), click: () => controller.openDevice() },
    { label: i18n.t('ctx.history', { name }), click: () => controller.openHistory() },
    { label: i18n.t('ctx.rename'), click: () => controller.renameActive() },
    {
      label: i18n.t('ctx.language'),
      submenu: i18n.LANGS.map((l) => ({
        label: l.label,
        type: 'radio',
        checked: l.id === i18n.getLang(),
        click: () => controller.setLanguage(l.id),
      })),
    },
    { type: 'separator' },
    { label: controller.isVisible() ? i18n.t('ctx.hide') : i18n.t('ctx.show'), click: () => controller.toggleShow() },
    { label: i18n.t('ctx.quit'), click: () => controller.quit() },
  ];
}

function buildContextMenu(controller) {
  return Menu.buildFromTemplate(buildTemplate(controller));
}

function loadTrayImage(iconPath) {
  try {
    if (iconPath && fs.existsSync(iconPath)) {
      const img = nativeImage.createFromPath(iconPath);
      if (!img.isEmpty()) return img;
    }
  } catch {}
  return nativeImage.createEmpty();
}

function createTray(controller, iconPath) {
  const tray = new Tray(loadTrayImage(iconPath));
  tray.setToolTip(i18n.t('tray.tip'));
  const refresh = () => tray.setContextMenu(buildContextMenu(controller));
  refresh();
  // 트레이 클릭 시 메뉴를 최신 상태로 갱신
  tray.on('click', refresh);
  tray.on('right-click', refresh);
  // 캐릭터 전환 시 트레이 아이콘 교체
  const setImage = (img) => { try { if (img && !img.isEmpty()) tray.setImage(img); } catch {} };
  return { tray, refresh, setImage };
}

module.exports = { buildContextMenu, createTray };

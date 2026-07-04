// 커스텀 우클릭 메뉴 렌더러 — 항목 렌더 + 하위 메뉴(드릴인) + 자동 크기. (아이콘: 자체 라인 SVG)
(() => {
  const menu = document.getElementById('menu');
  let mainItems = [];
  let backLabel = '뒤로';

  // 간결한 스트로크 라인 아이콘(원본). currentColor 상속.
  const ICONS = {
    grid: '<path d="M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h6v6h-6z"/>',
    clip: '<rect x="6" y="4" width="12" height="17" rx="2"/><path d="M9 4.5h6V7a1 1 0 0 1-1 1h-4a1 1 0 0 1-1-1z"/>',
    edit: '<path d="M4 20l1-4L15 6l3 3L8 19z"/><path d="M14 7l3 3"/>',
    eye: '<path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
    eyeoff: '<path d="M2 12s3.6-7 10-7c2.1 0 4 .7 5.6 1.7M22 12s-3.6 7-10 7c-2.1 0-4-.7-5.6-1.7"/><path d="M4 4l16 16"/>',
    globe: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c2.5 2.5 2.5 15.5 0 18M12 3c-2.5 2.5-2.5 15.5 0 18"/>',
    power: '<path d="M12 3v8"/><path d="M6.8 6.8a8 8 0 1 0 10.4 0"/>',
    back: '<path d="M15 5l-7 7 7 7"/>',
    check: '<path d="M4 12l5 5L20 6"/>',
    chevron: '<path d="M9 5l7 7-7 7"/>',
  };

  function svg(name, cls) {
    return `<svg class="${cls || ''}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">${ICONS[name] || ''}</svg>`;
  }

  function measure() {
    const h = Math.ceil(menu.getBoundingClientRect().height);
    window.workmonCtx.resize(h);
  }

  function row(it, onClick) {
    const el = document.createElement('div');
    el.className = 'item' + (it.danger ? ' danger' : '');
    const rightIco = it.submenu ? `<span class="ico right">${svg('chevron')}</span>`
      : it.check ? `<span class="ico right">${svg('check')}</span>` : '';
    el.innerHTML = `<span class="ico">${it.icon ? svg(it.icon) : ''}</span><span class="label"></span>${rightIco}`;
    el.querySelector('.label').textContent = it.label;
    el.addEventListener('click', onClick);
    return el;
  }

  function renderMain(items) {
    menu.innerHTML = '';
    for (const it of items) {
      if (it.sep) { const s = document.createElement('div'); s.className = 'sep'; menu.appendChild(s); continue; }
      if (it.submenu) menu.appendChild(row(it, () => renderSub(it)));
      else menu.appendChild(row(it, () => window.workmonCtx.action(it.id)));
    }
    measure();
  }

  function renderSub(parent) {
    menu.innerHTML = '';
    menu.appendChild(row({ label: backLabel, icon: 'back' }, () => renderMain(mainItems)));
    const s = document.createElement('div'); s.className = 'sep'; menu.appendChild(s);
    for (const it of parent.submenu) {
      menu.appendChild(row(it, () => window.workmonCtx.action(it.id)));
    }
    measure();
  }

  window.workmonCtx.onItems((payload) => {
    mainItems = payload.items || [];
    backLabel = payload.back || '뒤로';
    renderMain(mainItems);
  });
  window.addEventListener('keydown', (e) => { if (e.key === 'Escape') window.workmonCtx.close(); });
  window.addEventListener('contextmenu', (e) => { e.preventDefault(); window.workmonCtx.close(); });
})();

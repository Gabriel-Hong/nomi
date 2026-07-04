// 히스토리 팝업 렌더러 — 목록 표시, 클릭 복원, 삭제, 라이브 갱신.
(() => {
  const listEl = document.getElementById('list');
  const toastEl = document.getElementById('toast');
  const titleEl = document.getElementById('title');
  let toastTimer = null;
  let strings = { empty: '아직 아무것도 안 먹었어요', copied: '복사됨! (Ctrl+V)', fail: '복원 실패' };

  function flash(msg) {
    toastEl.textContent = msg;
    toastEl.classList.add('show');
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toastEl.classList.remove('show'), 900);
  }

  // 모노 라인 아이콘(자체 SVG) — 텍스트는 "T", 이미지는 사진 프레임.
  const ICONS = {
    text: '<path d="M6 6.5h12"/><path d="M12 6.5V18"/><path d="M9.3 18h5.4"/>',
    image: '<rect x="3" y="4.5" width="18" height="15" rx="2.5"/><circle cx="8.5" cy="10" r="1.6"/><path d="M4 17l4.5-4.5 3.5 3.5 3-3 5 5"/>',
  };
  function svgIcon(name) {
    return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">${ICONS[name] || ''}</svg>`;
  }

  function render(items) {
    listEl.innerHTML = '';
    if (!items || items.length === 0) {
      const e = document.createElement('div');
      e.className = 'empty';
      e.textContent = strings.empty;
      listEl.appendChild(e);
      return;
    }
    for (const it of items) {
      const row = document.createElement('div');
      row.className = 'row';

      const icon = document.createElement('div');
      icon.className = 'icon';
      icon.innerHTML = svgIcon(it.type === 'image' ? 'image' : 'text');
      row.appendChild(icon);

      const body = document.createElement('div');
      body.className = 'body';
      if (it.type === 'image') {
        if (it.thumb) {
          const img = document.createElement('img');
          img.className = 'thumb';
          img.src = it.thumb;
          body.appendChild(img);
        } else {
          const t = document.createElement('div');
          t.className = 'txt'; t.textContent = '[이미지]';
          body.appendChild(t);
        }
      } else {
        const t = document.createElement('div');
        t.className = 'txt';
        t.textContent = (it.text || it.preview || '').trim();
        t.title = it.text || '';
        body.appendChild(t);
      }
      row.appendChild(body);

      const del = document.createElement('button');
      del.className = 'del';
      del.textContent = '✕';
      del.title = '삭제';
      del.addEventListener('click', async (e) => {
        e.stopPropagation();
        await window.workmonPanel.remove(it.id);
        row.remove();
        if (!listEl.querySelector('.row')) render([]);
      });
      row.appendChild(del);

      row.addEventListener('click', async () => {
        const r = await window.workmonPanel.restore(it.id);
        flash(r && r.ok ? strings.copied : strings.fail);
      });

      listEl.appendChild(row);
    }
  }

  async function reload() {
    const items = await window.workmonPanel.list();
    render(items);
  }

  window.workmonPanel.onUpdate((items) => render(items));
  window.workmonPanel.onI18n((s) => {
    if (s.title) titleEl.textContent = s.title;
    if (s.empty) strings.empty = s.empty;
    if (s.copied) strings.copied = s.copied;
    if (s.fail) strings.fail = s.fail;
  });
  document.getElementById('close').addEventListener('click', () => window.workmonPanel.close());
  window.addEventListener('keydown', (e) => { if (e.key === 'Escape') window.workmonPanel.close(); });

  reload();
})();

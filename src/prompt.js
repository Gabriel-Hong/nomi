// 이름 변경 프롬프트 렌더러.
(() => {
  const input = document.getElementById('name');
  const label = document.getElementById('label');

  window.workmonPrompt.onInit((data) => {
    if (!data) return;
    if (data.title) label.textContent = data.title;
    if (data.ok) document.getElementById('ok').textContent = data.ok;
    if (data.cancel) document.getElementById('cancel').textContent = data.cancel;
    input.value = data.value || '';
    input.focus();
    input.select();
  });

  function submit() { window.workmonPrompt.submit(input.value); }
  function cancel() { window.workmonPrompt.cancel(); }

  document.getElementById('ok').addEventListener('click', submit);
  document.getElementById('cancel').addEventListener('click', cancel);
  window.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') { e.preventDefault(); submit(); }
    else if (e.key === 'Escape') { e.preventDefault(); cancel(); }
  });

  window.workmonPrompt.ready();
})();

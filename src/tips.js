// Fast tooltips for extension pages (native title tooltips take about a second to appear).
(() => {
  const tip = document.querySelector('.tip');
  if (!tip) return;
  let timer = 0;
  let current = null;

  const hide = () => {
    clearTimeout(timer);
    current = null;
    tip.classList.remove('show');
  };

  const show = (el) => {
    if (!el.isConnected || !el.dataset.tip) return;
    tip.textContent = el.dataset.tip;
    tip.classList.add('show');
    const r = el.getBoundingClientRect();
    const w = tip.offsetWidth;
    const h = tip.offsetHeight;
    let y = r.top - h - 6;
    if (y < 4) y = r.bottom + 6;
    const x = Math.min(Math.max(r.left + (r.width - w) / 2, 4), document.documentElement.clientWidth - w - 4);
    tip.style.left = `${Math.round(x)}px`;
    tip.style.top = `${Math.round(y)}px`;
  };

  document.addEventListener('pointerover', (e) => {
    const el = e.target.closest?.('[data-tip]');
    if (!el || el === current) return;
    current = el;
    clearTimeout(timer);
    timer = setTimeout(() => show(el), 120);
  });
  document.addEventListener('pointerout', (e) => {
    const el = e.target.closest?.('[data-tip]');
    if (el && !el.contains(e.relatedTarget)) hide();
  });
  document.addEventListener('pointerdown', hide, true);
})();

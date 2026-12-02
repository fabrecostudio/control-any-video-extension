// Isolated-world content script. Seeks from here use the browser's native setters, so
// page-level overrides of HTMLMediaElement.prototype never see them.
(() => {
  if (globalThis.__cav) return;

  const TIME_LOCK = 'data-cav-time-lock';
  const RATE_LOCK = 'data-cav-rate-lock';
  const RATE_STEPS = [0.25, 0.5, 0.75, 1, 1.25, 1.5, 1.75, 2, 2.5, 3, 4, 8, 16];

  // ---------------------------------------------------------------- discovery

  const ids = new WeakMap();
  const refs = new Map();
  let nextId = 1;
  const idOf = (v) => {
    let id = ids.get(v);
    if (!id) {
      id = nextId++;
      ids.set(v, id);
      refs.set(id, new WeakRef(v));
    }
    return id;
  };
  const byId = (id) => {
    const v = refs.get(id)?.deref();
    return v && v.isConnected ? v : null;
  };

  const shadowOf = (el) => {
    try {
      return chrome.dom?.openOrClosedShadowRoot?.(el) ?? el.shadowRoot;
    } catch {
      return el.shadowRoot;
    }
  };

  function collectVideos() {
    const out = [];
    const walk = (root) => {
      out.push(...root.querySelectorAll('video'));
      const tw = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT);
      for (let n = tw.nextNode(); n; n = tw.nextNode()) {
        const sr = shadowOf(n);
        if (sr && sr !== shadowRoot) walk(sr);
      }
    };
    if (document.documentElement) walk(document);
    return out;
  }

  const lastActive = new WeakMap();
  for (const type of ['play', 'playing', 'seeked', 'ratechange']) {
    window.addEventListener(type, (e) => {
      if (e.target instanceof HTMLVideoElement) lastActive.set(e.target, Date.now());
    }, true);
  }

  const mouse = { x: -1, y: -1 };
  window.addEventListener('pointermove', (e) => { mouse.x = e.clientX; mouse.y = e.clientY; }, { capture: true, passive: true });

  let pinnedRef = null;
  const pinned = () => {
    const v = pinnedRef?.deref();
    if (!v || !v.isConnected) return (pinnedRef = null);
    if (v.paused && visibleArea(v.getBoundingClientRect()) === 0) return (pinnedRef = null);
    return v;
  };

  function visibleArea(r) {
    const w = Math.max(0, Math.min(r.right, innerWidth) - Math.max(r.left, 0));
    const h = Math.max(0, Math.min(r.bottom, innerHeight) - Math.max(r.top, 0));
    return w * h;
  }

  function score(v) {
    const r = v.getBoundingClientRect();
    const area = visibleArea(r);
    const playing = !v.paused && !v.ended;
    let s = Math.min(area / Math.max(1, innerWidth * innerHeight), 1) * 40;
    if (playing) s += 100;
    if (v.readyState >= 1) s += 10;
    if (area > 0 && mouse.x >= r.left && mouse.x <= r.right && mouse.y >= r.top && mouse.y <= r.bottom) s += 60;
    if (document.pictureInPictureElement === v) s += 200;
    const la = lastActive.get(v);
    if (la) s += Math.max(0, 30 - (Date.now() - la) / 1000);
    if (area === 0 && !playing) s -= 100;
    if (v === pinned()) s += 1000;
    return s;
  }

  function bestVideo() {
    let best = null;
    let bestScore = -Infinity;
    for (const v of collectVideos()) {
      const s = score(v);
      if (s > bestScore) { best = v; bestScore = s; }
    }
    return best ? { video: best, score: bestScore } : null;
  }

  // ---------------------------------------------------------------- helpers

  const fmt = (t) => {
    if (!Number.isFinite(t)) return '--:--';
    t = Math.max(0, Math.floor(t));
    const h = Math.floor(t / 3600);
    const m = Math.floor((t % 3600) / 60);
    const s = String(t % 60).padStart(2, '0');
    return h ? `${h}:${String(m).padStart(2, '0')}:${s}` : `${m}:${s}`;
  };

  function range(v) {
    const d = v.duration;
    if (Number.isFinite(d) && d > 0) return [0, d];
    const s = v.seekable;
    if (s && s.length) return [s.start(0), s.end(s.length - 1)];
    return [0, Number.isFinite(v.currentTime) ? Math.max(v.currentTime, 0) : 0];
  }

  // Accepts "83", "1:23", "1:02:03", "1h2m3s", "90s", "50%", and relative "+30" / "-1:00".
  function parseTime(text, v) {
    let s = String(text ?? '').trim().toLowerCase().replace(',', '.');
    if (!s) return null;
    let sign = 0;
    if (s[0] === '+' || s[0] === '-') {
      sign = s[0] === '+' ? 1 : -1;
      s = s.slice(1).trim();
    }
    let secs;
    if (s.endsWith('%')) {
      const p = parseFloat(s);
      const [lo, hi] = range(v);
      if (!Number.isFinite(p)) return null;
      secs = ((hi - lo) * p) / 100;
      return sign ? v.currentTime + sign * secs : lo + secs;
    }
    if (/[hms]/.test(s)) {
      const m = s.match(/^(?:(\d+(?:\.\d+)?)\s*h)?\s*(?:(\d+(?:\.\d+)?)\s*m(?:in)?)?\s*(?:(\d+(?:\.\d+)?)\s*s)?$/);
      if (!m || !(m[1] || m[2] || m[3])) return null;
      secs = (+m[1] || 0) * 3600 + (+m[2] || 0) * 60 + (+m[3] || 0);
    } else {
      const parts = s.split(':');
      if (parts.length > 3 || parts.some((p) => !/^\d+(\.\d+)?$/.test(p))) return null;
      secs = parts.reduce((acc, p) => acc * 60 + parseFloat(p), 0);
    }
    return sign ? v.currentTime + sign * secs : secs;
  }

  // ---------------------------------------------------------------- actions

  const seekTokens = new WeakMap();

  function seekTo(v, t, { quiet = false } = {}) {
    if (!Number.isFinite(t)) return;
    const [lo, hi] = range(v);
    t = Math.min(Math.max(t, lo), hi);
    v.currentTime = t;
    if (!quiet) toast(v, `${fmt(t)} / ${fmt(range(v)[1])}`);
    verifySeek(v, t, 0);
  }

  // Detects pages that revert our seek; if so, locks the element so the page's
  // writes become no-ops (see guard.js) and re-applies the seek.
  function verifySeek(v, target, attempt) {
    const token = {};
    seekTokens.set(v, token);
    const started = performance.now();
    let settledAt = 0;
    let polls = 0;

    const tick = () => {
      if (seekTokens.get(v) !== token || !v.isConnected) return;
      polls++;
      if (v.seeking) {
        if (polls < 40) setTimeout(tick, 150);
        return;
      }
      if (!settledAt) {
        settledAt = performance.now();
        setTimeout(tick, 450);
        return;
      }
      const elapsed = (performance.now() - started) / 1000;
      const drift = v.paused ? 0 : elapsed * v.playbackRate;
      const cur = v.currentTime;
      const ok = cur >= target - 1 && cur <= target + drift + 1.5;
      const nearEnd = Number.isFinite(v.duration) && target > v.duration - 2;
      if (ok || nearEnd || v.ended) return;

      if (!v.hasAttribute(TIME_LOCK)) {
        v.setAttribute(TIME_LOCK, '');
        toast(v, 'Site bloqueou o avanço — forçando');
      }
      if (attempt < 3) {
        v.currentTime = target;
        verifySeek(v, target, attempt + 1);
      } else {
        toast(v, 'Não consegui pular: o site está recarregando o vídeo');
      }
    };
    setTimeout(tick, 150);
  }

  function setRate(v, r) {
    r = Math.min(16, Math.max(0.0625, Math.round(r * 100) / 100));
    v.playbackRate = r;
    toast(v, `Velocidade ${r}x`);
    setTimeout(() => {
      if (Math.abs(v.playbackRate - r) < 0.01) return;
      v.setAttribute(RATE_LOCK, '');
      v.playbackRate = r;
      toast(v, `Velocidade ${r}x (forçada)`);
    }, 400);
  }

  function stepRate(v, dir) {
    const cur = v.playbackRate;
    const next = dir > 0
      ? RATE_STEPS.find((r) => r > cur + 0.001) ?? cur
      : [...RATE_STEPS].reverse().find((r) => r < cur - 0.001) ?? cur;
    setRate(v, next);
  }

  function togglePlay(v) {
    if (v.paused || v.ended) {
      const p = v.play();
      p?.catch?.(() => toast(v, 'O navegador bloqueou o play — clique no vídeo uma vez'));
    } else {
      v.pause();
    }
  }

  function setLock(v, on) {
    for (const a of [TIME_LOCK, RATE_LOCK]) on ? v.setAttribute(a, '') : v.removeAttribute(a);
    toast(v, on ? 'Bloqueio do site ignorado' : 'Controle devolvido ao site');
  }

  async function pip(v) {
    try {
      if (document.pictureInPictureElement === v) return await document.exitPictureInPicture();
      v.removeAttribute('disablepictureinpicture');
      v.disablePictureInPicture = false;
      await v.requestPictureInPicture();
    } catch {
      toast(v, 'Picture-in-picture indisponível aqui');
    }
  }

  function info(v) {
    const [lo, hi] = range(v);
    const r = v.getBoundingClientRect();
    let src = v.currentSrc || v.src || '';
    try {
      src = src.startsWith('blob:') ? 'stream' : new URL(src).hostname;
    } catch { /* keep raw */ }
    return {
      id: idOf(v),
      current: v.currentTime,
      start: lo,
      end: hi,
      live: !Number.isFinite(v.duration),
      paused: v.paused || v.ended,
      rate: v.playbackRate,
      muted: v.muted,
      locked: v.hasAttribute(TIME_LOCK),
      width: Math.round(r.width),
      height: Math.round(r.height),
      src,
      pinned: v === pinned(),
    };
  }

  function exec(cmd = {}) {
    if (cmd.type === 'panel') {
      togglePanel(cmd.show);
      return { ok: true };
    }
    const v = cmd.id ? byId(cmd.id) : current();
    if (!v) {
      if (!cmd.silent) flashMessage('Nenhum vídeo encontrado');
      return { ok: false };
    }
    switch (cmd.type) {
      case 'seekBy': seekTo(v, v.currentTime + cmd.s); break;
      case 'seekTo': seekTo(v, cmd.t); break;
      case 'seekText': {
        const t = parseTime(cmd.text, v);
        if (t == null) toast(v, 'Tempo inválido. Ex: 1:23, 90, 1h2m, 50%, +30');
        else seekTo(v, t);
        break;
      }
      case 'toggle': togglePlay(v); break;
      case 'rate': setRate(v, cmd.r); break;
      case 'rateStep': stepRate(v, cmd.dir); break;
      case 'frame':
        v.pause();
        seekTo(v, v.currentTime + cmd.dir / 30, { quiet: true });
        break;
      case 'lock': setLock(v, cmd.on ?? !v.hasAttribute(TIME_LOCK)); break;
      case 'mute': v.muted = !v.muted; break;
      case 'pip': pip(v); break;
      case 'select':
        pinnedRef = new WeakRef(v);
        panelVideo = new WeakRef(v);
        highlight(v);
        break;
      default: break;
    }
    return { ok: true, info: info(v) };
  }

  function current() {
    return pinned() || panelVideo?.deref() || bestVideo()?.video || null;
  }

  // ---------------------------------------------------------------- UI (shadow DOM in the top layer)

  let host = null;
  let shadowRoot = null;
  let ui = null;
  let panelOpen = false;
  let panelVideo = null;
  let toastTimer = 0;
  let hlTimer = 0;
  let rafId = 0;
  let lastRetarget = 0;
  let scrubbing = false;

  const CSS = `
    :host { all: initial; }
    * { box-sizing: border-box; font-family: system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; }
    .panel {
      position: fixed; display: none; flex-direction: column; gap: 6px;
      padding: 8px 10px; border-radius: 12px; color: #f4f4f5; font-size: 12px; line-height: 1;
      background: rgba(20, 20, 24, 0.9); backdrop-filter: blur(10px);
      box-shadow: 0 8px 30px rgba(0,0,0,.45), 0 0 0 1px rgba(255,255,255,.08) inset;
      pointer-events: auto; user-select: none; transition: opacity .15s;
    }
    .panel.open { display: flex; }
    .panel.dim:not(:hover):not(:focus-within) { opacity: .6; }
    .row { display: flex; align-items: center; gap: 4px; flex-wrap: wrap; }
    .time { font-variant-numeric: tabular-nums; min-width: 92px; text-align: center; opacity: .9; }
    button {
      all: unset; cursor: pointer; padding: 6px 7px; border-radius: 7px; color: inherit; font-size: 12px;
      background: rgba(255,255,255,.08); font-variant-numeric: tabular-nums; text-align: center; min-width: 22px;
    }
    button:hover { background: rgba(255,255,255,.18); }
    button:focus-visible { outline: 2px solid #5b8cff; }
    button.on { background: #5b8cff; color: #fff; }
    .play { min-width: 30px; font-size: 13px; }
    .sep { flex: 1; }
    input.go {
      all: unset; width: 70px; padding: 6px 7px; border-radius: 7px; background: rgba(255,255,255,.1);
      color: #fff; font-size: 12px; font-variant-numeric: tabular-nums;
    }
    input.go::placeholder { color: rgba(255,255,255,.45); }
    input.go:focus { outline: 2px solid #5b8cff; }
    input.scrub { width: 100%; margin: 0; accent-color: #5b8cff; cursor: pointer; height: 14px; }
    .rate { min-width: 40px; text-align: center; font-variant-numeric: tabular-nums; }
    .toast {
      position: fixed; display: none; padding: 8px 12px; border-radius: 8px; font-size: 13px; color: #fff;
      background: rgba(20,20,24,.9); box-shadow: 0 4px 16px rgba(0,0,0,.4); pointer-events: none;
      transform: translateX(-50%); white-space: nowrap; font-variant-numeric: tabular-nums;
    }
    .toast.show { display: block; }
    .hl { position: fixed; display: none; border: 3px solid #5b8cff; border-radius: 6px; pointer-events: none;
      box-shadow: 0 0 0 9999px rgba(0,0,0,.25); }
    .hl.show { display: block; }
  `;

  const PANEL_HTML = `
    <div class="row">
      <input class="scrub" type="range" min="0" max="1000" step="1" value="0" aria-label="Posição">
    </div>
    <div class="row">
      <button data-a="seek" data-s="-30" title="Voltar 30s">-30</button>
      <button data-a="seek" data-s="-10" title="Voltar 10s (Alt+Shift+J)">-10</button>
      <button data-a="seek" data-s="-5" title="Voltar 5s (←)">-5</button>
      <button data-a="frame" data-d="-1" title="Quadro anterior (,)">‹</button>
      <button class="play" data-a="toggle" title="Play/pause (Alt+Shift+K)">▶</button>
      <button data-a="frame" data-d="1" title="Próximo quadro (.)">›</button>
      <button data-a="seek" data-s="5" title="Avançar 5s (→)">+5</button>
      <button data-a="seek" data-s="10" title="Avançar 10s (Alt+Shift+L)">+10</button>
      <button data-a="seek" data-s="30" title="Avançar 30s">+30</button>
      <span class="time">0:00 / 0:00</span>
    </div>
    <div class="row">
      <input class="go" type="text" placeholder="1:23 / 50%" spellcheck="false" autocomplete="off" aria-label="Ir para">
      <button data-a="go" title="Ir para o tempo digitado">Ir</button>
      <span class="sep"></span>
      <button data-a="rate" data-d="-1" title="Mais lento (&lt;)">−</button>
      <span class="rate">1x</span>
      <button data-a="rate" data-d="1" title="Mais rápido (&gt;)">+</button>
      <button data-a="rate1" title="Velocidade normal">1x</button>
      <span class="sep"></span>
      <button data-a="lock" title="Ignorar bloqueios do site para este vídeo">🔓</button>
      <button data-a="pip" title="Picture-in-picture">⧉</button>
      <button data-a="next" title="Trocar de vídeo">⇄</button>
      <button data-a="close" title="Fechar (Esc)">✕</button>
    </div>
  `;

  function ensureUI() {
    if (!host) {
      host = document.createElement('cav-overlay');
      host.setAttribute('style', [
        'all: initial', 'position: fixed', 'inset: 0 auto auto 0', 'width: 0', 'height: 0', 'margin: 0',
        'padding: 0', 'border: 0', 'background: transparent', 'overflow: visible', 'z-index: 2147483647',
        'display: block', 'pointer-events: none',
      ].map((d) => `${d} !important`).join(';'));
      if ('popover' in HTMLElement.prototype) host.popover = 'manual';
      shadowRoot = host.attachShadow({ mode: 'closed' });
      shadowRoot.innerHTML = `<style>${CSS}</style><div class="hl"></div><div class="toast"></div><div class="panel dim">${PANEL_HTML}</div>`;
      ui = {
        panel: shadowRoot.querySelector('.panel'),
        toast: shadowRoot.querySelector('.toast'),
        hl: shadowRoot.querySelector('.hl'),
        scrub: shadowRoot.querySelector('.scrub'),
        time: shadowRoot.querySelector('.time'),
        play: shadowRoot.querySelector('.play'),
        rate: shadowRoot.querySelector('.rate'),
        go: shadowRoot.querySelector('.go'),
        lock: shadowRoot.querySelector('[data-a="lock"]'),
      };
      wirePanel();
    }
    const parent = document.fullscreenElement && !(document.fullscreenElement instanceof HTMLMediaElement)
      && !host.popover ? document.fullscreenElement : document.documentElement;
    if (parent && host.parentNode !== parent) parent.appendChild(host);
    raiseHost();
  }

  // Re-entering the top layer puts us above whatever went fullscreen after us.
  function raiseHost() {
    if (!host?.popover || !host.isConnected) return;
    try {
      if (host.matches(':popover-open')) host.hidePopover();
      host.showPopover();
    } catch { /* not supported */ }
  }

  function maybeHideHost() {
    if (!host || panelOpen || ui.toast.classList.contains('show') || ui.hl.classList.contains('show')) return;
    try { if (host.popover && host.matches(':popover-open')) host.hidePopover(); } catch { /* ignore */ }
  }

  for (const t of ['fullscreenchange', 'webkitfullscreenchange']) {
    document.addEventListener(t, () => { if (host?.isConnected && (panelOpen || ui.toast.classList.contains('show'))) ensureUI(); }, true);
  }

  // Keys typed inside our panel must not reach page shortcuts (YouTube, Instagram, etc.).
  // Registered at document_start, so it runs before page listeners on window.
  for (const t of ['keydown', 'keyup', 'keypress']) {
    window.addEventListener(t, (e) => {
      if (!host || e.target !== host) return;
      e.stopImmediatePropagation();
      if (t === 'keydown') onPanelKey(e);
    }, true);
  }

  function onPanelKey(e) {
    const el = shadowRoot.activeElement;
    const v = panelVideo?.deref();
    if (e.key === 'Escape') { e.preventDefault(); togglePanel(false); return; }
    if (el === ui.go) {
      if (e.key === 'Enter') { e.preventDefault(); submitGo(); }
      return;
    }
    if (!v) return;
    const map = {
      ArrowLeft: () => seekTo(v, v.currentTime - (e.shiftKey ? 1 : 5)),
      ArrowRight: () => seekTo(v, v.currentTime + (e.shiftKey ? 1 : 5)),
      j: () => seekTo(v, v.currentTime - 10),
      l: () => seekTo(v, v.currentTime + 10),
      k: () => togglePlay(v),
      ' ': () => togglePlay(v),
      ',': () => exec({ type: 'frame', dir: -1, id: idOf(v) }),
      '.': () => exec({ type: 'frame', dir: 1, id: idOf(v) }),
      '<': () => stepRate(v, -1),
      '>': () => stepRate(v, 1),
      m: () => { v.muted = !v.muted; },
    };
    const fn = map[e.key];
    if (fn && !e.ctrlKey && !e.metaKey && !e.altKey) { e.preventDefault(); fn(); }
  }

  function submitGo() {
    const v = panelVideo?.deref();
    if (!v) return;
    exec({ type: 'seekText', text: ui.go.value, id: idOf(v) });
  }

  function wirePanel() {
    const stop = (e) => e.stopPropagation();
    for (const t of ['pointerdown', 'pointerup', 'mousedown', 'mouseup', 'click', 'dblclick', 'contextmenu', 'wheel', 'touchstart', 'touchend']) {
      ui.panel.addEventListener(t, stop);
    }
    ui.panel.addEventListener('click', (e) => {
      const b = e.target.closest('button');
      const v = panelVideo?.deref();
      if (!b) return;
      const a = b.dataset.a;
      if (a === 'close') return togglePanel(false);
      if (a === 'next') return cycleVideo();
      if (a === 'go') return submitGo();
      if (!v) return;
      if (a === 'seek') seekTo(v, v.currentTime + Number(b.dataset.s));
      else if (a === 'frame') exec({ type: 'frame', dir: Number(b.dataset.d), id: idOf(v) });
      else if (a === 'toggle') togglePlay(v);
      else if (a === 'rate') stepRate(v, Number(b.dataset.d));
      else if (a === 'rate1') setRate(v, 1);
      else if (a === 'lock') setLock(v, !v.hasAttribute(TIME_LOCK));
      else if (a === 'pip') pip(v);
      render();
    });

    let lastScrubSeek = 0;
    const scrubTime = (v) => {
      const [lo, hi] = range(v);
      return lo + (hi - lo) * (Number(ui.scrub.value) / 1000);
    };
    ui.scrub.addEventListener('pointerdown', () => { scrubbing = true; });
    ui.scrub.addEventListener('input', () => {
      const v = panelVideo?.deref();
      if (!v) return;
      scrubbing = true;
      const t = scrubTime(v);
      ui.time.textContent = `${fmt(t)} / ${fmt(range(v)[1])}`;
      const now = performance.now();
      if (now - lastScrubSeek > 200) {
        lastScrubSeek = now;
        seekTo(v, t, { quiet: true });
      }
    });
    ui.scrub.addEventListener('change', () => {
      const v = panelVideo?.deref();
      scrubbing = false;
      if (v) seekTo(v, scrubTime(v));
    });
    ui.scrub.addEventListener('keydown', (e) => e.preventDefault());
  }

  function cycleVideo() {
    const vids = collectVideos().filter((v) => visibleArea(v.getBoundingClientRect()) > 0 || !v.paused);
    if (!vids.length) return;
    const cur = panelVideo?.deref();
    const next = vids[(vids.indexOf(cur) + 1) % vids.length];
    pinnedRef = new WeakRef(next);
    panelVideo = new WeakRef(next);
    highlight(next);
    toast(next, `Vídeo ${vids.indexOf(next) + 1} de ${vids.length}`);
  }

  function highlight(v) {
    ensureUI();
    const r = v.getBoundingClientRect();
    Object.assign(ui.hl.style, { left: `${r.left}px`, top: `${r.top}px`, width: `${r.width}px`, height: `${r.height}px` });
    ui.hl.classList.add('show');
    clearTimeout(hlTimer);
    hlTimer = setTimeout(() => { ui.hl.classList.remove('show'); maybeHideHost(); }, 900);
  }

  function anchorPoint(v) {
    if (!v) return { x: innerWidth / 2, y: 60 };
    const r = v.getBoundingClientRect();
    if (visibleArea(r) === 0) return { x: innerWidth / 2, y: 60 };
    return {
      x: Math.min(Math.max(r.left + r.width / 2, 120), innerWidth - 120),
      y: Math.min(Math.max(r.top + 16, 8), innerHeight - 50),
    };
  }

  function toast(v, msg) {
    ensureUI();
    const p = anchorPoint(v);
    ui.toast.textContent = msg;
    ui.toast.style.left = `${p.x}px`;
    ui.toast.style.top = `${p.y}px`;
    ui.toast.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { ui.toast.classList.remove('show'); maybeHideHost(); }, 1400);
  }

  function flashMessage(msg) {
    toast(null, msg);
  }

  function togglePanel(show = !panelOpen) {
    if (show) {
      const v = current();
      if (!v) { flashMessage('Nenhum vídeo encontrado'); return; }
      panelVideo = new WeakRef(v);
      panelOpen = true;
      ensureUI();
      ui.panel.classList.add('open');
      highlight(v);
      lastRetarget = performance.now();
      cancelAnimationFrame(rafId);
      rafId = requestAnimationFrame(loop);
    } else {
      panelOpen = false;
      cancelAnimationFrame(rafId);
      if (ui) ui.panel.classList.remove('open');
      maybeHideHost();
    }
  }

  function loop(now) {
    if (!panelOpen) return;
    if (now - lastRetarget > 1000 && !scrubbing && !shadowRoot.activeElement) {
      lastRetarget = now;
      const v = pinned() || bestVideo()?.video;
      if (v) panelVideo = new WeakRef(v);
    }
    if (!host.isConnected) ensureUI();
    render();
    rafId = requestAnimationFrame(loop);
  }

  function render() {
    if (!panelOpen || !ui) return;
    const v = panelVideo?.deref();
    if (!v || !v.isConnected) {
      panelVideo = null;
      const next = bestVideo()?.video;
      if (next) panelVideo = new WeakRef(next);
      else return togglePanel(false);
      return;
    }
    const [lo, hi] = range(v);
    if (!scrubbing) {
      ui.time.textContent = `${fmt(v.currentTime)} / ${fmt(hi)}`;
      ui.scrub.value = String(hi > lo ? Math.round(((v.currentTime - lo) / (hi - lo)) * 1000) : 0);
    }
    ui.play.textContent = v.paused || v.ended ? '▶' : '❚❚';
    ui.rate.textContent = `${Math.round(v.playbackRate * 100) / 100}x`;
    const locked = v.hasAttribute(TIME_LOCK);
    ui.lock.textContent = locked ? '🔒' : '🔓';
    ui.lock.classList.toggle('on', locked);

    const r = v.getBoundingClientRect();
    const pw = Math.min(Math.max(r.width - 16, 360), 620, innerWidth - 16);
    ui.panel.style.width = `${pw}px`;
    const ph = ui.panel.offsetHeight;
    const onScreen = visibleArea(r) > 0;
    const left = onScreen ? r.left + (r.width - pw) / 2 : (innerWidth - pw) / 2;
    const top = onScreen ? Math.min(r.bottom, innerHeight) - ph - 10 : innerHeight - ph - 10;
    ui.panel.style.left = `${Math.min(Math.max(left, 8), innerWidth - pw - 8)}px`;
    ui.panel.style.top = `${Math.max(top, 8)}px`;
  }

  // ---------------------------------------------------------------- API for background/popup

  globalThis.__cav = {
    summary() {
      const b = bestVideo();
      return b ? { count: collectVideos().length, score: b.score, playing: !b.video.paused } : { count: 0, score: -Infinity };
    },
    list() {
      return collectVideos()
        .map((v) => ({ ...info(v), score: score(v) }))
        .sort((a, b) => b.score - a.score);
    },
    exec,
    parseTime: (text, v) => parseTime(text, v ?? { currentTime: 0, duration: 100, seekable: { length: 0 } }),
  };
})();

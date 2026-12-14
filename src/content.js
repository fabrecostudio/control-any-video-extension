// Isolated-world content script. Seeks from here use the browser's native setters, so
// page-level overrides of HTMLMediaElement.prototype never see them.
(() => {
  if (globalThis.__cav) return;

  const TIME_LOCK = 'data-cav-time-lock';
  const RATE_LOCK = 'data-cav-rate-lock';
  const RATE_MENU = [0.25, 0.5, 0.75, 1, 1.25, 1.5, 1.75, 2, 2.5, 3, 3.5, 4];
  const I18N = globalThis.__cavI18n;
  const t = (key, ...args) => (I18N ? I18N.t(key, ...args) : key);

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

  // Walking every element to find shadow roots is the expensive part, so it's cached.
  let shadowRoots = [];
  let shadowScanAt = -Infinity;

  function findShadowRoots() {
    const found = [];
    const walk = (root) => {
      const tw = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT);
      for (let n = tw.nextNode(); n; n = tw.nextNode()) {
        const sr = shadowOf(n);
        if (sr && sr !== shadowRoot) {
          found.push(sr);
          walk(sr);
        }
      }
    };
    if (document.documentElement) walk(document);
    return found;
  }

  function collectVideos(fresh = true) {
    const now = performance.now();
    if (fresh || now - shadowScanAt > 5000) {
      shadowScanAt = now;
      shadowRoots = findShadowRoots();
    }
    const out = [...document.getElementsByTagName('video')];
    for (const sr of shadowRoots) if (sr.host.isConnected) out.push(...sr.querySelectorAll('video'));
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
  window.addEventListener('mouseout', (e) => { if (!e.relatedTarget) mouse.x = mouse.y = -1; }, { capture: true, passive: true });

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

  const { fmt, range, parseTime, goTime, onlyDigits, dockOrientAt, dockPosFromDrop, dockBoxFromPos, isDockPos, hostListed } = globalThis.__cavUtil;

  // ---------------------------------------------------------------- actions

  const seekTokens = new WeakMap();

  // A seek right after the user touched the page (e.g. the site's own progress bar) is the
  // user's choice, not the site undoing ours, so verification stops there.
  let lastUserInput = 0;
  for (const type of ['pointerdown', 'keydown']) {
    window.addEventListener(type, (e) => {
      if (e.isTrusted && e.target !== host) lastUserInput = performance.now();
    }, true);
  }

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
      if (seekTokens.get(v) !== token || !v.isConnected || lastUserInput > started) return;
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
        toast(v, t('forcing'));
      }
      if (attempt < 3) {
        v.currentTime = target;
        verifySeek(v, target, attempt + 1);
      } else {
        toast(v, t('reloadFail'));
      }
    };
    setTimeout(tick, 150);
  }

  function setRate(v, r) {
    r = Math.min(16, Math.max(0.0625, Math.round(r * 100) / 100));
    v.playbackRate = r;
    toast(v, t('speedToast', r));
    setTimeout(() => {
      if (Math.abs(v.playbackRate - r) < 0.01) return;
      v.setAttribute(RATE_LOCK, '');
      v.playbackRate = r;
      toast(v, t('speedForced', r));
    }, 400);
  }

  function stepRate(v, dir) {
    setRate(v, globalThis.__cavUtil.stepRate(v.playbackRate, dir));
  }

  function togglePlay(v) {
    if (v.paused || v.ended) {
      const p = v.play();
      p?.catch?.(() => toast(v, t('playBlocked')));
    } else {
      v.pause();
    }
  }

  function setLock(v, on) {
    for (const a of [TIME_LOCK, RATE_LOCK]) on ? v.setAttribute(a, '') : v.removeAttribute(a);
    toast(v, t(on ? 'lockOn' : 'lockOff'));
  }

  async function pip(v) {
    try {
      if (document.pictureInPictureElement === v) return await document.exitPictureInPicture();
      v.removeAttribute('disablepictureinpicture');
      v.disablePictureInPicture = false;
      await v.requestPictureInPicture();
    } catch {
      toast(v, t('pipFail'));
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
      domId: v.id || null,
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
      togglePanel(cmd.show, cmd.id ? byId(cmd.id) : null);
      return { ok: true };
    }
    const v = cmd.id ? byId(cmd.id) : current();
    if (!v) {
      if (!cmd.silent) flashMessage(t('noVideo'));
      return { ok: false };
    }
    switch (cmd.type) {
      case 'seekBy': seekTo(v, v.currentTime + cmd.s); break;
      case 'seekTo': seekTo(v, cmd.t); break;
      case 'seekText': {
        const time = parseTime(cmd.text, v);
        if (time == null) toast(v, t('badTime'));
        else seekTo(v, time);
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
  let tipTimer = 0;
  let loopId = 0;
  let lastRetarget = 0;
  let scrubbing = false;

  // Fixed sizes so placement can be decided before the dock is rendered.
  const DOCK_V = { w: 46, h: 220 };
  const DOCK_H = { w: 294, h: 38 };
  const SEEKLINE_H = 12;
  const SPECTRUM = '#e5484d, #f5a524, #30a46c, #3e63dd, #8e4ec6';

  const ICON = {
    play: '<svg viewBox="0 0 16 16"><path d="M5 3.2v9.6L12.6 8z" fill="currentColor"/></svg>',
    pause: '<svg viewBox="0 0 16 16"><path d="M4.5 3.5h2.2v9H4.5zM9.3 3.5h2.2v9H9.3z" fill="currentColor"/></svg>',
    prev: '<svg viewBox="0 0 16 16"><path d="M10 4 6 8l4 4" class="s"/></svg>',
    next: '<svg viewBox="0 0 16 16"><path d="m6 4 4 4-4 4" class="s"/></svg>',
    lock: '<svg viewBox="0 0 16 16"><rect x="3.5" y="7" width="9" height="6.5" rx="1" class="s"/><path d="M5.5 7V5a2.5 2.5 0 0 1 5 0v2" class="s"/></svg>',
    unlock: '<svg viewBox="0 0 16 16"><rect x="3.5" y="7" width="9" height="6.5" rx="1" class="s"/><path d="M5.5 7V5a2.5 2.5 0 0 1 4.9-.7" class="s"/></svg>',
    pip: '<svg viewBox="0 0 16 16"><rect x="2" y="3" width="12" height="10" rx="1" class="s"/><rect x="8" y="8" width="4.5" height="3.5" fill="currentColor"/></svg>',
    swap: '<svg viewBox="0 0 16 16"><path d="M3 5.5h9.5M10 3l2.5 2.5L10 8M13 10.5H3.5M6 8l-2.5 2.5L6 13" class="s"/></svg>',
    close: '<svg viewBox="0 0 16 16"><path d="m4 4 8 8M12 4l-8 8" class="s"/></svg>',
    grip: '<svg viewBox="0 0 14 6"><g fill="currentColor"><circle cx="2" cy="1.2" r="1.1"/><circle cx="7" cy="1.2" r="1.1"/><circle cx="12" cy="1.2" r="1.1"/><circle cx="2" cy="4.8" r="1.1"/><circle cx="7" cy="4.8" r="1.1"/><circle cx="12" cy="4.8" r="1.1"/></g></svg>',
    more: '<svg viewBox="0 0 16 16"><circle cx="3.5" cy="8" r="1.2" fill="currentColor"/><circle cx="8" cy="8" r="1.2" fill="currentColor"/><circle cx="12.5" cy="8" r="1.2" fill="currentColor"/></svg>',
    chevron: '<svg viewBox="0 0 16 16" class="chev"><path d="m5 10 3-3 3 3" class="s"/></svg>',
  };

  const CSS = `
    :host { all: initial; }
    * { box-sizing: border-box; font-family: system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; }
    [hidden] { display: none !important; }
    svg { width: 16px; height: 16px; display: block; }
    svg .s { fill: none; stroke: currentColor; stroke-width: 1.5; stroke-linecap: round; stroke-linejoin: round; }
    .surface {
      color: #ededef; background: rgba(17, 17, 19, 0.94);
      border: 1px solid rgba(255, 255, 255, 0.09); border-radius: 8px;
      box-shadow: 0 6px 24px rgba(0, 0, 0, 0.35);
    }
    button {
      all: unset; cursor: pointer; height: 28px; min-width: 28px; padding: 0 7px; border-radius: 5px;
      display: inline-flex; align-items: center; justify-content: center; gap: 2px;
      color: #c9c9ce; font-size: 12px; font-weight: 500; font-variant-numeric: tabular-nums;
    }
    button:hover { background: rgba(255, 255, 255, 0.08); color: #fff; }
    button:focus-visible { outline: 1px solid rgba(255, 255, 255, 0.6); outline-offset: -1px; }
    button.on { color: #fff; background: rgba(255, 255, 255, 0.12); }
    .num { font-variant-numeric: tabular-nums; letter-spacing: 0.01em; }

    .panel {
      position: fixed; display: none; flex-direction: column; gap: 6px; padding: 10px 12px;
      font-size: 12px; line-height: 1; pointer-events: auto; user-select: none; transition: opacity .15s;
    }
    .panel.open { display: flex; }
    .panel.dim:not(:hover):not(:focus-within) { opacity: .85; }
    .row { display: flex; align-items: center; gap: 2px; }
    .transport { justify-content: center; }
    .tools { flex-wrap: wrap; row-gap: 6px; padding-top: 6px; border-top: 1px solid rgba(255, 255, 255, 0.07); }
    .sep { flex: 1; }
    .div { width: 1px; height: 16px; background: rgba(255, 255, 255, 0.1); margin: 0 4px; }
    .seekbar { display: flex; align-items: center; gap: 10px; padding-bottom: 2px; }
    .seekbar .num { color: #a1a1a8; min-width: 38px; }
    .seekbar .num.end { text-align: right; }
    .play { color: #fff; }

    input.scrub {
      -webkit-appearance: none; appearance: none; flex: 1; height: 16px; margin: 0; background: transparent; cursor: pointer;
      --p: 0%;
    }
    input.scrub::-webkit-slider-runnable-track {
      height: 3px; border-radius: 2px;
      background: linear-gradient(90deg, transparent var(--p), rgba(255,255,255,.14) var(--p)), linear-gradient(90deg, ${SPECTRUM});
    }
    input.scrub::-webkit-slider-thumb {
      -webkit-appearance: none; width: 11px; height: 11px; margin-top: -4px; border-radius: 50%; background: #fff; border: 0;
    }
    input.scrub:focus { outline: none; }

    .go { display: flex; align-items: center; gap: 6px; color: #8a8a91; }
    .go .field { display: inline-flex; align-items: center; gap: 3px; }
    .go input {
      all: unset; width: 26px; height: 26px; text-align: center; border-radius: 5px; color: #fff; font-size: 13px;
      font-variant-numeric: tabular-nums; background: rgba(255, 255, 255, 0.05); border: 1px solid rgba(255, 255, 255, 0.1);
    }
    .go input::placeholder { color: #5c5c63; }
    .go input:focus { border-color: rgba(255, 255, 255, 0.5); }
    .go input.bad { border-color: #e5484d; }
    .go .unit { font-size: 11px; }
    .go .goBtn { color: #ededef; border: 1px solid rgba(255, 255, 255, 0.14); height: 26px; padding: 0 10px; margin-left: 2px; }

    .speed { position: relative; }
    .speed .rate { min-width: 52px; color: #ededef; }
    .speed .chev { width: 12px; height: 12px; opacity: .6; }
    .menu {
      position: absolute; right: 0; bottom: calc(100% + 6px); display: grid;
      grid-template-columns: repeat(4, 46px); gap: 2px; padding: 4px;
    }
    .menu button { height: 28px; padding: 0; }

    .toast {
      position: fixed; display: none; padding: 7px 11px; font-size: 12px; pointer-events: none;
      transform: translateX(-50%); white-space: nowrap; font-variant-numeric: tabular-nums;
    }
    .toast.show { display: block; }
    .tip {
      position: fixed; display: none; padding: 5px 8px; border-radius: 5px; font-size: 11px; line-height: 1.2;
      color: #111113; background: #ededef; pointer-events: none; white-space: nowrap;
      box-shadow: 0 4px 14px rgba(0, 0, 0, 0.3);
    }
    .tip.show { display: block; }
    .hl { position: fixed; display: none; border: 1.5px solid rgba(255, 255, 255, 0.85); border-radius: 3px; pointer-events: none; }
    .hl.show { display: block; }

    .dock {
      position: fixed; display: none; gap: 2px; padding: 5px; align-items: center;
      pointer-events: auto; user-select: none; cursor: grab; touch-action: none;
    }
    .dock.show { display: flex; }
    .dock.moving { cursor: grabbing; opacity: .9; box-shadow: 0 10px 32px rgba(0, 0, 0, 0.5); }
    .dock.moving button { pointer-events: none; }
    .dock.v { flex-direction: column; width: ${DOCK_V.w}px; height: ${DOCK_V.h}px; }
    .dock.h { flex-direction: row; width: ${DOCK_H.w}px; height: ${DOCK_H.h}px; }
    .dock button { width: 34px; height: 26px; padding: 0; min-width: 0; font-size: 11px; flex: none; }
    .dock .dt { font-size: 10px; line-height: 14px; color: #a1a1a8; font-variant-numeric: tabular-nums; text-align: center; flex: none; }
    .dock .line { flex: none; border-radius: 1px; background: linear-gradient(90deg, ${SPECTRUM}); opacity: .9; }
    .dock .grip { flex: none; display: flex; align-items: center; justify-content: center; color: #6e6e76; border-radius: 4px; cursor: grab; }
    .dock .grip:hover, .dock.moving .grip { color: #ededef; background: rgba(255, 255, 255, 0.08); }
    .dock .grip svg { width: 14px; height: 6px; }
    .dock.v .grip { width: 34px; height: 12px; }
    .dock.h .grip { width: 12px; height: 26px; }
    .dock.h .grip svg { transform: rotate(90deg); }
    .dock.v .dt { width: 34px; margin-bottom: 2px; }
    .dock.v .line { width: 20px; height: 2px; margin: 0 0 4px; }
    .dock.h .dt { width: 40px; }
    .dock.h .line { width: 2px; height: 18px; margin: 0 4px; background: linear-gradient(180deg, ${SPECTRUM}); }

    .seekline { position: fixed; display: none; height: ${SEEKLINE_H}px; pointer-events: auto; cursor: pointer; touch-action: none; }
    .seekline.show { display: block; }
    .seekline .track {
      position: absolute; left: 0; right: 0; bottom: 4px; height: 3px; border-radius: 2px;
      background: rgba(255, 255, 255, 0.32); box-shadow: 0 0 0 0.5px rgba(0, 0, 0, 0.25);
      transition: height .12s, bottom .12s;
    }
    .seekline .fill { position: absolute; left: 0; top: 0; bottom: 0; border-radius: 2px; background: linear-gradient(90deg, ${SPECTRUM}); }
    .seekline.active .track, .seekline:hover .track, .seekline.drag .track { height: 5px; bottom: 3px; }
    .seekline .knob {
      position: absolute; bottom: 0; width: 11px; height: 11px; margin-left: -5.5px; border-radius: 50%;
      background: #fff; box-shadow: 0 0 0 0.5px rgba(0, 0, 0, 0.3); display: none;
    }
    .seekline:hover .knob, .seekline.drag .knob { display: block; }
    .seekline .ht {
      position: absolute; bottom: 15px; transform: translateX(-50%); padding: 4px 6px; border-radius: 4px;
      font-size: 11px; color: #fff; background: rgba(17, 17, 19, 0.92); font-variant-numeric: tabular-nums;
      white-space: nowrap; display: none; pointer-events: none;
    }
    .seekline:hover .ht, .seekline.drag .ht { display: block; }
  `;

  const DOCK_HTML = `
    <span class="grip" data-i18n-tip="dragTip">${ICON.grip}</span>
    <span class="dt">0:00</span>
    <span class="line"></span>
    <button data-a="seek" data-s="-10" data-i18n-tip="back10">−10</button>
    <button data-a="seek" data-s="-5" data-i18n-tip="back5">−5</button>
    <button class="dp play" data-a="toggle" data-i18n-tip="playPause">${ICON.play}</button>
    <button data-a="seek" data-s="5" data-i18n-tip="fwd5">+5</button>
    <button data-a="seek" data-s="10" data-i18n-tip="fwd10">+10</button>
    <button data-a="more" data-i18n-tip="more">${ICON.more}</button>
  `;

  const SEEKLINE_HTML = '<div class="track"><div class="fill"></div></div><div class="knob"></div><div class="ht">0:00</div>';

  const PANEL_HTML = `
    <div class="seekbar">
      <span class="num cur">0:00</span>
      <input class="scrub" type="range" min="0" max="1000" step="1" value="0" data-i18n-aria="position">
      <span class="num end dur">0:00</span>
    </div>
    <div class="row transport">
      <button data-a="seek" data-s="-30" data-i18n-tip="back30">−30</button>
      <button data-a="seek" data-s="-10" data-i18n-tip="back10">−10</button>
      <button data-a="seek" data-s="-5" data-i18n-tip="back5">−5</button>
      <button data-a="frame" data-d="-1" data-i18n-tip="prevFrame">${ICON.prev}</button>
      <button class="play" data-a="toggle" data-i18n-tip="playPause">${ICON.play}</button>
      <button data-a="frame" data-d="1" data-i18n-tip="nextFrame">${ICON.next}</button>
      <button data-a="seek" data-s="5" data-i18n-tip="fwd5">+5</button>
      <button data-a="seek" data-s="10" data-i18n-tip="fwd10">+10</button>
      <button data-a="seek" data-s="30" data-i18n-tip="fwd30">+30</button>
    </div>
    <div class="row tools">
      <form class="go" autocomplete="off">
        <span data-i18n="goTo">Ir para</span>
        <span class="field fh" hidden><input data-u="h" inputmode="numeric" maxlength="2" placeholder="0" data-i18n-aria="hours"><span class="unit" data-i18n="unitH">h</span></span>
        <span class="field"><input data-u="m" inputmode="numeric" maxlength="2" placeholder="00" data-i18n-aria="minutes"><span class="unit" data-i18n="unitM">min</span></span>
        <span class="field"><input data-u="s" inputmode="numeric" maxlength="2" placeholder="00" data-i18n-aria="seconds"><span class="unit" data-i18n="unitS">seg</span></span>
        <button type="submit" class="goBtn" data-i18n="go" data-i18n-tip="goTip">Ir</button>
      </form>
      <span class="sep"></span>
      <div class="speed">
        <button class="rate" data-a="speedMenu" data-i18n-tip="speedTip"><span class="rv num">1×</span>${ICON.chevron}</button>
        <div class="menu surface" hidden>
          ${RATE_MENU.map((r) => `<button class="num" data-a="setRate" data-r="${r}">${r}×</button>`).join('')}
        </div>
      </div>
      <span class="div"></span>
      <button data-a="lock" data-i18n-tip="lock">${ICON.unlock}</button>
      <button data-a="pip" data-i18n-tip="pip">${ICON.pip}</button>
      <button data-a="next" data-i18n-tip="swap">${ICON.swap}</button>
      <button data-a="close" data-i18n-tip="close">${ICON.close}</button>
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
      shadowRoot.innerHTML = `<style>${CSS}</style><div class="hl"></div><div class="docks"></div>`
        + `<div class="toast surface"></div><div class="panel surface dim">${PANEL_HTML}</div><div class="tip"></div>`;
      const q = (sel) => shadowRoot.querySelector(sel);
      ui = {
        docks: q('.docks'),
        panel: q('.panel'),
        toast: q('.toast'),
        tip: q('.tip'),
        hl: q('.hl'),
        scrub: q('.scrub'),
        cur: q('.cur'),
        dur: q('.dur'),
        play: q('.panel .play'),
        rate: q('.rv'),
        menu: q('.menu'),
        go: q('.go'),
        goH: q('.go [data-u="h"]'),
        goM: q('.go [data-u="m"]'),
        goS: q('.go [data-u="s"]'),
        goHField: q('.go .fh'),
        lock: q('[data-a="lock"]'),
      };
      I18N?.apply(shadowRoot);
      wirePanel();
      wireDocks();
      wireTips();
    }
    const parent = document.fullscreenElement && !(document.fullscreenElement instanceof HTMLMediaElement)
      && !host.popover ? document.fullscreenElement : document.documentElement;
    if (parent && host.parentNode !== parent) parent.appendChild(host);
    raiseHost();
  }

  I18N?.load().then(() => { if (shadowRoot) I18N.apply(shadowRoot); });
  I18N?.onChange(() => { if (shadowRoot) I18N.apply(shadowRoot); });

  // Re-entering the top layer puts us above whatever went fullscreen after us.
  function raiseHost() {
    if (!host?.popover || !host.isConnected) return;
    try {
      if (host.matches(':popover-open')) host.hidePopover();
      host.showPopover();
    } catch { /* not supported */ }
  }

  const hostOpen = () => {
    try { return !!host?.isConnected && (!host.popover || host.matches(':popover-open')); } catch { return false; }
  };
  const anyDockShown = () => [...docks.values()].some((d) => d.shown || d.barShown);

  function maybeHideHost() {
    if (!host || panelOpen || anyDockShown() || ui.toast.classList.contains('show') || ui.hl.classList.contains('show')) return;
    hideTip();
    try { if (host.popover && host.matches(':popover-open')) host.hidePopover(); } catch { /* ignore */ }
  }

  for (const type of ['fullscreenchange', 'webkitfullscreenchange']) {
    document.addEventListener(type, () => {
      if (host?.isConnected && (panelOpen || anyDockShown() || ui.toast.classList.contains('show'))) ensureUI();
      for (const d of docks.values()) d.checkAt = 0;
    }, true);
  }

  // Keys typed inside our UI must not reach page shortcuts (YouTube, Instagram, etc.).
  // Registered at document_start, so it runs before page listeners on window.
  for (const type of ['keydown', 'keyup', 'keypress']) {
    window.addEventListener(type, (e) => {
      if (!host || e.target !== host) return;
      e.stopImmediatePropagation();
      if (type === 'keydown') onPanelKey(e);
    }, true);
  }

  window.addEventListener('pointerdown', (e) => {
    if (ui && e.target !== host && !ui.menu.hidden) ui.menu.hidden = true;
  }, true);

  function onPanelKey(e) {
    const el = shadowRoot.activeElement;
    const v = panelVideo?.deref();
    if (e.key === 'Escape') {
      e.preventDefault();
      if (!ui.menu.hidden) ui.menu.hidden = true;
      else togglePanel(false);
      return;
    }
    if (el?.closest?.('.go')) {
      if (e.key === 'Backspace' && el.value === '' && el.dataset.u) {
        const fields = goFields();
        const prev = fields[fields.indexOf(el) - 1];
        if (prev) { e.preventDefault(); prev.focus(); }
      }
      return;
    }
    if (!v || !panelOpen) return;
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

  // ---------------------------------------------------------------- tooltips (native title tooltips take ~1s)

  let tipFor = null;

  function wireTips() {
    shadowRoot.addEventListener('pointerover', (e) => {
      const el = e.target.closest?.('[data-tip]');
      if (!el || el === tipFor) return;
      tipFor = el;
      clearTimeout(tipTimer);
      tipTimer = setTimeout(() => showTip(el), 120);
    });
    shadowRoot.addEventListener('pointerout', (e) => {
      const el = e.target.closest?.('[data-tip]');
      if (el && !el.contains(e.relatedTarget)) hideTip();
    });
    shadowRoot.addEventListener('pointerdown', hideTip, true);
  }

  function showTip(el) {
    if (!el.isConnected || !el.dataset.tip) return;
    if (el.dataset.a === 'speedMenu' && !ui.menu.hidden) return;
    ui.tip.textContent = el.dataset.tip;
    ui.tip.classList.add('show');
    const w = ui.tip.offsetWidth;
    const h = ui.tip.offsetHeight;
    const r = el.getBoundingClientRect();
    let x;
    let y;
    const dock = el.closest('.dock.v');
    if (dock) {
      const dr = dock.getBoundingClientRect();
      const leftFirst = dock.dataset.side === 'left';
      const leftX = dr.left - w - 8;
      const rightX = dr.right + 8;
      x = leftFirst ? (leftX >= 4 ? leftX : rightX) : (rightX + w <= innerWidth - 4 ? rightX : leftX);
      y = r.top + (r.height - h) / 2;
    } else {
      x = r.left + (r.width - w) / 2;
      y = r.top - h - 6;
      if (y < 4) y = r.bottom + 6;
    }
    ui.tip.style.left = `${Math.round(Math.min(Math.max(x, 4), innerWidth - w - 4))}px`;
    ui.tip.style.top = `${Math.round(Math.min(Math.max(y, 4), innerHeight - h - 4))}px`;
  }

  function hideTip() {
    clearTimeout(tipTimer);
    tipFor = null;
    ui?.tip.classList.remove('show');
  }

  // ---------------------------------------------------------------- panel

  const goFields = () => [ui.goHField.hidden ? null : ui.goH, ui.goM, ui.goS].filter(Boolean);

  function submitGo() {
    const v = panelVideo?.deref();
    if (!v) return;
    const res = goTime({ h: ui.goH.value, m: ui.goM.value, s: ui.goS.value }, !ui.goHField.hidden);
    ui.goM.classList.toggle('bad', res.bad.includes('m'));
    ui.goS.classList.toggle('bad', res.bad.includes('s'));
    if (res.error === 'empty') {
      ui.goM.focus();
      toast(v, t('typeTime'));
    } else if (res.error) {
      toast(v, t('range59'));
    } else {
      seekTo(v, res.time);
    }
  }

  function wirePanel() {
    ui.go.addEventListener('submit', (e) => { e.preventDefault(); submitGo(); });
    ui.go.addEventListener('input', (e) => {
      const f = e.target;
      f.value = onlyDigits(f.value);
      f.classList.remove('bad');
      const fields = goFields();
      const next = fields[fields.indexOf(f) + 1];
      if (f.value.length === 2 && next) { next.focus(); next.select(); }
    });
    ui.go.addEventListener('focusin', (e) => e.target.select?.());

    const stop = (e) => e.stopPropagation();
    for (const type of ['pointerdown', 'pointerup', 'mousedown', 'mouseup', 'click', 'dblclick', 'contextmenu', 'wheel', 'touchstart', 'touchend']) {
      ui.panel.addEventListener(type, stop);
    }
    ui.panel.addEventListener('pointerdown', (e) => {
      if (!e.target.closest('.speed')) ui.menu.hidden = true;
    });
    ui.panel.addEventListener('click', (e) => {
      const b = e.target.closest('button');
      const v = panelVideo?.deref();
      if (!b) return;
      const a = b.dataset.a;
      if (a === 'close') return togglePanel(false);
      if (a === 'next') return cycleVideo();
      if (a === 'speedMenu') {
        ui.menu.hidden = !ui.menu.hidden;
        hideTip();
        return renderPanel();
      }
      if (!v) return;
      if (a === 'seek') seekTo(v, v.currentTime + Number(b.dataset.s));
      else if (a === 'frame') exec({ type: 'frame', dir: Number(b.dataset.d), id: idOf(v) });
      else if (a === 'toggle') togglePlay(v);
      else if (a === 'setRate') { setRate(v, Number(b.dataset.r)); ui.menu.hidden = true; }
      else if (a === 'lock') setLock(v, !v.hasAttribute(TIME_LOCK));
      else if (a === 'pip') pip(v);
      renderPanel();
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
      const time = scrubTime(v);
      ui.cur.textContent = fmt(time);
      ui.scrub.style.setProperty('--p', `${Number(ui.scrub.value) / 10}%`);
      const now = performance.now();
      if (now - lastScrubSeek > 200) {
        lastScrubSeek = now;
        seekTo(v, time, { quiet: true });
      }
    });
    ui.scrub.addEventListener('change', () => {
      const v = panelVideo?.deref();
      scrubbing = false;
      if (v) seekTo(v, scrubTime(v));
    });
    ui.scrub.addEventListener('keydown', (e) => e.preventDefault());
  }

  function setIcon(btn, name) {
    if (btn.dataset.icon === name) return;
    btn.dataset.icon = name;
    btn.innerHTML = ICON[name];
  }

  function cycleVideo() {
    const vids = collectVideos().filter((v) => visibleArea(v.getBoundingClientRect()) > 0 || !v.paused);
    if (!vids.length) return;
    const cur = panelVideo?.deref();
    const next = vids[(vids.indexOf(cur) + 1) % vids.length];
    pinnedRef = new WeakRef(next);
    panelVideo = new WeakRef(next);
    highlight(next);
    toast(next, t('videoNofM', vids.indexOf(next) + 1, vids.length));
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

  function togglePanel(show = !panelOpen, video = null) {
    if (show) {
      const v = video || current();
      if (!v) { flashMessage(t('noVideo')); return; }
      if (video) pinnedRef = new WeakRef(video);
      panelVideo = new WeakRef(v);
      panelOpen = true;
      ensureUI();
      ui.panel.classList.add('open');
      highlight(v);
      lastRetarget = performance.now();
      ensureLoop();
    } else {
      panelOpen = false;
      if (ui) {
        ui.panel.classList.remove('open');
        ui.menu.hidden = true;
      }
      hideTip();
      maybeHideHost();
    }
  }

  function ensureLoop() {
    if (!loopId) loopId = requestAnimationFrame(frame);
  }

  function frame(now) {
    loopId = 0;
    if (panelOpen) panelTick(now);
    if (docks.size) renderDocks(now);
    if (panelOpen || docks.size) ensureLoop();
  }

  function panelTick(now) {
    if (now - lastRetarget > 1000 && !scrubbing && !shadowRoot.activeElement && ui.menu.hidden) {
      lastRetarget = now;
      const v = pinned() || bestVideo()?.video;
      if (v) panelVideo = new WeakRef(v);
    }
    if (!host.isConnected) ensureUI();
    renderPanel();
  }

  function renderPanel() {
    if (!panelOpen || !ui) return;
    const v = panelVideo?.deref();
    if (!v || !v.isConnected) {
      panelVideo = null;
      const next = bestVideo()?.video;
      if (next) panelVideo = new WeakRef(next);
      else togglePanel(false);
      return;
    }
    const [lo, hi] = range(v);
    if (!scrubbing) {
      ui.cur.textContent = fmt(v.currentTime);
      ui.scrub.value = String(hi > lo ? Math.round(((v.currentTime - lo) / (hi - lo)) * 1000) : 0);
    }
    ui.scrub.style.setProperty('--p', `${Number(ui.scrub.value) / 10}%`);
    ui.dur.textContent = Number.isFinite(v.duration) ? fmt(hi) : t('live');
    ui.goHField.hidden = !(hi >= 3600);
    setIcon(ui.play, v.paused || v.ended ? 'play' : 'pause');
    const rate = Math.round(v.playbackRate * 100) / 100;
    ui.rate.textContent = `${rate}×`;
    if (!ui.menu.hidden) {
      for (const b of ui.menu.children) b.classList.toggle('on', Math.abs(Number(b.dataset.r) - rate) < 0.01);
    }
    const locked = v.hasAttribute(TIME_LOCK);
    setIcon(ui.lock, locked ? 'lock' : 'unlock');
    ui.lock.classList.toggle('on', locked);

    const r = v.getBoundingClientRect();
    const pw = Math.min(Math.max(r.width - 16, 440), 620, innerWidth - 16);
    ui.panel.style.width = `${pw}px`;
    const ph = ui.panel.offsetHeight;
    const onScreen = visibleArea(r) > 0;
    const left = onScreen ? r.left + (r.width - pw) / 2 : (innerWidth - pw) / 2;
    const top = onScreen ? Math.min(r.bottom, innerHeight) - ph - 10 : innerHeight - ph - 10;
    ui.panel.style.left = `${Math.min(Math.max(left, 8), innerWidth - pw - 8)}px`;
    ui.panel.style.top = `${Math.max(top, 8)}px`;
  }

  // ---------------------------------------------------------------- dock + seekline: always-on controls per video

  const GAP = 8;
  const docks = new Map();
  let dockOn = true;
  let seekbarOn = true;
  let scanTimer = 0;

  const topHost = (() => {
    try {
      const a = location.ancestorOrigins;
      return a && a.length ? new URL(a[a.length - 1]).hostname : location.hostname;
    } catch {
      return location.hostname;
    }
  })();

  const template = () => globalThis.__cavTemplates?.match(location.hostname, location.pathname)
    ?? { id: 'default', place: ['inside'] };

  const DEFAULTS = { dockEnabled: true, seekbarEnabled: true, dockDisabledHosts: [], dockPositions: {} };
  const DOCK_SIZES = { v: DOCK_V, h: DOCK_H };
  const MAX_SAVED_POSITIONS = 80;
  let dockPositions = {};

  // One saved spot per site and layout (Instagram feed and Reels can differ).
  const posKey = () => `${topHost}|${template().id}`;
  const savedPos = () => {
    const p = dockPositions[posKey()];
    return isDockPos(p) ? p : null;
  };

  function applySettings(s) {
    const siteOff = hostListed(s.dockDisabledHosts, topHost);
    dockOn = s.dockEnabled !== false && !siteOff;
    seekbarOn = s.seekbarEnabled !== false && !siteOff;
    dockPositions = s.dockPositions && typeof s.dockPositions === 'object' ? s.dockPositions : {};
    for (const d of docks.values()) d.checkAt = 0;
    scanDocks();
  }

  function saveDockPos(pos) {
    const key = posKey();
    const next = { ...dockPositions };
    delete next[key];
    next[key] = pos;
    const keys = Object.keys(next);
    for (const k of keys.slice(0, Math.max(0, keys.length - MAX_SAVED_POSITIONS))) delete next[k];
    dockPositions = next;
    try { chrome.storage.sync.set({ dockPositions: next }); } catch { /* storage unavailable */ }
  }
  try {
    chrome.storage.sync.get(DEFAULTS, applySettings);
    chrome.storage.onChanged.addListener((changes, area) => {
      if (area !== 'sync' || !Object.keys(DEFAULTS).some((k) => changes[k])) return;
      chrome.storage.sync.get(DEFAULTS, applySettings);
    });
  } catch { /* storage unavailable (e.g. extension reloaded) */ }

  function scanDocks() {
    const seen = new Set();
    const tpl = template();
    const wanted = (dockOn && tpl.place.length) || (seekbarOn && tpl.seekbar);
    if (wanted && !document.hidden) {
      for (const v of collectVideos(false)) {
        if (!(v.currentSrc || v.src || v.srcObject)) continue;
        const r = v.getBoundingClientRect();
        if (r.width < 180 || r.height < 120 || visibleArea(r) === 0) continue;
        const id = idOf(v);
        seen.add(id);
        if (!docks.has(id)) {
          docks.set(id, {
            id, ref: new WeakRef(v), el: null, bar: null, orient: '', place: null, visible: false,
            checkAt: 0, hoverUntil: 0, shown: false, barShown: false, drag: false, dragP: 0, moving: false, inside: false,
          });
        }
      }
    }
    for (const [id, d] of docks) if (!seen.has(id) && !d.drag && !d.moving) removeDock(d);
    if (docks.size) ensureLoop();
    else if (ui) maybeHideHost();
  }

  setInterval(scanDocks, 1000);
  const scheduleScan = () => { clearTimeout(scanTimer); scanTimer = setTimeout(scanDocks, 120); };
  window.addEventListener('scroll', scheduleScan, { capture: true, passive: true });
  window.addEventListener('resize', scheduleScan, { passive: true });
  window.addEventListener('playing', scheduleScan, true);
  document.addEventListener('visibilitychange', scheduleScan);

  function removeDock(d) {
    d.el?.remove();
    d.bar?.remove();
    docks.delete(d.id);
  }

  const composedParent = (el) => el.parentElement || (el.getRootNode() instanceof ShadowRoot ? el.getRootNode().host : null);

  // The video plus ancestors that are roughly its size (player wrappers, click-catching overlays).
  function mediaChain(v, r) {
    const chain = [v];
    const area = Math.max(1, r.width * r.height);
    for (let el = composedParent(v); el && el !== document.body && el !== document.documentElement; el = composedParent(el)) {
      const er = el.getBoundingClientRect();
      if (er.width * er.height > area * 2.5) break;
      chain.push(el);
    }
    return chain;
  }

  // Click-catching layers placed over the video elsewhere in the DOM have (almost) its exact bounds.
  function isOverlayOf(hit, r) {
    let el = hit;
    for (let i = 0; el && i < 6; i++, el = composedParent(el)) {
      const o = el.getBoundingClientRect();
      const iw = Math.max(0, Math.min(o.right, r.right) - Math.max(o.left, r.left));
      const ih = Math.max(0, Math.min(o.bottom, r.bottom) - Math.max(o.top, r.top));
      const inter = iw * ih;
      const union = o.width * o.height + r.width * r.height - inter;
      if (union > 0 && inter / union >= 0.7) return true;
    }
    return false;
  }

  // False when the video is clipped (carousel), covered by a dialog, or off screen.
  function isVideoVisible(v, r) {
    if (visibleArea(r) === 0) return false;
    const chain = mediaChain(v, r);
    const l = Math.max(r.left, 0);
    const rt = Math.min(r.right, innerWidth);
    const tp = Math.max(r.top, 0);
    const b = Math.min(r.bottom, innerHeight);
    for (const [fx, fy] of [[0.5, 0.5], [0.25, 0.25], [0.75, 0.25], [0.25, 0.75], [0.75, 0.75]]) {
      const hit = document.elementFromPoint(l + (rt - l) * fx, tp + (b - tp) * fy);
      if (!hit) continue;
      if (hit === host || chain.some((a) => a === hit || a.contains(hit)) || isOverlayOf(hit, r)) return true;
    }
    return false;
  }

  const CONTENT_SEL = 'a,button,input,textarea,select,label,video,img,svg,canvas,iframe,picture,[role="button"],[role="link"],[contenteditable]:not([contenteditable="false"])';

  function isContent(el, area) {
    if (el.closest(CONTENT_SEL)) return true;
    for (const n of el.childNodes) if (n.nodeType === Node.TEXT_NODE && n.textContent.trim()) return true;
    const r = el.getBoundingClientRect();
    return r.width * r.height < area * 3;
  }

  // A spot outside the video is only used if it lands on empty background.
  function isFree(box) {
    const area = box.w * box.h;
    for (const [dx, dy] of [[3, 3], [box.w - 3, 3], [3, box.h - 3], [box.w - 3, box.h - 3], [box.w / 2, box.h / 2]]) {
      const hit = document.elementFromPoint(box.x + dx, box.y + dy);
      if (!hit) return false;
      if (hit === host) continue;
      if (isContent(hit, area)) return false;
    }
    return true;
  }

  function dockBox(place, r) {
    if (place === 'custom') {
      const pos = savedPos();
      return pos ? dockBoxFromPos(pos, r, DOCK_SIZES, innerWidth, innerHeight) : null;
    }
    if (place === 'left' || place === 'right') {
      const { w, h } = DOCK_V;
      const x = place === 'left' ? r.left - GAP - w : r.right + GAP;
      if (x < 4 || x + w > innerWidth - 4) return null;
      let y = Math.min(r.bottom - h, innerHeight - 8 - h);
      y = Math.max(y, r.top, 8);
      return { x, y, w, h, orient: 'v' };
    }
    if (place === 'below') {
      const { w, h } = DOCK_H;
      const y = r.bottom + GAP;
      if (y + h > innerHeight - 4 || y < 4) return null;
      const x = Math.min(Math.max(r.left + (r.width - w) / 2, 4), innerWidth - w - 4);
      return { x, y, w, h, orient: 'h' };
    }
    if (place === 'inside') {
      const visTop = Math.max(r.top, 0);
      const visBot = Math.min(r.bottom, innerHeight);
      if (r.width >= 200 && visBot - visTop >= DOCK_V.h + 24) {
        const { w, h } = DOCK_V;
        const y = Math.min(Math.max(r.top + (r.height - h) / 2, visTop + 12), visBot - h - 12);
        return { x: r.left + 10, y, w, h, orient: 'v', inside: true };
      }
      if (r.width >= DOCK_H.w + 20 && visBot - visTop >= DOCK_H.h + 20) {
        return { x: r.left + 10, y: Math.max(r.top, 0) + 10, w: DOCK_H.w, h: DOCK_H.h, orient: 'h', inside: true };
      }
    }
    return null;
  }

  function inFullscreen(v) {
    const fs = document.fullscreenElement;
    if (!fs) return null;
    for (let el = v; el; el = composedParent(el)) if (el === fs) return true;
    return false;
  }

  function choosePlace(d, v, r) {
    const fs = inFullscreen(v);
    let places = dockOn ? template().place : [];
    if (fs !== null) places = fs ? places.filter((p) => p === 'inside') : [];
    d.visible = fs === false ? false : isVideoVisible(v, r);
    d.place = null;
    if (!d.visible || !places.length) return;
    const pos = savedPos();
    if (pos && (fs !== true || dockBoxFromPos(pos, r, DOCK_SIZES, innerWidth, innerHeight).inside)) {
      d.place = 'custom';
      return;
    }
    for (const p of places) {
      const box = dockBox(p, r);
      if (box && (p === 'inside' || isFree(box))) { d.place = p; return; }
    }
  }

  function hideDock(d) {
    if (!d.shown) return;
    d.shown = false;
    d.el?.classList.remove('show');
  }

  function hideBar(d) {
    if (!d.barShown) return;
    d.barShown = false;
    d.bar?.classList.remove('show');
  }

  // On feeds, only the video the user is on gets controls.
  function pickPrimary() {
    if (!template().single || docks.size < 2) return null;
    let best = null;
    let bestScore = -Infinity;
    for (const d of docks.values()) {
      const v = d.ref.deref();
      if (!v || !v.isConnected || !d.visible) continue;
      const r = v.getBoundingClientRect();
      const hover = mouse.x >= r.left && mouse.x <= r.right && mouse.y >= r.top && mouse.y <= r.bottom;
      const s = (visibleArea(r) / Math.max(1, r.width * r.height)) * 100 + (v.paused ? 0 : 30) + (hover ? 60 : 0)
        + (d.drag || d.moving ? 5000 : 0) + (d.primary ? 5 : 0);
      if (s > bestScore) { best = d; bestScore = s; }
    }
    return best;
  }

  function renderDocks(now) {
    for (const d of docks.values()) {
      const v = d.ref.deref();
      if (!v || !v.isConnected) { removeDock(d); continue; }
      if (now >= d.checkAt && !d.drag && !d.moving) {
        if (d.shown) d.el.classList.remove('show');
        if (d.barShown) d.bar.classList.remove('show');
        choosePlace(d, v, v.getBoundingClientRect());
        if (d.shown) d.el.classList.add('show');
        if (d.barShown) d.bar.classList.add('show');
        d.checkAt = now + 400;
      }
    }
    const primary = pickPrimary();
    for (const d of docks.values()) {
      const v = d.ref.deref();
      const r = v.getBoundingClientRect();
      d.primary = !template().single || docks.size < 2 || d === primary;
      const overVideo = mouse.x >= r.left && mouse.x <= r.right && mouse.y >= r.top && mouse.y <= r.bottom;
      renderSeekline(d, v, r, overVideo);
      renderDock(d, v, r, now, overVideo);
    }
    if (!anyDockShown()) maybeHideHost();
  }

  function renderDock(d, v, r, now, overVideo) {
    if (d.moving) return updateDockState(d, v);
    const box = d.place && d.visible && d.primary ? dockBox(d.place, r) : null;
    d.inside = !!box?.inside;
    if (!box || (panelOpen && d.inside && panelVideo?.deref() === v)) return hideDock(d);
    if (d.inside) {
      if (overVideo || d.el?.matches(':hover')) d.hoverUntil = now + 1500;
      if (now > d.hoverUntil) return hideDock(d);
    }
    if (!hostOpen()) ensureUI();
    if (!d.el || d.orient !== box.orient) rebuildDock(d, box.orient);
    d.el.dataset.side = box.x + box.w / 2 < r.left + r.width / 2 ? 'left' : 'right';
    d.el.style.left = `${Math.round(box.x)}px`;
    d.el.style.top = `${Math.round(box.y)}px`;
    updateDockState(d, v);
    if (!d.shown) { d.shown = true; d.el.classList.add('show'); }
  }

  function updateDockState(d, v) {
    const time = fmt(v.currentTime);
    const dt = d.el.querySelector('.dt');
    if (dt.textContent !== time) dt.textContent = time;
    setIcon(d.el.querySelector('.dp'), v.paused || v.ended ? 'play' : 'pause');
  }

  function rebuildDock(d, orient) {
    const keep = d.el;
    d.el = document.createElement('div');
    d.el.className = `dock surface ${orient}${d.shown ? ' show' : ''}`;
    d.el.dataset.id = String(d.id);
    d.el.innerHTML = DOCK_HTML;
    I18N?.apply(d.el);
    d.orient = orient;
    if (keep) keep.replaceWith(d.el);
    else ui.docks.appendChild(d.el);
  }

  // Thin progress bar along the bottom edge, for sites that don't show one (Instagram, Reels...).
  function renderSeekline(d, v, r, overVideo) {
    const dur = v.duration;
    const fs = inFullscreen(v);
    const want = seekbarOn && template().seekbar && d.visible && d.primary && fs !== false
      && Number.isFinite(dur) && dur > 0 && r.width >= 160
      && r.bottom <= innerHeight + 1 && r.bottom - SEEKLINE_H >= 0;
    if (!want && !d.drag) return hideBar(d);
    if (!hostOpen()) ensureUI();
    if (!d.bar) {
      d.bar = document.createElement('div');
      d.bar.className = 'seekline';
      d.bar.dataset.id = String(d.id);
      d.bar.innerHTML = SEEKLINE_HTML;
      ui.docks.appendChild(d.bar);
    }
    const inset = Math.min(12, r.width * 0.04);
    const w = r.width - inset * 2;
    d.bar.style.left = `${Math.round(r.left + inset)}px`;
    d.bar.style.top = `${Math.round(r.bottom - SEEKLINE_H)}px`;
    d.bar.style.width = `${Math.round(w)}px`;
    const p = d.drag ? d.dragP : Math.min(Math.max(v.currentTime / dur, 0), 1);
    const fill = d.bar.firstElementChild.firstElementChild;
    fill.style.width = `${p * 100}%`;
    fill.style.backgroundSize = `${Math.round(w)}px 100%`;
    d.bar.children[1].style.left = `${p * 100}%`;
    d.bar.classList.toggle('active', overVideo);
    if (!d.barShown) { d.barShown = true; d.bar.classList.add('show'); }
  }

  function setHoverTime(bar, p, dur) {
    const ht = bar.lastElementChild;
    ht.textContent = fmt(p * dur);
    const w = bar.offsetWidth;
    const half = ht.offsetWidth / 2;
    ht.style.left = `${Math.min(Math.max(p * w, half), w - half)}px`;
  }

  function wireDocks() {
    const stop = (e) => e.stopPropagation();
    for (const type of ['pointerdown', 'pointerup', 'mousedown', 'mouseup', 'click', 'dblclick', 'contextmenu', 'wheel', 'touchstart', 'touchend']) {
      ui.docks.addEventListener(type, stop);
    }
    ui.docks.addEventListener('click', (e) => {
      const b = e.target.closest('button');
      const el = e.target.closest('.dock');
      const v = el && byId(Number(el.dataset.id));
      if (!b || !v) return;
      lastActive.set(v, Date.now());
      const a = b.dataset.a;
      if (a === 'seek') seekTo(v, v.currentTime + Number(b.dataset.s));
      else if (a === 'toggle') togglePlay(v);
      else if (a === 'more') togglePanel(true, v);
      if (a !== 'more') b.blur();
    });

    wireDockDrag();

    const barTarget = (e) => {
      const bar = e.target.closest?.('.seekline');
      const d = bar && docks.get(Number(bar.dataset.id));
      const v = d?.ref.deref();
      return bar && d && v && Number.isFinite(v.duration) ? { bar, d, v } : null;
    };
    const ratio = (bar, x) => {
      const rr = bar.getBoundingClientRect();
      return Math.min(Math.max((x - rr.left) / rr.width, 0), 1);
    };

    ui.docks.addEventListener('pointermove', (e) => {
      const hit = barTarget(e);
      if (hit && !hit.d.drag) setHoverTime(hit.bar, ratio(hit.bar, e.clientX), hit.v.duration);
    });

    ui.docks.addEventListener('pointerdown', (e) => {
      const hit = barTarget(e);
      if (!hit || e.button !== 0) return;
      const { bar, d, v } = hit;
      e.preventDefault();
      bar.setPointerCapture(e.pointerId);
      d.drag = true;
      bar.classList.add('drag');
      lastActive.set(v, Date.now());
      let lastSeek = 0;
      const update = (ev, final) => {
        d.dragP = ratio(bar, ev.clientX);
        setHoverTime(bar, d.dragP, v.duration);
        const now = performance.now();
        if (final || now - lastSeek > 150) {
          lastSeek = now;
          seekTo(v, d.dragP * v.duration, { quiet: !final });
        }
      };
      const move = (ev) => update(ev, false);
      const up = (ev) => {
        update(ev, true);
        d.drag = false;
        bar.classList.remove('drag');
        bar.removeEventListener('pointermove', move);
        bar.removeEventListener('pointerup', up);
        bar.removeEventListener('pointercancel', up);
      };
      bar.addEventListener('pointermove', move);
      bar.addEventListener('pointerup', up);
      bar.addEventListener('pointercancel', up);
      update(e, false);
    });
  }

  // Drag the dock anywhere around or over its video. A press that moves less than a few
  // pixels stays a normal button click.
  function wireDockDrag() {
    let suppressClick = false;
    ui.docks.addEventListener('click', (e) => {
      if (!suppressClick) return;
      suppressClick = false;
      e.stopImmediatePropagation();
      e.preventDefault();
    }, true);

    ui.docks.addEventListener('pointerdown', (e) => {
      const el = e.target.closest?.('.dock');
      const d = el && docks.get(Number(el.dataset.id));
      const v = d?.ref.deref();
      if (!d || !v || e.button !== 0) return;
      const start = el.getBoundingClientRect();
      // Flipped by hand (double-click): dragging keeps that orientation instead of the automatic one.
      const fixedOrient = !!savedPos()?.f;
      let grabX = e.clientX - start.left;
      let grabY = e.clientY - start.top;
      const sx = e.clientX;
      const sy = e.clientY;
      const pid = e.pointerId;

      const move = (ev) => {
        if (ev.pointerId !== pid) return;
        if (!d.moving) {
          if (Math.hypot(ev.clientX - sx, ev.clientY - sy) < 5) return;
          d.moving = true;
          hideTip();
          d.el.classList.add('moving');
          try { d.el.setPointerCapture(pid); } catch { /* pointer already gone */ }
        }
        ev.preventDefault();
        const o = fixedOrient ? d.orient : dockOrientAt(ev.clientX, ev.clientY, v.getBoundingClientRect(), d.orient);
        if (o !== d.orient) {
          rebuildDock(d, o);
          d.el.classList.add('moving');
          try { d.el.setPointerCapture(pid); } catch { /* pointer already gone */ }
          grabX = DOCK_SIZES[o].w / 2;
          grabY = DOCK_SIZES[o].h / 2;
        }
        const w = DOCK_SIZES[d.orient].w;
        const h = DOCK_SIZES[d.orient].h;
        const x = Math.min(Math.max(ev.clientX - grabX, 0), innerWidth - w);
        const y = Math.min(Math.max(ev.clientY - grabY, 0), innerHeight - h);
        d.el.style.left = `${Math.round(x)}px`;
        d.el.style.top = `${Math.round(y)}px`;
        showVideoOutline(v);
      };
      const end = (ev) => {
        if (ev.pointerId !== pid) return;
        window.removeEventListener('pointermove', move, true);
        window.removeEventListener('pointerup', end, true);
        window.removeEventListener('pointercancel', end, true);
        if (!d.moving) return;
        suppressClick = true;
        setTimeout(() => { suppressClick = false; }, 0);
        const dr = d.el.getBoundingClientRect();
        const pos = dockPosFromDrop(ev.clientX, ev.clientY, dr.left + dr.width / 2, dr.top + dr.height / 2, v.getBoundingClientRect(), d.orient, DOCK_SIZES);
        d.moving = false;
        d.el.classList.remove('moving');
        hideVideoOutline();
        saveDockPos(fixedOrient ? { ...pos, f: 1 } : pos);
        d.place = 'custom';
        d.hoverUntil = performance.now() + 1500;
        for (const o of docks.values()) o.checkAt = 0;
        lastActive.set(v, Date.now());
      };
      window.addEventListener('pointermove', move, true);
      window.addEventListener('pointerup', end, true);
      window.addEventListener('pointercancel', end, true);
    });

    // Double-click the grip (or the time) to flip the dock between vertical and horizontal.
    ui.docks.addEventListener('dblclick', (e) => {
      const el = e.target.closest?.('.dock');
      if (!el || e.target.closest('button')) return;
      const d = docks.get(Number(el.dataset.id));
      const v = d?.ref.deref();
      if (!d || !v) return;
      const dr = el.getBoundingClientRect();
      const cx = dr.left + dr.width / 2;
      const cy = dr.top + dr.height / 2;
      const pos = dockPosFromDrop(cx, cy, cx, cy, v.getBoundingClientRect(), d.orient === 'v' ? 'h' : 'v', DOCK_SIZES);
      saveDockPos({ ...pos, f: 1 });
      d.place = 'custom';
      for (const x of docks.values()) x.checkAt = 0;
    });
  }

  function showVideoOutline(v) {
    const r = v.getBoundingClientRect();
    Object.assign(ui.hl.style, { left: `${r.left}px`, top: `${r.top}px`, width: `${r.width}px`, height: `${r.height}px` });
    clearTimeout(hlTimer);
    ui.hl.classList.add('show');
  }

  function hideVideoOutline() {
    ui.hl.classList.remove('show');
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
    docks() {
      return [...docks.values()].map((d) => {
        const r = d.shown ? d.el.getBoundingClientRect() : null;
        const br = d.barShown ? d.bar.getBoundingClientRect() : null;
        return {
          id: d.id,
          place: d.place,
          inside: d.inside,
          orient: d.orient,
          shown: d.shown,
          box: r && { x: r.x, y: r.y, w: r.width, h: r.height },
          bar: br && { x: br.x, y: br.y, w: br.width, h: br.height },
        };
      });
    },
    ui(sel) {
      const el = shadowRoot?.querySelector(sel);
      if (!el) return null;
      const r = el.getBoundingClientRect();
      return { text: el.textContent.trim(), value: el.value ?? null, cls: el.className, tip: el.dataset.tip ?? null, hidden: el.hidden, x: r.x, y: r.y, w: r.width, h: r.height };
    },
    siteInfo() {
      const tpl = template();
      return {
        template: t(`tpl_${tpl.id}`), dockable: tpl.place.length > 0, seekbar: !!tpl.seekbar, dockOn, host: topHost,
        posKey: posKey(), customPos: !!savedPos(),
      };
    },
    parseTime: (text, v) => parseTime(text, v ?? { currentTime: 0, duration: 100, seekable: { length: 0 } }),
  };
})();

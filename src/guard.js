// Runs in the page's MAIN world before any page script.
// When the extension marks a media element as locked, the page's own writes to
// currentTime / playbackRate are ignored, so anti-skip scripts can't revert our seeks.
// The extension itself seeks from its isolated world, which never goes through these wrappers.
(() => {
  if (window.__cavGuardInstalled) return;
  Object.defineProperty(window, '__cavGuardInstalled', { value: true });

  const P = HTMLMediaElement.prototype;
  const hasAttr = Element.prototype.hasAttribute;
  const TIME_LOCK = 'data-cav-time-lock';
  const RATE_LOCK = 'data-cav-rate-lock';
  const isLocked = (el, attr) => {
    try { return hasAttr.call(el, attr); } catch { return false; }
  };

  const wrapSetter = (prop, attr) => {
    const d = Object.getOwnPropertyDescriptor(P, prop);
    if (!d || !d.set) return;
    const wrapped = {
      get [prop]() { return d.get.call(this); },
      set [prop](v) { if (!isLocked(this, attr)) d.set.call(this, v); },
    };
    const w = Object.getOwnPropertyDescriptor(wrapped, prop);
    Object.defineProperty(P, prop, { get: w.get, set: w.set, enumerable: d.enumerable, configurable: true });
  };

  wrapSetter('currentTime', TIME_LOCK);
  wrapSetter('playbackRate', RATE_LOCK);
  wrapSetter('defaultPlaybackRate', RATE_LOCK);

  if (typeof P.fastSeek === 'function') {
    const fastSeek = P.fastSeek;
    Object.defineProperty(P, 'fastSeek', {
      value: { fastSeek(t) { if (!isLocked(this, TIME_LOCK)) return fastSeek.call(this, t); } }.fastSeek,
      writable: true,
      configurable: true,
    });
  }
})();

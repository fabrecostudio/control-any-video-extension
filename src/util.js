// Pure helpers shared by the content script and the popup (and unit-tested in Node).
(() => {
  if (globalThis.__cavUtil) return;

  const RATE_STEPS = [0.25, 0.5, 0.75, 1, 1.25, 1.5, 1.75, 2, 2.5, 3, 4, 8, 16];

  function fmt(t) {
    if (!Number.isFinite(t)) return '--:--';
    t = Math.max(0, Math.floor(t));
    const h = Math.floor(t / 3600);
    const m = Math.floor((t % 3600) / 60);
    const s = String(t % 60).padStart(2, '0');
    return h ? `${h}:${String(m).padStart(2, '0')}:${s}` : `${m}:${s}`;
  }

  // Seekable window of a media element: [0, duration], or the seekable range for live streams.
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

  function stepRate(current, dir) {
    return dir > 0
      ? RATE_STEPS.find((r) => r > current + 0.001) ?? current
      : [...RATE_STEPS].reverse().find((r) => r < current - 0.001) ?? current;
  }

  // The "Go to" boxes: strings from the h/min/sec inputs → seconds, or what's wrong.
  function goTime({ h = '', m = '', s = '' }, withHours) {
    if ((!withHours || h === '') && m === '' && s === '') return { error: 'empty', bad: [] };
    const hh = withHours ? Number(h) || 0 : 0;
    const mm = Number(m) || 0;
    const ss = Number(s) || 0;
    const bad = [];
    if (withHours && mm > 59) bad.push('m');
    if (ss > 59) bad.push('s');
    if (bad.length) return { error: 'range', bad };
    return { time: hh * 3600 + mm * 60 + ss, bad: [] };
  }

  const onlyDigits = (value, max = 2) => String(value).replace(/\D/g, '').slice(0, max);

  // A dragged dock is saved relative to its video, per axis: `b` (before: left/above) and
  // `a` (after: right/below) keep a pixel gap outside the video; `i` (inside) keeps a 0..1
  // fraction of the free space, so it follows the video when the page resizes.
  // `f: 1` marks an orientation the user picked by hand; dragging then keeps it.
  const clamp = (n, lo, hi) => Math.min(Math.max(n, lo), Math.max(lo, hi));

  const axisMode = (p, lo, hi) => (p < lo ? 'b' : p > hi ? 'a' : 'i');

  function axisValue(m, c, lo, hi, size) {
    if (m === 'b') return Math.round(Math.max(0, lo - (c + size / 2)));
    if (m === 'a') return Math.round(Math.max(0, c - size / 2 - hi));
    const free = hi - lo - size;
    return free > 0 ? Math.round(clamp((c - size / 2 - lo) / free, 0, 1) * 1000) / 1000 : 0.5;
  }

  // Orientation the dock takes when the pointer is at (px, py): outside left/right →
  // vertical, outside above/below → horizontal, over the video → unchanged.
  function dockOrientAt(px, py, r, orient) {
    if (px < r.left || px > r.right) return 'v';
    if (py < r.top || py > r.bottom) return 'h';
    return orient;
  }

  // Pointer (which side of the video) + dock center (exact spot) → saved position.
  function dockPosFromDrop(px, py, cx, cy, r, orient, sizes) {
    const { w, h } = sizes[orient];
    const xm = axisMode(px, r.left, r.right);
    const ym = axisMode(py, r.top, r.bottom);
    return { o: orient, x: [xm, axisValue(xm, cx, r.left, r.right, w)], y: [ym, axisValue(ym, cy, r.top, r.bottom, h)] };
  }

  function axisPlace([m, val], lo, hi, size) {
    if (m === 'b') return lo - val - size;
    if (m === 'a') return hi + val;
    return lo + val * (hi - lo - size);
  }

  // Saved position + current video rect → on-screen box, kept inside the viewport.
  function dockBoxFromPos(pos, r, sizes, vw, vh, margin = 4) {
    const { w, h } = sizes[pos.o];
    const x = clamp(axisPlace(pos.x, r.left, r.right, w), margin, vw - w - margin);
    const y = clamp(axisPlace(pos.y, r.top, r.bottom, h), margin, vh - h - margin);
    return { x, y, w, h, orient: pos.o, inside: pos.x[0] === 'i' && pos.y[0] === 'i' };
  }

  const isDockPos = (p) => !!p && (p.o === 'v' || p.o === 'h')
    && [p.x, p.y].every((a) => Array.isArray(a) && ['b', 'a', 'i'].includes(a[0]) && Number.isFinite(a[1]));

  // Site list entries: "example.com" covers the site and its subdomains.
  function normalizeHost(input) {
    let s = String(input ?? '').trim().toLowerCase();
    if (!s) return null;
    s = s.replace(/^[a-z][a-z0-9+.-]*:\/\//, '').replace(/^\*\./, '').split(/[/?#]/)[0].replace(/^[^@]*@/, '').replace(/:\d+$/, '').replace(/\.$/, '');
    return /^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)*$/.test(s) ? s : null;
  }

  const hostMatches = (entry, host) => !!entry && !!host && (host === entry || host.endsWith(`.${entry}`));
  const hostListed = (list, host) => Array.isArray(list) && list.some((e) => hostMatches(e, host));

  globalThis.__cavUtil = {
    normalizeHost, hostMatches, hostListed,
    RATE_STEPS, fmt, range, parseTime, stepRate, goTime, onlyDigits, dockOrientAt, dockPosFromDrop, dockBoxFromPos, isDockPos,
  };
})();

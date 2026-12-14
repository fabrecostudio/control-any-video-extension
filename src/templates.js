// Per-site layout. `place` is tried in order; the first spot that fits on screen and
// doesn't cover page content wins:
//   left / right : vertical dock outside the video, always visible
//   below        : horizontal dock under the video, always visible
//   inside       : over the video, shown while the mouse is on it
// An empty `place` disables the dock (site already has good native controls).
// `seekbar` adds a thin progress bar on sites whose player doesn't show one.
// `single` shows controls on one video at a time (feeds with several videos on screen).
// Display names live in i18n.js under `tpl_<id>`.
globalThis.__cavTemplates = {
  sites: [
    { id: 'instagram-vertical', host: /(^|\.)instagram\.com$/, path: /^\/(reels?|stories|p|tv)\//, place: ['left', 'inside'], seekbar: true, single: true },
    { id: 'instagram', host: /(^|\.)instagram\.com$/, place: ['right', 'left', 'inside'], seekbar: true, single: true },
    { id: 'tiktok', host: /(^|\.)tiktok\.com$/, place: ['left', 'inside'], single: true },
    { id: 'facebook-vertical', host: /(^|\.)facebook\.com$/, path: /^\/(reels?|stories)\//, place: ['left', 'inside'], single: true },
    { id: 'facebook', host: /(^|\.)facebook\.com$/, place: ['right', 'inside'], single: true },
    { id: 'youtube-shorts', host: /(^|\.)youtube\.com$/, path: /^\/shorts\//, place: ['left', 'inside'], single: true },
    { id: 'youtube-embed', host: /(^|\.)youtube(-nocookie)?\.com$/, path: /^\/embed\//, place: ['inside'] },
    { id: 'youtube', host: /(^|\.)youtube\.com$/, place: [] },
    { id: 'x', host: /(^|\.)(x|twitter)\.com$/, place: ['inside'] },
    { id: 'kwai', host: /(^|\.)kwai\.com$/, place: ['left', 'inside'], seekbar: true, single: true },
  ],
  fallback: { id: 'default', place: ['inside'] },

  match(hostname, pathname) {
    return this.sites.find((t) => t.host.test(hostname) && (!t.path || t.path.test(pathname))) ?? this.fallback;
  },
};

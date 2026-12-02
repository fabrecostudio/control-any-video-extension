// Where the always-visible control dock goes for each site. `place` is tried in order;
// the first spot that fits on screen and doesn't cover page content wins.
//   left / right : vertical dock outside the video, always visible
//   below        : horizontal dock under the video, always visible
//   inside       : over the video, shown while the mouse is on it
// An empty `place` disables the dock (site already has good native controls).
globalThis.__cavTemplates = {
  sites: [
    {
      id: 'instagram-vertical',
      name: 'Instagram (Reels / Stories / post aberto)',
      host: /(^|\.)instagram\.com$/,
      path: /^\/(reels?|stories|p|tv)\//,
      place: ['left', 'inside'],
    },
    { id: 'instagram', name: 'Instagram (feed)', host: /(^|\.)instagram\.com$/, place: ['right', 'left', 'inside'] },
    { id: 'tiktok', name: 'TikTok', host: /(^|\.)tiktok\.com$/, place: ['left', 'inside'] },
    {
      id: 'facebook-vertical',
      name: 'Facebook (Reels / Stories)',
      host: /(^|\.)facebook\.com$/,
      path: /^\/(reels?|stories)\//,
      place: ['left', 'inside'],
    },
    { id: 'facebook', name: 'Facebook (feed)', host: /(^|\.)facebook\.com$/, place: ['right', 'inside'] },
    { id: 'youtube-shorts', name: 'YouTube Shorts', host: /(^|\.)youtube\.com$/, path: /^\/shorts\//, place: ['left', 'inside'] },
    { id: 'youtube-embed', name: 'YouTube (incorporado)', host: /(^|\.)youtube(-nocookie)?\.com$/, path: /^\/embed\//, place: ['inside'] },
    { id: 'youtube', name: 'YouTube', host: /(^|\.)youtube\.com$/, place: [] },
    { id: 'x', name: 'X / Twitter', host: /(^|\.)(x|twitter)\.com$/, place: ['inside'] },
    { id: 'kwai', name: 'Kwai', host: /(^|\.)kwai\.com$/, place: ['left', 'inside'] },
  ],
  fallback: { id: 'default', name: 'Padrão', place: ['inside'] },

  match(hostname, pathname) {
    return this.sites.find((t) => t.host.test(hostname) && (!t.path || t.path.test(pathname))) ?? this.fallback;
  },
};

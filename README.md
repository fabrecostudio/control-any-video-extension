# Control Any Video

[![CI](https://github.com/fabrecostudio/control-any-video-extension/actions/workflows/ci.yml/badge.svg)](https://github.com/fabrecostudio/control-any-video-extension/actions/workflows/ci.yml)
[![CodeQL](https://github.com/fabrecostudio/control-any-video-extension/actions/workflows/codeql.yml/badge.svg)](https://github.com/fabrecostudio/control-any-video-extension/actions/workflows/codeql.yml)
[![OpenSSF Scorecard](https://api.scorecard.dev/projects/github.com/fabrecostudio/control-any-video-extension/badge)](https://scorecard.dev/viewer/?uri=github.com/fabrecostudio/control-any-video-extension)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

**English** · [Português](README.pt-BR.md)

Control Any Video adds a progress bar to Instagram Reels on desktop so you can rewind a few seconds or jump to an exact timestamp. It also adds playback controls to embedded videos and other web video players.

**[Install from the Chrome Web Store](https://chromewebstore.google.com/detail/control-any-video/dhpncdjeccpghcgncloebhiacjcobhkk)**

Works in Chrome, Edge, Brave, Opera and other Chromium browsers (version 114 or later). Made by [Fabreco Studio](https://fabreco.studio/en/products/control-any-video) and open source under the [MIT license](LICENSE).

## Install from source (developer mode)

1. Clone the repository.
2. Open `chrome://extensions` (Edge: `edge://extensions`).
3. Turn on **Developer mode**.
4. Click **Load unpacked** and pick the repository folder.

Tabs that were already open get the extension right away, without reloading.

## Usage

### Control bar beside the video

Every video gets a small bar with the current time, `−10`, `−5`, play/pause, `+5`, `+10` and a "more" button that opens the full panel. Where it goes depends on the site:

| Site | Position |
| --- | --- |
| Instagram (feed) | right of the post, always visible |
| Instagram (Reels, Stories, open post) | left of the video, since Instagram's own buttons are on the right |
| TikTok, Kwai, Facebook Reels, YouTube Shorts | left of the video |
| Facebook (feed) | right of the post |
| YouTube (regular videos) | no bar, the player already has good controls (panel and shortcuts still work) |
| Any other site | inside the video, on its left edge, shown on hover |

Before placing the bar outside the video, the extension checks that the spot is empty. If there is text, a button or an image there (for example in a narrow window), it tries the template's next position and finally falls back to inside the video. The bar hides when the video is covered (comments, dialogs) or scrolled out of view in a carousel.

Templates live in `src/templates.js`. To add a site, add an entry with `host`, an optional `path` and the preferred order in `place` (`left`, `right`, `below`, `inside`).

The bar can be turned off per site from the popup.

#### Moving the bar

Drag the bar by its grip (⠿, or from anywhere on it) to put it where you want: left or right of the video, above, below, in a corner or over the video. A press that moves less than 5 px is still a normal click.

- Outside left/right it turns vertical, above/below it turns horizontal, over the video it keeps its shape. Double-click the grip to flip it by hand; from then on dragging keeps that orientation (until you reset the spot).
- The spot is saved relative to the video (a pixel gap outside it, or a fraction of the video inside it), so it follows the video when the page resizes. It's kept per site and layout (Instagram feed and Reels have their own spots) and synced with the browser.
- Over the video, the bar shows only while the mouse is on the video, like the default inside layout. In fullscreen, a spot outside the video falls back to the template.
- Reset from the popup (this site) or the options page (any site).

### Progress bar

On sites whose player has no progress bar (Instagram, Facebook Reels, Kwai), the extension draws a thin line along the bottom of the video. It grows when you point at the video and shows the time under the cursor; click to jump or drag to scrub. These sites are marked with `seekbar: true` in `src/templates.js`.

### Shortcuts and panel

| Action | How |
| --- | --- |
| Open the panel over the video | `Alt+Shift+V` (Mac: `Option+Shift+V`) |
| Back / forward 10 s | `Alt+Shift+J` / `Alt+Shift+L` |
| Play / pause | `Alt+Shift+K` |
| More controls | click the extension icon |

With the panel open and focused:

- `←` / `→` go back or forward 5 s; with `Shift`, 1 s
- `J` / `L` go back or forward 10 s; `K` or `Space` plays/pauses
- `,` / `.` step one frame back or forward
- `<` / `>` change speed (or click the speed value to pick from the list); `M` toggles mute
- `Esc` closes the panel

To jump to an exact time, use **Go to**: type the minutes and seconds in the `min` and `sec` boxes and press Enter or **Go**. Videos longer than an hour also get an `h` box. After two digits the cursor moves to the next box.

With several videos on a page, use the panel's swap button or the popup's video list. Shortcuts can be changed at `chrome://extensions/shortcuts`, where you can also assign keys to speed up and slow down.

## Languages and settings

The interface is available in English, Portuguese and Spanish. It follows the browser language and falls back to English. The settings page (icon in the popup corner, or "Extension options" in `chrome://extensions`) lets you:

- pick the language manually;
- turn the control bar and the progress bar on or off everywhere;
- reset the bar to its automatic spot on sites where you moved it;
- turn the bar back on for sites where you switched it off from the popup;
- open the browser's shortcuts page.

## How it gets past restrictions

| What the site does | What the extension does |
| --- | --- |
| Hides the controls or covers the video with a layer | Draws its own UI in the browser's *top layer*, above everything, including fullscreen |
| Overrides `currentTime` / `playbackRate` in JavaScript | Seeks from the extension's *isolated world*, which uses the native setters and never goes through the page's overrides |
| Undoes the seek (`seeking`/`timeupdate` listeners) | Notices the time went back, marks the video as locked and seeks again. From then on `guard.js`, which runs before any page script, ignores the page's attempts to change time or speed |
| Forces 1× speed | Same mechanism, applied to `playbackRate` |
| Steals key presses | Keys typed in the panel never reach the page's listeners |
| Puts the video in a closed shadow DOM or a cross-origin iframe | Searches closed shadow roots (`chrome.dom.openOrClosedShadowRoot`) and runs in every frame |
| Blocks picture-in-picture | Removes `disablePictureInPicture` (panel's picture-in-picture button) |

If you seek with the site's own controls right after using the extension, that is treated as your choice, not as the site undoing the seek.

The lock in the panel (or "Stop the site from undoing skips" in the popup) shows whether the video is locked and lets you toggle it. While locked, the site's own controls can't change the time either; unlock to use them again.

### Limitations

- Players that don't use `<video>` (canvas/WebGL) can't be controlled.
- If the server doesn't support range requests and a part hasn't been downloaded yet, there's no way to jump to it.
- DRM players (Netflix and similar) may show an error when the time is changed from outside.
- If the site reloads the video (swapping its `src`) to prevent skipping, the extension tells you but can't stop it.
- Browser pages (`chrome://`, extension stores) don't allow extensions.

## Development

```
src/util.js        # pure helpers (time, speed, validation), unit-tested
src/i18n.js        # English, Portuguese and Spanish strings
src/templates.js   # per-site placement of the control bar and progress bar
src/guard.js       # MAIN world, document_start: blocks page writes to locked videos
src/content.js     # isolated world: finds videos, seek/speed, control bar, panel, toasts
src/background.js  # keyboard shortcuts: picks the frame with the most relevant video
src/popup.*        # toolbar popup
src/options.*      # settings page
src/tips.js        # fast tooltips for extension pages
_locales/          # translated name, description and shortcut labels (manifest)
```

### Tests

```bash
npm install
npx playwright install chromium   # once
npm run test:video                # generates the test videos (needs ffmpeg), once
npm test                          # unit + E2E
```

- `npm run test:unit` runs the unit tests (`node --test`, no browser): time formatting and parsing, min/sec validation, speed steps, site templates, complete translations in all three languages and `manifest.json` integrity.
- `npm run test:e2e` runs the E2E suites in **headless** Chromium with the extension loaded. To run only some: `node tests/e2e/run-all.mjs panel popup`.

| Suite | Covers |
| --- | --- |
| `blocking` | sites that undo seeks, override `currentTime`, force 1×, hide the video in a closed shadow DOM or a cross-origin iframe; a user seek right after one of ours |
| `panel` | every panel button, "Go to" (including hours), speed menu, lock, picture-in-picture, swap, close, keyboard and tooltips |
| `dock` | the control bar in each layout (Instagram feed and Reels, YouTube, generic site), all its buttons, the progress bar (click and drag), covered video and narrow window |
| `popup` | every popup control, picking between videos, per-site switch, links, pages without video and restricted pages, languages |
| `options` | language (and its effect on open pages), global switches, list of disabled sites, shortcuts link |
| `shortcuts` | declared keys and every command run on a page, including inside an iframe |

About shortcuts: headless Chromium doesn't route synthetic key presses through the browser's accelerator handling, so `Alt+Shift+…` can't be "pressed" in a test. The suite checks the registered keys and runs the same handler `chrome.commands` calls.

Screenshots of each step: `SHOTS_DIR=/some/folder npm run test:e2e`. To use an installed Chrome instead of Playwright's Chromium: `CHROME_PATH=/path/to/chrome npm test`.

`npm run zip` builds `dist/control-any-video.zip` for the Chrome Web Store and Edge Add-ons.

### Brand

The logo is a play triangle that works as a prism: the top half is white light and the bottom half fans out into the spectrum. The interface is neutral (graphite and white); the spectrum appears only in the logo, the progress bar and a thin line on the control bar. Regenerate the icons with `npm run icons`.

## Privacy

The extension doesn't collect, send or sell any data. It reads pages only inside your browser, to find videos, and stores only your preferences (language, on/off switches, the sites where you turned the bar off and where you moved it) in browser storage. Full policy: https://fabreco.studio/en/privacy-policy#control-any-video

## Security

- **No network, no remote code.** The extension makes no network requests, loads no remote scripts and never runs strings as code. A unit test (`tests/unit/security.test.mjs`) fails the build if any of that changes, or if the manifest asks for a new permission.
- **Permissions.** `storage` keeps your preferences; `scripting` and access to all sites let the control bar reach videos on any page and tabs that were already open.
- **Automated checks.** Every push runs the unit and E2E tests, [CodeQL](https://codeql.github.com/) code scanning and the [OpenSSF Scorecard](https://scorecard.dev/). Dependabot keeps dependencies and GitHub Actions up to date, and Actions are pinned by commit hash.
- **Verifiable releases.** Each `.zip` on the [Releases](https://github.com/fabrecostudio/control-any-video-extension/releases) page is built by GitHub Actions from the tagged commit and carries a signed [build provenance attestation](https://docs.github.com/actions/security-for-github-actions/using-artifact-attestations). Check it with:

  ```sh
  gh attestation verify control-any-video.zip -R fabrecostudio/control-any-video-extension
  ```

Found a vulnerability? See [SECURITY.md](SECURITY.md); please don't open a public issue.

## Responsible use

The extension controls the video that is already playing in your browser; it doesn't download content or get around DRM. Some services (for example, courses that require watching the whole video) forbid skipping in their terms. Respecting those terms is up to you.

## License and trademark

The code is under the [MIT license](LICENSE). The "Control Any Video" name and the prism logo are Fabreco Studio trademarks and are not covered by the license: if you publish a fork, please use a different name and logo.

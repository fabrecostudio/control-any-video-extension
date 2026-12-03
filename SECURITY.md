# Security policy

## Supported versions

Only the latest release (the one on the Chrome Web Store and Edge Add-ons) gets security fixes.

## Reporting a vulnerability

Please **don't open a public issue**. Report it privately through
[GitHub private vulnerability reporting](https://github.com/fabrecostudio/control-any-video-extension/security/advisories/new).

Include what you found, how to reproduce it and the browser and extension version. You'll get a reply within 7 days. Once a fix is released, the advisory is published and you're credited unless you prefer otherwise.

## Scope

In scope: anything in this repository that could let a web page, another extension or a third party read data, run code, change settings or escalate privileges through the extension.

Out of scope: sites that block or detect the extension, and issues that need an already compromised browser or machine.

## What the extension does and doesn't do

- Makes no network requests and loads no remote code. `tests/unit/security.test.mjs` enforces this on every build.
- Stores only your preferences, in `chrome.storage`.
- Release packages are built by GitHub Actions and carry a signed build provenance attestation:
  `gh attestation verify control-any-video.zip -R fabrecostudio/control-any-video-extension`

# Better Start v2.0.0

**Release date:** 2026-12-30

**Tag:** `v2.0.0`

Better Start is a fast, private, keyboard-first start page for Chrome, Firefox
and the web. Type to open the command palette, launch commands and searches with
short local keys, switch workspaces, customize layouts/themes/backgrounds and
use optional local widgets. It has zero third-party runtime dependencies and
makes no external network requests with fresh default settings.

## Major improvements

- **Command engine 2.0:** immutable built-ins, custom commands, aliases, nested
  commands (`g.i`), path navigation (`g/omerduran/better-start`), search
  templates (`r linux`, `t hello`), positional templates with quoted/Unicode
  arguments, localhost shortcuts (`0 3000`), fuzzy suggestions and previews.
- **Command palette:** `>` actions, `@` open tabs, `#` bookmarks, `!` bangs,
  `=` calculator and offline utilities, `:` workspaces, `?` help and `~`
  themes/layouts, with keyboard-first navigation and accessible combobox ARIA.
- **Workspaces and launch groups:** workspace-scoped appearance, widgets and
  commands with clear inheritance; launch groups open guarded link collections
  with large-group confirmation and partial-failure reporting.
- **Offline utilities:** safe arithmetic, percentages, unit/data/temperature
  conversions, timezones, dates, unix timestamps, color/base conversion, UUID,
  Base64/URL encoding, JSON formatting and aspect ratios — fully local, no `eval`.
- **Appearance and customization:** 10 layouts, 12 meaningful visual styles, 12
  palettes, density, typography, gradients, patterns, and local image/video
  backgrounds stored in IndexedDB.
- **Widgets:** digital/analog clock and world clocks, opt-in weather, calendar,
  countdowns, notes, Pomodoro, todos, stopwatch, timer, year progress, week
  number, reading list and local sunrise/sunset.
- **Localization and accessibility:** complete English, Turkish and German
  interfaces, locale-aware formatting, keyboard navigation, reduced-motion and
  high-contrast support.
- **Standalone build:** same source builds a static web app with local
  localStorage/IndexedDB, optional same-origin read-only deployment config and
  included Docker, Caddy and Nix support.

## Privacy and storage

- Local-first defaults: fresh install makes zero external requests. Notes,
  tasks, reading lists, timers, weather cache and media stay local and are never
  synchronized.
- Optional network features only after explicit opt-in: weather (`wttr.in`) and
  location autocomplete (`geocoding-api.open-meteo.com`).
- Minimal permissions: required `storage` and `search`; optional `tabs` and
  `bookmarks` requested only for explicit open-tab/bookmark search; no host
  permissions.
- Extension general web searches use the browser's configured default provider
  through the Search API; Better Start does not override your search provider.
- Web Locks serialize same-profile configuration/local-data updates; every
  mutation resolves authoritative backend selection from persistent state inside
  the lock. Ordinary edits and imports cannot switch backends or re-enable
  disabled sync/privacy features.
- Multi-key operations use a scoped, crash-recoverable transaction journal.
  Recovery probes sync availability before restoring, preserves unrelated local
  data and newer synchronized generations from other devices, retries after
  temporary sync unavailability and preserves compatibility with earlier v1
  journals.
- Browser sync stores configuration only, as committed Base64 UTF-8 chunk
  generations with SHA-256 digests, previous-generation fallback and quota
  preflight; oversized configurations fail with an actionable capacity error
  instead of truncating data. Cross-device sync is browser-provided and
  eventually consistent, not distributed atomic.

## Supported platforms and install

- **Chrome / Chromium:** MV3; build with `npm ci && npm run build:chrome` and
  load `dist/chrome` unpacked, or use the release ZIP (manifest at ZIP root).
- **Firefox:** MV2 with preserved gecko id `better-startpage@omerduran.dev`;
  load `dist/firefox/manifest.json` as a temporary add-on for development, or
  submit the release ZIP for AMO signing. The release ZIP is unsigned.
- **Standalone web:** try the live demo at
  <https://omerdduran.github.io/better-start/>, or build with
  `npm run build:web` and serve `dist/web` (or use the included
  Docker/Caddy/Nix deployment files). GitHub Pages deployment is provided by
  `.github/workflows/pages.yml`.

## Upgrade and backup

Existing v1 settings migrate automatically and legacy keys remain untouched as
a fallback. Browser sync data is migrated to chunked generations. Export a
backup from **Settings → Data** before downgrading; downgrading chunked sync
storage to a pre-chunking candidate is unsupported. See
[UPGRADE_GUIDE.md](UPGRADE_GUIDE.md) and [../migration.md](../migration.md).

## Compatibility changes

- Weather is off by default for new installs unless explicitly enabled.
- Extension general searches use the browser default provider through the
  `search` permission; legacy provider settings are preserved but not used in
  extension builds. Standalone retains configured/custom engines.
- Imports preserve the current backend and cannot silently enable sync, weather,
  geocoding or optional permission features that were off.

## Known limitations

See [KNOWN_LIMITATIONS.md](KNOWN_LIMITATIONS.md). Notable unautomated native UI
areas include the Chrome optional-permission prompt, Firefox native
data-collection consent prompt, Firefox omnibox UI, live Multi-Account
Containers and Firefox for Android; browser store listings still distribute
v1.x because v2.0.0 has not been submitted to either store.

## Release assets and checksums

The release provides `better-start-chrome-2.0.0.zip`,
`better-start-firefox-2.0.0.zip`, `better-start-web-2.0.0.zip`, `SHA256SUMS` and
`EXTRACTED-CONTENTS.sha256`. Archive checksums are listed in `SHA256SUMS` and
below:

| Asset                            |          Size | SHA-256                                                            |
| -------------------------------- | ------------: | ------------------------------------------------------------------ |
| `better-start-chrome-2.0.0.zip`  | 259,623 bytes | `1fe2c8341c391d1cb5bab930a973702319755dc6ea099f0f836eb8fd235e2de8` |
| `better-start-firefox-2.0.0.zip` | 259,741 bytes | `2d0c17bf60d67e499ffa932a6a720ebd2274d85c782ecaa64a0351bfc3492cd6` |
| `better-start-web-2.0.0.zip`     | 260,450 bytes | `865d0a4add9a6f27a0b64716f44c86e367878fa6de8403e446ecba18bd7c0bac` |

Per-file extracted-content checksums are published as `EXTRACTED-CONTENTS.sha256`.
Download the release assets and verify with `sha256sum -c SHA256SUMS`.

## Browser store publication status

Chrome Web Store and Firefox Add-ons **do not yet distribute v2.0.0**. Existing
store listings currently provide v1.x; v2.0.0 remains available from this
repository's source and GitHub Release packages.

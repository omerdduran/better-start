# Better Start

**A fast, private, keyboard-first start page for your browser.**

[![CI](https://github.com/omerdduran/better-start/actions/workflows/ci.yml/badge.svg)](https://github.com/omerdduran/better-start/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)
[![Version 2.0.0](https://img.shields.io/badge/version-2.0.0-blue.svg)](CHANGELOG.md)

Better Start replaces your browser new tab with a quiet, fast start page: a
single-key command grid and palette, a local command engine, workspaces,
layouts, themes, backgrounds and optional local widgets. It has **zero
third-party runtime dependencies** and makes **zero external network requests
with the default configuration** — no account, telemetry, ads or sponsored
shortcuts.

![Better Start Classic layout](docs/images/hero.png)

## Live demo

Try the standalone build at **<https://omerdduran.github.io/better-start/>**.

The demo is a static, backend-free build served from this repository's GitHub
Pages project path. It uses only local browser storage and makes no external
requests with default settings; open-tab/bookmark search and sync are
extension-only. As with any shared-origin project site, use a dedicated origin
if you need isolation from other applications hosted under the same account
origin.

## Browser extensions and stores

Existing public store listings currently distribute the v1.x release. **Version
2.0.0 has not been submitted to the Chrome Web Store or Firefox Add-ons yet**;
build and load the 2.0.0 source from this repository or use the verified
packages from [GitHub Releases](https://github.com/omerdduran/better-start/releases)
in the meantime.

- [Chrome Web Store listing](https://chromewebstore.google.com/detail/ilnagcflpnafjkihcdeeeendjpoghlab?utm_source=item-share-cb) (v1.x)
- [Firefox Add-ons listing](https://addons.mozilla.org/en-US/firefox/addon/better-start/) (v1.x)

The standalone build can be tried locally with `npm run dev`, built with
`npm run build:web`, or deployed using the included Docker, Caddy, Nix or GitHub
Pages workflow. The GitHub Pages workflow publishes only the clean standalone
web build at the repository's project path.

## Highlights

- **Command engine 2.0** — single keys, aliases, nested commands (`g.i`), path
  navigation (`g/omerdduran/better-start`), search templates (`r linux`,
  `t hello`), positional parameter templates with quoted/Unicode arguments,
  localhost shortcuts (`0 3000`), contextual suggestions and local previews.
- **Command palette modes** — `>` actions, `@` open tabs (optional permission),
  `#` bookmarks (optional permission), `!` bangs, `=` calculator and offline
  utilities, `:` workspaces, `?` help, `~` themes and layouts.
- **Browser-default general search** — in Chrome and Firefox extensions,
  ordinary web searches use the browser's configured default provider through
  the Search API (`search` permission). Standalone builds keep configurable and
  custom search engines. Site-specific commands, bangs and URLs keep their
  explicit destinations.
- **Offline utilities** — safe arithmetic, percentages, unit/data/temperature
  conversions, timezones, dates, unix timestamps, color/base conversion, UUID,
  Base64, URL encoding, JSON formatting and aspect ratios. No `eval`.
- **Workspaces and launch groups** — independent layouts, themes, backgrounds,
  widgets and command scopes with clear inheritance; launch groups open guarded
  tab/window collections with partial-failure reporting.
- **10 layouts, 12 visual styles, 12 palettes** — Classic, Minimal, Command,
  Grid, List, Columns, Terminal, Sidebar, Typography and Blank; density,
  typography, solid/gradient/pattern backgrounds and local image/video
  backgrounds stored in IndexedDB.
- **Widgets** — clock/world clocks, opt-in weather, calendar, countdowns, notes,
  Pomodoro, todos, stopwatch, timer, year progress, week number, reading list
  and local sunrise/sunset.
- **Localization and accessibility** — English, Turkish and German; keyboard-first
  navigation, native dialogs, combobox/listbox ARIA, reduced motion and high
  contrast support.
- **Hardened storage** — authoritative backend selection inside cross-context
  Web Locks, fresh read-modify-write updates, scoped crash-recoverable
  transaction journals, committed chunked sync generations and actionable quota
  errors. See [Storage architecture](docs/storage-architecture.md).

## Command examples

Every preview resolves locally; destinations are contacted only when you press
Enter. Positional template commands are examples of user-configured commands.

| Input                       | Result                                                              |
| --------------------------- | ------------------------------------------------------------------- |
| `g`                         | GitHub                                                              |
| `g.i`                       | GitHub Issues nested command                                        |
| `g/omerdduran/better-start` | Repository URL                                                      |
| `r linux`                   | Reddit search for `linux`                                           |
| `t hello`                   | DeepL translation                                                   |
| `0 3000`                    | `https://localhost:3000`                                            |
| `>settings`                 | Open settings                                                       |
| `=125 * 1.19`               | `148.75` (Enter copies)                                             |
| `:development`              | Switch workspace                                                    |
| `repo owner name`           | Positional template (`https://github.com/{1}/{2}`), once configured |
| `!w berlin`                 | Wikipedia bang search                                               |
| `10 km to miles`            | `6.2137119224 miles`                                                |
| `?`                         | Help and shortcuts                                                  |
| `~nord`                     | Theme preview                                                       |

## Keyboard shortcuts

| Keys               | Action                                |
| ------------------ | ------------------------------------- |
| Type on the page   | Open palette with the first character |
| `↑` / `↓`          | Move through suggestions/results      |
| `Enter`            | Open or execute selected item         |
| `Ctrl/Cmd+Enter`   | Open in a new tab                     |
| `Alt+Enter`        | Open in a background tab (extension)  |
| `Tab`              | Complete a command suggestion         |
| `Ctrl/Cmd+Shift+C` | Copy resolved URL or utility result   |
| `Escape`           | Close palette or dialog               |
| `Mod+Shift+K`      | Open command palette (configurable)   |
| `Mod+Shift+,`      | Open settings (configurable)          |

## Screenshots

| Classic light                          | Classic dark                          |
| -------------------------------------- | ------------------------------------- |
| ![Classic light](docs/images/hero.png) | ![Classic dark](docs/images/dark.png) |

| Palette preview                             | Settings                              |
| ------------------------------------------- | ------------------------------------- |
| ![Palette preview](docs/images/palette.png) | ![Settings](docs/images/settings.png) |

| Minimal layout                                    | Command settings                                       |
| ------------------------------------------------- | ------------------------------------------------------ |
| ![Minimal layout](docs/images/layout-minimal.png) | ![Command settings](docs/images/settings-commands.png) |

| Widgets                             | Glass visual style                          |
| ----------------------------------- | ------------------------------------------- |
| ![Widgets](docs/images/widgets.png) | ![Glass style](docs/images/style-glass.png) |

All screenshots are captured from the built application by the visual test
suite. Additional layout, palette, style, locale, responsive and state captures
are generated locally under `artifacts/screenshots/` when running
`npm run test:visual`.

## Privacy principles

- **Zero requests by default.** Fresh configuration makes no external network
  requests on load or while idle.
- **Local-first data.** Preferences, commands, workspaces and appearance live in
  local storage. Notes, tasks, reading lists, timers, weather cache and media
  stay local and are never synchronized.
- **Opt-in network features only.** Weather (`wttr.in`) and location autocomplete
  (`geocoding-api.open-meteo.com`) are disabled until explicitly enabled. The
  browser's default search engine is used only after you submit a search.
- **Minimal permissions.** Required: `storage` and `search`. Optional: `tabs` and
  `bookmarks`, requested only when you enable those search modes. No host
  permissions.
- **Explicit browser sync.** Sync is off by default; enabling it stores only
  configuration as committed chunked generations in browser sync storage, with
  capacity checks and explicit disable/reset behavior.
- **No telemetry, analytics, ads, affiliate links, accounts or remote code.**

Read [PRIVACY.md](PRIVACY.md), [SECURITY.md](SECURITY.md) and
[docs/permissions.md](docs/permissions.md) for complete details, including
shared-origin limitations for static hosting.

## Browser compatibility

| Platform          | Distribution                        | Notes                                                                          |
| ----------------- | ----------------------------------- | ------------------------------------------------------------------------------ |
| Chrome / Chromium | MV3 unpacked or ZIP                 | Tested with Chromium; recommended Chrome 110+                                  |
| Firefox desktop   | MV2 temporary add-on or AMO package | Gecko id `better-startpage@omerduran.dev` preserved; minimum 115; unsigned ZIP |
| Standalone web    | Static files                        | Modern evergreen browser; local storage/IndexedDB only                         |

See [docs/browser-compatibility.md](docs/browser-compatibility.md) for the
feature matrix, verification status and known platform limitations.

## Installation

### Build from source

```bash
npm ci
npm run build        # Chrome, Firefox and standalone web targets
npm run package      # verified archives + checksums
```

- **Chrome:** open `chrome://extensions`, enable Developer mode, choose **Load
  unpacked**, and select `dist/chrome`.
- **Firefox:** open `about:debugging#/runtime/this-firefox`, choose **Load
  Temporary Add-on**, and select `dist/firefox/manifest.json`. Temporary add-ons
  are unsigned and removed when Firefox closes; store installation requires
  Mozilla signing.
- **Standalone:** serve `dist/web` with any static server, for example
  `node scripts/serve.mjs dist/web`.

Packages are created as `better-start-chrome-2.0.0.zip`,
`better-start-firefox-2.0.0.zip` and `better-start-web-2.0.0.zip`, with
`SHA256SUMS` and an extracted-content manifest. See
[docs/installation.md](docs/installation.md).

## Self-hosting the standalone build

The standalone build is a static site with relative asset paths and no backend.
It supports subdirectory hosting and optional same-origin read-only deployment
configuration via a meta tag or query parameter.

Included options:

- `Dockerfile` and `docker-compose.yml` (`node:24.22.3-alpine` build stage +
  minimal nginx runtime)
- `Caddyfile`
- `flake.nix` / `flake.lock` (Node development shell and static package)
- `.github/workflows/pages.yml` (deploys `dist/web` to GitHub Pages)

Shared-origin note: browsers share local storage and IndexedDB across all
project sites under the same origin (for example multiple GitHub Pages project
sites under one account). Better Start namespaces its standalone keys under
`betterStart:`, but use a dedicated origin if you need strict isolation from
other applications.

## Development

Requirements: Node.js 20+ and npm (canonical build pinned in `.nvmrc`, Node
24.22.3).

```bash
npm ci
npm run dev                    # serve src at http://127.0.0.1:4173
npm run build                  # all three targets + deterministic ZIPs + SHA256SUMS
npm run package                # build + verify extraction, checksums and manifests
npm run verify                 # lint, format, typecheck, unit + integration
npm run test:e2e               # Playwright standalone + real Chrome extension
npm run test:a11y              # axe-core WCAG checks + keyboard checks
npm run test:visual            # 116 deterministic visual scenarios
npm run test:firefox           # Firefox runtime via geckodriver (when available)
npm run test:reproducibility   # repeated/independent build equivalence
npm run benchmark              # startup, input, extension and lifecycle metrics
```

Playwright Chromium is required for browser tests
(`npx playwright install chromium`). Firefox validation uses `web-ext lint`, a
temporary-add-on startup smoke and the geckodriver/WebDriver runtime suite.
See [Development documentation](docs/development/) and
[CONTRIBUTING.md](CONTRIBUTING.md).

## Documentation

- [Architecture](ARCHITECTURE.md)
- [Storage architecture](docs/storage-architecture.md)
- [Configuration & JSON schema](docs/configuration.md) ([schema](docs/configuration.schema.json))
- [Installation & deployment](docs/installation.md)
- [Browser compatibility](docs/browser-compatibility.md)
- [Permissions](docs/permissions.md)
- [Migration guide](docs/migration.md)
- [Upgrade guide](docs/release/UPGRADE_GUIDE.md)
- [Release notes](docs/release/RELEASE_NOTES.md)
- [Known limitations](docs/release/KNOWN_LIMITATIONS.md)
- [Development: build](docs/development/build.md), [testing](docs/development/testing.md), [migrations](docs/development/migrations.md), [release process](docs/development/release.md)
- [Roadmap](ROADMAP.md)

## Contributing

Contributions are welcome. Read [CONTRIBUTING.md](CONTRIBUTING.md), keep the
project dependency-free at runtime, add tests for behavior changes and run
`npm run verify` before opening a pull request. Report security issues through
[SECURITY.md](SECURITY.md). Participation is governed by the
[Code of Conduct](CODE_OF_CONDUCT.md).

## License

MIT License — see [LICENSE](LICENSE). Original copyright and attribution are
preserved; no CLA is required.

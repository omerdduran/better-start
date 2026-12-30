# AGENTS.md — Guide for AI Coding Agents

This repository is **Better Start v2.0.0**, a fast, private, keyboard-first
browser start page. It builds Chrome MV3 and Firefox MV2 extensions plus a
standalone static site from one shared source tree.

## Core principles

- Privacy first and local-first: fresh default configuration makes **zero
  external network requests**.
- Zero third-party runtime dependencies; no frameworks, no remote code, no
  remote fonts, no telemetry, no analytics, no ads, no accounts.
- Keyboard-first, accessible (WCAG 2.2 AA target), fast startup, maintainable
  small modules.
- Declarative user configuration only; never execute user-supplied code.
- Preserve backward compatibility and existing user data; never delete legacy
  data during migration.
- Keep the MIT License and attribution; do not add a CLA.

## Excluded scope (do not implement)

Command/theme marketplaces, command packs, plugin SDKs, third-party scripts,
hosted sync/accounts, social features, AI features, news/RSS/dashboards,
browsing history/usage analytics, learning mode, temporary/scheduled workspaces,
random commands, automatic config snapshots, command history tracking, network
inspectors and duplicate-tab detection.

## Repository map

```
src/
  app.js                app bootstrap, theme/chrome updates, global shortcuts
  newtab.js             extension new-tab focus hand-off / iframe fallback
  background.js         omnibox `bs` handlers (MV3 module service worker)
  background-loader.js  Firefox MV2 event-page loader (sync listener registration)
  theme-boot.js         pre-CSS snapshot applier (no flash)
  app/store.js          observable state wrapper around StorageService
  core/                 pure domain modules (no DOM/browser APIs)
    defaults.js, validation.js, migrations.js, config-io.js, appearance.js,
    workspaces.js, shortcuts.js, date-utils.js, fuzzy.js
    commands/registry.js, commands/parser.js
    utilities/calculator.js, units.js, datetime.js, converters.js, index.js
  platform/             browser.js, storage.js, search.js, tabs.js, assets.js, download.js
  services/             weather.js, geocoding.js (optional opt-in clients)
  components/           palette.js, command-grid.js, background.js, widget-area.js,
                        dom.js, widgets/*.js, settings/panel.js, settings/controls.js,
                        settings/sections/*.js
  themes/apply.js       theme token calculation + snapshot
  styles/               main.css design tokens/layouts/styles; settings-css.js
  locales/              en.js, tr.js, de.js, index.js
  assets/icons/         PNG icons generated from icon.svg
manifests/              chrome.json (MV3), firefox.json (MV2)
scripts/                build.mjs, package.mjs, zip.mjs, benchmark.mjs, serve.mjs,
                        validate-manifests.mjs, generate-icons.mjs
tests/                  unit/, integration/ (incl. p0-storage recovery/backend matrix), e2e/, visual/, fixtures/
docs/                   configuration, storage architecture, development, release, installation, etc.
```

## Commands

```bash
npm ci
npm run dev
npm run build           # build all three targets + zips + SHA256SUMS
npm run build:chrome
npm run build:firefox
npm run build:web
npm run package         # build + verify extraction + artifacts/release
npm run lint
npm run format:check
npm run typecheck
npm test                # unit
npm run test:integration
npm run test:e2e        # standalone + Chrome extension (incl. multi-page storage tests)
npm run test:a11y
npm run test:visual
npm run test:firefox    # geckodriver/WebDriver runtime checks when available
npm run test:reproducibility
npm run benchmark
npm run validate:manifests
npm run verify          # lint + format + typecheck + unit + integration
```

`./build.sh` is a compatibility wrapper for the Node build script. External
`zip` is not required (deterministic Node ZIP writer in `scripts/zip.mjs`).

## Architecture rules

- **Storage**: use `StorageService` (`src/platform/storage.js`). Never mutate
  native `browser`/`chrome` objects. Config is one validated v2 document in an
  explicit authoritative backend (`local` or `sync`) selected from persisted
  metadata inside the cross-context lock; local personal data stays in `local`.
  Validate before any write. Ordinary mutations and imports preserve the
  backend and privacy decisions; only explicit `setBackend`/`setSyncEnabled`
  switches storage. Keep Web Locks serialization, scoped recoverable journal,
  committed chunked sync generations and legacy-key compatibility. See
  `docs/storage-architecture.md`.
- **Commands**: built-ins in `core/defaults.js` are frozen. All UI/background
  paths use `createRegistry()` and `resolveQuery()` so deletions, overrides,
  aliases, nested keys, parameters, paths and workspaces behave consistently.
- **DOM safety**: build DOM with `h()`/`textContent`/DOM APIs. Never interpolate
  user/API data into HTML strings. `src/components/dom.js` icons use DOM SVG
  creation (no innerHTML).
- **Validation**: extend `src/core/validation.js` and
  `docs/configuration.schema.json` together. Errors carry i18n codes under
  `validation.*` in all three locales.
- **Components**: custom elements with Shadow DOM; components subscribe through
  the store and clean up listeners/timers in `disconnectedCallback`. Avoid
  direct component references; state changes go through the store.
- **Widgets**: extend `WidgetBase` (`components/widgets/common.js`). Use managed
  timeouts, timestamp-based state, visibility pausing, and add the module to the
  lazy importer map in `widget-area.js`.
- **Settings**: add sections in `components/settings/sections/` and register in
  `panel.js`; use helpers in `controls.js`/`helpers.js`; support readonly mode.
- **i18n**: no hardcoded UI strings. Add keys to `en.js`, `tr.js`, `de.js` with
  identical key sets. Tests check parity and literal `t('...')` coverage.
- **Network**: only weather/geocoding services are allowed, opt-in with
  disclosure, timeout/abort/validation/caching. Do not add load-time requests.
- **Themes**: palettes are token tables; styles/layouts are data attributes +
  CSS; never load remote fonts/CSS or allow untrusted CSS.
- **Extension integration**: permissions stay minimal (`storage` + `search`
  required; `tabs`/`bookmarks` optional only; no host permissions). General
  extension search uses the browser Search API and default provider. Omnibox
  `bs` reuses parser. Focus hand-off
  must not remove unrelated tabs and must fall back to iframe. Firefox gecko id
  `better-startpage@omerduran.dev` must be preserved.
- **Packaging**: production packages contain only `src` production files +
  license + manifest; no tests/docs/scripts/dev metadata. `npm run package`
  must verify checksums and extraction.

## Testing expectations

- Pure logic requires unit tests without DOM/browser.
- Storage/migration/weather/platform behavior requires integration tests with
  fakes/mocks (never hit real external services in tests).
- UI flows require Playwright E2E; extension behavior should be tested in a real
  loaded Chrome extension when possible. Firefox validation uses `web-ext lint`,
  a temporary-add-on startup smoke and the geckodriver/WebDriver runtime suite;
  do not claim native-UI flows (permission/consent prompts, omnibox UI, live
  containers, Android) that were not actually driven.
- Accessibility: axe-core audits + keyboard checks; fix serious/critical issues.
- Visual: update snapshots only for intentional changes
  (`UPDATE_SNAPSHOTS=1 npm run test:visual`) and inspect screenshots.
- Do not weaken/skip tests to pass. Report blockers honestly in the pull request
  or final report; do not commit internal ledgers or acceptance evidence.

## Common pitfalls

- Firefox MV2 background cannot reliably use a module entry; keep
  `background-loader.js` registering omnibox listeners synchronously.
- `<dialog>` Escape/backdrop and focus restoration must work in Shadow DOM.
- Toggle switches need an input overlay so clicks/focus work reliably.
- Fixed `.search-trigger` inside a transformed ancestor breaks viewport
  positioning; use relative offsets instead.
- `window.open('', '_blank')` then set location for standalone popups to avoid
  noopener returning null (which looks like popup blocker failure).
- Extension storage callbacks vs Firefox Promise APIs: adapter handles both;
  don't change to per-call fallback.
- Outer HTML `:host([data-layout=...])` attributes must be set on component
  hosts by JS.

## Versioning

Current version **2.0.0** in `package.json`, `manifests/chrome.json`,
`manifests/firefox.json`, `CHANGELOG.md`, `README.md` and release docs.

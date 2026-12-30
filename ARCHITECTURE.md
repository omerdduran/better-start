# Architecture

Better Start v2.0.0 is a zero-runtime-dependency browser start page built from
native ES modules, Web Components and browser APIs. The same source tree builds
three distributions:

- Chrome MV3 extension (`manifests/chrome.json`)
- Firefox MV2 extension (`manifests/firefox.json`, preserving the existing
  `better-startpage@omerduran.dev` identity)
- Standalone static web app (no extension APIs)

## System overview

```
src/
  app.js                  boot: storage init, managed standalone config, UI composition, global shortcuts
  newtab.js               extension new tab focus hand-off / iframe fallback
  background.js           MV3 module service worker: omnibox `bs` handlers + reusable parser
  background-loader.js    Firefox MV2 event-page loader; registers omnibox listeners synchronously
  theme-boot.js           classic pre-CSS script applying the cached appearance snapshot (no flash)
  app/store.js            observable app state around StorageService
  core/                   pure, DOM-free domain logic
    defaults.js           v2 defaults, built-in commands, search engines, bangs
    validation.js         strict config/local-data validation + constraints
    migrations.js         v1 flat/export -> v2 migration
    config-io.js          stable export/import validation + theme JSON
    commands/registry.js  immutable built-in + effective workspace registry
    commands/parser.js    query parsing/resolution precedence, templates, parameters, modes
    fuzzy.js              deterministic local ranking
    appearance.js         palettes, visual style list, layout list, pattern generation
    workspaces.js         workspace CRUD + inheritance resolution
    search/               (engine helpers are in parser/defaults)
    shortcuts.js          shortcut parsing/matching
    date-utils.js         ISO weeks, durations, sunrise/sunset
    utilities/            safe calculator, conversions, dates/timezones, text/color/base
  platform/
    browser.js            Chrome/Firefox/web adapter; never mutates native APIs
    storage.js            StorageService: Web Locks serialization, explicit backend, validation, transactions, sync chunking, migration, recovery
    search.js             platform-specific general search execution (browser Search API vs standalone configured engines)
    tabs.js               URL opening, optional permission helpers, open-tab/bookmark search, launch groups
    assets.js             IndexedDB background media store + validation/cleanup
    download.js           JSON download / file picker
  services/
    weather.js            timeout/abort/cache/dedupe/validation weather client
    geocoding.js          optional autocomplete client
  components/
    palette.js            command palette + modes + preview + accessibility
    command-grid.js       shared command rendering across layouts
    background.js         background media/pattern/effect layer, object URL lifecycle
    widget-area.js        lazy widget host (loads disabled widget modules on demand)
    widgets/              clock, weather, calendar, countdown, notes, pomodoro, todo, timers, misc
    settings/panel.js     settings dialog shell, confirm dialog, section lifecycle
    settings/sections/    one module per settings section
    settings/controls.js  safe form control builders
    dom.js                safe DOM/icon helpers
  themes/apply.js         theme token computation + snapshot for no-flash boot
  styles/                 main design tokens/layouts/styles + settings CSS module
  locales/                en/tr/de translations + i18n runtime
```

## Data flow and storage

`StorageService` owns persistence:

- Configuration is a single versioned document (`schemaVersion: 2`) stored under
  `v2.config` in **one explicit authoritative backend**: `local` by default, or
  `sync` when the user enables browser synchronization.
- Local personal data (`v2.local`) always goes to local storage: notes, tasks,
  countdowns, reading list, Pomodoro/stopwatch/timer state and weather cache.
- Metadata (`v2.meta`, local) records the active backend and migration marker.
- Legacy v1 flat keys in `local`/`sync` are read once for migration and left
  untouched as a fallback. A v1 dataset that existed in sync keeps using sync
  after migration; otherwise local storage is used.
- Every write is validated first. Writes are serialized across contexts with
  `navigator.locks` (Web Locks API) plus a per-instance queue, with a shared
  in-process mutex fallback for tests/older non-browser contexts. Mutating APIs
  read the latest authoritative storage state before applying changes, so
  concurrent independent edits from separate tabs are preserved.
- Multi-key operations (backend switch, reset, import) write a local `v2.tx`
  rollback journal containing the exact prior `v2.*` snapshot and commit/remove it
  after success. Failures restore the exact snapshot; interrupted journals are
  recovered on next startup; rollback failures are reported explicitly and left
  for restart recovery.
- Browser sync storage uses versioned committed generations: Base64 UTF-8 JSON
  chunks (`v2.sync.chunk.<generation>.<index>`, <= 7000 chars each), a manifest
  (`v2.sync.manifest`) written last with byte length + SHA-256 digest and a
  retained previous generation reference, and preflight per-item/total/item-count
  checks against Chrome sync limits (8192 B/item, 102400 B total, 512 items).
  Incomplete latest generations fall back to the previous complete generation;
  legacy single-document `v2.config` in sync migrates automatically.
- Cross-tab updates arrive via storage `onChanged`, are serialized through the
  same lock and reconciled from authoritative storage (never from stale event
  snapshots), and are validated before updating state.
- Corrupted config/local documents are copied to `v2.corrupt.*` for recovery and
  the app starts with validated defaults without deleting the damaged original.
- Import validates the complete document before replacing anything, preserves
  the current backend, and refuses to enable sync/weather/geocoding/optional
  permission features that were previously off; those require separate informed
  user actions.

`createStore` wraps the service, exposes immutable snapshots, workspace-aware
effective config, and notifies UI subscribers. UI components subscribe at the
appropriate level; app chrome/theme only re-applies when the config JSON changes
so local-data typing does not trigger global re-renders.

## Command engine

1. `createRegistry(config, { workspaceId })` merges: built-ins (minus deleted) ->
   global custom overrides -> workspace extras -> workspace overrides, applies
   hidden-in-workspace flags and deterministic ordering. Aliases yield to
   command keys and first claim wins. Built-ins are frozen and never mutated.
2. `resolveQuery(raw, { config, registry })` precedence:
   palette prefix modes (`> @ # ! = : ? ~`) — except `#rrggbb to ...` color
   conversion queries — URL detection, exact command key/alias, launch-group
   pseudo-command `start`, direct path (`key/path`), command with argument
   (localhost port, legacy `{}` search template, positional `{1}` templates with
   quote-aware tokenization), then fallback web search.
3. `getSuggestions` returns nested children, legacy suggestions, aliases and
   fuzzy matches locally. `resolveNavigation` is shared with the omnibox.
4. Parameter templates support only `{1}`..`{n}`, optional `{n?}` and legacy
   `{}`; there is no expression language.

## Theming, layouts and backgrounds

- Palettes are JS token tables applied as CSS custom properties on the root;
  structural visual styles and layouts are HTML data attributes with CSS rules.
- `theme-boot.js` reads a snapshot from `localStorage` before CSS to prevent
  theme flash; the app writes the snapshot on config/theme changes.
- Ten layouts share the same command grid/widget components with structural CSS
  and component host attributes; widgets are positioned via CSS variables and
  the widget host.
- Backgrounds use layered DOM elements: solid/gradient/pattern computed locally,
  optional local image/video via IndexedDB blob URLs with token-guarded loading,
  object URL revocation, visibility/reduced-motion video control, filter/overlay/
  grain/vignette effects. Video is always muted.
- Theme editor edits a draft with preview/apply/cancel, undo/redo and per-section
  resets; previews use `persist: false` so snapshots are not polluted.

## Widgets

Widgets extend `WidgetBase` (Shadow DOM, store subscription, managed timers and
cleanup). `widget-area` mounts only enabled widgets for the active layout and
lazy-imports optional widget modules on demand; clock is bundled eagerly because
it is enabled by default. Widget removal detaches via the DOM parent rather than
calling a possibly overridden `remove` domain method, preventing stale widget
nodes/listeners. Time-based widgets use timestamps and aligned timeouts, pause
when the document is hidden, and clean up on disconnect. Local widget data is
stored only in local data.

Weather mounts only when enabled and privacy permits; its service caches for 30
minutes in local data, deduplicates in-flight requests within a context and
coordinates across tabs with a per-key Web Lock (re-checking fresh persisted
cache after acquiring the lock; locks are released automatically if a tab
terminates), handles aborts/timeouts, validates payloads, falls back to stale
cache, and stops timers/requests when disabled or disconnected. Geocoding only
runs while the user types with the explicit opt-in enabled.

## Internationalization and accessibility

- `src/locales/{en,tr,de}.js` are flat key dictionaries with identical key sets
  enforced by unit tests; a test also checks literal `t('...')` usages exist.
- Locale-aware dates/numbers use `Intl`; language detection uses the browser UI
  language with English fallback.
- Dialogs use native `<dialog>` with labels, Escape handling and focus recovery;
  the palette input implements combobox/listbox ARIA with active descendant;
  settings nav supports arrow keys; controls use native semantics; focus styles
  are explicit; reduced motion/high contrast are supported.

## Browser integration

- **General search**: `platform/search.js` is the single execution boundary for
  general web queries. Chrome/Firefox extension builds call `search.query`
  (`search` permission) so results use the user's configured browser default
  provider; standalone builds use validated configured/custom engines. Ordinary
  queries never navigate to an independent provider inside extensions. Preview
  copy hides incompatible provider controls in extension settings. Site-specific
  commands, bangs, nested commands, paths, direct URLs and launch groups remain
  parser-resolved explicit destinations.
- **Omnibox `bs`**: background handlers reuse `resolveNavigation` and route
  general searches through `executeGeneralSearch`; Chrome MV3 module service
  worker registers top-level listeners; Firefox MV2 event page loader registers
  synchronous listeners and lazily imports shared code. Storage invalidation
  destroys obsolete service instances so storage listeners do not accumulate;
  failed init does not poison the cached promise.
- **Focus behavior**: `newtab.js` verifies the original tab is still the same
  unpinned tab, in the same window/index, has not been navigated away, and the
  created tab is still active before removing only the original tab. Navigation
  races, window switches, pinned/background/restored tabs, container/unknown
  container states, failures and removal errors roll back the created tab and
  fall back to an in-place iframe. Creation uses the original tab's window and
  next index to preserve ordering. No history manipulation is performed. On
  Firefox, hand-off runs only when `cookieStoreId === 'firefox-default'` is
  explicitly available; otherwise the iframe preserves container context.
- **Optional permissions**: `tabs` and `bookmarks` live under
  `optional_permissions`; requests happen only from explicit user clicks; denial
  and revocation are handled gracefully. Firefox optional data collection
  (`locationInfo`, `searchTerms`) is requested before enabling weather/geocoding
  transmission; required is `none`.

## Build

`scripts/build.mjs` copies `src/` to clean target directories, adds the correct
manifest, writes deterministic ZIP archives with a built-in Node zip writer
(no external `zip` binary), uses locale-independent code-unit entry ordering and
fixed ZIP timestamps/permissions, and produces `dist/SHA256SUMS`.
`scripts/package.mjs` verifies checksums, extracts each archive to a clean
temporary directory, checks required/forbidden contents, writes ZIP-independent
per-file SHA-256 extracted-content manifests, and copies verified artifacts to
`artifacts/release/`. `scripts/check-reproducibility.mjs` verifies repeated and
independent-directory builds. Tests, scripts, docs, node_modules and repository
metadata are never included in production packages. Byte-identical ZIP output
is bounded to the pinned canonical Node/zlib environment; extracted-content
checksums are portable across ZIP encoders.

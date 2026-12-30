# Changelog

All notable changes to Better Start are documented here.

## 2.0.0 — 2026-12-30

### Added

- Complete v2 architecture using native ES modules, Web Components and
  zero runtime dependencies.
- Single authoritative command engine with immutable built-in registry,
  global/workspace scopes, aliases, nested commands (`g.i` etc.), positional
  command templates (`https://github.com/{1}/{2}`) with quoted/Unicode
  arguments, localhost ports, launch groups (`start thesis`), deterministic
  fuzzy ranking, contextual suggestions and command previews.
- Command palette modes: `>` actions, `@` open tabs (optional permission),
  `#` bookmarks (optional permission), `!` bang shortcuts, `=` calculator and
  offline utilities, `:` workspaces, `?` help and `~` themes/layouts.
- Offline utilities: safe arithmetic parser, percentages, unit/data/temperature
  conversions, timezone conversion, date arithmetic, unix timestamps,
  color/base conversion, Base64/URL encoding, JSON formatting, UUID and aspect
  ratio.
- Workspaces (create/rename/duplicate/delete/switch/reorder/restore default)
  with layout/theme/background/widget/command overrides and clear inheritance.
- Launch groups with preview, standalone/extension opening, large-group
  confirmation and partial-failure reporting.
- Design system with 12 palettes, 12 visual styles, 10 layouts, comfortable/
  compact density, typography controls and reduced-motion support.
- Background customization: solid, gradient, locally generated patterns, local
  images and videos stored in IndexedDB with validation, replacement, cleanup,
  object URL lifecycle and reduced-motion behavior.
- Widgets: digital/analog clock with world zones, opt-in weather with cache/
  timeout/abort/lifecycle safety, calendar, countdowns, quick notes, Pomodoro,
  todo, stopwatch, timer, year progress, week number, reading list and local
  sunrise/sunset.
- Localization for English, Turkish and German with locale-aware dates,
  numbers and accessibility labels.
- Standalone build from the same source with local storage/IndexedDB fallback,
  optional same-origin read-only deployment configuration, Docker, Caddy and
  Nix development/package support.
- Optional browser sync (off by default for new installs) with explicit
  explanation and separation of local-only data.
- Omnibox keyword `bs` reusing the local command engine through a minimal
  event-driven background (MV3 module service worker / Firefox MV2 event page).
- Declarative configuration: strict JSON configuration schema, fail-safe versioned import,
  legacy migration, corrupted-data recovery, deterministic export.
- Full tooling: JSDoc + TypeScript checkJs, ESLint, Prettier, Node test runner
  unit/integration suites, Playwright E2E, Chrome extension loading tests,
  axe-core accessibility audits, deterministic visual regression screenshots,
  benchmarks, CI workflows and release packaging/verification.

### Changed

- Weather is disabled by default for new installations; location autocomplete
  requires explicit opt-in. Existing explicit weather preferences are preserved
  on migration.
- Firefox storage no longer silently swaps backends per call; backend selection
  happens once at initialization with explicit status/warning.
- Commands list, grid and search all use the same effective registry; custom
  overrides and deletions are consistent.
- New tab focus hand-off no longer performs unnecessary history manipulation;
  failures roll back to iframe fallback and never touch unrelated tabs.
- Settings redesigned into modular sections with search, keyboard navigation,
  accessible dialogs, validation feedback and guarded destructive actions.
- Version aligned across package and both manifests (2.0.0).
- Firefox packaging keeps the existing gecko id and MV2 identity.
- Updated documentation, privacy overview, security policy, contribution guide
  and release documentation.

### Fixed

- Shared `COMMANDS` map mutation/stale deleted custom commands.
- Unvalidated JSON import could partially overwrite settings.
- Unsafe HTML interpolation of commands, weather API text, location suggestions,
  clock labels and other dynamic data.
- Weather request/timer leaks, duplicate timers, missing timeout/response checks
  and stale response handling.
- Storage quota/error handling and corrupted settings recovery.
- Accessibility issues: keyboard focus restoration, dialog semantics,
  combobox/listbox ARIA, toggle hit targets, label/name mismatches, contrast and
  touch target sizes.

### Hardening (final independent review, 2.0.0 RC)

- **Fixed cross-tab configuration/local-data loss:** cross-context Web Locks
  serialization plus fresh authoritative read-modify-write for config and all
  local personal data categories; storage events reconcile under lock from
  authoritative storage. Existing `v2.local`/single-doc sync candidate data
  remains compatible.
- **Fixed import rollback/privacy:** transactional `v2.tx` journal with exact
  local/sync snapshot rollback, restart recovery, explicit rollback-failure
  reporting; imports preserve backend and cannot silently enable sync, weather,
  geocoding, remote suggestions/favicons or optional permissions.
- **Compliant browser general search:** extension builds use the Chrome/Firefox
  Search API (`search` permission) with the user's configured default provider;
  incompatible provider controls are hidden in extension settings; standalone
  keeps configured/custom engines; site-specific commands, bangs and direct URLs
  keep explicit destinations. Search API failures are surfaced without fallback.
- **Browser sync capacity:** committed Base64 UTF-8 chunk generations + manifest
  digest + retained previous-generation fallback, UTF-8 byte preflight against
  8 KiB/item and 100 KiB total quotas, actionable `storage.sync_capacity` errors,
  legacy single-document sync migration, incomplete-generation fallback and
  external deletion safety.
- **Weather lifecycle:** cross-tab fetch coordination via per-key Web Locks,
  fresh persisted cache re-check, safe abort/retry, location/unit isolation and
  personal-data preservation.
- **Firefox compatibility/privacy:** `data_collection_permissions.required =
["none"]` plus optional `locationInfo`/`searchTerms`; consent requested
  before weather/geocoding transmission on Firefox 140+; container-safe iframe
  fallback without broad cookie permission; real geckodriver WebDriver runtime
  validation suite.
- **Safer new-tab focus hand-off:** verifies original/created tab identity,
  window/index, pinned/background/restored state, navigation lifecycle and
  created-active state before removing only the original tab; rollback and
  in-place iframe fallback on races/failures; preserves tab order.
- **Lifecycle fixes:** background service invalidation destroys obsolete storage
  listeners and resets failed init promises (including Firefox loader path);
  widget removal detaches via DOM parent to avoid collision with widget domain
  `remove()` methods; initial page title/chrome now applied on startup.
- **Visual refinement:** stronger, meaningfully distinct identities for all
  twelve visual styles across command grid, palette, clock, widgets, settings,
  dialogs, controls and focus states; default readability/target/spacing and
  settings hierarchy/compact command rows/accessible icon actions improved.
  Added before/after and style-specific visual captures.
- **Release engineering:** locale-independent ZIP ordering, pinned canonical
  Node 24.22.3, extracted-content SHA-256 manifests, reproducibility check,
  pinned GitHub Action SHAs, strict release tag/version/checksum verification
  without hidden failures, validated Nix flake/lock, Docker and Caddy smoke
  tests, expanded 25-audit accessibility matrix and 30-sample benchmark
  methodology.

### Storage recovery and cross-context authority (M17 final acceptance)

- **Interrupted synchronized transactions (P0-06):** sync availability is now
  probed before journal recovery. Transactions record owned local keys, whether
  sync is involved, delete/write mode, and a transaction id embedded in newly
  written sync manifests. Recovery validates journal/sync snapshots, restores
  owned records idempotently, preserves unrelated local data and newer sync
  generations from other devices (flagging conflicts), keeps the journal while
  sync is temporarily unavailable, blocks writes until recovery resolves, and
  recovers both directions of local↔sync switching plus sync replacements,
  resets, imports with local data, interrupted rollback/recovery, quota failures,
  invalid journals, missing chunks and legacy v1 journals.
- **Authoritative backend selection (P0-07):** every mutation reads persistent
  backend metadata and configuration inside the cross-context lock. Ordinary
  edits, imports, app-command/workspace mutations and stale complete-document
  saves can no longer switch backends, write into disabled sync storage or
  revert newer privacy decisions. Backend changes require explicit
  `setBackend` / `setSyncEnabled` APIs; settings use field-level mutations.
- **Regression coverage:** added a generated-journal recovery/backend regression
  matrix (local↔sync, replacement, import, reset, commit/rollback/recovery
  interruption, unavailable/retried sync, invalid/missing chunk data, conflicts,
  concurrent initialization, quota, standalone, legacy v1, 2/5/10 contexts,
  delayed/missing/out-of-order events, simultaneous transitions and rollback)
  and real Chrome extension multi-page crash-recovery/backend tests. Storage
  architecture and guarantees are documented in
  [`docs/storage-architecture.md`](docs/storage-architecture.md).

## 1.2.3 - 2025-12-25

- Fix: Improved Firefox focus reliability when toggling **Focus page instead of address bar**; if creating a new container tab fails, Better Start now falls back to a normal tab so the focus-stealing behavior continues to work.

## 1.2.2 - 2025-12-22

- Fix: The `0` localhost shortcut now correctly opens `https://localhost:PORT` (e.g. `0 3000` → `https://localhost:3000`), instead of inserting an extra slash.
- Fix: Firefox Multi-Account Containers new tab shortcuts (e.g. **Shift+Cmd+1**) now preserve the selected container when Better Start focuses the page.
- Fix: When **Focus page instead of address bar** is disabled and **Open in new tab** is off, search results and command links now navigate in the top-level tab instead of inside the iframe, preventing X-Frame-Options errors on sites like Figma.

## 1.2.1 - 2025-12-18

- Fix: Hidden commands in **Settings > Links** can now be edited and deleted correctly, just like visible commands.
- Fix: Hidden commands list now properly wires up edit/delete handlers alongside the main commands list.

## 1.2.0 - 2025-12-18

- Feature: Focus is now automatically set to the page content instead of the browser's address bar when opening a new tab. This works on both Chrome and Firefox.
- Feature: New "Focus page instead of address bar" toggle in Settings > Search section to enable/disable focus stealing.
- Added: New `newtab.html` and `newtab.js` files that handle the focus redirect technique.
- Added: `tabs` API support in browser polyfill for Chrome compatibility.
- Changed: New tab override now uses a two-step redirect to steal focus from the address bar.

## 1.1.1 - 2025-12-16

- Chore: Removed unused background scripts and the Firefox manifest background configuration to simplify the extension.
- Chore: Cleaned up search configuration by removing unused remote suggestion URLs and the local search history feature; search suggestions are now purely command-based.

## 1.1.0 - 2025-12-16

- Fix: Resolved a command collision that caused some links to appear twice in the **Settings > Links** section.
- Fix: The **"Open in new tab"** option is now correctly applied for both search results and the commands grid.

## 1.0 - Initial release

- First public release.

# Testing

## Suites

| Command                        | Tool                          | Scope                                                                                                                                                                                                                                                                                                                                                          |
| ------------------------------ | ----------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `npm test`                     | Node test runner              | Pure unit tests (`tests/unit/`)                                                                                                                                                                                                                                                                                                                                |
| `npm run test:integration`     | Node test runner              | Storage/migrations/recovery/backend-selection/weather/geocoding/platform helpers (`tests/integration/`; includes generated-journal P0 recovery/backend matrix)                                                                                                                                                                                                 |
| `npm run test:e2e`             | Playwright (Chromium)         | Standalone E2E + hardening concurrency/import/offline/restart/subdirectory tests + Chrome extension loading/search/sync-chunking/multi-page crash-recovery and authoritative-backend/new-tab safety tests                                                                                                                                                      |
| `npm run test:firefox`         | geckodriver/WebDriver         | Real Firefox temporary add-on runtime checks (start page, manifest, settings, Search API, migration, weather opt-in display, sync switch/fallback, reload persistence, full browser restart persistence, new-tab fallback/focus); needs Firefox + geckodriver in PATH or env                                                                                   |
| `npm run test:reproducibility` | Node + built-in ZIP           | Two consecutive and independent-directory builds with different TZ/locale; compares ZIP bytes and extracted-content manifests                                                                                                                                                                                                                                  |
| `npm run test:a11y`            | axe-core + Playwright         | WCAG 2.0/2.1/2.2 A/AA automated checks across page, palette and all settings sections + manual keyboard checks; writes `artifacts/reports/accessibility.{md,json}`                                                                                                                                                                                             |
| `npm run test:visual`          | Playwright                    | 116 deterministic screenshots at multiple viewports/layouts/palettes/styles (start page/palette/settings/widgets)/settings/editors/widgets/states, layout sanity checks and pixel-diff snapshot comparison using bundled test-only OFL font subsets for Linux consistency; writes `artifacts/screenshots/manifest.json` + `artifacts/reports/visual-review.md` |
| `npm run benchmark`            | Node + Playwright/CDP         | 30-sample parser/startup/input-to-render/extension/repeated-tab measurements, fresh profile, 100/500 command configs, workspaces/widgets/large local data, 10s idle network/heap metrics; writes `artifacts/benchmarks/`                                                                                                                                       |
| `npm run verify`               | All static + unit/integration | `lint`, `format:check`, `typecheck`, `test`, `test:integration`                                                                                                                                                                                                                                                                                                |

## Unit test coverage

- Configuration schema/limits/validation, URL/template/color/gradient checks
- Legacy migration (flat storage, legacy export), export/import validation/roundtrip, theme JSON
- Command registry immutability/overrides/deletion/order/aliases/nesting/workspaces
- Query parser precedence, existing commands, paths, encoding/Unicode/Turkish,
  positional parameters/quoting/optional args, bangs, launch groups, suggestions,
  omnibox helper, fuzzy ranking
- Utilities (calculator, percentages, units, timezone/DST, dates, unix, color/base,
  Base64/URL/JSON/UUID/aspect)
- Workspace CRUD/inheritance/deletion
- Locale parity and literal translation key coverage, palette/style/layout registries,
  theme resolution, shortcuts
- Local data validation

## Integration test coverage

- Explicit storage backend selection, migration from sync/local, sync write
  failure fallback, migration idempotency
- Validation before writes, quota errors, backend switch rollback/cleanup,
  reset semantics, local data separation from sync, cross-tab change propagation,
  concurrent update serialization, corrupt data recovery, replace rollback
- P0 recovery matrix using real generated journals: local↔sync interruption at
  every boundary, sync/local replacements, imports with local data, reset with
  sync, interruption before first write/after commit/during rollback/during
  startup recovery, unavailable+retried sync, blocked writes while pending,
  invalid journals, missing chunks, conflict preservation for newer sync
  generations, concurrent initialization, repeated recovery, quota errors,
  unrelated local-data preservation, standalone local recovery and legacy v1
  journals
- P0 authoritative backend matrix: stale import/edit/reset after sync disable,
  delayed/missing/out-of-order notifications, sync enabled in another context,
  2/5/10 contexts, simultaneous transition+edit, multiple transitions, failed
  writes and rollback, stale privacy decisions and saveConfig behavior
- Weather normalization, timeout/abort, cache reuse/staleness/pruning, concurrent
  deduplication, underlying abort when all waiters abort
- Geocoding query guards, response validation, errors/abort/timeout
- Permission helpers grant/denial/revocation/standalone; open-tab and bookmark
  search permission gating/read-only/filtering; launch group partial failures/window
  mode/fallbacks; asset validation and WebStorage quota handling

## E2E test coverage

- Fresh install defaults, zero external requests, keyboard palette flow,
  existing command resolution/preview/encoding, navigation, search engines,
  utilities + clipboard copy
- Palette actions/help/themes/workspaces/bangs, accessibility combobox basics,
  safe rendering of untrusted names (XSS), blank/minimal layout reveal behavior
- Settings sections/search/language switching, command editor CRUD/validation/
  scope/restore, workspaces & launch groups, theme editor preview/cancel/apply/
  undo/redo/reset/export, gradient/pattern/local image lifecycle + IndexedDB +
  reload, search engines/bangs/toggles/same-tab navigation, shortcut capture and
  conflict validation, data export/import (valid/invalid/legacy)/local privacy/
  reset, corrupt storage recovery, read-only managed config
- All widgets (notes, todo, calendar, reading list, sunrise, countdown, pomodoro,
  stopwatch, timer), weather opt-in/cache/unit/location/disable/privacy gate/
  network failure/retry, geocoding opt-in
- Chrome extension MV3 manifest/service worker/omnibox listeners/background
  parser, browser Search API general search/failure, hidden provider controls,
  storage local vs chunked sync switch with 100 commands and over-capacity
  preservation, new-tab override focus hand-off, iframe fallback, pinned/background
  fallback, navigation race rollback, create/remove failure rollback, rapid tabs,
  optional permission UI wiring
- Hardening suites: multi-tab Web Locks config/local data concurrency, five-tab
  weather dedupe, offline mode, isolated-profile restart persistence,
  subdirectory read-only deployment, UI import sanitization, 10-cycle lifecycle/
  listener stress; Chrome extension multi-page real `chrome.storage` crash
  recovery, stale-context backend preservation and concurrent field edits;
  integration storage/weather/background lifecycle and failure-injection suites

## Determinism & external services

All Playwright tests mock off-origin HTTP requests; no test sends user data to
weather/geocoding providers or real websites. Firefox runtime checks use a
temporary profile/temporary add-on and do not navigate to external sites. Visual
tests use a fixed clock (`2026-01-15T09:41:00Z`), UTC timezone and mocked
weather/geocoding.

## Visual tests

```bash
npm run test:visual
# intentional UI change:
UPDATE_SNAPSHOTS=1 npm run test:visual
```

Screenshots are written to `artifacts/screenshots/` and compared against
`tests/visual/snapshots/` with a browser-canvas pixel diff (channel tolerance 6,
regression threshold 0.02% of pixels) so anti-aliasing jitter across launches is
ignored while real rendering changes fail. The script also checks horizontal
overflow, dialog bounds and obviously blank images. Review images manually after
updating snapshots; automated checks do not replace visual judgement.

## Known test limitations

- Firefox runtime coverage uses geckodriver/WebDriver (`tests/e2e/firefox-runtime.mjs`)
  in addition to `web-ext lint` and `web-ext run` startup smoke. Native Firefox
  omnibox interaction, Multi-Account Containers and Android UI remain untested
  because they cannot be reliably driven in the headless harness; the container
  fallback path is statically/unit reviewed and defaults to iframe unless the
  default container is explicitly proven.
- Chrome optional permission native prompt UI cannot be interacted with
  headlessly; gating/denial/revocation is tested via unit/integration mocks and
  extension wiring checks.
- Local video background playback is validated with a generated WebM clip in
  E2E (muted, loop, reduced-motion pause, reload reuse).
- Firefox Multi-Account Containers iframe fallback and OS-level accessibility
  tooling (screen readers) are not exercised live; visual reduced-motion and
  large-font audits are automated.
- Long-running remote GitHub Actions and cross-platform Docker/Nix builds are
  not executed in this environment; x86_64 Linux Docker/Caddy/Nix smoke tests
  are recorded separately.

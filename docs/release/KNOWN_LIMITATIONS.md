# Known Limitations (v2.0.0)

- **Firefox runtime coverage:** Firefox is validated with `web-ext lint` (0
  errors, 1 Android-only advisory warning), a headless `web-ext run`
  temporary-add-on startup smoke, and a real geckodriver/WebDriver suite
  covering the start page, manifest/permissions/data-collection declaration,
  settings UI, legacy v1 migration, new-tab iframe fallback and focus hand-off.
  Firefox omnibox UI interaction, live Multi-Account Containers execution, the
  native data-collection consent dialog and Firefox for Android remain NOT TESTED.
  Container hand-off runs only when `cookieStoreId === 'firefox-default'` is
  explicitly reported; otherwise the iframe fallback preserves container context
  without requesting broad cookie permissions.
- **Optional permissions:** `tabs` and `bookmarks` are disabled by default and
  only available in extension builds. Denial/revocation paths and request wiring
  are tested, but the native Chrome optional-permission prompt UI cannot be
  driven headlessly. Firefox 140+ optional data-collection consent
  (`locationInfo`, `searchTerms`) is declared and gated in code, but the native
  consent dialog is not driven by automated tests.
- **Chrome/Chromium versions:** automated runtime tests use Playwright Chromium
  161 and recommended Chrome 110+ features (MV3 modules, `<dialog>`, Web Locks).
  A separate environment reported MV3 service-worker startup timeouts on
  Chromium 131; that could not be reproduced here and Chromium 131 is not part
  of the automated browser matrix. Use a current supported Chrome/Chromium and
  report extension/service-worker startup issues with browser version details.
- **Browser store availability:** existing Chrome Web Store and Firefox Add-ons
  listings distribute v1.x. Version 2.0.0 source/release packages are not
  submitted to either store yet; the Firefox ZIP is unsigned unless Mozilla
  signs an AMO submission.
- **Standalone hosting:** standalone mode has no extension APIs (no omnibox,
  open-tab/bookmark search or browser sync) and general search uses
  configured/custom engines rather than the browser Search API. Background-tab
  opening depends on browser popup-blocker policy and falls back to a normal tab.
  Shared-origin hosting (such as multiple GitHub Pages project sites) shares
  localStorage/IndexedDB with other applications on that origin; use a dedicated
  origin for strict isolation. Hosting-provider access logs are outside Better
  Start's control.
- **Browser sync consistency:** same-profile writes are serialized with Web
  Locks and committed chunk generations with digest checks/fallback. Cross-device
  sync is browser-provided and eventually consistent (last-committed-wins), not
  a distributed atomic transaction. Sync quota is approximately 100 KiB total and
  8 KiB per item; oversized configurations fail with `storage.sync_capacity`
  without truncation or corrupting the previous generation. Recovery preserves a
  newer synchronized generation from another device and reports a conflict
  instead of overwriting it.
- **Sync migration/downgrade:** existing single-document sync data migrates to
  chunked generations automatically. Downgrading to a pre-chunking v2 candidate
  is not supported for sync storage; export a backup first. Legacy v1 keys remain
  untouched as fallback.
- **Visual snapshots:** Playwright comparisons use browser-canvas pixel diffs
  with channel tolerance 6 and a 0.02% pixel threshold. Committed snapshots are
  validated for the pinned Chromium/Linux environment; `tests/visual/fonts/`
  bundles OFL-licensed test-only font subsets and `tests/visual/run.mjs` points
  Chromium's fontconfig at them so Linux CI and local runs render consistently.
  Other platforms/browser rasterizers may still require separate baselines.
  Automated checks are supplemented by manual review.
- **Video backgrounds:** muted looping WebM playback, reduced-motion pause and
  reload reuse are covered by E2E tests. Other codecs/containers depend on browser
  support; file type/size validation applies.
- **Media/storage limits:** browser IndexedDB quotas apply (25 MB image, 100 MB
  video limits); quota failures are reported and rolled back where applicable.
- **Docker/Nix/Caddy:** verified locally on x86_64 Linux (build/runtime smoke,
  Caddy validation + headers, Nix flake check/build/develop). Other
  architectures/platforms are not verified by this repository's local checks.
- **Accessibility:** axe-core WCAG A/AA audits cover en/tr/de, narrow viewport,
  large font, reduced motion, palette and all settings sections, plus manual
  keyboard checks. Live screen-reader/assistive-technology testing was not
  available.
- **No Safari build** is produced or tested. Microsoft Edge and other Chromium
  browsers use the MV3 package but are not separately tested.

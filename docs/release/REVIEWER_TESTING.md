# Reviewer Testing Instructions

## Basic flow

1. Install the extension / open the standalone page and open a new tab.
2. Type `g` — palette shows a GitHub preview; press Enter to open.
3. Type `g/omerdduran/better-start` — preview shows
   `https://github.com/omerdduran/better-start`.
4. Type `r linux` — Reddit search preview.
5. Type `t hello` and `t-de hello` — DeepL previews.
6. Type `0 3000` — `https://localhost:3000` preview.
7. Type `=125 * 1.19` — 148.75; Enter copies the result.
8. Type `?` — help/reference; type `>` — actions; `~nord` — theme preview.
9. Open Settings (gear button or configured shortcut). Browse all 11 sections.
10. In Settings → Commands add a command (`repo`, `Repo`,
    `https://github.com/{1}/{2}`), then type `repo omerdduran better-start`.
11. Settings → Data export/import: invalid files are rejected without changing
    settings; valid export roundtrips. Imports preserve the current backend and
    do not silently enable sync/weather/geocoding/optional permissions.
12. No external network requests occur in the default configuration. Weather
    (Settings → Widgets) and location autocomplete are off until enabled and
    show their network disclosure. Enabling weather requests wttr.in only.
13. Optional permissions: `@` and `#` palette modes show an explanation and
    button; permission is requested only after clicking. Denial keeps the
    feature off.

## General search behavior

- **Chrome/Firefox extension:** type a plain query such as `privacy browser` in
  the palette and press Enter, or use the omnibox (`bs privacy browser`). Results
  open with your browser's configured default search provider via the Search
  API; Better Start never shows a different provider preview or overrides your
  search settings. Settings → Search shows an explanation and hides provider
  selectors. Direct URLs, commands (`r linux`), nested commands (`g.i`) and bangs
  (`!w berlin`) keep their explicit destinations.
- **Standalone:** General search uses the configured/custom engine
  (Settings → Search).

## Chrome specifics

- Omnibox: type `bs g/omerdduran` in the address bar; suggestion shows the local
  resolution; Enter opens it.
- New tab: `chrome://newtab` shows the new page. With "Focus page instead of
  address bar" enabled (default), focus lands on the page content. If disabled,
  or the original tab is pinned/background, the page loads in an iframe.
- Storage: configuration is local by default; enabling Privacy → Browser
  synchronization writes committed chunk generations to `chrome.storage.sync`
  and removes the local config copy; disabling reverses it. Notes/tasks never
  enter sync. Very large configurations show an actionable sync capacity error
  and leave the previous synced configuration intact.
- Optional permissions: native prompt is requested only from the explicit
  Settings/Palette action.

## Firefox specifics

- Load temporary add-on from `dist/firefox/manifest.json` (or run geckodriver
  runtime suite `npm run test:firefox` when tools are available).
- `about:blank` new tab; new-tab override uses the same focus hand-off. Firefox
  container tabs and cases where `cookieStoreId` is not explicitly
  `firefox-default` fall back to an embedded iframe to preserve container
  context; no broad cookie permission is requested.
- Temporary add-ons may lack sync storage; Better Start uses local storage and
  says so in Privacy settings. Firefox for Android does not support optional
  permission requests.
- Firefox 140+ requests optional data-collection consent before weather or
  location autocomplete can transmit `locationInfo`/`searchTerms`.

## Standalone

- Serve `dist/web` statically, including under a subdirectory prefix. Everything
  works except extension-only features (omnibox, tab/bookmark search) which are
  shown as unavailable. General search uses configured/custom engines.
- `?config=./better-start-config.example.json` loads a read-only validated
  configuration; settings controls are disabled and writes are rejected.

## What to expect in storage

- `v2.config` (local, or chunked sync records/`v2.sync.manifest` when sync is
  active)
- `v2.local` (local only: notes, tasks, countdowns, reading list, timers, weather cache)
- `v2.meta` (local: backend marker/migration metadata)
- `v2.tx` only while a multi-key transaction is pending or interrupted
  (prepared/recovering); removed after commit or complete recovery
- `v2.corrupt.tx` contains preserved invalid or conflicting journal payloads
  when applicable
- Sync configuration uses committed generations (`v2.sync.manifest` plus
  `v2.sync.chunk.<generation>.<index>`); local personal data is never stored in
  sync keys
- Ordinary edits and imports never switch between local and sync storage;
  enabling/disabling sync is an explicit Privacy control. Recovery preserves the
  journal if browser sync is temporarily unavailable and blocks writes until
  recovery completes.
- Legacy v1 keys remain untouched after migration.

## Manual verification procedures for native browser UI

The automated suites cover storage, commands, settings, extension runtime,
permissions wiring, search API routing, new-tab fallback/hand-off, weather
opt-in display and synchronization. The following native UI interactions are
not driven by headless automation and should be checked manually in an isolated
browser profile:

1. **Chrome optional permission prompt (`tabs`, `bookmarks`)**
   - Load the unpacked Chrome build, open Settings → Privacy, and click
     **Enable & allow permission** for open-tab search.
   - Confirm the browser shows its native permission prompt for that optional
     permission. Allow it, verify the badge changes to granted, open the palette
     with `@` and confirm open-tab search works.
   - Revoke the permission from `chrome://extensions` → Better Start → Details /
     site permissions (or disable the setting in Privacy) and confirm the
     feature turns off and the palette explains how to enable it again.
   - Repeat for bookmark search (`#`); denying the prompt must leave the feature
     off without errors.
2. **Firefox native data-collection consent (Firefox 140+)**
   - In an isolated Firefox profile with the temporary add-on, open Settings →
     Widgets and enable the weather widget.
   - Confirm Firefox requests optional data-collection consent for location
     information before any weather request. Declining must show the denial
     message and leave weather off; allowing must permit the weather request to
     `https://wttr.in/...` only.
   - Repeat while enabling Location autocomplete and confirm consent covers
     location/search text and only `https://geocoding-api.open-meteo.com/...` is
     requested after typing.
3. **Firefox omnibox UI**
   - Type `bs g/omerdduran` in the address bar; the suggestion should show the
     local GitHub resolution and Enter should open it.
   - Type `bs privacy browser`; the suggestion should indicate the browser
     default search provider and Enter should use Firefox's default search via
     the Search API. No query is sent while typing.
4. **Firefox Multi-Account Containers live check**
   - With Multi-Account Containers installed, open a new tab in a non-default
     container using its shortcut/menu.
   - Confirm Better Start stays in that container and uses the in-place iframe
     fallback (or does not transfer the tab to the default container); confirm
     the extension requests no cookie permission. Opening a normal new tab with
     focus-page enabled should use focus hand-off normally.
5. **Optional weather network privacy check**
   - With a clean profile and default settings, open a new tab and leave it idle;
     network tools should show zero external requests.
   - Enable weather with a location; only `wttr.in` requests should appear.
     Enable location autocomplete and type a location; only Open-Meteo geocoding
     requests should appear. Disable each feature and confirm requests stop.
6. **Live screen-reader/assistive-technology check**
   - With NVDA, JAWS, VoiceOver or Orca available, open the palette with the
     keyboard, verify combobox options/active descendant announcements, navigate
     settings with Tab/arrow keys, open/close dialogs with Escape and confirm
     focus returns to the invoking control.

# Better Start Privacy Overview

Better Start is designed as a local-first, privacy-first browser start page.
This document describes the actual behavior of version 2.0.0. It contains no
marketing claims; where data leaves your browser, it is listed explicitly.

## Summary

- No telemetry, analytics, tracking, advertisements, sponsored links,
  affiliate links, user accounts or mandatory backend.
- No remote executable code and no remote fonts by default.
- A fresh installation with default settings makes **no external network
  requests** on load or while idle.
- Every network feature is opt-in and can be disabled at any time.

## Where data is stored

| Category                                                                            | Storage location                                                                                                                                              | Syncs?                                                         |
| ----------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------- |
| Preferences, commands, workspaces, appearance, widget settings, launch groups       | Browser local storage by default (`storage.local` / `localStorage` in standalone)                                                                             | No, unless the user explicitly enables browser synchronization |
| Configuration when **Settings → Privacy → Browser synchronization** is enabled      | Browser `storage.sync` as a manifest plus bounded Base64 UTF-8 chunks (provided by the browser vendor; may be uploaded to the browser account's sync service) | Yes — this is what browser sync means                          |
| Local notes, tasks (todo), countdowns, reading list, Pomodoro/stopwatch/timer state | Local storage only                                                                                                                                            | Never                                                          |
| Weather cache (at most 8 recent entries, 30-minute freshness)                       | Local storage only                                                                                                                                            | Never                                                          |
| Local background images and videos                                                  | IndexedDB (`better-start-assets`)                                                                                                                             | Never                                                          |
| Migration recovery copy of damaged settings (only if corruption is detected)        | Local storage (`v2.corrupt.*`)                                                                                                                                | Never                                                          |
| Theme snapshot used to prevent visual flash                                         | `localStorage`                                                                                                                                                | Never                                                          |
| Recoverable transaction journal and invalid-data copies (temporary/backup)          | Local extension/site storage (`v2.tx`, `v2.corrupt.*`)                                                                                                        | Never                                                          |

In the browser extension, local data lives in extension-scoped browser storage.
In the standalone build, it lives in the site's `localStorage`/IndexedDB for the
site's origin. Clearing site/extension data deletes it.

### Browser synchronization permissibility

Enabling **Browser synchronization** stores configuration (preferences,
commands, workspaces, appearance, widget settings and launch groups) in the
browser's sync storage. Your browser vendor may copy that configuration between
devices signed into the same browser account. Notes, tasks, reading list,
weather cache and background media are always kept local and are never written
to sync storage. The setting defaults to **off** for new installations.
Existing v1 users whose legacy data lived in `storage.sync` are migrated into
the sync backend to preserve their existing synced setup; the migration is
reported in the UI.

## Optional network requests

| Feature                      | Default   | Destination                                                    | Data sent                                                                                                             | When                                                                                                                        |
| ---------------------------- | --------- | -------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| Weather widget               | Disabled  | `https://wttr.in` (`/{location}?format=j1`)                    | The location string you enter (URL-encoded). If left empty, wttr.in performs an IP-based location lookup on its side. | Only when weather is enabled in both Widgets and Privacy settings and the widget is mounted. Cached locally for 30 minutes. |
| Location autocomplete        | Disabled  | `https://geocoding-api.open-meteo.com` (`/v1/search?name=...`) | The text you type in the location field (at least 2 characters) and UI language.                                      | Only after explicitly enabling Location autocomplete and typing in the Weather location field.                              |
| Remote search suggestions    | Not used  | —                                                              | —                                                                                                                     | Better Start never sends search queries to suggestion providers. All suggestions are local.                                 |
| Remote favicons              | Not used  | —                                                              | —                                                                                                                     | No favicon requests are made to sites you have not opened.                                                                  |
| User-initiated navigation    | On action | The destination you choose                                     | Standard browser navigation                                                                                           | Only when you open a URL, search, command, bang or launch group.                                                            |
| Standalone deployment config | Off       | Same-origin URL                                                | None to third parties                                                                                                 | Only if the deployment explicitly adds a `better-start-config` meta tag or `?config=` query parameter.                      |

Weather requests use `credentials: 'omit'`, `referrerPolicy: 'no-referrer'`, an
8-second timeout, abort handling and response validation. Location lookup
requests use `credentials: 'omit'` and a 6-second timeout.

## Browser permissions

- `storage` (required): stores local preferences and data.
- `search` (required in Chrome/Firefox extension builds): lets general web searches use the browser's configured default search provider through the Chrome/Firefox Search API. Better Start does not override or change your browser's search provider and does not route general searches through an independently configured provider. In standalone builds, configured/custom search engines remain available without this permission.
- `tabs` (optional): requested only when you press **Enable tab search** in
  Privacy settings or the palette. Used to read open tab titles/URLs on demand
  for `@` search. Nothing is stored.
- `bookmarks` (optional): requested only when you press **Enable bookmark
  search**. Used for read-only bookmark search for `#`. Bookmark contents are
  never modified or uploaded.
- No host permissions are requested. The optional weather/geocoding endpoints
  are reached via CORS-enabled requests from the extension page only when the
  corresponding feature is enabled.
- Firefox `data_collection_permissions` declares `required: ["none"]` and
  optional `locationInfo` and `searchTerms`. On Firefox 140+, Better Start
  requests optional data-collection consent before weather or location
  autocomplete can transmit a location or typed search text; declining keeps
  those features off.
- The extension omnibox keyword `bs` resolves commands locally using the same
  engine. Typed text is not sent anywhere until you open the resulting URL.

See [docs/permissions.md](docs/permissions.md) for the full permission matrix.

## Imported configuration

JSON import files are validated in full before any write happens. Invalid files
leave current settings unchanged. Imports can include optional local personal
data if the file contains a `localData` object; otherwise existing local data is
left untouched. Exports exclude local personal data unless you explicitly tick
the local-data option, and never include background media files.

Legacy v1 data is migrated only after validation succeeds. Original legacy keys
are kept untouched as a fallback. Damaged data is preserved under a corrupt-data
key instead of being silently discarded. Imports cannot silently enable browser
synchronization, weather, geocoding, remote suggestions/favicons, or optional
permission features that were previously off; those require separate informed
actions in settings. Ordinary edits, imports and stale browser contexts cannot
switch storage backends: only the explicit sync enable/disable control changes
between local and browser sync storage.

## Local media

Background images/videos are read from local files you choose, stored in
IndexedDB, and displayed through blob URLs. They are never uploaded, synced or
included in configuration exports. Removing an asset deletes it from IndexedDB
if no longer referenced; the maintenance action removes unused assets.

## Data deletion

- **Settings → Data → Reset to defaults** restores default configuration and
  optionally deletes local personal data and media.
- Imported and reset operations are journaled and rolled back to the exact
  previous storage snapshot if a write fails; an explicit rollback-failure error
  is shown and recovery retries on next start if the browser is interrupted.
- **Remove** on a background asset deletes it from IndexedDB when unused.
- Clearing extension/site storage removes all Better Start data.
- Uninstalling the extension removes its extension storage (subject to browser
  behavior).

## Platform differences

- Standalone mode uses browser `localStorage`/IndexedDB only; sync and optional
  extension permissions (`tabs`, `bookmarks`) are unavailable.
- Hosted standalone builds share `localStorage` and IndexedDB with every other
  application under the same origin. For example, multiple GitHub Pages project
  sites under one account share an origin. Better Start prefixes its storage
  keys with `betterStart:`, but browsers do not isolate storage by path. Use a
  dedicated origin or domain for strict isolation from other sites. Data sent to
  a hosting provider is governed by that provider's normal static-hosting logs
  and policies; Better Start itself adds no analytics or tracking.
- Firefox temporary add-ons cannot use Mozilla sync storage; configuration stays
  local. Firefox container tab focus uses the iframe fallback to preserve the
  container context.
- Firefox for Android does not support `permissions.request`; optional tab and
  bookmark search cannot be enabled there.

## Attribution / third-party services

Better Start is MIT licensed. Optional data providers when enabled:

- [wttr.in](https://wttr.in) — weather data (no API key)
- [Open-Meteo Geocoding](https://open-meteo.com/en/docs/geocoding-api) — location
  autocomplete (no API key)

Browser sync capacity: Chrome/Firefox sync quotas are approximately 100 KiB total and 8 KiB per item; Better Start chunks configuration to fit and reports an actionable capacity error rather than truncating data. Cross-device sync remains eventually consistent (browser-provided); concurrent edits from different devices follow last-committed-wins semantics, while concurrent writes in the same browser profile are serialized with Web Locks. If an interrupted transaction conflicts with a newer synchronized generation from another device, the newer generation is preserved and the conflict is reported rather than overwritten.

No credentials or API keys are embedded. Color palette inspirations
(Catppuccin, Nord, Gruvbox, Tokyo Night, Rosé Pine, Dracula, Solarized,
Everforest) are implemented as original color token values without copying
third-party assets.

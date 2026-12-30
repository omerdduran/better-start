# Upgrade Guide (v1.x → v2.0.0)

1. Update the extension through the store listing when 2.0.0 store publication is
   available, or replace/load the unpacked `dist/chrome` / `dist/firefox` build
   from source or a GitHub Release package.
2. Open a new tab. Existing settings migrate automatically without deleting v1
   keys.
3. Verify existing links/search commands (`g`, `g/user`, `r term`, `t text`,
   `t-de text`, `0 3000`), custom links, deleted built-ins, order, columns, theme,
   custom colors and clock settings are present.
4. Weather remains off unless an explicit legacy weather preference was stored.
   Enable it in **Settings → Widgets** if desired; on Firefox 140+ the browser's
   data-collection consent is requested before weather/location text is sent.
5. **Search behavior change:** in Chrome/Firefox extension builds, ordinary
   general searches use the browser's configured default search provider through
   the Search API (`search` permission). Previously saved general search engine
   and custom-engine settings are preserved but not applied in extension builds;
   the standalone build continues to use them. Site-specific commands and bangs
   remain explicit destinations.
6. **Browser sync:** new installs default to local-only. Existing v1 sync data
   migrates to chunked generations; oversized configurations show an actionable
   capacity error instead of truncating data. Local notes, tasks, reading lists,
   timers, weather cache and media never enter sync.
7. **Importing backups:** imports preserve the current storage backend and do not
   silently enable sync, weather, geocoding or optional permission features that
   were off. Enable those separately in settings.
8. Export a backup from **Settings → Data** before downgrading. v1 keys remain
   untouched; v2 changes live in v2 documents. Downgrading a chunked sync setup
   to a pre-chunking v2 candidate is not supported.

See [../migration.md](../migration.md) for full details.

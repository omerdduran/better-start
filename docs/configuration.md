# Configuration

Better Start uses a versioned, declarative JSON configuration document
(`schemaVersion: 2`). The same schema is used for stored settings, exports,
imports, workspace overrides and optional standalone deployment configuration.

- JSON Schema: [`configuration.schema.json`](configuration.schema.json)
- Example v2 config: [`../src/better-start-config.example.json`](../src/better-start-config.example.json)
- Legacy v1 example: [`../tests/fixtures/legacy-export.json`](../tests/fixtures/legacy-export.json)
- Runtime validator: [`../src/core/validation.js`](../src/core/validation.js)

The runtime validator is authoritative. It rejects invalid types/values, strips
unknown properties with warnings, enforces size/collection limits, and validates
URLs (`http`/`https` only), color values, templates (`{}`/`{1}` placeholders)
and gradients.

## Top-level structure

```json
{
  "schemaVersion": 2,
  "general": { "pageTitle": "Better Start", "language": "auto", "focusPage": true, "settingsIconHoverOnly": false },
  "search": { "engine": "duckduckgo", "customEngines": {}, "bangs": {}, "openInNewTab": true, "suggestions": true },
  "appearance": { "themeMode": "system", "palette": "better-start-light", "visualStyle": "native", "layout": "classic" },
  "privacy": { "weather": false, "geocoding": false, "sync": false, "tabSearch": false, "bookmarkSearch": false },
  "commands": { "custom": {}, "deleted": [], "order": [] },
  "workspaces": { "activeId": "default", "items": [] },
  "launchGroups": [],
  "widgets": {},
  "shortcuts": { "openPalette": "Mod+Shift+K", "openSettings": "Mod+Shift+," }
}
```

Sections omitted in a v2 document are filled with defaults. Defaults are
documented in [`../src/core/defaults.js`](../src/core/defaults.js).

### Platform-specific search

- **Chrome/Firefox extensions:** `search.engine` and `search.customEngines` are
  preserved for compatibility but extension builds do not use them for ordinary
  general web searches. General queries use the browser's configured default
  search provider via the Search API (`search` permission), and provider controls
  are hidden in extension settings. Site-specific commands (`searchTemplate`),
  bangs, nested commands, paths and direct URLs are unaffected.
- **Standalone:** `search.engine` and `search.customEngines` select the configured
  general search provider as before.

### Browser sync storage limits

Configuration in browser sync is represented as committed Base64 UTF-8 chunks
plus a manifest (`v2.sync.manifest`), using Chrome/Firefox sync quotas
(approximately 100 KiB total, 8 KiB per item, 512 items). Writes preflight
actual serialized UTF-8 byte sizes and fail with `storage.sync_capacity` rather
than truncating data when a configuration is too large. Near-quota and
over-quota writes preserve the previous committed generation. Local personal
data and background media never enter sync.

See [Storage architecture](storage-architecture.md) for authoritative backend selection, recovery guarantees and cross-device limits.

### Notable limits

| Item                              | Limit              |
| --------------------------------- | ------------------ |
| Import file size                  | 1 MiB              |
| Custom commands                   | 500                |
| Workspaces                        | 50                 |
| Launch groups / items per group   | 50 / 50            |
| Custom search engines             | 50                 |
| Bangs                             | 100                |
| Aliases / suggestions per command | 10 / 12            |
| Notes text                        | 100,000 characters |
| Todos / countdowns / reading list | 500 / 50 / 200     |
| Local image / video files         | 25 MB / 100 MB     |
| Weather cache entries             | 8 (30-minute TTL)  |

## Commands

```json
{
  "custom": {
    "repo": {
      "name": "Repository",
      "url": "https://github.com/{1}/{2}",
      "aliases": ["repo-open"],
      "suggestions": ["g"],
      "category": "Development"
    },
    "t": {
      "name": "Translate",
      "url": "https://www.deepl.com/translator",
      "searchTemplate": "#en/tr/{}"
    }
  },
  "deleted": ["u"],
  "order": ["g", "repo"]
}
```

- Built-in commands are immutable; a key in `custom` overrides a built-in.
- `deleted` hides/removes a built-in unless a custom entry uses that key.
- Templates accept only `{}` (single query, legacy behavior), positional `{1}`…
  `{n}` and optional `{n?}`. No expressions or code.
- Relative templates (`?q={}`, `/search?q={}`, `#en/tr/{}`) resolve against the
  command `url`; placeholders are encoded before URL resolution so delimiters
  are preserved.
- Path navigation (`g/user/repo`) encodes path segments without double-encoding.
- Aliases are validated for collisions; a command key always wins over an alias.
- Nested keys such as `g.i` may set `parent: "g"` (or are inferred from the
  dotted prefix); nested commands are resolved before fallback search.

## Workspaces and inheritance

Resolution order for effective config:

1. Global config
2. Active workspace overrides (`palette`, `themeMode`, `layout`,
   `layoutConfig`, partial `background`, `widgets[*].enabled`)
3. Commands: built-ins (minus deleted) → global custom → workspace extra →
   workspace overrides; workspace `hidden` hides from the grid while remaining
   searchable; `order` controls stable ordering.

Workspace deletion never deletes global commands or data. A workspace with
empty overrides behaves like the global configuration.

## Export / import

- **Export** produces deterministic JSON (`stableStringify`, sorted object keys).
  Background media is never included. Local personal data (notes/tasks/etc.) is
  excluded unless you explicitly choose the local-data option in Settings → Data.
- **Import** parses and validates the entire document before writing anything.
  Invalid imports leave the current configuration untouched and show errors.
- Import accepts v2 documents, optional `localData` wrappers, and legacy v1
  exports/flat snapshots.
- Import always preserves the current storage backend (`local` stays local;
  `sync` stays sync) and cannot enable sync, weather, geocoding, remote
  suggestions/favicons, or optional permission features that were previously
  off. Those require separate informed actions in settings.
- A theme-only JSON format (`kind: "better-start-theme"`, `schemaVersion: 1`,
  `appearance` subset) is used by the theme editor import/export.

## Legacy migration (v1 → v2)

Legacy keys (`theme`, `defaultSearch`, `newTab`, `focusPage`, `pageTitle`,
`weather*`, `clock*`, `commandsColumns`, `customCommands`, `deletedCommands`,
`commandsOrder`, `customTheme*`, `customSearchEngines`) are migrated once:

- Theme names map to v2 palette/themeMode; custom colors map to
  `appearance.custom`.
- Search engine, custom engines, controls and command data are preserved.
- Weather is disabled unless an explicit `weatherEnabled` boolean exists in
  legacy data (preserving existing preferences).
- Legacy sync data migrates to chunked committed sync generations transparently
  and keeps original legacy keys untouched.
- Original legacy keys are **not deleted**; they remain as a fallback. A v1
  dataset that lived in sync storage migrates to the sync backend (preserving
  prior syncing); local v1 data migrates to local.
- Migration validation failure preserves legacy data and starts with defaults,
  recording a recovery entry.

## Standalone declarative configuration

For static deployments, configure via a same-origin JSON file:

```html
<meta name="better-start-config" content="./better-start-config.json" /> <meta name="better-start-readonly" content="true" />
```

or via URL parameters: `?config=./better-start-config.json&readonly=1`.

- Default is **read-only** (settings controls disabled; writes rejected).
- `readonly=0` / `<meta name="better-start-readonly" content="false">` imports
  the validated config into local editable storage at startup.
- Only same-origin URLs are accepted. No remote configuration subscriptions.
- Standalone builds support subdirectory hosting because all asset paths and
  config fetches are relative to the page URL.
- A valid example is shipped in the standalone build as
  `better-start-config.example.json` and at
  [`../src/better-start-config.example.json`](../src/better-start-config.example.json).

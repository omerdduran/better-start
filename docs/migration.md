# Migration & Upgrade Guide

## From v1.x to v2.0.0

Upgrading requires no manual import. On first launch v2 reads legacy v1 keys
from both local and sync storage, converts them to the v2 configuration schema,
validates the result, and saves it.

### What is preserved

- Theme choice (system/light/dark/Catppuccin/high-contrast/custom colors)
- Default search engine and custom search engines
- “Open in new tab”, focus-page preference, page title, hover-only settings button
- Clock settings (format, date, seconds, world clocks)
- Explicit weather settings (location, °F, humidity/wind/UV toggles)
- Custom commands, deleted built-in commands, command order, grid columns

### Behavior changes

- Weather is disabled for new installs and for legacy datasets where no
  explicit `weatherEnabled` value was stored. Explicit legacy preferences are
  preserved.
- Existing sync-backed v1 data migrates into the sync backend (preserving
  existing cross-device behavior); local-only v1 data migrates to local.
- Legacy v1 keys are intentionally left untouched as a fallback and are not
  deleted. They are ignored once `v2.config` exists. If legacy data lived in
  browser sync, the migrated v2 configuration is stored as chunked committed
  sync generations; local legacy data migrates to local storage.
- Settings UI is reorganized into sections; command editor now supports
  aliases, nested commands, parameterized templates and preview. Existing v1
  commands continue to resolve with the same `key`, `url` and `searchTemplate`
  behavior (`g`, `g/user`, `r term`, `t text`, `t-de text`, `0 3000`).

### Safety guarantees

- Migration validates the converted configuration before writing.
- If migration cannot produce a valid configuration, the original legacy data
  is left untouched, defaults are shown, and a recovery notice is displayed.
- If v2 configuration or local data is corrupted, the damaged payload is
  copied to a recovery key (`v2.corrupt.config` / `v2.corrupt.local`) and the
  original is not deleted automatically.
- Interrupted migrations are safe to retry: v2 is only treated as migrated once
  `v2.config` exists and validates; legacy keys remain available.

### Manual export/import

Settings → Data exports a stable JSON document. Legacy v1 exports (with
`settings` wrapper or flat legacy keys) are accepted by import and migrated
automatically. Invalid imports never partially overwrite existing settings.
Imports preserve your current storage backend and do not silently enable
sync, weather, geocoding or optional permission features that were previously
off; enable those separately in settings.

## Storage keys (v2)

| Key                                                        | Area                                    | Content                                                                                                          |
| ---------------------------------------------------------- | --------------------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| `v2.config`                                                | local **or** sync (exactly one backend) | Full validated configuration                                                                                     |
| `v2.local`                                                 | local only                              | Notes, todos, countdowns, reading list, Pomodoro/stopwatch/timer, weather cache                                  |
| `v2.meta`                                                  | local only                              | Backend marker and migration timestamp                                                                           |
| `v2.corrupt.config` / `v2.corrupt.local` / `v2.corrupt.tx` | local only                              | Recovery copies of invalid data or invalid/conflicting transaction journals                                      |
| `v2.tx`                                                    | local only                              | Transaction journal with owned snapshots (v2 metadata; v1 compatible); removed after commit or complete recovery |
| `v2.sync.manifest` / `v2.sync.chunk.*`                     | sync only (when sync active)            | Committed chunked configuration generations and fallback reference                                               |

Existing candidate data in single-document sync `v2.config` is read and
migrated automatically to the chunked representation; local `v2.config` and
`v2.local` remain compatible.

Enabling Browser synchronization writes a committed chunked sync generation
and removes the local config copy; disabling writes the config back to local
and removes sync records. Backend selection is always read from persistent
authoritative metadata inside the cross-context lock; ordinary edits and saves
never switch backends, and only the explicit sync enable/disable action does.
Local personal data never moves. Cross-tab writes in one browser profile are
serialized with Web Locks; multi-key changes use a scoped local rollback journal
and recover on restart after interruption, preserving the journal while sync is
temporarily unavailable and preserving newer sync generations from other
devices as a flagged conflict. Sync across different devices is ultimately
browser-provided last-committed-wins, not a distributed atomic transaction. See
[Storage Architecture](./storage-architecture.md).

## Rollback

Because legacy v1 keys remain untouched, downgrading to v1.2.4 will read the
old flat keys. Changes made in v2 after migration are not written back to v1
keys; export your v2 configuration before downgrading if needed. Existing v2
candidate local data remains readable after upgrade; changing sync storage back
to a pre-chunking candidate is not supported—export a backup before downgrading.

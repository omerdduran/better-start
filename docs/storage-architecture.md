# Storage Architecture

Better Start keeps configuration and personal data separate and local-first. This
document describes the storage guarantees and their limits.

## Storage layout

| Key                                                       | Area                               | Purpose                                                                                |
| --------------------------------------------------------- | ---------------------------------- | -------------------------------------------------------------------------------------- |
| `v2.meta`                                                 | local only                         | Authoritative backend marker (`local` or `sync`).                                      |
| `v2.config`                                               | local or sync (one active backend) | Validated configuration document. Stored only locally while local backend is selected. |
| `v2.local`                                                | local only                         | Notes, todos, countdowns, reading list, timers, weather cache. Never synchronized.     |
| `v2.sync.manifest` / `v2.sync.chunk.<generation>.<index>` | sync only                          | Committed Base64 UTF-8 configuration generations and fallback reference.               |
| `v2.tx`                                                   | local only                         | Prepared transaction journal with owned record snapshots.                              |
| `v2.corrupt.*`                                            | local only                         | Preserved invalid configuration, local data, or journal payloads.                      |
| Legacy v1 keys                                            | local and sync                     | Read once for migration and intentionally left untouched.                              |

Local media files live in IndexedDB and never enter configuration storage.

## Authoritative backend selection

The persisted `v2.meta` marker plus the selected backend's readable configuration
is the only source of truth. Every mutation acquires the cross-context lock and
then recomputes authoritative backend selection from storage before reading,
modifying, or writing. Cached instance state (`backend`, `config`, `meta`) is
updated from that authoritative read and is never used to decide where a write
goes.

- Ordinary mutations (`updateConfig`, `saveConfig`, `replaceConfig`,
  `updateLocalData`, `saveLocalData`) preserve the authoritative backend. They
  cannot switch between local and sync storage.
- `setBackend` / `setSyncEnabled` is the explicit API for user-requested backend
  switches. Only this path moves configuration between local and sync storage.
- `resetConfig` intentionally resets to the local backend and removes synced
  configuration.
- Complete-document saves (`saveConfig`) preserve authoritative privacy
  decisions, including sync selection, so a stale document cannot re-enable
  sync or revert newer privacy choices.
- Storage change notifications are hints for read reconciliation only. A
  delayed, missing, or out-of-order event cannot make a stale context write to a
  backend another context disabled.

If synchronization is selected but temporarily unreadable, mutations fail with
`storage.sync_unavailable` rather than falling back to defaults or writing a
local copy that would later be overwritten.

## Mutation flow and locking

1. Acquire the cross-context exclusive Web Lock (or an in-process mutex fallback
   for environments without Web Locks).
2. Resolve any pending transaction journal.
3. Read authoritative metadata and configuration from storage.
4. Apply a small field-level mutation or validated replacement.
5. Write through the authoritative backend (sync writes commit a new generation
   via the manifest last).
6. Update in-memory state and notify subscribers.

All storage mutations, imports, resets, backend switches, recovery, and
reconciliation use the same lock. There is no per-operation backend switching
and normal operations do not probe sync availability again after startup.

## Synchronized generations

Synchronized configuration is stored as Base64-encoded UTF-8 JSON chunks plus a
manifest that records the active generation, chunk count, byte length, SHA-256
digest, update timestamp, and previous valid generation reference. A new
generation is written chunk-first and committed by writing the manifest last.
The previously valid generation is retained as fallback; incomplete latest
generations fall back to it with a warning. Quota preflight enforces per-item,
total-byte, and item limits before committing and reports actionable
`storage.sync_capacity` errors without truncating configuration. Local personal
data never enters sync keys. Chunk cleanup is best-effort after a committed
manifest; orphan chunks are removed on the next write or startup migration.

## Journal lifecycle and crash recovery

Multi-key operations (backend switches, imports with local data, resets, and
metadata-only backend selection) run inside `runTransaction`:

1. Capture only owned records: local keys explicitly owned by the operation and,
   when applicable, all synchronized configuration keys.
2. Write a version-2 `prepared` journal containing the transaction id, owned
   keys, sync mode (`write`/`delete`/`none`), and owned snapshots.
3. Execute writes. Sync manifests written inside a transaction carry the journal
   id so recovery can identify its own uncommitted generation.
4. Mark the journal `committed`, then remove it. A leftover committed marker is
   cleared on the next startup without rolling back.

On startup, sync availability is probed before recovery. Recovery validates the
journal and any sync snapshot, marks the journal `recovering`, restores owned
records idempotently (removing transaction-created keys and writing snapshot
keys, chunks before manifest), and only then removes the journal. Recovery never
touches legacy keys or unrelated local records such as local personal data not
owned by the transaction.

- **Local-only journals** recover in standalone and local mode without sync.
- **Sync-requiring journals** preserve the journal and fail with
  `storage.recovery_pending` when sync is temporarily unavailable. All
  mutations from any context are blocked until recovery succeeds; retry after
  sync returns is idempotent.
- **Unsupported sync** is distinguished from temporary unavailability: a
  standalone environment never performs sync writes and local-only transactions
  recover normally.
- **Conflicts** with a newer synchronized generation from another device are
  detected by manifest/tx identity. The newer sync generation is preserved,
  local owned state is restored, the journal is copied to `v2.corrupt.tx`, and
  `storage.recovery_conflict` is reported instead of claiming success.
- **Invalid journals** are copied to `v2.corrupt.tx`, removed from active duty,
  and reported as `storage.tx_invalid`.
- **Interrupted rollback/recovery** leaves the journal in storage. Repeated
  attempts converge to the exact previous committed physical state.
- **Quota failures** during recovery leave the journal for retry.
- **Missing synchronized chunks** in a recovery snapshot fail explicitly with
  `storage.recovery_failed` and preserve the journal and current storage rather
  than silently skipping sync or reporting success.

Version-1 journals produced by the 2.0.0 release candidate are still read. Their
full-area snapshots are scoped conservatively using the operation type, so
interrupted local-to-sync and sync-to-local switches recover synchronized data
in both directions.

## Import behavior and privacy capability changes

Imports are validated, then applied transactionally on the authoritative backend
with local data kept local. An import cannot change the storage backend and
cannot enable sync, weather, geocoding, remote suggestions/favicons, or optional
permission features that were off in the authoritative configuration. Warnings
report each preserved or disabled capability. Enabling those capabilities
requires explicit user action in settings after import. Export can optionally
include local personal data, and imports with local data roll back both config
and local data together on failure.

## Known consistency limitations

- Browser sync transport is eventually consistent and last-committed-wins across
  devices; there is no distributed transaction across physical devices. A newer
  generation observed during recovery is preserved and flagged rather than
  overwritten.
- Cross-context locking and crash recovery apply to one browser profile using
  the shared local journal; they do not coordinate writes from another device
  that happen concurrently.
- Standalone hosting on a shared origin (such as a GitHub Pages project site)
  shares origin storage with other applications on that origin. Better Start
  namespaces its keys under `betterStart:` but browsers do not isolate
  localStorage or IndexedDB per path; use a dedicated origin for strict
  isolation.
- Local-only legacy v1 keys and corrupt recovery copies are retained for user
  safety and are not cleaned automatically.

# Migrations

## Principles

1. Never delete previous user data until migration has succeeded and the result
   validates.
2. Migrations are deterministic and repeatable.
3. Original legacy keys remain untouched as a fallback.
4. Failure leaves the user on validated defaults with a recovery record, not a
   partially overwritten state.
5. Local personal data never moves into sync storage.

## v1 → v2 (schemaVersion 2)

Implemented in `src/core/migrations.js` and triggered by
`StorageService.init()`:

- Reads legacy keys from both `sync` and `local` (per-key sync preference, local
  fallback).
- Converts legacy theme, search, new-tab/focus, page-title, weather, clock,
  command and custom-theme fields into a complete v2 config.
- Validates with `validateConfig()`. On failure: preserves recovery data
  (`v2.corrupt.config`) and starts with defaults.
- Chooses backend: if legacy data existed in sync and sync is available, writes
  a committed chunked sync generation and sets `privacy.sync=true` (preserves
  prior synced setup); otherwise writes local `v2.config`.
- If sync write fails during migration, explicitly falls back to local with a
  warning; legacy sync keys remain intact.
- Writes local `v2.meta` with backend and `migratedFromLegacy: true`.
- Second startup sees `v2.config`, validates it and does not re-run migration.

## v2 candidate (single-doc sync) — chunked sync storage

On init, sync storage with a legacy single `v2.config` document is validated,
re-written as committed chunked generations with manifest digest, and the old
single key is removed only after commit. Partial/incomplete chunk generations fall
back to the retained previous complete generation. Local `v2.config`/`v2.local`
remain compatible.

## Concurrency and transactions

- Cross-context writes acquire `navigator.locks` (`better-start-storage-v2`);
  tests/older contexts fall back to a shared in-process mutex keyed by backing
  storage.
- Every mutation resolves authoritative backend selection from persisted
  `v2.meta` and selected-backend configuration inside the lock. Ordinary
  mutations/imports preserve backend and privacy decisions; only explicit
  `setBackend`/`setSyncEnabled` switches backends.
- Version-2 `v2.tx` journals record owned local keys, sync involvement/mode and
  a transaction id embedded in new sync manifests. Recovery probes sync
  availability first, validates journal/sync snapshots, marks recovery in
  progress, restores only owned records idempotently, preserves unrelated local
  data and newer sync generations (reporting conflicts), retains the journal
  while sync is temporarily unavailable, and recovers legacy v1 journals.
- Imports preserve backend and sanitize newly-enabled network/permission flags;
  see `docs/configuration.md` and `docs/storage-architecture.md`.

## Future migrations

Add a new migration step keyed by target schema version, keep previous steps
pure/idempotent, update `SCHEMA_VERSION` in `src/core/defaults.js`, update the
JSON schema, and add unit + integration tests for both successful and failing
migrations. Never mutate legacy keys destructively.

# Build & Packaging

## Prerequisites

- Canonical build Node: **24.22.3** (pinned in `.nvmrc`); runtime supports Node 20+
- npm
- For packaging/verification scripts: Node builtins only (no external `zip`).

## Reproducibility boundary

ZIP entries are sorted with locale-independent code-unit ordering, timestamps
and permissions are fixed, and archives are written by the Node-builtin ZIP
writer. Two consecutive builds and independent source directories with
different `TZ`/`LANG` produce byte-identical ZIPs under the pinned Node/zlib
environment. Other Node/zlib versions can produce different compressed bytes
for identical extracted contents, so `scripts/package.mjs` writes
`artifacts/release/EXTRACTED-CONTENTS.sha256` (per-file SHA-256 manifest) and
`contentSha256` fields in `package-report.json`. Run
`npm run test:reproducibility` for the automated check. Nix builds use the
locked nixpkgs `nodejs_24` derivation; extracted content is compared separately
from compressed ZIP bytes.

## Commands

| Command                 | Purpose                                                                                      |
| ----------------------- | -------------------------------------------------------------------------------------------- |
| `npm run dev`           | Serve `src/` at `http://127.0.0.1:4173`                                                      |
| `npm run build`         | Build `dist/chrome`, `dist/firefox`, `dist/web` + deterministic ZIPs + `dist/SHA256SUMS`     |
| `npm run build:chrome`  | Build Chrome only                                                                            |
| `npm run build:firefox` | Build Firefox only                                                                           |
| `npm run build:web`     | Build standalone web only                                                                    |
| `npm run package`       | Build all, verify extracted archives, copy packages/checksums/report to `artifacts/release/` |
| `npm run icons`         | Regenerate PNG extension icons from `src/assets/icon.svg` using Playwright Chromium          |
| `./build.sh`            | Compatibility wrapper for `node scripts/build.mjs`                                           |

## Output layout

```
dist/
  chrome/                           Chrome unpacked extension (manifest.json at root)
  firefox/                          Firefox unpacked extension (manifest.json at root)
  web/                              Standalone static site
  better-start-chrome-2.0.0.zip
  better-start-firefox-2.0.0.zip
  better-start-web-2.0.0.zip
  SHA256SUMS
```

- Packages contain `LICENSE` and only production assets; no tests, scripts,
  docs, node_modules, repository metadata, package manifests or source maps.
- ZIPs use sorted entries and fixed timestamps for deterministic output.
- Chrome manifest is MV3; Firefox manifest is MV2 (existing extension id
  preserved); both require `storage` + `search` and optional `tabs` + `bookmarks`;
  web has no manifest and includes the example deployment config.
- Docker build stage pins `node:24.22.3-alpine`; nginx serves static contents.
- `scripts/package.mjs` extracts each ZIP into a uniquely generated temporary
  directory (cleaned up after verification), verifies required/forbidden entries
  and manifest versions, verifies `SHA256SUMS`, writes ZIP-independent
  `EXTRACTED-CONTENTS.sha256`, and writes
  `artifacts/release/package-report.json` including build Node/zlib environment.

## Manifest validation

`npm run validate:manifests` checks version alignment with `package.json`,
permission allow-lists (`storage` + `search` required; `tabs`/`bookmarks`
optional only; no host permissions; Firefox data-collection declaration), required manifest keys, CSP restrictions, icon/background
references, and Firefox gecko id preservation.

## Clean-room package check

```bash
npm run package
unzip -l dist/better-start-chrome-2.0.0.zip
unzip -d "$(mktemp -d)" dist/better-start-chrome-2.0.0.zip
```

Chrome: load `dist/chrome` or extracted package as unpacked extension.
Firefox: run `npx web-ext lint --source-dir dist/firefox`. The ZIP is an
unsigned development package; store installation requires Mozilla signing.

## Notes

- Build scripts are pure Node ESM and do not depend on `npm install`; Nix
  builds call them directly.
- PNG icons are committed under `src/assets/icons/`; `npm run icons` only needs
  to be rerun if `icon.svg` changes.

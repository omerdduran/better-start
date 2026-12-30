# Release Process

## Version updates

Update the version consistently in:

1. `package.json`
2. `manifests/chrome.json`
3. `manifests/firefox.json`
4. `CHANGELOG.md`
5. `README.md`, release notes and store materials

`npm run validate:manifests` fails if manifest versions diverge from
`package.json`.

## Checklist

- [ ] `npm ci` from the lockfile
- [ ] `npm run validate:manifests`
- [ ] `npm run verify` (lint, format, typecheck, unit, integration)
- [ ] `npm run test:e2e` (standalone + real Chrome extension)
- [ ] `npm run test:a11y`
- [ ] `npm run test:visual`
- [ ] `npm run test:reproducibility`
- [ ] `npm run test:firefox` when geckodriver/Firefox are available
- [ ] `npx web-ext lint --source-dir dist/firefox`
- [ ] `npm run benchmark`
- [ ] `npm run package` (extracts/verifies archives, writes checksums/report)
- [ ] Review `artifacts/release/package-report.json` and manually inspect
      representative screenshots
- [ ] Confirm packages contain no tests, scripts, docs, maps, node_modules or
      private files
- [ ] Confirm privacy, permission and compatibility docs match implementation
- [ ] Update release notes, upgrade guide and known limitations

## Packaging outputs

`npm run package` creates:

```
dist/better-start-chrome-2.0.0.zip
dist/better-start-firefox-2.0.0.zip
dist/better-start-web-2.0.0.zip
dist/SHA256SUMS
artifacts/release/<same zips>
artifacts/release/SHA256SUMS
artifacts/release/EXTRACTED-CONTENTS.sha256
artifacts/release/package-report.json
```

Byte-identical ZIPs are verified for the pinned canonical Node/zlib environment
(`.nvmrc`, Node 24.22.3); `EXTRACTED-CONTENTS.sha256` verifies package
contents independently of ZIP compression.

## GitHub Actions

- `ci.yml`: manifest validation, static checks, unit/integration, browser E2E,
  a11y, visual, packaging and Firefox lint on pull requests/main.
- `release.yml`: validates tag/version/commit alignment and runs the complete
  build/verification pipeline on version tags or manual dispatch; it uploads
  verification artifacts but never creates or edits a GitHub Release
  automatically.
- `pages.yml`: builds only the standalone web target and deploys `dist/web` to
  GitHub Pages on `main` (or manual dispatch).

All third-party Actions are pinned to commit SHAs. To publish a GitHub Release,
a maintainer verifies CI on the exact default-branch commit, creates an annotated
signed `vX.Y.Z` tag matching `package.json`, waits for the tag verification
workflow, and creates the release explicitly with the three ZIPs,
`SHA256SUMS` and `EXTRACTED-CONTENTS.sha256`. Never upload internal review
archives or private evidence as public release assets. Do not create duplicate
releases; check for an existing tag/release first.

## Store distribution

- Chrome package is MV3; Chrome Web Store signs on submission.
- Firefox package is MV2 and unsigned locally; Mozilla signs on AMO submission.
  Preserve gecko id `better-startpage@omerduran.dev`.
- Store listing preparation is kept separate from public release assets. No
  workflow submits to either extension store automatically.

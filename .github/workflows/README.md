# Workflows

- `ci.yml` runs manifest validation, static checks, unit/integration tests,
  Playwright standalone and Chrome extension E2E, accessibility audits, visual
  regression checks, packaging and Firefox `web-ext lint` on pull requests,
  pushes to `main` and manual dispatch.
- `release.yml` runs release verification on version tags and manual dispatch:
  it validates tag/version alignment, executes the full verification pipeline,
  builds deterministic packages and uploads them as workflow artifacts. It does
  not create or modify GitHub releases automatically. GitHub Releases are
  created explicitly by a maintainer from the verified artifacts for the exact
  tagged commit, preventing duplicate releases.
- `pages.yml` builds the standalone web target and deploys only `dist/web` to
  GitHub Pages on pushes to `main` and manual dispatch, with deployment limited
  to the `github-pages` environment.
- All third-party Actions are pinned to commit SHAs and the canonical build Node
  version is pinned in `.nvmrc` (Node 24.22.3).
- `dependabot.yml` updates development npm dependencies and GitHub Actions
  weekly/monthly.

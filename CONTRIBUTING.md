# Contributing to Better Start

Thanks for helping improve Better Start. The project is intentionally small,
dependency-free at runtime and focused on speed, privacy, keyboard-first UX and
maintainability.

## Before you start

- Read [AGENTS.md](AGENTS.md), [ARCHITECTURE.md](ARCHITECTURE.md) and
  [docs/development/](docs/development/).
- Search existing issues and discussions before opening a new one.
- For security issues, follow [SECURITY.md](SECURITY.md) instead of opening a
  public issue.
- By participating, you agree to follow the [Code of Conduct](CODE_OF_CONDUCT.md).

## Development setup

```bash
npm ci
npm run dev
```

Requirements: Node.js 20+ and npm. Browser tests use Playwright Chromium
(`npx playwright install chromium`).

## Making changes

1. Keep runtime dependencies at **zero**. Add a development dependency only
   when it clearly improves tooling/testing and document why.
2. Keep pure domain logic under `src/core/` free of DOM and browser API
   access so it stays unit-testable.
3. Never interpolate untrusted/user values into HTML strings. Use the helpers in
   `src/components/dom.js` (`h`, `textContent`, DOM APIs).
4. Validate any imported or persisted configuration through
   `src/core/validation.js` before writing.
5. Add or update tests:
   - Unit tests for pure logic (`tests/unit/`).
   - Integration tests for storage/services/platform (`tests/integration/`).
   - Playwright E2E for user flows (`tests/e2e/`).
   - Update visual snapshots only when the visual change is intentional
     (`UPDATE_SNAPSHOTS=1 npm run test:visual`) and review the images.
6. Keep user-facing strings in `src/locales/{en,tr,de}.js`; all three locales
   must have identical key sets.
7. Update documentation when behavior, schema, permissions or build outputs
   change.

## Quality checks

Before opening a pull request run:

```bash
npm run verify   # lint, format check, typecheck, unit + integration tests
npm run test:e2e
npm run test:a11y
npm run test:visual
npm run package
```

If a check cannot run in your environment (for example a browser is
unavailable), state that clearly in the pull request.

## Commit and pull request style

- Use clear, focused commits (Conventional Commits style such as
  `fix: ...`, `feat: ...`, `docs: ...` is welcome).
- One logical change per pull request when practical.
- Describe what changed, why, how it was tested, and any known limitations.
- Do not commit generated artifacts (`dist/`, `artifacts/`, `node_modules/`).
- Do not bump versions or publish releases unless a maintainer asks.

## Project scope

Out of scope for this project includes community command/theme marketplaces,
command packs, plugin SDKs, remote script execution, hosted sync services,
accounts, telemetry, AI features, feed/dashboard integrations and browsing
history collection. Please do not open pull requests adding these.

## License

By contributing, you agree that your contributions are licensed under the
project's existing MIT License. No CLA is required.

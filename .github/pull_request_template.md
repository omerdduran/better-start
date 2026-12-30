## Summary

<!-- What changed and why? -->

## Type

- [ ] Bug fix
- [ ] Feature
- [ ] Documentation
- [ ] Tooling / tests / build

## Verification

- [ ] `npm run verify`
- [ ] `npm run test:e2e` (when UI/browser behavior changed)
- [ ] `npm run test:a11y` (when UI changed)
- [ ] `npm run test:visual` (and reviewed intentional snapshot updates)
- [ ] `npm run package` (when build/packaging changed)

Notes on tests not run / environment limitations:

## Checklist

- [ ] Zero runtime dependencies added
- [ ] Configuration changes validated before persistence and backward compatible
- [ ] No untrusted HTML string interpolation added
- [ ] User-facing strings added to all locales (en/tr/de)
- [ ] Documentation updated if needed
- [ ] No generated artifacts or credentials committed
- [ ] Scope excludes marketplace/plugins/telemetry/remote code

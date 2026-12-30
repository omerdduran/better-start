# Security Policy

## Supported versions

| Version | Status                                         |
| ------- | ---------------------------------------------- |
| 2.0.x   | Current release line — receives security fixes |
| 1.x     | Legacy; upgrade to 2.0.x recommended           |

## Reporting a vulnerability

Please do **not** open a public issue for security vulnerabilities.

Use GitHub's private vulnerability reporting / security advisory feature on the
repository:

<https://github.com/omerdduran/better-start/security/advisories/new>

Include:

- A description of the issue and its impact.
- Steps to reproduce or a minimal proof of concept.
- Affected version, browser and operating system.
- Any suggested mitigation.

This is a volunteer-maintained open-source project; no response SLA is
guaranteed. Please allow reasonable time for a fix before public disclosure.

## Security model and guarantees

Better Start is designed so that user configuration cannot execute code:

- User configuration is declarative JSON only. Commands are URLs and string
  templates; there is no user JavaScript, plugin system, `eval`,
  `new Function` or remote executable code.
- URLs are restricted to `http://` and `https://`. `javascript:`, `data:`,
  `file:` and other schemes are rejected by validation and navigation helpers.
- Dynamic DOM content is created with `textContent` and DOM APIs rather than
  HTML string interpolation.
- Content Security Policy restricts scripts to extension-local files and allows
  remote connections only to the two optional, documented data endpoints.
- General browser search in extensions delegates to the Chrome/Firefox `search`
  API using the user's configured default provider; Better Start never replaces
  search preferences and does not add host permissions.
- Storage writes validate before persistence, serialize cross-context writes
  with Web Locks, resolve backend selection from authoritative persistent state
  inside the lock, and use a scoped recoverable local journal for multi-key
  transactions. Browser sync writes use committed chunk generations, preflight
  quota checks and conflict-preserving crash recovery.
- No inline scripts, no remote scripts, no remote fonts.
- Minimal permissions: `storage` and `search` required; `tabs`/`bookmarks`
  optional and requested only for the corresponding search features. No host
  permissions.
- Optional network requests are disabled by default.
- Extension packages contain no source maps, tests, development scripts or
  credentials.

## Out of scope

- Vulnerabilities in browsers, operating systems, optional third-party data
  providers (wttr.in, Open-Meteo) or websites opened through Better Start.
- Configuration files deliberately edited to contain invalid/malicious data
  beyond the validation and safe-rendering protections above (please still
  report bypasses).
- Denial of service against your own local browser profile.
- Cross-device browser sync conflict semantics are ultimately controlled by the
  browser sync service; Better Start provides deterministic local-profile
  serialization and safe generation commits, not distributed atomicity across
  physical devices.

## Dependency and release hygiene

Runtime has zero third-party dependencies. Development dependencies are pinned
via `package-lock.json`, checked by CI, and updated through Dependabot.
`npm run package` verifies archive contents and checksums.

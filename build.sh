#!/usr/bin/env bash
# Backwards-compatible entry point. Prefer `npm run build` / `npm run package`.
set -euo pipefail
cd "$(dirname "$0")"
if ! command -v node >/dev/null 2>&1; then
  echo "Node.js 20+ is required to build Better Start." >&2
  exit 1
fi
exec node scripts/build.mjs "$@"

# Installation & Deployment

## Chrome (unpacked / developer)

```bash
npm ci
npm run build:chrome
```

1. Open `chrome://extensions/`.
2. Enable **Developer mode**.
3. Click **Load unpacked** and select `dist/chrome`.
4. Open a new tab (or use the `bs` omnibox keyword).

Packaged ZIP: `dist/better-start-chrome-2.0.0.zip` (manifest at ZIP root).

## Firefox (temporary add-on / developer)

```bash
npm ci
npm run build:firefox
```

1. Open `about:debugging#/runtime/this-firefox`.
2. Click **Load Temporary Add-on…**.
3. Select `dist/firefox/manifest.json`.

Temporary add-ons are **unsigned** and disappear when Firefox closes. Store
distribution requires Mozilla signing; the package is unsigned and not a
store-signed installable release. The existing extension id
`better-startpage@omerduran.dev` is preserved.

Packaged ZIP: `dist/better-start-firefox-2.0.0.zip` (manifest at ZIP root).

Validate Firefox package:

```bash
npx web-ext lint --source-dir dist/firefox
```

## Standalone static website

```bash
npm ci
npm run build:web
node scripts/serve.mjs dist/web   # local preview at http://127.0.0.1:4173/
```

`dist/web/` contains `index.html`, `app.js`, `styles/`, `components/`, etc.
All asset paths are relative, so it works from a subpath. There is no backend
and no build-time environment variable required.

### Optional deployment configuration

Provide a same-origin JSON file and enable it explicitly in the deployed
`index.html`:

```html
<meta name="better-start-config" content="./better-start-config.json" />
<!-- optional: override the default read-only behavior -->
<meta name="better-start-readonly" content="true" />
```

or use URL parameters:

```
https://start.example/?config=./better-start-config.json
https://start.example/?config=./better-start-config.json&readonly=0
```

Read-only is the default. `readonly=0` validates and stores the config locally
as editable settings. Only same-origin URLs are accepted. See
[configuration.md](configuration.md).

### Docker

The Docker build uses the pinned `node:24.22.3-alpine` build stage and a minimal nginx runtime.

```bash
npm ci && npm run build:web
docker build -t better-start .
docker run --rm -p 8080:80 better-start
```

Or with Compose: `docker compose up --build`.

### Caddy

```bash
npm ci && npm run build:web
caddy run --config Caddyfile
```

Edit `root *` in `Caddyfile` to point at your deployed `dist/web` (or mounted
web root).

### Nginx static example

```nginx
server {
  listen 80;
  root /usr/share/nginx/html;
  index index.html;
  location / {
    try_files $uri $uri/ /index.html;
  }
}
```

### Nix

```bash
nix develop              # development shell with Node.js, Caddy, git, jq, curl
nix flake check          # validates outputs and builds the web package
nix build                # builds the standalone static site in ./result
```

`flake.lock` pins nixpkgs; `flake.nix` builds the web distribution with the
Node builtins-only build script (no npm install needed inside the Nix sandbox)
and exposes checks/devShell/package outputs.

### Subdirectory hosting

All asset paths are relative, so `dist/web` works under a path prefix such as
`https://example.test/start/`. Serve the directory at that prefix (for example
with Caddy `handle_path /start/*`) and use a relative deployment config URL.

### GitHub Pages

The live demo is deployed at <https://omerdduran.github.io/better-start/>.
Build with `npm run build:web`; the included `.github/workflows/pages.yml`
builds and deploys only `dist/web/` to the repository's project path on pushes
to `main` (or manual dispatch). No server configuration is required. Project
sites under one GitHub account share a browser origin; Better Start namespaces
its keys, but use a dedicated origin for strict isolation from other sites.

## Standalone limitations

- General search uses the configured/custom standalone engines; extension
  builds instead use the browser's default search provider through the Search API.
- No extension omnibox, open-tab search (`@`) or bookmark search (`#`).
- Browser syncing is unavailable; local storage/IndexedDB only.
- `open background tab` falls back to opening a new tab (browser limitation).
- Launch group "new window" behavior depends on popup blocker settings.
- Clearing site data deletes all local settings and media.
- Hosted standalone pages share localStorage/IndexedDB with other applications
  on the same origin; project-site hosting is not isolated per path.

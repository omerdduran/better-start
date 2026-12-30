import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

export function validateManifests({ root = ROOT, quiet = false } = {}) {
  const errors = [];
  const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
  const chrome = JSON.parse(fs.readFileSync(path.join(root, 'manifests/chrome.json'), 'utf8'));
  const firefox = JSON.parse(fs.readFileSync(path.join(root, 'manifests/firefox.json'), 'utf8'));
  const src = path.join(root, 'src');
  const check = (condition, message) => {
    if (!condition) errors.push(message);
  };

  check(chrome.version === pkg.version, `Chrome manifest version ${chrome.version} != package.json ${pkg.version}`);
  check(firefox.version === pkg.version, `Firefox manifest version ${firefox.version} != package.json ${pkg.version}`);
  check(chrome.manifest_version === 3, 'Chrome manifest must use MV3');
  check(
    firefox.manifest_version === 2,
    'Firefox manifest must use MV2 (preserves existing extension identity and event-page compatibility)'
  );
  check(
    JSON.stringify(chrome.permissions) === JSON.stringify(['storage', 'search']),
    'Chrome required permissions must be exactly ["storage","search"]'
  );
  check(
    JSON.stringify(firefox.permissions) === JSON.stringify(['storage', 'search']),
    'Firefox required permissions must be exactly ["storage","search"]'
  );
  check(!chrome.host_permissions && !firefox.host_permissions, 'No host permissions are allowed');
  check(
    JSON.stringify(chrome.optional_permissions?.slice().sort()) === JSON.stringify(['bookmarks', 'tabs']),
    'Chrome optional permissions must be ["tabs","bookmarks"]'
  );
  check(
    JSON.stringify(firefox.optional_permissions?.slice().sort()) === JSON.stringify(['bookmarks', 'tabs']),
    'Firefox optional permissions must be ["tabs","bookmarks"]'
  );
  check(chrome.chrome_url_overrides?.newtab === 'newtab.html', 'Chrome newtab override missing');
  check(firefox.chrome_url_overrides?.newtab === 'newtab.html', 'Firefox newtab override missing');
  check(chrome.omnibox?.keyword === 'bs', 'Chrome omnibox keyword must be bs');
  check(firefox.omnibox?.keyword === 'bs', 'Firefox omnibox keyword must be bs');
  check(
    chrome.background?.service_worker === 'background.js' && chrome.background?.type === 'module',
    'Chrome background must be module service worker background.js'
  );
  check(
    JSON.stringify(firefox.background?.scripts) === JSON.stringify(['background-loader.js']) && firefox.background?.persistent === false,
    'Firefox background must be non-persistent loader event page'
  );
  check(firefox.browser_specific_settings?.gecko?.id === 'better-startpage@omerduran.dev', 'Firefox gecko id must be preserved');
  const dataCollection = firefox.browser_specific_settings?.gecko?.data_collection_permissions;
  check(
    JSON.stringify(dataCollection?.required) === JSON.stringify(['none']),
    'Firefox data_collection_permissions.required must be ["none"]'
  );
  check(
    JSON.stringify(dataCollection?.optional?.slice().sort()) === JSON.stringify(['locationInfo', 'searchTerms']),
    'Firefox optional data collection must declare locationInfo and searchTerms for opt-in features'
  );
  const chromeCsp = chrome.content_security_policy?.extension_pages ?? '';
  const firefoxCsp = firefox.content_security_policy ?? '';
  for (const [name, csp] of [
    ['Chrome', chromeCsp],
    ['Firefox', firefoxCsp]
  ]) {
    check(csp.includes("script-src 'self'"), `${name} CSP must restrict scripts to self`);
    check(!/unsafe-eval/.test(csp), `${name} CSP must not allow unsafe-eval`);
    check(!/script-src[^;]*unsafe-inline/.test(csp), `${name} CSP must not allow inline scripts`);
    check(!/script-src[^;]*https?:/.test(csp), `${name} CSP must not allow remote scripts`);
    check(csp.includes("object-src 'none'"), `${name} CSP must set object-src none`);
  }
  const referenced = new Set([
    'newtab.html',
    'index.html',
    'background.js',
    'background-loader.js',
    ...Object.values(chrome.icons ?? {}),
    ...Object.values(firefox.icons ?? {})
  ]);
  for (const file of referenced) {
    check(fs.existsSync(path.join(src, file)), `Referenced file missing in src: ${file}`);
  }
  if (!quiet) {
    console.log('Manifest validation:');
    console.log(`  Chrome MV${chrome.manifest_version} v${chrome.version}`);
    console.log(`  Firefox MV${firefox.manifest_version} v${firefox.version}`);
    console.log(`  Required permissions: storage, search`);
    console.log(`  Optional permissions: tabs, bookmarks`);
    console.log(errors.length ? `  Errors: ${errors.length}` : '  Result: PASS');
    for (const error of errors) console.log(`  - ${error}`);
  }
  return { ok: errors.length === 0, errors, chrome, firefox, pkg };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const result = validateManifests();
  if (!result.ok) process.exit(1);
}

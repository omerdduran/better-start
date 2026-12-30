import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { readZip } from './zip.mjs';
import { build } from './build.mjs';
import { validateManifests } from './validate-manifests.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIST = path.join(ROOT, 'dist');
const ARTIFACTS = path.join(ROOT, 'artifacts');
const RELEASE = path.join(ARTIFACTS, 'release');
const TEST_RESULTS = path.join(ARTIFACTS, 'test-results');
const TEMP_ROOT = fs.mkdtempSync(path.join(os.tmpdir(), 'better-start-package-'));

function sha256(buffer) {
  return crypto.createHash('sha256').update(buffer).digest('hex');
}

const { version } = build(['chrome', 'firefox', 'web']);
const manifestCheck = validateManifests({ quiet: true });
const report = {
  generatedAt: new Date().toISOString(),
  version,
  buildEnvironment: { node: process.version, zlib: process.versions.zlib, platform: `${process.platform}-${process.arch}` },
  targets: [],
  checksums: {},
  validation: { manifests: manifestCheck.ok, errors: manifestCheck.errors },
  extracted: []
};
const forbiddenPatterns = [
  /(^|\/)node_modules(\/|$)/,
  /(^|\/)\.git(\/|$)/,
  /(^|\/)tests(\/|$)/,
  /(^|\/)scripts(\/|$)/,
  /(^|\/)docs(\/|$)/,
  /(^|\/)artifacts(\/|$)/,
  /(^|\/)package-lock\.json$/,
  /(^|\/)package\.json$/,
  /(^|\/)\.DS_Store$/,
  /\.map$/
];

fs.mkdirSync(RELEASE, { recursive: true });
fs.mkdirSync(TEST_RESULTS, { recursive: true });
const logLines = ['Better Start package verification'];
const CONTENT_MANIFESTS = [];

for (const target of ['chrome', 'firefox', 'web']) {
  const zipName = `better-start-${target}-${version}.zip`;
  const zipPath = path.join(DIST, zipName);
  const buffer = fs.readFileSync(zipPath);
  const checksum = sha256(buffer);
  report.checksums[zipName] = { sha256: checksum, bytes: buffer.length };
  const entries = readZip(buffer);
  const names = entries.map((entry) => entry.name);
  const errors = [];
  if (!names.includes('LICENSE')) errors.push('LICENSE missing');
  if (!names.includes('index.html')) errors.push('index.html missing');
  if (target !== 'web') {
    if (!names.includes('manifest.json')) errors.push('manifest.json not at zip root');
    if (!names.includes('newtab.html')) errors.push('newtab.html missing');
    const manifest = JSON.parse(entries.find((entry) => entry.name === 'manifest.json').data.toString('utf8'));
    if (manifest.version !== version) errors.push(`manifest version mismatch: ${manifest.version}`);
    if (target === 'chrome' && manifest.manifest_version !== 3) errors.push('Chrome package not MV3');
    if (target === 'firefox' && manifest.manifest_version !== 2) errors.push('Firefox package not MV2');
  }
  for (const name of names) {
    if (forbiddenPatterns.some((pattern) => pattern.test(name))) errors.push(`forbidden file in package: ${name}`);
  }
  // Verify extraction into a clean directory.
  const cleanDir = path.join(TEMP_ROOT, target);
  fs.mkdirSync(cleanDir, { recursive: true });
  for (const entry of entries) {
    const dest = path.join(cleanDir, entry.name);
    if (!dest.startsWith(cleanDir + path.sep)) {
      errors.push(`unsafe path in zip: ${entry.name}`);
      continue;
    }
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.writeFileSync(dest, entry.data);
  }
  for (const required of target === 'web'
    ? ['index.html', 'app.js', 'styles/main.css']
    : ['manifest.json', 'newtab.html', 'index.html', 'background.js', 'assets/icons/icon128.png']) {
    if (!fs.existsSync(path.join(cleanDir, required))) errors.push(`extracted file missing: ${required}`);
  }
  // Verify standalone has no manifest / extension-only APIs required at load.
  if (target === 'web' && fs.existsSync(path.join(cleanDir, 'manifest.json'))) errors.push('web package must not include manifest.json');
  report.targets.push({
    target,
    zip: zipName,
    bytes: buffer.length,
    files: entries.length,
    sha256: checksum,
    ok: errors.length === 0,
    errors
  });
  report.extracted.push({ target, verified: true, files: entries.length });
  // Independent extracted-content manifest (stable regardless of ZIP encoder/zlib).
  const contentLines = [];
  const walk = (dir, base = dir) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true }).sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0))) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(full, base);
      else contentLines.push(`${sha256(fs.readFileSync(full))}  ${target}/${path.relative(base, full).replaceAll(path.sep, '/')}`);
    }
  };
  walk(cleanDir);
  const contentManifest = `${contentLines.join('\n')}\n`;
  report.targets[report.targets.length - 1].contentSha256 = sha256(Buffer.from(contentManifest));
  report.targets[report.targets.length - 1].contentFiles = contentLines.length;
  CONTENT_MANIFESTS.push(contentManifest.trimEnd());
  logLines.push(
    `${target}: ${zipName} ${buffer.length} bytes ${entries.length} files sha256=${checksum} ${errors.length ? `FAIL ${errors.join('; ')}` : 'PASS'}`
  );
  if (errors.length) report.validation.errors.push(...errors);
  // Copy release artifacts
  fs.copyFileSync(zipPath, path.join(RELEASE, zipName));
}

// Verify SHA256SUMS file
const sumsText = fs.readFileSync(path.join(DIST, 'SHA256SUMS'), 'utf8');
let sumsOk = true;
for (const line of sumsText.trim().split('\n')) {
  const [hash, name] = line.split(/\s+/);
  const actual = sha256(fs.readFileSync(path.join(DIST, name)));
  if (hash !== actual) {
    sumsOk = false;
    logLines.push(`SHA256SUMS mismatch for ${name}`);
  }
}
report.checksumsFileOk = sumsOk;
fs.copyFileSync(path.join(DIST, 'SHA256SUMS'), path.join(RELEASE, 'SHA256SUMS'));
fs.writeFileSync(path.join(RELEASE, 'EXTRACTED-CONTENTS.sha256'), `${CONTENT_MANIFESTS.join('\n')}\n`);
fs.writeFileSync(path.join(RELEASE, 'package-report.json'), `${JSON.stringify(report, null, 2)}\n`);
fs.writeFileSync(path.join(TEST_RESULTS, 'package-verification.txt'), `${logLines.join('\n')}\n`);
fs.rmSync(TEMP_ROOT, { recursive: true, force: true });
console.log(logLines.join('\n'));
if (!sumsOk || report.validation.errors.length) process.exit(1);

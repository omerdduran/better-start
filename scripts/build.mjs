import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { createZip } from './zip.mjs';
import { validateManifests } from './validate-manifests.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SRC = path.join(ROOT, 'src');
const DIST = path.join(ROOT, 'dist');
const ALL_TARGETS = ['chrome', 'firefox', 'web'];

function copyDir(srcDir, destDir) {
  fs.mkdirSync(destDir, { recursive: true });
  for (const entry of fs.readdirSync(srcDir, { withFileTypes: true })) {
    if (entry.name === '.DS_Store') continue;
    const srcPath = path.join(srcDir, entry.name);
    const destPath = path.join(destDir, entry.name);
    if (entry.isDirectory()) copyDir(srcPath, destPath);
    else fs.copyFileSync(srcPath, destPath);
  }
}

function listFiles(dir, base = dir) {
  const out = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...listFiles(full, base));
    else out.push({ path: full, name: path.relative(base, full).replaceAll(path.sep, '/') });
  }
  return out.sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
}

function sha256(buffer) {
  return crypto.createHash('sha256').update(buffer).digest('hex');
}

function writeChecksums() {
  const zips = fs
    .readdirSync(DIST)
    .filter((name) => /^better-start-.*\.zip$/.test(name))
    .sort();
  const lines = zips.map((name) => `${sha256(fs.readFileSync(path.join(DIST, name)))}  ${name}`);
  fs.writeFileSync(path.join(DIST, 'SHA256SUMS'), `${lines.join('\n')}\n`);
}

export function build(targets = ALL_TARGETS) {
  const manifestCheck = validateManifests({ quiet: true });
  if (!manifestCheck.ok) {
    console.error('Manifest validation failed:');
    for (const error of manifestCheck.errors) console.error(`  - ${error}`);
    throw new Error('Manifest validation failed');
  }
  const version = manifestCheck.pkg.version;
  fs.mkdirSync(DIST, { recursive: true });
  for (const target of targets) {
    if (!ALL_TARGETS.includes(target)) throw new Error(`Unknown build target: ${target}`);
    const outDir = path.join(DIST, target);
    fs.rmSync(outDir, { recursive: true, force: true });
    copyDir(SRC, outDir);
    fs.copyFileSync(path.join(ROOT, 'LICENSE'), path.join(outDir, 'LICENSE'));
    if (target === 'chrome') {
      fs.copyFileSync(path.join(ROOT, 'manifests/chrome.json'), path.join(outDir, 'manifest.json'));
      fs.rmSync(path.join(outDir, 'better-start-config.example.json'), { force: true });
    } else if (target === 'firefox') {
      fs.copyFileSync(path.join(ROOT, 'manifests/firefox.json'), path.join(outDir, 'manifest.json'));
      fs.rmSync(path.join(outDir, 'better-start-config.example.json'), { force: true });
    } else {
      // Standalone: no manifest must ship.
      fs.rmSync(path.join(outDir, 'manifest.json'), { force: true });
      fs.copyFileSync(path.join(ROOT, 'src/better-start-config.example.json'), path.join(outDir, 'better-start-config.example.json'));
    }
    // Safety: never include tests/scripts/dev artifacts.
    for (const forbidden of ['node_modules', 'tests', 'scripts', 'docs', '.git', 'artifacts', 'package.json', 'package-lock.json']) {
      fs.rmSync(path.join(outDir, forbidden), { recursive: true, force: true });
    }
    const files = listFiles(outDir);
    const zipEntries = files.map((file) => ({ name: file.name, data: fs.readFileSync(file.path) }));
    const zipBuffer = createZip(zipEntries);
    const zipName = `better-start-${target}-${version}.zip`;
    fs.writeFileSync(path.join(DIST, zipName), zipBuffer);
    console.log(`Built ${target}: ${files.length} files, ${(zipBuffer.length / 1024).toFixed(1)} KiB zip -> dist/${zipName}`);
  }
  writeChecksums();
  return { version, targets };
}

const args = process.argv.slice(2);
const requested = args.length ? args : ALL_TARGETS;
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    build(requested);
  } catch (error) {
    console.error(error.message);
    process.exit(1);
  }
}

#!/usr/bin/env node
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { readZip } from './zip.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT_DIR = path.join(ROOT, 'artifacts/reports');
fs.mkdirSync(OUT_DIR, { recursive: true });
const SOURCE_ENTRIES = ['src', 'scripts', 'manifests', 'package.json', 'LICENSE', '.nvmrc'];

function sha256(buffer) {
  return crypto.createHash('sha256').update(buffer).digest('hex');
}

function copySource(dest) {
  fs.mkdirSync(dest, { recursive: true });
  for (const entry of SOURCE_ENTRIES) {
    const source = path.join(ROOT, entry);
    const target = path.join(dest, entry);
    if (fs.statSync(source).isDirectory()) fs.cpSync(source, target, { recursive: true });
    else fs.copyFileSync(source, target);
  }
}

function buildIn(dir, env) {
  const result = spawnSync(process.execPath, ['scripts/build.mjs'], {
    cwd: dir,
    env: { ...process.env, ...env },
    encoding: 'utf8'
  });
  if (result.status !== 0) throw new Error(`Build failed in ${dir}: ${result.stderr || result.stdout}`);
  const dist = path.join(dir, 'dist');
  const zips = fs
    .readdirSync(dist)
    .filter((name) => name.endsWith('.zip'))
    .sort();
  const zipHashes = {};
  const contentHashes = {};
  for (const zipName of zips) {
    const buffer = fs.readFileSync(path.join(dist, zipName));
    zipHashes[zipName] = { bytes: buffer.length, sha256: sha256(buffer) };
    const entries = readZip(buffer).sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
    const manifest = entries.map((entry) => `${sha256(entry.data)}  ${entry.name}`).join('\n') + '\n';
    contentHashes[zipName] = {
      files: entries.length,
      manifestSha256: sha256(Buffer.from(manifest)),
      entries: Object.fromEntries(entries.map((entry) => [entry.name, sha256(entry.data)]))
    };
  }
  return { zipHashes, contentHashes };
}

function contentOnly(result) {
  return Object.fromEntries(Object.entries(result.contentHashes).map(([name, value]) => [name, value.manifestSha256]));
}

function main() {
  const a = fs.mkdtempSync(path.join(os.tmpdir(), 'better-start-repro-a-'));
  const b = fs.mkdtempSync(path.join(os.tmpdir(), 'better-start-repro-b-'));
  try {
    copySource(a);
    copySource(b);
    const envA = { TZ: 'UTC', LANG: 'C', LC_ALL: 'C' };
    const envB = { TZ: 'America/New_York', LANG: 'tr_TR.UTF-8', LC_ALL: 'tr_TR.UTF-8' };
    const first = buildIn(a, envA);
    const second = buildIn(a, { TZ: 'Pacific/Auckland', LANG: 'de_DE.UTF-8', LC_ALL: 'de_DE.UTF-8' });
    const independent = buildIn(b, envB);
    const zipsEqualFirstSecond = JSON.stringify(first.zipHashes) === JSON.stringify(second.zipHashes);
    const zipsEqualIndependent = JSON.stringify(first.zipHashes) === JSON.stringify(independent.zipHashes);
    const contentsEqualFirstSecond = JSON.stringify(contentOnly(first)) === JSON.stringify(contentOnly(second));
    const contentsEqualIndependent = JSON.stringify(contentOnly(first)) === JSON.stringify(contentOnly(independent));
    const report = {
      generatedAt: new Date().toISOString(),
      environment: { node: process.version, zlib: process.versions.zlib, platform: `${process.platform}-${process.arch}` },
      boundary:
        'Byte-identical ZIP output is verified for the pinned canonical build environment (Node 24.22.3 / its bundled zlib, fixed ZIP timestamps/ordering, same source). Extracted file contents are verifiable independently with ZIP-independent per-file SHA-256 manifests. Other Node/zlib versions may produce different compressed bytes for identical extracted contents.',
      equivalence: {
        firstVsSecondZipBytes: zipsEqualFirstSecond,
        firstVsIndependentDirZipBytes: zipsEqualIndependent,
        firstVsSecondExtractedContents: contentsEqualFirstSecond,
        firstVsIndependentDirExtractedContents: contentsEqualIndependent
      },
      environments: { first: envA, second: { TZ: 'Pacific/Auckland', LANG: 'de_DE.UTF-8' }, independent: envB },
      zips: first.zipHashes,
      contents: Object.fromEntries(
        Object.entries(first.contentHashes).map(([name, value]) => [name, { files: value.files, manifestSha256: value.manifestSha256 }])
      )
    };
    fs.writeFileSync(path.join(OUT_DIR, 'reproducibility.json'), `${JSON.stringify(report, null, 2)}\n`);
    const lines = [
      '# Reproducibility Check',
      '',
      `Environment: Node ${report.environment.node}, zlib ${report.environment.zlib}, ${report.environment.platform}`,
      '',
      '| Check | Result |',
      '|---|---|',
      `| Two consecutive builds in same source dir (different TZ/locale) byte-identical ZIPs | ${zipsEqualFirstSecond ? 'PASS' : 'FAIL'} |`,
      `| Independent source directory build byte-identical ZIPs | ${zipsEqualIndependent ? 'PASS' : 'FAIL'} |`,
      `| Extracted-content manifest identical (consecutive) | ${contentsEqualFirstSecond ? 'PASS' : 'FAIL'} |`,
      `| Extracted-content manifest identical (independent dir) | ${contentsEqualIndependent ? 'PASS' : 'FAIL'} |`,
      '',
      report.boundary,
      '',
      '| Archive | Bytes | SHA-256 | Files | Content manifest SHA-256 |',
      '|---|---:|---|---:|---|',
      ...Object.entries(first.zipHashes).map(
        ([name, info]) =>
          `| ${name} | ${info.bytes} | \`${info.sha256}\` | ${report.contents[name].files} | \`${report.contents[name].manifestSha256}\` |`
      )
    ];
    fs.writeFileSync(path.join(OUT_DIR, 'reproducibility.md'), `${lines.join('\n')}\n`);
    console.log(lines.join('\n'));
    if (!zipsEqualFirstSecond || !zipsEqualIndependent || !contentsEqualFirstSecond || !contentsEqualIndependent) process.exit(1);
  } finally {
    fs.rmSync(a, { recursive: true, force: true });
    fs.rmSync(b, { recursive: true, force: true });
  }
}

main();

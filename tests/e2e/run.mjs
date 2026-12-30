import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { build } from '../../scripts/build.mjs';

const FILES = [
  'tests/e2e/core.test.mjs',
  'tests/e2e/settings.test.mjs',
  'tests/e2e/widgets.test.mjs',
  'tests/e2e/hardening.test.mjs',
  'tests/e2e/extension.test.mjs'
];
const logDir = path.resolve('artifacts/test-results');
fs.mkdirSync(logDir, { recursive: true });
build(['web', 'chrome']);
const result = spawnSync(process.execPath, ['--test', '--test-concurrency=1', ...FILES], {
  encoding: 'utf8',
  env: process.env
});
const output = `${result.stdout ?? ''}${result.stderr ?? ''}`;
fs.writeFileSync(path.join(logDir, 'e2e.txt'), output);
process.stdout.write(output);
if (result.status !== 0) {
  console.error(`E2E tests failed with exit code ${result.status}`);
  process.exit(result.status ?? 1);
}
console.log('E2E tests passed.');

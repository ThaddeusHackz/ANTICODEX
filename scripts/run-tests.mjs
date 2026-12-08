#!/usr/bin/env node
// ANTICODEX test runner - replaces the 40-command `&&` chain with one process
// that groups suites, times them, and prints a clean summary.
//
//   node scripts/run-tests.mjs tests/test-api.mjs tests/test-auth.mjs ...
//   npm test                      (package.json passes the full suite list)
//
// The suite list stays explicit in package.json scripts.test on purpose: the
// a11y/ui27 suites assert that every CI matrix arm also runs locally by reading
// that string, so a local green still means a CI green. This runner changes HOW
// they run (grouping, timing, one summary), not WHICH run.
//
// Rules carried over from the old chain:
//   * a suite that exits non-zero fails the run;
//   * a suite that prints "Skipping." fails the run - a skip is not a pass;
//   * the first failure does not hide the rest (every suite still runs).

import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const suites = process.argv.slice(2).filter((a) => a.endsWith('.mjs'));
if (!suites.length) {
  console.error('usage: node scripts/run-tests.mjs <tests/test-*.mjs ...>');
  process.exit(2);
}

// Group by domain so the output reads like a report, not a wall of filenames.
const GROUPS = [
  ['core bridge & auth', /^test-(api|auth|owner-bootstrap|login-guard)\./],
  ['web & renderer', /^test-(web|web-mount|pwa|a11y|uicore|ui27|v3-ui|transform-ui|brands|studios)\./],
  ['workspace & files', /^test-(workspace|workspace-fs|import-config|artifacts|library)\./],
  ['agents & skills', /^test-(agent|skills|rea|atlas|qoder|qoder-catalog|qoder-atlas|qoder-ladder|codex-parity|cli|grok|grokbot)\./],
  ['desktop & apps', /^test-(desktop|desktop-accounts|v3)\./],
  ['security & network', /^test-(mcp-stdio|egress|sandbox|remote|net-guard|streaming|fast)\./],
  ['release & deploy', /^test-(releases|smoke)\./]
];
const groupOf = (file) => (GROUPS.find(([, re]) => re.test(path.basename(file))) || ['other'])[0];
const groupIndex = (file) => {
  const i = GROUPS.findIndex(([, re]) => re.test(path.basename(file)));
  return i < 0 ? GROUPS.length : i;
};
// Stable-sort by domain so each group prints one header. Suites are independent
// (each boots its own loopback server and temp data dir), so order is free.
const ordered = suites
  .map((file, i) => ({ file, i }))
  .sort((a, b) => groupIndex(a.file) - groupIndex(b.file) || a.i - b.i)
  .map((x) => x.file);

function runSuite(file) {
  return new Promise((resolve) => {
    const started = Date.now();
    let out = '';
    const child = spawn(process.execPath, [file], { cwd: ROOT, env: process.env });
    child.stdout.on('data', (d) => { out += d; });
    child.stderr.on('data', (d) => { out += d; });
    child.on('error', (e) => resolve({ file, code: 1, ms: Date.now() - started, out: String(e), skipped: false }));
    child.on('close', (code) => {
      const skipped = /Skipping\./.test(out);
      resolve({ file, code: code ?? 1, ms: Date.now() - started, out, skipped });
    });
  });
}

const parseCounts = (out) => {
  const m = out.match(/(\d+) passed, (\d+) failed/);
  if (m) return { passed: +m[1], failed: +m[2] };
  const t = out.match(/# pass (\d+)/);
  if (t) return { passed: +t[1], failed: 0 };
  return { passed: 0, failed: 0 };
};

const results = [];
let currentGroup = null;
const totalStart = Date.now();
for (const file of ordered) {
  const g = groupOf(file);
  if (g !== currentGroup) { console.log(`\n── ${g} ──`); currentGroup = g; }
  const r = await runSuite(file);
  const { passed, failed } = parseCounts(r.out);
  const okRun = r.code === 0 && !r.skipped && failed === 0;
  results.push({ ...r, passed, failed, okRun });
  const name = path.basename(file).replace(/^test-/, '').replace(/\.mjs$/, '');
  const secs = (r.ms / 1000).toFixed(1);
  if (okRun) console.log(`  ✓ ${name.padEnd(22)} ${String(passed).padStart(4)} assertions  ${secs}s`);
  else console.log(`  ✗ ${name.padEnd(22)} ${r.skipped ? 'SKIPPED (not a pass)' : `exit ${r.code}, ${failed} failed`}  ${secs}s`);
}

const failedSuites = results.filter((r) => !r.okRun);
const totalPassed = results.reduce((s, r) => s + r.passed, 0);
const totalMs = Date.now() - totalStart;

if (failedSuites.length) {
  console.log('\n──────── failure output ────────');
  for (const r of failedSuites) {
    console.log(`\n### ${r.file}${r.skipped ? ' (skipped itself)' : ''}`);
    const lines = r.out.trim().split('\n');
    console.log(lines.slice(-40).join('\n'));
  }
}

console.log(`\n${'═'.repeat(48)}`);
console.log(`${results.length - failedSuites.length}/${results.length} suites green · ${totalPassed} assertions · ${(totalMs / 1000).toFixed(1)}s`);
if (failedSuites.length) {
  console.log(`FAILED: ${failedSuites.map((r) => path.basename(r.file)).join(', ')}`);
  process.exit(1);
}
console.log('all suites green');
process.exit(0);

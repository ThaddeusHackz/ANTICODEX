#!/usr/bin/env node
// The publish gate. Runs ONCE, after every build job has uploaded its artifact,
// and refuses to publish a release that is incomplete or mislabelled:
//
//   1. all six package.json versions must equal the git tag;
//   2. all 17 expected assets must exist and be non-empty (lib/release-assets.js
//      is the single source of truth for the naming);
//   3. every zip in the folder must parse to a known product at this version —
//      a stray or renamed artifact is an error, not a silent extra;
//   4. SHA256SUMS.txt is generated over the verified set.
//
// Usage: node scripts/verify-release.mjs --tag v3.2.0 --dir release-artifacts
// Exit code is non-zero on ANY failure; the workflow publishes only after this
// exits 0, so a partial release can never reach the feed again (v3.1.2 shipped
// without its macOS zips because nine jobs attached to the same tag in a race).

import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { expectedReleaseAssets, parseAssetName } from '../lib/release-assets.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function arg(name, fallback) {
  const i = process.argv.indexOf(name);
  return i > -1 && process.argv[i + 1] ? process.argv[i + 1] : fallback;
}

const tag = arg('--tag', '');
const dir = path.resolve(arg('--dir', 'release'));
const version = tag.replace(/^v/, '');
const errors = [];

if (!/^\d+\.\d+\.\d+$/.test(version)) {
  console.error(`✗ --tag must be a semver tag like v3.2.0 (got "${tag}")`);
  process.exit(1);
}

// 1. versions -----------------------------------------------------------------
const PACKAGES = ['package.json', 'web/package.json', 'desktop/package.json', 'ide/package.json', 'grokbot/package.json', 'sdk/package.json'];
for (const rel of PACKAGES) {
  let v = null;
  try { v = JSON.parse(fs.readFileSync(path.join(ROOT, rel), 'utf8')).version; } catch { /* reported below */ }
  if (v !== version) errors.push(`${rel} version is ${v ?? 'unreadable'}, tag is v${version}`);
}

// 2. completeness ---------------------------------------------------------------
const expected = expectedReleaseAssets(version);
const present = fs.existsSync(dir) ? fs.readdirSync(dir).filter((n) => n !== 'SHA256SUMS.txt') : [];
for (const name of expected) {
  const full = path.join(dir, name);
  if (!fs.existsSync(full)) errors.push(`missing asset: ${name}`);
  else if (fs.statSync(full).size === 0) errors.push(`empty asset: ${name}`);
}

// 3. identity -------------------------------------------------------------------
for (const name of present) {
  if (!/\.zip$/i.test(name)) continue;
  const id = parseAssetName(name);
  if (!id) errors.push(`unrecognised zip in release folder: ${name}`);
  else if (id.version !== version) errors.push(`zip ${name} is version ${id.version}, tag is v${version}`);
}
const extras = present.filter((n) => !expected.includes(n) && !/\.zip$/i.test(n));
for (const name of extras) errors.push(`unexpected artifact in release folder: ${name}`);

if (errors.length) {
  for (const e of errors) console.error(`✗ ${e}`);
  console.error(`\nrelease v${version} is NOT publishable (${errors.length} problem${errors.length === 1 ? '' : 's'}).`);
  process.exit(1);
}

// 4. checksums --------------------------------------------------------------------
const lines = expected.map((name) => {
  const hash = crypto.createHash('sha256').update(fs.readFileSync(path.join(dir, name))).digest('hex');
  return `${hash}  ${name}`;
});
fs.writeFileSync(path.join(dir, 'SHA256SUMS.txt'), lines.join('\n') + '\n');
console.log(`✓ release v${version}: ${PACKAGES.length} versions match, ${expected.length} assets verified, SHA256SUMS.txt written.`);

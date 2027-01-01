#!/usr/bin/env node
// Bump the packag versions to the release tag version.
// The native apps carry their own Cargo versions under rust/.
// Run from repo root: node scripts/bump-release-version.mjs <version>
import fs from 'node:fs';

const version = process.argv[2];
if (!/^\d+\.\d+\.\d+$/.test(version || '')) {
  console.error('usage: node scripts/bump-release-version.mjs <semver>');
  process.exit(1);
}
const PKGS = ['package.json', 'web/package.json', 'sdk/package.json'];
for (const rel of PKGS) {
  const p = JSON.parse(fs.readFileSync(rel, 'utf8'));
  p.version = version;
  fs.writeFileSync(rel, JSON.stringify(p, null, 2) + '\n');
  console.log(`${rel} -> ${version}`);
}

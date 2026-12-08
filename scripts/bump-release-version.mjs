#!/usr/bin/env node
// Bump the six package versions to the release tag version and apply the
// product renames (ANTICODEX -> ANTICODEX Harness, ANTICODEX IDE -> V3Code).
// Run from repo root: node scripts/bump-release-version.mjs <version>
import fs from 'node:fs';

const version = process.argv[2];
if (!/^\d+\.\d+\.\d+$/.test(version || '')) {
  console.error('usage: node scripts/bump-release-version.mjs <semver>');
  process.exit(1);
}
const PKGS = ['package.json', 'web/package.json', 'desktop/package.json', 'ide/package.json', 'grokbot/package.json', 'sdk/package.json'];
for (const rel of PKGS) {
  const p = JSON.parse(fs.readFileSync(rel, 'utf8'));
  p.version = version;
  fs.writeFileSync(rel, JSON.stringify(p, null, 2) + '\n');
  console.log(`${rel} -> ${version}`);
}
// Product names (electron-packager reads productName for menus; the packagers
// pass the exe name explicitly).
const dp = JSON.parse(fs.readFileSync('desktop/package.json', 'utf8'));
dp.productName = 'ANTICODEX Harness';
fs.writeFileSync('desktop/package.json', JSON.stringify(dp, null, 2) + '\n');
const ip = JSON.parse(fs.readFileSync('ide/package.json', 'utf8'));
ip.productName = 'ANTICODEX V3Code IDE';
fs.writeFileSync('ide/package.json', JSON.stringify(ip, null, 2) + '\n');
console.log('productNames: ANTICODEX Harness / ANTICODEX V3Code IDE');

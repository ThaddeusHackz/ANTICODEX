#!/usr/bin/env node
// Packages ANTICODEX for Linux as a portable folder (ANTICODEX binary) and
// zips it, mirroring package-win.mjs. electron-packager downloads the official
// Electron linux build; no cross-toolchain is needed. Unsigned, like the other
// portable artifacts: the user verifies on their own machine.
//
// Usage:
//   node desktop/package-linux.mjs                 # x64 + arm64
//   node desktop/package-linux.mjs --arch=x64      # one architecture
//   node desktop/package-linux.mjs --skip-build    # reuse a current web/dist

import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { writeRuntimeManifest, ensureExecBits } from '../scripts/pack-common.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, '..');
const out = path.join(root, 'release');
const argv = process.argv.slice(2);
const archArg = (() => { const i = argv.indexOf('--arch'); if (i >= 0 && argv[i + 1]) return argv[i + 1]; const eq = argv.find((a) => a.startsWith('--arch=')); return eq ? eq.slice('--arch='.length) : ''; })();
const ARCHS = (archArg ? archArg.split(',') : ['x64', 'arm64']).map((s) => s.trim()).filter(Boolean);
for (const a of ARCHS) {
  if (!['x64', 'arm64'].includes(a)) { console.error(`unknown arch "${a}"`); process.exit(1); }
}

fs.mkdirSync(out, { recursive: true });

const skipBuild = argv.includes('--skip-build');
if (!skipBuild) {
  console.log('→ building web bundle…');
  const r = spawnSync('npm', ['run', 'build'], { cwd: path.join(root, 'web'), stdio: 'inherit', shell: process.platform === 'win32' });
  if (r.status !== 0) process.exit(r.status);
} else if (!fs.existsSync(path.join(root, 'web', 'dist', 'index.html'))) {
  console.error('✗ --skip-build but web/dist is missing - run `npm run build --prefix web` first.');
  process.exit(1);
}

if (!fs.existsSync(path.join(__dirname, 'node_modules', 'electron-packager'))) {
  console.log('→ installing desktop packaging deps…');
  const r = spawnSync('npm', ['install', '--no-audit', '--no-fund'], { cwd: __dirname, stdio: 'inherit', shell: process.platform === 'win32' });
  if (r.status !== 0) process.exit(r.status);
}

const appVersion = (() => {
  try { return JSON.parse(fs.readFileSync(path.join(__dirname, 'package.json'), 'utf8')).version || '0.0.0'; }
  catch { return '0.0.0'; }
})();

for (const arch of ARCHS) {
  console.log(`→ packaging ANTICODEX Harness linux-${arch}…`);
  const args = [
    path.join(__dirname, 'node_modules', 'electron-packager', 'bin', 'electron-packager.js'),
    __dirname,
    'ANTICODEX-HARNESS',
    '--platform=linux',
    `--arch=${arch}`,
    `--out=${out}`,
    '--overwrite',
    '--asar',
    `--app-version=${appVersion}`,
    '--ignore=node_modules/electron($|/)',
    '--ignore=node_modules/electron-packager($|/)',
    '--extra-resource=' + path.join(root, 'web', 'dist'),
    '--extra-resource=' + path.join(root, 'api'),
    '--extra-resource=' + path.join(root, 'lib')
  ];
  const res = spawnSync(process.execPath, args, { stdio: 'inherit', cwd: __dirname });
  if (res.status !== 0) { console.error('packaging failed'); process.exit(res.status || 1); }

  const name = `ANTICODEX-HARNESS-linux-${arch}`;
  const appDir = path.join(out, name);
  // ESM runtime manifest: resources/package.json {"type":"module"} is what lets
  // Node import the packaged ESM bridge at all.
  writeRuntimeManifest(appDir);
  ensureExecBits(appDir, 'ANTICODEX-HARNESS');
  console.log(`✓ Linux app: ${appDir} (run ./${name}/ANTICODEX-HARNESS)`);

  const zipPath = path.join(out, `ANTICODEX-HARNESS-${appVersion}-linux-${arch}.zip`);
  if (fs.existsSync(zipPath)) fs.unlinkSync(zipPath);
  const zip = spawnSync('zip', ['-qry', zipPath, name], { cwd: out, stdio: 'inherit' });
  // A failed zip fails the build: a release without its zip is a release the
  // updater cannot install (v3.1.2 shipped with missing assets this way).
  if (zip.status !== 0 || !fs.existsSync(zipPath)) {
    console.error(`✗ zip creation failed for ${zipPath} - install Info-ZIP ('zip') and re-run.`);
    process.exit(1);
  }
  // Legacy-name alias for updaters shipped before v3.2.1 (byte-identical copy).
  const legacyZip = path.join(out, `ANTICODEX-${appVersion}-linux-${arch}.zip`);
  fs.copyFileSync(zipPath, legacyZip);
  console.log(`✓ Portable zip: ${zipPath}`);
  console.log(`  Legacy alias: ${legacyZip}`);
}

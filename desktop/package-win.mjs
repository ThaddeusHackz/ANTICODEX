#!/usr/bin/env node
// Packages ANTICODEX for Windows as a runnable portable folder with
// ANTICODEX.exe, then zips that folder. It uses electron-packager (downloads the
// official Electron win32 x64 build from GitHub Releases - no wine required).
//
// What actually ships is the PORTABLE ZIP, and that is what the release workflow
// attaches and what the updater downloads and extracts over the install folder.
// There is no NSIS installer: nothing here or in .github/workflows builds one, so
// the updater must never expect to run an installer silently.

import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { writeRuntimeManifest, ensureExecBits } from '../scripts/pack-common.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, '..');
const out = path.join(root, 'release');

fs.mkdirSync(out, { recursive: true });

// Always rebuild the web bundle: the desktop app serves web/dist verbatim, so a
// stale dist directory in the repo would ship old UI (that is how a CSS fix can
// silently never reach the .exe). Pass --skip-build to reuse it deliberately.
const skipBuild = process.argv.includes('--skip-build');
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

console.log('→ packaging ANTICODEX Harness win32-x64…');
// Same single source of truth the app and the updater use: a stale hardcoded
// --app-version is how a packaged .exe ends up "newer" than the release that
// carries the actual fix.
const appVersion = (() => {
  try {
    return JSON.parse(fs.readFileSync(path.join(__dirname, 'package.json'), 'utf8')).version || '0.0.0';
  } catch { return '0.0.0'; }
})();

const args = [
  path.join(__dirname, 'node_modules', 'electron-packager', 'bin', 'electron-packager.js'),
  __dirname,
  'ANTICODEX-HARNESS',
  '--platform=win32',
  '--arch=x64',
  `--out=${out}`,
  '--overwrite',
  '--asar',
  `--app-version=${appVersion}`,
  // The skill atlas (45,762 indexed skills) lives in web/dist/skills-atlas and the
  // Skills page browses it offline in the .exe - do not prune it with the rest of
  // public/.
  '--ignore=node_modules/electron($|/)',
  '--ignore=node_modules/electron-packager($|/)',
  '--extra-resource=' + path.join(root, 'web', 'dist'),
  // Self-contained runtime: the local API bridge + provider catalog ship with the .exe
  '--extra-resource=' + path.join(root, 'api'),
  '--extra-resource=' + path.join(root, 'lib')
];

// The exe icon: rcedit needs wine off-Windows, so stamp it only when it can.
// Without this the Windows app shipped the default Electron atom icon.
const wineOk = process.platform === 'win32' || spawnSync('wine', ['--version'], { stdio: 'ignore' }).status === 0;
const icoPath = path.join(__dirname, 'icons', 'icon.ico');
if (wineOk && fs.existsSync(icoPath)) args.push(`--icon=${icoPath}`);
else console.log('! exe icon skipped (needs icon.ico + wine off-Windows); the window icon is still set at runtime.');

const res = spawnSync(process.execPath, args, { stdio: 'inherit', cwd: __dirname });
if (res.status !== 0) {
  console.error('packaging failed');
  process.exit(res.status || 1);
}

const appDir = path.join(out, 'ANTICODEX-HARNESS-win32-x64');
// ESM runtime manifest: without resources/package.json {"type":"module"} the
// packaged bridge import throws and the app boots into a dead UI.
writeRuntimeManifest(appDir);
ensureExecBits(appDir, 'ANTICODEX-HARNESS');
console.log(`\n✓ Windows app: ${appDir}`);
console.log(`  Run with:    ${path.join(appDir, 'ANTICODEX-HARNESS.exe')}`);

// Zip it as the portable release asset. Info-ZIP first (Linux/macOS); Windows
// runners fall back to bsdtar, whose -a understands .zip. GNU tar does NOT
// write zip, so `tar -a` alone on Linux silently produces a tar named .zip.
const zipPath = path.join(out, `ANTICODEX-HARNESS-${appVersion}-win32-x64.zip`);
if (fs.existsSync(zipPath)) fs.unlinkSync(zipPath);
let zip = spawnSync('zip', ['-qry', zipPath, 'ANTICODEX-HARNESS-win32-x64'], { cwd: out, stdio: 'inherit' });
if (zip.status !== 0) {
  zip = spawnSync('tar', ['-a', '-c', '-f', zipPath, 'ANTICODEX-HARNESS-win32-x64'], { cwd: out, stdio: 'inherit', shell: process.platform === 'win32' });
}
// A release without its zip is a release the updater cannot install. Logging a
// soft notice and exiting 0 is how v3.1.2 shipped with missing assets, so a
// failed zip fails the build - the folder alone is only useful for local runs.
if (zip.status !== 0 || !fs.existsSync(zipPath)) {
  console.error(`✗ zip creation failed for ${zipPath} - install Info-ZIP ('zip') or bsdtar and re-run.`);
  process.exit(1);
}
// Legacy-name alias: desktop installs older than v3.2.1 carry an updater whose
// asset matcher only knows the bare ANTICODEX-<version>-<os>-<arch> name. The
// alias is a byte-identical copy, so either name installs the same fix.
const legacyZip = path.join(out, `ANTICODEX-${appVersion}-win32-x64.zip`);
fs.copyFileSync(zipPath, legacyZip);
console.log(`✓ Portable zip: ${zipPath}`);
console.log(`  Legacy alias: ${legacyZip}`);

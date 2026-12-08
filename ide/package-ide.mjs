#!/usr/bin/env node
// Packages ANTICODEX IDE for every supported target and zips each build.
// Mirrors desktop/package-win.mjs: electron-packager downloads the official
// Electron payloads; no cross-toolchain beyond wine for the Windows version
// stamp (skipped honestly when wine is absent, e.g. a plain CI runner).
//
// Usage:
//   node ide/package-ide.mjs                  # all five targets
//   node ide/package-ide.mjs --targets=linux-x64,darwin-arm64
//   node ide/package-ide.mjs --skip-build     # reuse a current web/dist

import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { writeRuntimeManifest, ensureExecBits } from '../scripts/pack-common.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, '..');
const out = path.join(root, 'release');
const argv = process.argv.slice(2);
// Accept both `--targets linux-x64` and `--targets=linux-x64` (the usage comment
// shows the = form; the old parser only handled the space form and silently fell
// back to ALL targets).
const arg = (f, d) => {
  const i = argv.indexOf(f);
  if (i >= 0 && argv[i + 1]) return argv[i + 1];
  const eq = argv.find((a) => a.startsWith(f + '='));
  return eq ? eq.slice(f.length + 1) : d;
};

const ALL = ['win32-x64', 'darwin-arm64', 'darwin-x64', 'linux-x64', 'linux-arm64'];
const targets = arg('--targets', ALL.join(',')).split(',').map((s) => s.trim()).filter(Boolean);
for (const t of targets) if (!ALL.includes(t)) { console.error(`unknown target ${t}`); process.exit(1); }

fs.mkdirSync(out, { recursive: true });

if (!argv.includes('--skip-build')) {
  console.log('→ building web bundle…');
  const r = spawnSync('npm', ['run', 'build'], { cwd: path.join(root, 'web'), stdio: 'inherit', shell: process.platform === 'win32' });
  if (r.status !== 0) process.exit(r.status);
} else if (!fs.existsSync(path.join(root, 'web', 'dist', 'index.html'))) {
  console.error('✗ --skip-build but web/dist is missing.');
  process.exit(1);
}

if (!fs.existsSync(path.join(__dirname, 'node_modules', 'electron-packager'))) {
  console.log('→ installing IDE packaging deps…');
  const r = spawnSync('npm', ['install', '--no-audit', '--no-fund'], { cwd: __dirname, stdio: 'inherit', shell: process.platform === 'win32' });
  if (r.status !== 0) process.exit(r.status);
}

const version = JSON.parse(fs.readFileSync(path.join(__dirname, 'package.json'), 'utf8')).version;
const wineOk = process.platform === 'win32' || spawnSync('wine', ['--version'], { stdio: 'ignore' }).status === 0;
if (!wineOk) console.log('! wine absent: Windows builds will not carry the version stamp (still runnable).');

for (const target of targets) {
  const [platform, arch] = target.split('-');
  const name = `ANTICODEX-V3CODE-${target}`;
  console.log(`→ packaging ${name}…`);
  const args = [
    path.join(__dirname, 'node_modules', 'electron-packager', 'bin', 'electron-packager.js'),
    __dirname,
    'ANTICODEX-V3CODE',
    `--platform=${platform}`,
    `--arch=${arch}`,
    `--out=${out}`,
    '--overwrite',
    '--asar',
    '--ignore=node_modules/electron($|/)',
    '--ignore=node_modules/electron-packager($|/)',
    '--extra-resource=' + path.join(root, 'web', 'dist'),
    '--extra-resource=' + path.join(root, 'api'),
    '--extra-resource=' + path.join(root, 'lib'),
    // The runtime window icon (ide/main.mjs ICON) resolves resources/icons.
    '--extra-resource=' + path.join(root, 'desktop', 'icons')
  ];
  if (platform !== 'win32' || wineOk) args.push(`--app-version=${version}`);
  if (platform === 'darwin') {
    args.push(`--app-bundle-id=app.anticodex.ide`, '--app-category-type=public.app-category.developer-tools');
    const icon = path.join(root, 'desktop', 'icons', 'icon.icns');
    if (fs.existsSync(icon)) args.push(`--icon=${icon}`);
  }
  if (platform === 'win32' && wineOk) {
    const icon = path.join(root, 'desktop', 'icons', 'icon.ico');
    if (fs.existsSync(icon)) args.push(`--icon=${icon}`);
  }
  const res = spawnSync(process.execPath, args, { stdio: 'inherit', cwd: __dirname });
  if (res.status !== 0) { console.error(`packaging ${target} failed`); process.exit(res.status || 1); }

  // electron-packager names the folder <productName>-<platform>-<arch>.
  const dirName = `ANTICODEX-V3CODE-${platform}-${arch}`;
  // ESM runtime manifest + exec bits: without the manifest the packaged bridge
  // import throws "Cannot use import statement outside a module".
  const appDir = path.join(out, dirName);
  writeRuntimeManifest(appDir);
  ensureExecBits(appDir, 'ANTICODEX-V3CODE');
  const zipPath = path.join(out, `ANTICODEX-V3CODE-${version}-${target}.zip`);
  if (fs.existsSync(zipPath)) fs.unlinkSync(zipPath);
  let zip = spawnSync('zip', ['-qry', zipPath, dirName], { cwd: out, stdio: 'inherit' });
  // bsdtar (Windows/macOS) writes real zips via -a; GNU tar on Linux does NOT -
  // it would silently produce a tar named .zip. So the fallback is win32/darwin
  // only, and a failed zip fails the build instead of shipping a release the
  // updater cannot install.
  if (zip.status !== 0 && process.platform !== 'linux') {
    zip = spawnSync('tar', ['-a', '-c', '-f', zipPath, dirName], { cwd: out, stdio: 'inherit', shell: process.platform === 'win32' });
  }
  if (zip.status !== 0 || !fs.existsSync(zipPath)) {
    console.error(`✗ zip creation failed for ${zipPath} - install Info-ZIP ('zip') or bsdtar and re-run.`);
    process.exit(1);
  }
  console.log(`✓ ${zipPath}`);
}
console.log('Done.');
// Shared post-packaging steps for every ANTICODEX packager (desktop win/mac/linux,
// IDE, GROK BOT). One rule per concern so five scripts cannot drift apart.

import fs from 'node:fs';
import path from 'node:path';

/**
 * Write the ESM runtime manifest into the packaged app's resources directory.
 *
 * Node decides ESM vs CJS for resources/api/bridge.js by walking up from the
 * file to the nearest package.json. Without this manifest there is none between
 * resources/api/ and the filesystem root, so Node treats the ESM bridge as CJS
 * and the import throws "Cannot use import statement outside a module" - the
 * bridge comes back null and every surface that needs it is dead.
 *
 * On Windows and Linux, electron-packager places extra resources in
 * `<appDir>/resources/`. On macOS, it places them inside
 * `<appDir>/<Name>.app/Contents/Resources/`. Write to whichever layout exists.
 */
export function writeRuntimeManifest(appDir) {
  const payload = JSON.stringify({ name: 'anticodex-runtime', private: true, type: 'module' }, null, 2) + '\n';
  let wroteMac = false;
  try {
    for (const entry of fs.readdirSync(appDir, { withFileTypes: true })) {
      if (entry.isDirectory() && entry.name.endsWith('.app')) {
        const macRes = path.join(appDir, entry.name, 'Contents', 'Resources');
        fs.mkdirSync(macRes, { recursive: true });
        fs.writeFileSync(path.join(macRes, 'package.json'), payload);
        wroteMac = true;
      }
    }
  } catch { /* fall through to flat resources/ */ }
  if (!wroteMac) {
    const dir = path.join(appDir, 'resources');
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, 'package.json'), payload);
  }
}

/**
 * Re-assert the executable bit on the packaged binary. Info-ZIP preserves mode
 * bits, but any post-processing step (rcedit, icon stamping, alias copies) can
 * silently drop them; a zip whose binary cannot exec is a dead download. POSIX
 * only - Windows has no exec bit.
 */
export function ensureExecBits(appDir, binaryName) {
  if (process.platform === 'win32') return;
  const bin = path.join(appDir, binaryName);
  try { if (fs.existsSync(bin)) fs.chmodSync(bin, 0o755); } catch { /* best effort */ }
  // macOS bundle: the Contents/MacOS directory holds the real launcher.
  try {
    const fw = path.join(appDir, `${binaryName}.app`, 'Contents', 'MacOS');
    if (fs.existsSync(fw)) {
      for (const f of fs.readdirSync(fw)) {
        try { fs.chmodSync(path.join(fw, f), 0o755); } catch { /* best effort */ }
      }
    }
  } catch { /* not a mac bundle - fine */ }
}

// Release asset identity - the ONE matcher every surface uses.
//
// A release feed carries three Electron products (Harness, V3Code IDE, GROK BOT)
// plus two tarballs (CLI, SDK). Their zips differ only by a product infix:
//
//   ANTICODEX-HARNESS-3.2.1-win32-x64.zip   <- Harness (was ANTICODEX-*)
//   ANTICODEX-V3CODE-3.2.1-win32-x64.zip    <- V3Code IDE (was ANTICODEX-IDE-*)
//   ANTICODEX-GROKBOT-3.2.1-win32-x64.zip   <- GROK BOT (name unchanged)
//
// Releases since v3.2.1 also carry byte-identical legacy-name aliases for the
// desktop product (ANTICODEX-<version>-<os>-<arch>.zip) so updaters shipped
// before the rename still find a matching asset. Matching "any .zip for this
// OS/arch" hands a Harness install the GROK BOT build, which extracts to a
// folder with no launcher and bricks the update. So product identity is matched
// FIRST, strictly, and another product's asset is never a fallback. The desktop
// updater, the Install page and the release workflow all import this file - one
// rule, everywhere.

export const PLATFORMS = ['win32', 'darwin', 'linux'];
export const ARCHES = ['x64', 'arm64'];

// product -> the exact asset-name shape its packager produces.
const PRODUCT_PREFIX = {
  desktop: 'ANTICODEX-HARNESS-',
  ide: 'ANTICODEX-V3CODE-',
  grokbot: 'ANTICODEX-GROKBOT-'
};

const VERSIONED = /^(ANTICODEX-(?:HARNESS-|V3CODE-|IDE-|GROKBOT-)?)(\d+\.\d+\.\d+)-(win32|darwin|linux)-(x64|arm64)\.zip$/;
// Pre-3.1 desktop zips carried no version segment (ANTICODEX-darwin-arm64.zip).
// Still valid for the desktop product only - never for the other products.
const LEGACY_DESKTOP = /^ANTICODEX-(win32|darwin|linux)-(x64|arm64)\.zip$/;
const CLI_TGZ = /^anticodex-(\d+\.\d+\.\d+)\.tgz$/;
const SDK_TGZ = /^anticodex-sdk-(\d+\.\d+\.\d+)\.tgz$/;

const PRODUCT_OF_PREFIX = {
  'ANTICODEX-HARNESS-': 'desktop',
  'ANTICODEX-': 'desktop',
  'ANTICODEX-V3CODE-': 'ide',
  'ANTICODEX-IDE-': 'ide',
  'ANTICODEX-GROKBOT-': 'grokbot'
};

/**
 * Parse a release asset name into its identity, or null when it is not a
 * recognised product artifact (checksums, notes, blockmaps, unknown zips).
 * `legacy: true` marks the pre-rename shapes (bare desktop zips, ANTICODEX-IDE-*).
 * @param {string} name
 * @returns {{product:'desktop'|'ide'|'grokbot'|'cli'|'sdk', version:string|null,
 *            platform:string|null, arch:string|null, kind:'zip'|'tgz', legacy?:boolean}|null}
 */
export function parseAssetName(name) {
  const n = String(name || '');
  let m = VERSIONED.exec(n);
  if (m) {
    const product = PRODUCT_OF_PREFIX[m[1]];
    if (!product) return null;
    return { product, version: m[2], platform: m[3], arch: m[4], kind: 'zip', legacy: m[1] !== PRODUCT_PREFIX[product] };
  }
  m = LEGACY_DESKTOP.exec(n);
  if (m) return { product: 'desktop', version: null, platform: m[1], arch: m[2], kind: 'zip', legacy: true };
  m = CLI_TGZ.exec(n);
  if (m) return { product: 'cli', version: m[1], platform: null, arch: null, kind: 'tgz' };
  m = SDK_TGZ.exec(n);
  if (m) return { product: 'sdk', version: m[1], platform: null, arch: null, kind: 'tgz' };
  return null;
}

/**
 * Pick the installable asset for ONE product on ONE platform/arch.
 * Strict product match first; a generic zip that names no OS and no other
 * product is a last-resort fallback for hand-built desktop releases only.
 * Another platform's build - or another product's build - is never returned.
 * @param {Array<{name:string}>} assets
 * @param {string} platform win32 | darwin | linux
 * @param {string} arch x64 | arm64
 * @param {'desktop'|'ide'|'grokbot'} [product]
 */
export function pickAsset(assets, platform, arch, product = 'desktop') {
  const list = Array.isArray(assets) ? assets : [];
  const parsed = list.map((a) => ({ a, id: parseAssetName(a.name) }));
  const mine = parsed.filter((x) => x.id && x.id.product === product && x.id.kind === 'zip');
  // Canonical names win over legacy aliases: the alias is only there so
  // pre-rename updaters keep working, never to shadow the current name.
  mine.sort((x, y) => Number(!!x.id.legacy) - Number(!!y.id.legacy));
  const exact = mine.find((x) => x.id.platform === platform && x.id.arch === arch);
  const platformOnly = mine.find((x) => x.id.platform === platform);
  let asset = exact?.a || platformOnly?.a || null;

  if (!asset && product === 'desktop') {
    // A hand-built zip that names no OS at all (ANTICODEX.zip). Anything that
    // names an OS, an arch or another product is excluded - applying the wrong
    // binaries over an install is worse than having no update.
    const namesTarget = /(win32|darwin|linux|macos|windows|x64|arm64|aarch64|amd64|intel)/i;
    asset = list.find((a) => /\.zip$/i.test(a.name)
      && /^ANTICODEX/i.test(a.name)
      && !parseAssetName(a.name)
      && !namesTarget.test(a.name)) || null;
  }
  return { asset, format: asset ? 'zip' : 'none' };
}

/**
 * The full download matrix for a release feed - every real artifact grouped by
 * product, then platform, then arch. Missing combinations stay absent (the UI
 * says "not in this release", never a dead link).
 * @param {Array<{name:string,size?:number,url?:string}>} assets
 */
export function downloadsForRelease(assets) {
  const out = {
    desktop: { win32: {}, darwin: {}, linux: {} },
    ide: { win32: {}, darwin: {}, linux: {} },
    grokbot: { win32: {}, darwin: {}, linux: {} },
    cli: null,
    sdk: null
  };
  for (const a of Array.isArray(assets) ? assets : []) {
    const id = parseAssetName(a.name);
    if (!id) continue;
    if (id.kind === 'tgz') { out[id.product] = a; continue; }
    // Canonical names win over legacy aliases; otherwise first asset wins, so a
    // re-run that attached a duplicate never displaces the original download
    // the checksums were generated against.
    const slot = out[id.product]?.[id.platform]?.[id.arch];
    const slotIsLegacy = slot ? (parseAssetName(slot.name)?.legacy ?? false) : false;
    if (!slot || (slotIsLegacy && !id.legacy)) out[id.product][id.platform][id.arch] = a;
  }
  return out;
}

/**
 * Every asset a complete multi-product release must carry:
 * 5 Harness + 5 legacy Harness aliases + 5 V3Code + 5 GROK BOT + 2 tarballs = 22.
 * The legacy aliases keep pre-rename desktop updaters on a live update feed.
 */
export function expectedReleaseAssets(version) {
  const names = [];
  for (const prefix of Object.values(PRODUCT_PREFIX)) {
    for (const platform of PLATFORMS) {
      for (const arch of ARCHES) {
        if (platform === 'win32' && arch !== 'x64') continue; // no win-arm64 build
        names.push(`${prefix}${version}-${platform}-${arch}.zip`);
      }
    }
  }
  // Byte-identical desktop aliases in the pre-rename shape (ANTICODEX-<v>-...).
  for (const platform of PLATFORMS) {
    for (const arch of ARCHES) {
      if (platform === 'win32' && arch !== 'x64') continue;
      names.push(`ANTICODEX-${version}-${platform}-${arch}.zip`);
    }
  }
  names.push(`anticodex-${version}.tgz`, `anticodex-sdk-${version}.tgz`);
  return names;
}

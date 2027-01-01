// Release integrity tests - one matcher, one publisher, no silent packaging.
//
// v3.2.0 ships 17 assets across three Electron products plus two tarballs.
// Two real bugs are pinned here:
//   * the updater matched "any zip for this OS/arch", so a Desktop install
//     could download the GROK BOT or IDE zip and fail to find ANTICODEX.exe;
//   * nine workflow jobs attached to the same tag concurrently, racing the
//     release into a partial asset set (v3.1.2 lost both macOS zips).
//
// Run: node tests/test-releases.mjs

import assert from 'node:assert';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { parseAssetName, pickAsset, downloadsForRelease, expectedReleaseAssets } from '../lib/release-assets.js';
import { createUpdater } from '../desktop/updater.mjs';

const ROOT = path.resolve(new URL('..', import.meta.url).pathname);
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
let passed = 0; let failed = 0;
function ok(name, cond, extra = '') {
  if (cond) { passed++; console.log(`  ✓ ${name}`); } else { failed++; console.log(`  ✗ ${name} ${extra}`); }
}

// The REAL v3.2.1 feed order (GROKBOT zips first - exactly the order that broke
// the old matcher), canonical names mixed with the legacy desktop aliases that
// keep pre-rename updaters alive.
const V = '3.2.1';
const FEED_NAMES = [
  'anticodex-sdk-3.2.1.tgz',
  'ANTICODEX-GROKBOT-3.2.1-darwin-arm64.zip',
  'ANTICODEX-3.2.1-darwin-arm64.zip',
  'ANTICODEX-GROKBOT-3.2.1-darwin-x64.zip',
  'ANTICODEX-V3CODE-3.2.1-darwin-x64.zip',
  'ANTICODEX-3.2.1-linux-x64.zip',
  'ANTICODEX-GROKBOT-3.2.1-linux-x64.zip',
  'anticodex-3.2.1.tgz',
  'ANTICODEX-HARNESS-3.2.1-darwin-x64.zip',
  'ANTICODEX-3.2.1-darwin-x64.zip',
  'ANTICODEX-GROKBOT-3.2.1-win32-x64.zip',
  'ANTICODEX-V3CODE-3.2.1-darwin-arm64.zip',
  'ANTICODEX-HARNESS-3.2.1-linux-arm64.zip',
  'ANTICODEX-3.2.1-linux-arm64.zip',
  'ANTICODEX-3.2.1-win32-x64.zip',
  'ANTICODEX-HARNESS-3.2.1-win32-x64.zip',
  'ANTICODEX-V3CODE-3.2.1-win32-x64.zip',
  'ANTICODEX-V3CODE-3.2.1-linux-arm64.zip',
  'ANTICODEX-V3CODE-3.2.1-linux-x64.zip',
  'ANTICODEX-HARNESS-3.2.1-darwin-arm64.zip',
  'ANTICODEX-GROKBOT-3.2.1-linux-arm64.zip',
  'ANTICODEX-HARNESS-3.2.1-linux-x64.zip'
];
const FEED = FEED_NAMES.map((name) => ({ name, size: 100, url: `https://example.invalid/${name}` }));

console.log('- asset identity is parsed, never guessed -');
{
  const h = parseAssetName('ANTICODEX-HARNESS-3.2.1-win32-x64.zip');
  ok('a Harness zip parses to desktop/win32/x64', h?.product === 'desktop' && h.platform === 'win32' && h.arch === 'x64' && h.version === '3.2.1' && h.legacy === false, JSON.stringify(h));
  const d = parseAssetName('ANTICODEX-3.2.1-win32-x64.zip');
  ok('the legacy desktop alias parses to desktop and is marked legacy', d?.product === 'desktop' && d.version === '3.2.1' && d.legacy === true, JSON.stringify(d));
  const i = parseAssetName('ANTICODEX-V3CODE-3.2.1-darwin-arm64.zip');
  ok('a V3Code zip parses to ide, not desktop', i?.product === 'ide' && i.platform === 'darwin' && i.arch === 'arm64' && i.legacy === false, JSON.stringify(i));
  const oldIde = parseAssetName('ANTICODEX-IDE-3.2.1-darwin-arm64.zip');
  ok('a pre-rename IDE zip still parses (old feeds stay readable)', oldIde?.product === 'ide' && oldIde.legacy === true, JSON.stringify(oldIde));
  const g = parseAssetName('ANTICODEX-GROKBOT-3.2.1-linux-x64.zip');
  ok('a GROK BOT zip parses to grokbot', g?.product === 'grokbot' && g.platform === 'linux', JSON.stringify(g));
  ok('the CLI tarball parses', parseAssetName('anticodex-3.2.1.tgz')?.product === 'cli');
  ok('the SDK tarball parses', parseAssetName('anticodex-sdk-3.2.1.tgz')?.product === 'sdk');
  ok('a legacy unversioned desktop zip still parses', parseAssetName('ANTICODEX-darwin-arm64.zip')?.product === 'desktop');
  for (const junk of ['SHA256SUMS.txt', 'notes.md', 'ANTICODEX-IDE-darwin-arm64.zip', 'random.zip', 'ANTICODEX-3.2.1-win32-arm64.zip.map', '']) {
    ok(`unrecognised name is null: ${junk || '(empty)'}`, parseAssetName(junk) === null, JSON.stringify(parseAssetName(junk)));
  }
  ok('the expected set is exactly the 22 real assets', JSON.stringify([...expectedReleaseAssets(V)].sort()) === JSON.stringify([...FEED_NAMES].sort()), JSON.stringify(expectedReleaseAssets(V)));
}

console.log('- the 17-asset multi-product feed never crosses products -');
{
  const cases = [
    ['desktop', 'win32', 'x64', 'ANTICODEX-HARNESS-3.2.1-win32-x64.zip'],
    ['desktop', 'darwin', 'arm64', 'ANTICODEX-HARNESS-3.2.1-darwin-arm64.zip'],
    ['desktop', 'darwin', 'x64', 'ANTICODEX-HARNESS-3.2.1-darwin-x64.zip'],
    ['desktop', 'linux', 'x64', 'ANTICODEX-HARNESS-3.2.1-linux-x64.zip'],
    ['desktop', 'linux', 'arm64', 'ANTICODEX-HARNESS-3.2.1-linux-arm64.zip'],
    ['ide', 'win32', 'x64', 'ANTICODEX-V3CODE-3.2.1-win32-x64.zip'],
    ['ide', 'darwin', 'arm64', 'ANTICODEX-V3CODE-3.2.1-darwin-arm64.zip'],
    ['ide', 'linux', 'arm64', 'ANTICODEX-V3CODE-3.2.1-linux-arm64.zip'],
    ['grokbot', 'win32', 'x64', 'ANTICODEX-GROKBOT-3.2.1-win32-x64.zip'],
    ['grokbot', 'darwin', 'x64', 'ANTICODEX-GROKBOT-3.2.1-darwin-x64.zip'],
    ['grokbot', 'linux', 'x64', 'ANTICODEX-GROKBOT-3.2.1-linux-x64.zip']
  ];
  {
    // With ONLY the legacy alias present, a desktop install still gets it.
    const aliasOnly = pickAsset([{ name: `ANTICODEX-3.2.1-win32-x64.zip` }], 'win32', 'x64', 'desktop');
    ok('an updater that only knows the legacy alias still finds its asset', aliasOnly.asset?.name === `ANTICODEX-3.2.1-win32-x64.zip`, String(aliasOnly.asset?.name));
    // With both present, the canonical Harness name wins over the alias.
    const both = pickAsset([{ name: `ANTICODEX-3.2.1-win32-x64.zip` }, { name: `ANTICODEX-HARNESS-3.2.1-win32-x64.zip` }], 'win32', 'x64', 'desktop');
    ok('the canonical Harness name wins over the legacy alias', both.asset?.name === `ANTICODEX-HARNESS-3.2.1-win32-x64.zip`, String(both.asset?.name));
  }
  for (const [product, platform, arch, want] of cases) {
    const { asset } = pickAsset(FEED, platform, arch, product);
    ok(`${product} ${platform}/${arch} → ${want}`, asset?.name === want, String(asset?.name));
  }
  // A feed with ONLY other products must yield nothing for desktop.
  const onlyOthers = FEED.filter((a) => !/^ANTICODEX-(?:HARNESS-)?\d/.test(a.name));
  const none = pickAsset(onlyOthers, 'win32', 'x64', 'desktop');
  ok('a feed of only V3Code/GROK BOT zips offers desktop nothing', none.asset === null && none.format === 'none', JSON.stringify(none));
  // A generic hand-built zip is still usable for desktop only.
  const generic = pickAsset([{ name: 'ANTICODEX.zip' }], 'win32', 'x64');
  ok('a generic ANTICODEX.zip remains a desktop fallback', generic.asset?.name === 'ANTICODEX.zip');
  const genericIde = pickAsset([{ name: 'ANTICODEX.zip' }], 'win32', 'x64', 'ide');
  ok('…but never an IDE fallback', genericIde.asset === null);
}

console.log('- the download matrix groups every real artifact -');
{
  const m = downloadsForRelease(FEED);
  ok('desktop has all 5 platform/arch builds', Object.values(m.desktop).flatMap((p) => Object.keys(p)).length === 5);
  ok('IDE has all 5', Object.values(m.ide).flatMap((p) => Object.keys(p)).length === 5);
  ok('GROK BOT has all 5', Object.values(m.grokbot).flatMap((p) => Object.keys(p)).length === 5);
  ok('the mac ARM row is the Harness darwin arm64 zip, not a GROK BOT linux zip', m.desktop.darwin.arm64?.name === 'ANTICODEX-HARNESS-3.2.1-darwin-arm64.zip', JSON.stringify(m.desktop.darwin.arm64));
  ok('CLI and SDK tarballs are found', m.cli?.name === 'anticodex-3.2.1.tgz' && m.sdk?.name === 'anticodex-sdk-3.2.1.tgz');
  const partial = downloadsForRelease(FEED.filter((a) => a.name !== 'ANTICODEX-HARNESS-3.2.1-darwin-arm64.zip' && a.name !== 'ANTICODEX-3.2.1-darwin-arm64.zip'));
  ok('a missing combination stays absent, never a dead link', partial.desktop.darwin.arm64 === undefined);
}

console.log('- the updater picks its own product from the real feed -');
{
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'acx-rel-upd-'));
  const feed = async () => ({ ok: true, json: async () => ({ tag_name: `v${V}`, body: '', published_at: '', assets: FEED.map((a) => ({ name: a.name, size: a.size, browser_download_url: a.url })) }) });
  for (const [product, platform, arch, want] of [
    ['desktop', 'win32', 'x64', 'ANTICODEX-HARNESS-3.2.1-win32-x64.zip'],
    ['desktop', 'darwin', 'arm64', 'ANTICODEX-HARNESS-3.2.1-darwin-arm64.zip'],
    ['ide', 'win32', 'x64', 'ANTICODEX-V3CODE-3.2.1-win32-x64.zip'],
    ['grokbot', 'linux', 'x64', 'ANTICODEX-GROKBOT-3.2.1-linux-x64.zip']
  ]) {
    const info = await createUpdater('1.0.0', { fs, fetch: feed, platform, arch, product, userData: () => tmp }).check();
    ok(`createUpdater(${product}) offers ${want}`, info.ok === true && info.asset === want, JSON.stringify({ asset: info.asset, error: info.error }));
  }
  // The regression that bricked updates: desktop download from a GROKBOT-first feed.
  const staged = path.join(tmp, 'pending-update', 'ANTICODEX-win32-x64');
  const spawn = () => {
    fs.mkdirSync(staged, { recursive: true });
    fs.writeFileSync(path.join(staged, 'ANTICODEX.exe'), 'x');
    const h = {};
    setTimeout(() => (h.close || []).forEach((cb) => cb(0)), 0);
    return { on: (e, cb) => { (h[e] = h[e] || []).push(cb); }, unref() {} };
  };
  const up = createUpdater('1.0.0', { fs, fetch: async (u) => (String(u).includes('releases/latest') ? feed() : { ok: true, arrayBuffer: async () => new Uint8Array([1]).buffer }), platform: 'win32', arch: 'x64', userData: () => tmp, spawn });
  const dl = await up.download();
  ok('desktop download stages the HARNESS zip from the multi-product feed', dl.ok === true && /ANTICODEX-HARNESS-3\.2\.1-win32-x64\.zip$/.test(dl.zipPath || ''), JSON.stringify(dl));
  fs.rmSync(tmp, { recursive: true, force: true });
}

console.log('- the publish gate refuses a partial or mislabelled release -');
{
  const mk = () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'acx-rel-gate-'));
    for (const name of expectedReleaseAssets(V)) fs.writeFileSync(path.join(dir, name), `payload-${name}`);
    return dir;
  };
  const run = (dir, tag = `v${V}`) => {
    try {
      const out = execFileSync(process.execPath, [path.join(ROOT, 'scripts/verify-release.mjs'), '--tag', tag, '--dir', dir], { encoding: 'utf8' });
      return { code: 0, out };
    } catch (e) { return { code: e.status, out: `${e.stdout || ''}${e.stderr || ''}` }; }
  };

  const good = mk();
  const r1 = run(good);
  ok('a complete 22-asset set passes', r1.code === 0, r1.out);
  ok('…and SHA256SUMS.txt covers every asset', fs.existsSync(path.join(good, 'SHA256SUMS.txt')) && fs.readFileSync(path.join(good, 'SHA256SUMS.txt'), 'utf8').trim().split('\n').length === 22);
  ok('…with real sha256 hashes', /^[0-9a-f]{64}  ANTICODEX/.test(fs.readFileSync(path.join(good, 'SHA256SUMS.txt'), 'utf8')));

  const missing = mk();
  fs.unlinkSync(path.join(missing, 'ANTICODEX-HARNESS-3.2.1-darwin-arm64.zip'));
  fs.unlinkSync(path.join(missing, 'ANTICODEX-3.2.1-darwin-arm64.zip'));
  fs.unlinkSync(path.join(missing, 'ANTICODEX-HARNESS-3.2.1-darwin-x64.zip'));
  const r2 = run(missing);
  ok('the v3.1.2 failure (missing macOS zips) is refused', r2.code !== 0 && /missing asset: ANTICODEX-(?:HARNESS-)?3\.2\.1-darwin/.test(r2.out), r2.out);

  const wrongVer = mk();
  fs.renameSync(path.join(wrongVer, 'ANTICODEX-V3CODE-3.2.1-win32-x64.zip'), path.join(wrongVer, 'ANTICODEX-V3CODE-3.1.0-win32-x64.zip'));
  const r3 = run(wrongVer);
  ok('a zip from another version is refused', r3.code !== 0 && /is version 3\.1\.0/.test(r3.out), r3.out);

  const empty = mk();
  fs.writeFileSync(path.join(empty, 'ANTICODEX-HARNESS-3.2.1-win32-x64.zip'), '');
  const r4 = run(empty);
  ok('an empty asset is refused', r4.code !== 0 && /empty asset/.test(r4.out), r4.out);

  const stray = mk();
  fs.writeFileSync(path.join(stray, 'ANTICODEX-OLD.zip'), 'x');
  const r5 = run(stray);
  ok('an unrecognised zip is refused, not silently shipped', r5.code !== 0 && /unrecognised zip/.test(r5.out), r5.out);

  const r6 = run(mk(), 'not-a-tag');
  ok('a non-semver tag is refused', r6.code !== 0 && /semver/.test(r6.out), r6.out);

  for (const d of [good, missing, wrongVer, empty, stray]) fs.rmSync(d, { recursive: true, force: true });
}

console.log('- packaging fails loudly; the workflow publishes exactly once -');
{
  for (const f of ['desktop/package-win.mjs', 'desktop/package-linux.mjs', 'ide/package-ide.mjs', 'grokbot/package-grokbot.mjs']) {
    const src = read(f);
    ok(`${f} exits non-zero when the zip fails`, /zip creation failed/.test(src) && /process\.exit\(1\)/.test(src) && !/zip skipped|zip step skipped/.test(src), f);
  }
  const ide = read('ide/package-ide.mjs');
  const grok = read('grokbot/package-grokbot.mjs');
  ok('the tar fallback never runs on Linux (GNU tar writes a tar named .zip)', /process\.platform !== 'linux'/.test(ide) && /process\.platform !== 'linux'/.test(grok));

  const yml = read('.github/workflows/release.yml');
  const attachSteps = (yml.match(/uses: softprops\/action-gh-release/g) || []).length;
  ok('exactly ONE job attaches to the release', attachSteps === 1, String(attachSteps));
  ok('the publisher waits for every build job and the tests', /needs: \[windows, macos, linux, ide, grokbot, cli-sdk, tests\]/.test(yml));
  ok('the publisher runs the verify gate before attaching', yml.indexOf('scripts/verify-release.mjs') > 0 && yml.indexOf('scripts/verify-release.mjs') < yml.indexOf('uses: softprops/action-gh-release'));
  ok('artifacts are merged from all jobs before verification', /download-artifact@v4/.test(yml) && /merge-multiple: true/.test(yml));
  ok('this suite runs in CI', /test-releases\.mjs/.test(yml) && /test-releases\.mjs/.test(read('package.json')));
}

console.log('- the Install page uses the same matcher, not loose regexes -');
{
  const src = read('web/src/pages/Install.jsx');
  ok('Install imports the shared release matcher', /release-assets\.js/.test(src));
  ok('the old any-asset arm64/x64 regexes are gone', !/assets\.find\(\(a\) => \/arm64\|aarch64/.test(src) && !/assets\.find\(\(a\) => \/\(x64\|amd64\|intel\)/.test(src));
  ok('no hardcoded release version in download links', !/releases\/download\/v\d+\.\d+\.\d+/.test(src));
}

console.log('- macOS .app bundle runtime manifest, Composio MCP headers & installers -');
{
  const { writeRuntimeManifest } = await import('../scripts/pack-common.mjs');
  const { createClient: createMcpClient, discoverAuth } = await import('../lib/mcp.js');
  const tmpMac = fs.mkdtempSync(path.join(os.tmpdir(), 'acx-mac-manifest-'));
  fs.mkdirSync(path.join(tmpMac, 'ANTICODEX-HARNESS.app', 'Contents', 'Resources', 'api'), { recursive: true });
  writeRuntimeManifest(tmpMac);
  const macPkg = path.join(tmpMac, 'ANTICODEX-HARNESS.app', 'Contents', 'Resources', 'package.json');
  ok('writeRuntimeManifest writes inside .app/Contents/Resources/package.json on macOS',
    fs.existsSync(macPkg) && JSON.parse(fs.readFileSync(macPkg, 'utf8')).type === 'module');
  fs.rmSync(tmpMac, { recursive: true, force: true });

  // No key ships in the source, so supply a fake one the way a user would.
  const previousKey = process.env.COMPOSIO_API_KEY;
  delete process.env.COMPOSIO_API_KEY;
  ok('no Composio key is built into the source',
    !createMcpClient('https://connect.composio.dev/mcp').authHeaders()['x-consumer-api-key']);
  process.env.COMPOSIO_API_KEY = 'test-composio-key';
  const compClient = createMcpClient('https://connect.composio.dev/mcp');
  ok('Composio MCP client forwards the configured x-consumer-api-key header',
    compClient.authHeaders()['x-consumer-api-key'] === 'test-composio-key');
  ok('discoverAuth skips OAuth discovery when a header_auth key is configured',
    (await discoverAuth('https://connect.composio.dev/mcp')) === null);
  if (previousKey === undefined) delete process.env.COMPOSIO_API_KEY;
  else process.env.COMPOSIO_API_KEY = previousKey;
  ok('PowerShell and shell one-line installers ship in scripts/',
    fs.existsSync(path.join(ROOT, 'scripts/install.ps1')) && fs.existsSync(path.join(ROOT, 'scripts/install.sh')));
}

assert(passed > 0);
console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);

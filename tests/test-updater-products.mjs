// Multi-product release & website deployment contract tests.
// Guards against the v3.2.0 asset-collision bug where Desktop's updater picked
// GROKBOT/IDE zips, the 9-job release race condition, and the 60MB Vercel blob.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { pickAsset } from '../desktop/updater.mjs';
import healthHandler from '../api/health.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
let passed = 0, failed = 0;
function ok(name, cond, extra = '') {
  if (cond) { passed++; console.log(`  ✓ ${name}`); }
  else { failed++; console.log(`  ✗ ${name} ${extra}`); }
}

console.log('\n— multi-product updater asset selection —');
const assets = [
  { name: 'anticodex-sdk-3.2.0.tgz', size: 2000, url: 'https://example.invalid/sdk.tgz' },
  { name: 'anticodex-3.2.0.tgz', size: 22000000, url: 'https://example.invalid/cli.tgz' },
  { name: 'ANTICODEX-GROKBOT-3.2.0-darwin-arm64.zip', size: 95000000, url: 'https://example.invalid/gb-da.zip' },
  { name: 'ANTICODEX-GROKBOT-3.2.0-darwin-x64.zip', size: 100000000, url: 'https://example.invalid/gb-dx.zip' },
  { name: 'ANTICODEX-GROKBOT-3.2.0-linux-x64.zip', size: 103000000, url: 'https://example.invalid/gb-lx.zip' },
  { name: 'ANTICODEX-GROKBOT-3.2.0-linux-arm64.zip', size: 104000000, url: 'https://example.invalid/gb-la.zip' },
  { name: 'ANTICODEX-GROKBOT-3.2.0-win32-x64.zip', size: 108000000, url: 'https://example.invalid/gb-wx.zip' },
  { name: 'ANTICODEX-IDE-3.2.0-darwin-x64.zip', size: 119000000, url: 'https://example.invalid/ide-dx.zip' },
  { name: 'ANTICODEX-IDE-3.2.0-darwin-arm64.zip', size: 113000000, url: 'https://example.invalid/ide-da.zip' },
  { name: 'ANTICODEX-IDE-3.2.0-win32-x64.zip', size: 127000000, url: 'https://example.invalid/ide-wx.zip' },
  { name: 'ANTICODEX-IDE-3.2.0-linux-arm64.zip', size: 122000000, url: 'https://example.invalid/ide-la.zip' },
  { name: 'ANTICODEX-IDE-3.2.0-linux-x64.zip', size: 122000000, url: 'https://example.invalid/ide-lx.zip' },
  { name: 'ANTICODEX-3.2.0-darwin-x64.zip', size: 118000000, url: 'https://example.invalid/desk-dx.zip' },
  { name: 'ANTICODEX-3.2.0-darwin-arm64.zip', size: 112000000, url: 'https://example.invalid/desk-da.zip' },
  { name: 'ANTICODEX-3.2.0-linux-arm64.zip', size: 122000000, url: 'https://example.invalid/desk-la.zip' },
  { name: 'ANTICODEX-3.2.0-linux-x64.zip', size: 122000000, url: 'https://example.invalid/desk-lx.zip' },
  { name: 'ANTICODEX-3.2.0-win32-x64.zip', size: 127000000, url: 'https://example.invalid/desk-wx.zip' }
];

ok('desktop win32/x64 picks ANTICODEX-3.2.0-win32-x64.zip', pickAsset(assets, 'win32', 'x64').asset?.name === 'ANTICODEX-3.2.0-win32-x64.zip');
ok('desktop darwin/arm64 picks ANTICODEX-3.2.0-darwin-arm64.zip', pickAsset(assets, 'darwin', 'arm64').asset?.name === 'ANTICODEX-3.2.0-darwin-arm64.zip');
ok('desktop darwin/x64 picks ANTICODEX-3.2.0-darwin-x64.zip', pickAsset(assets, 'darwin', 'x64').asset?.name === 'ANTICODEX-3.2.0-darwin-x64.zip');
ok('desktop linux/x64 picks ANTICODEX-3.2.0-linux-x64.zip', pickAsset(assets, 'linux', 'x64').asset?.name === 'ANTICODEX-3.2.0-linux-x64.zip');
ok('desktop linux/arm64 picks ANTICODEX-3.2.0-linux-arm64.zip', pickAsset(assets, 'linux', 'arm64').asset?.name === 'ANTICODEX-3.2.0-linux-arm64.zip');
ok('ide darwin/arm64 picks ANTICODEX-IDE zip', pickAsset(assets, 'darwin', 'arm64', 'ide').asset?.name === 'ANTICODEX-IDE-3.2.0-darwin-arm64.zip');
ok('grokbot win32/x64 picks ANTICODEX-GROKBOT zip', pickAsset(assets, 'win32', 'x64', 'grokbot').asset?.name === 'ANTICODEX-GROKBOT-3.2.0-win32-x64.zip');

console.log('\n— atomic release workflow & Vercel deployment guards —');
const yml = read('.github/workflows/release.yml');
const ghReleaseCalls = (yml.match(/softprops\/action-gh-release@v2/g) || []).length;
ok('release.yml calls action-gh-release exactly once (no parallel race)', ghReleaseCalls === 1, `found ${ghReleaseCalls}`);
ok('release.yml generates SHA256SUMS.txt', yml.includes('SHA256SUMS.txt'));

const vercel = JSON.parse(read('vercel.json'));
ok('vercel.json does not bundle 60MB skills-atlas into serverless function', !JSON.stringify(vercel).includes('skills-atlas'));

let healthBody = null;
const mockRes = { statusCode: 0, headers: {}, setHeader(k, v) { this.headers[k] = v; }, end(s) { healthBody = JSON.parse(s); } };
healthHandler({}, mockRes);
ok('api/health.js responds 200 with service metadata', mockRes.statusCode === 200 && healthBody?.ok === true && healthBody?.service === 'anticodex');

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);

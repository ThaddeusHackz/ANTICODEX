// Tests for PR 1: Universal Tools Hub, fallback key rotation, zero-secret
// source enforcement, /api/v4 gateway, and shared encrypted desktop vault.

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { HARDCODED, getKey, getKeyCandidates, parseEnvBlock, getKeyStatusMap } from '../lib/keys.js';
import { UNIVERSAL_TOOLS, serviceHubStatus, universalToolDefs, runUniversalTool, isUniversalTool } from '../lib/universal-tools.js';
import { createSharedVault } from '../lib/shared-vault.js';
import { createKeychain } from '../desktop/keychain.mjs';
import v4Handler from '../api/v4.js';

let pass = 0, fail = 0;
function ok(name, cond, detail = '') {
  if (cond) { pass++; console.log(`  ✓ ${name}`); }
  else { fail++; console.error(`  ✗ ${name}${detail ? ` - ${detail}` : ''}`); }
}

console.log('\n- zero hardcoded secrets & key slots -');
const SECRET_SLOTS = [
  'COMPOSIO_API_KEY', 'OPENAI_API_KEY', 'OPENAI_API_KEY_FALLBACK', 'GROQ_API_KEY',
  'GROQ_API_KEY_FALLBACK', 'OPENROUTER_API_KEY', 'GEMINI_API_KEY', 'NVIDIA_API_KEY',
  'INFRON_API_KEY', 'TAVILY_API_KEY', 'ELEVENLABS_API_KEY', 'UNSPLASH_ACCESS_KEY',
  'CF_API_TOKEN', 'CLOUDFLARE_API_TOKEN', 'CF_R2_SECRET_ACCESS_KEY', 'GITHUB_CLIENT_SECRET',
  'FINNHUB_API_KEY', 'FRED_API_KEY', 'EIA_API_KEY', 'NASA_FIRMS_API_KEY', 'NEWS_API_KEY',
  'OPENWEATHER_API_KEY', 'WINDY_API_KEY', 'YOUTUBE_API_KEY', 'OPENSKY_CLIENT_SECRET',
  'AISSTREAM_API_KEY', 'ACLED_PASSWORD', 'UPSTASH_REDIS_REST_TOKEN'
];
ok('every secret slot in HARDCODED is empty in public source', SECRET_SLOTS.every((k) => HARDCODED[k] === ''), SECRET_SLOTS.filter((k) => HARDCODED[k] !== '').join(','));

console.log('\n- env parser & primary/fallback key rotation -');
const parsed = parseEnvBlock(`
# comment
GROQ_API_KEY=gsk_first_test
GROQ_API_KEY=gsk_second_test
OPENAI_API_KEY="sk_first_test"
OPENAI_API_KEY=sk_second_test
INFRON_API_KEY=sk_infron_test
`);
ok('duplicate GROQ_API_KEY promotes second value to GROQ_API_KEY_FALLBACK', parsed.GROQ_API_KEY === 'gsk_first_test' && parsed.GROQ_API_KEY_FALLBACK === 'gsk_second_test');
ok('duplicate OPENAI_API_KEY promotes second value to OPENAI_API_KEY_FALLBACK', parsed.OPENAI_API_KEY === 'sk_first_test' && parsed.OPENAI_API_KEY_FALLBACK === 'sk_second_test');
ok('getKeyCandidates returns primary then fallback', getKeyCandidates('GROQ_API_KEY', parsed).length === 2 && getKeyCandidates('GROQ_API_KEY', parsed)[1] === 'gsk_second_test');
ok('getKeyStatusMap returns booleans only (never secret strings)', typeof getKeyStatusMap(parsed).GROQ_API_KEY === 'boolean' && getKeyStatusMap(parsed).GROQ_API_KEY === true);
process.env.GROQ_API_KEY_FALLBACK = 'gsk_env_fallback_probe';
const resolvedFallback = getKey('GROQ_API_KEY');
delete process.env.GROQ_API_KEY_FALLBACK;
ok('getKey resolves fallback alias when primary env is empty', resolvedFallback === 'gsk_env_fallback_probe');

console.log('\n- universal tools hub & /api/v4 gateway -');
ok('20 universal tools registered', UNIVERSAL_TOOLS.length === 20);
ok('universalToolDefs produces valid function schemas', universalToolDefs({}).every((d) => d.type === 'function' && d.function?.name && d.function?.parameters));
ok('serviceHubStatus reports configured status accurately', serviceHubStatus({ FINNHUB_API_KEY: 'demo' }).find((s) => s.name === 'finance_quote_finnhub')?.configured === true);
const missingRes = await runUniversalTool('finance_quote_finnhub', { symbol: 'NVDA' }, {});
ok('unconfigured tool returns honest error + fix', missingRes.ok === false && /FINNHUB_API_KEY/.test(missingRes.error || '') && Boolean(missingRes.fix));
ok('isUniversalTool detects registered tools', isUniversalTool('fires_satellite_nasa_firms') && !isUniversalTool('not_a_real_tool'));

const mockRes = () => {
  const out = { statusCode: 200, headers: {}, body: '' };
  out.setHeader = (k, v) => { out.headers[k] = v; };
  out.writeHead = (c, h) => { out.statusCode = c; Object.assign(out.headers, h || {}); };
  out.end = (chunk) => { out.body += String(chunk || ''); };
  return out;
};
const r1 = mockRes();
await v4Handler({ method: 'GET', url: '/api/v4?action=universal_tools&op=status', headers: {} }, r1);
const j1 = JSON.parse(r1.body);
ok('/api/v4 universal_tools status returns 20 services', r1.statusCode === 200 && j1.ok === true && j1.total === 20);

console.log('\n- shared encrypted desktop vault & keychain sync -');
const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'acx-vault-'));
const mockSafeStorage = {
  isEncryptionAvailable: () => true,
  encryptString: (s) => Buffer.from(`ENC:${s}`, 'utf8'),
  decryptString: (b) => b.toString('utf8').replace(/^ENC:/, '')
};
const vault = createSharedVault({ safeStorage: mockSafeStorage, dir: tmpDir });
const imp = vault.importEnvText('FINNHUB_API_KEY=test_finnhub_123\nINFRON_API_KEY=test_infron_456\n');
ok('shared vault imports .env block encrypted', imp.ok === true && imp.encrypted === true && imp.imported.length === 2);
const loaded = vault.load();
ok('shared vault decrypts saved keys cleanly', loaded.encrypted === true && loaded.keys.FINNHUB_API_KEY === 'test_finnhub_123');
const rawDisk = fs.readFileSync(vault.status().path, 'utf8');
ok('plaintext secret never written on disk when safeStorage is active', !rawDisk.includes('test_finnhub_123'));

let memState = {};
const kc = createKeychain({ safeStorage: mockSafeStorage, readState: () => memState, writeState: (patch) => { memState = { ...memState, ...patch }; }, sharedVaultDir: tmpDir });
kc.setOne('TAVILY_API_KEY', 'tvly_sync_test');
ok('desktop keychain mirrors updates into shared vault', vault.load().keys.TAVILY_API_KEY === 'tvly_sync_test');
fs.rmSync(tmpDir, { recursive: true, force: true });

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);

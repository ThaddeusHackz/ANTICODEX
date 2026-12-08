// Desktop parity tests - the .exe is a second product, and every fix that only
// lives in the web path is a fix the packaged app never got. This suite pins the
// things that make the desktop copy actually equal to the website: the same
// bridge in-process (so live model ids, verify-on-save and the retry apply),
// keys that are encrypted where the OS allows it and honestly reported where it
// does not, gateways on the machine's own network, and a version number that the
// updater can compare with a real GitHub Release.
//
// Run: node tests/test-desktop.mjs

import { spawn, execFileSync } from 'node:child_process';
import net from 'node:net';
import assert from 'node:assert';
import os from 'node:os';
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import { createKeychain } from '../desktop/keychain.mjs';
import { createUpdater } from '../desktop/updater.mjs';

const ROOT = path.resolve(new URL('..', import.meta.url).pathname);
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
let passed = 0; let failed = 0;
function ok(name, cond, extra = '') {
  if (cond) { passed++; console.log(`  ✓ ${name}`); } else { failed++; console.log(`  ✗ ${name} ${extra}`); }
}

const DESKTOP_PKG = JSON.parse(read('desktop/package.json'));

// ---------------------------------------------------------------------------
// A fake OpenAI-compatible gateway on loopback: the address a desktop user's
// Ollama / LM Studio / vLLM box would have, and the only kind of upstream this
// sandbox can reach.
// ---------------------------------------------------------------------------
const LIVE = ['mock/desktop-live', 'mock/desktop-big'];
const hits = [];
const UPSTREAM = await new Promise((resolve) => {
  const srv = http.createServer((req, res) => {
    let raw = '';
    req.on('data', (c) => { raw += c; });
    req.on('end', () => {
      let body = {};
      try { body = JSON.parse(raw || '{}'); } catch { /* not json */ }
      hits.push({ url: req.url, auth: req.headers.authorization || '', body });
      res.setHeader('Content-Type', 'application/json');
      if (req.url.includes('/models')) return res.end(JSON.stringify({ object: 'list', data: LIVE.map((id) => ({ id })) }));
      if (!LIVE.includes(String(body.model || ''))) {
        return res.end(JSON.stringify({ error: { message: `The model \`${body.model}\` does not exist or you are not allowed to access it` } }));
      }
      return res.end(JSON.stringify({ choices: [{ message: { role: 'assistant', content: `gateway answered with ${body.model}` } }], model: body.model, usage: { total_tokens: 4 } }));
    });
  });
  srv.listen(0, '127.0.0.1', () => resolve(srv));
});
const UP = `http://127.0.0.1:${UPSTREAM.address().port}/v1`;

function freePort() {
  return new Promise((resolve, reject) => {
    const probe = net.createServer();
    probe.once('error', reject);
    probe.listen(0, '127.0.0.1', () => { const p = probe.address().port; probe.close(() => resolve(p)); });
  });
}

const LOCAL_TOKEN = 'a'.repeat(48);
async function bootServer({ local }) {
  const port = await freePort();
  const data = fs.mkdtempSync(path.join(os.tmpdir(), `acx-desktop-${local ? 'local' : 'pub'}-`));
  const env = {
    ...process.env, PORT: String(port), HOST: '127.0.0.1', ANTICODEX_DATA: data,
    // exactly what main.mjs does for the in-process bridge - and nothing else
    // ever sets it
    ...(local ? { ANTICODEX_LOCAL_TOKEN: LOCAL_TOKEN } : {})
  };
  if (!local) delete env.ANTICODEX_LOCAL_TOKEN;
  const proc = spawn('node', ['server.mjs'], { cwd: ROOT, env, stdio: 'ignore' });
  const base = `http://127.0.0.1:${port}`;
  let up = false;
  for (let i = 0; i < 60 && !up; i++) {
    try { await fetch(`${base}/api/bridge`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'health' }) }); up = true; } catch { await new Promise((r) => setTimeout(r, 200)); }
  }
  assert(up, `test server (${local ? 'local' : 'public'}) did not start`);
  return { proc, base, data };
}

async function call(base, action, payload = {}, headers = {}) {
  const res = await fetch(`${base}/api/bridge`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...headers },
    body: JSON.stringify({ action, ...payload })
  });
  return { status: res.status, data: await res.json().catch(() => ({})) };
}

const DESKTOP_DEF = {
  id: 'custom_desktop', name: 'Ollama (this machine)', type: 'openai',
  endpoint: UP, key_env: 'CUSTOM_DESKTOP_API_KEY',
  // A key inside a gateway row is never honoured - only the key_env name is, and
  // the value comes from the account / the machine's own keychain.
  api_key: 'LEAKED-FROM-PAYLOAD',
  default_model: 'mock/stale-catalog', models: [{ id: 'mock/stale-catalog', label: 'Stale Guess' }]
};
const LOCAL_HDR = { 'x-anticodex-local': LOCAL_TOKEN };

// ===========================================================================
console.log('- the sources the .exe is built from -');
for (const f of ['desktop/main.mjs', 'desktop/preload.mjs', 'desktop/updater.mjs', 'desktop/keychain.mjs', 'desktop/computer-use.mjs', 'desktop/package-win.mjs']) {
  let parses = true;
  try { execFileSync(process.execPath, ['--check', f], { cwd: ROOT }); } catch { parses = false; }
  ok(`${f} parses`, parses);
}
ok('desktop main loads the same bridge the website runs', /api\/bridge\.js|'bridge\.js'/.test(read('desktop/main.mjs')) && read('desktop/main.mjs').includes('BRIDGE_CANDIDATES'));
{
  const main = read('desktop/main.mjs');
  const at = main.indexOf('ANTICODEX_LOCAL_TOKEN');
  ok('the local trust secret is minted before the bridge is imported', at > 0 && at < main.indexOf("await import(pathToFileURL(bridgePath))"));
  ok('and it is random per install, never a constant', /crypto\.randomBytes\(24\)\.toString\('hex'\)/.test(main));
}
{
  const main = read('desktop/main.mjs');
  const proxy = main.slice(main.indexOf("ipcMain.handle('acx:api'"), main.indexOf("ipcMain.handle('acx:computer'"));
  ok('every desktop request carries this machine’s keys', /provider_keys:\s*getKeychain\(\)\.load\(\)\.keys/.test(proxy));
  ok('…and its own gateway list', /provider_defs\s*=\s*state\.customProviders/.test(proxy));
  ok('…and the local token only to the in-process server', /base === apiBase.*x-anticodex-local/s.test(proxy.replace(/\n\s*/g, ' ')));
  ok('a non-JSON bridge answer becomes a readable error, not a crash', /bridge answered HTTP/.test(proxy));
}
{
  const preload = read('desktop/preload.mjs');
  const main = read('desktop/main.mjs');
  // Skill install: one handler, three roots, and the atlas path must not need a
  // picker (a slug is enough because the body ships with the app).
  ok('skill install defaults to the same root the web UI exports to', /SKILL_TARGETS\[opts\.target\] \? opts\.target : 'qoder'/.test(main));
  ok('…and knows all three roots Qoder/Codex/Claude read', /qoder:.*'\.qoder'.*'skills'/.test(main.replace(/\n\s*/g, ' ')) && /codex:/.test(main) && /claude:/.test(main));
  ok('…writing an atlas skill without a file picker', /exportSkill\(String\(opts\.slug\)/.test(main));
  ok('…and the picker path receives the chosen root', /installSkillArchive\(\{ dest:/.test(main));
  ok('so the Installed tab can see what Browse installed', /acx:skillRoots/.test(main) && /skillRoots: \(\) => ipcRenderer\.invoke/.test(preload));
  // Daytona in main: the private key must never be reachable from a page.
  ok('SSH to Daytona runs in the main process', /ipcMain\.handle\('acx:daytona'/.test(main));
  ok('…importing daytona.js through libURL, never a path inside the ASAR', /await import\(libURL\('daytona\.js'\)\)/.test(main));
  ok('no main-process import() reaches lib/ via __dirname (unreadable inside the ASAR)', !/import\(\s*pathToFileURL\(path\.join\(__dirname,\s*'\.\.',\s*'lib'/.test(main));
  ok('…exposing no key material, only the ops', (() => {
    const at = main.indexOf("ipcMain.handle('acx:daytona'");
    const block = main.slice(at, at + 1600);
    return /case 'exec'/.test(block) && !/privateKey|readFileSync.*id_/.test(block);
  })());
  ok('…and the renderer routes through it when it is there', /anticodexDesktop\?\.daytona/.test(read('web/src/lib/api.js')));
  const wanted = [...preload.matchAll(/invoke\('(acx:[A-Za-z:_-]+)'/g)].map((m) => m[1]);
  const offered = new Set([...main.matchAll(/ipcMain\.handle\('(acx:[A-Za-z:_-]+)'/g)].map((m) => m[1]));
  const missing = wanted.filter((c) => !offered.has(c));
  ok(`every channel the UI invokes is handled (${wanted.length} checked)`, missing.length === 0, `missing: ${missing.join(', ')}`);
  ok('the app version reaches the UI without reading from disk', /additionalArguments/.test(main) && /--anticodex-version=\$\{VERSION\}/.test(main) && /flag\('version'/.test(preload));
  ok('so does whether the keychain is really encrypted', /--anticodex-keychain=/.test(main) && /flag\('keychain'/.test(preload));
}
{
  const packager = read('desktop/package-win.mjs');
  ok('the packager ships the bridge with the .exe', /--extra-resource=.*'api'/.test(packager));
  ok('…and the provider catalog / key registry', /--extra-resource=.*'lib'/.test(packager));
  ok('…and a freshly built web bundle', /npm', \['run', 'build'\]/.test(packager) && /'web', 'dist'/.test(packager));
  ok('the version comes from package.json, not a literal in the script', /--app-version=\$\{appVersion\}/.test(packager) && !/0\.1\.\d/.test(packager));
}
{
  // resources/package.json {"type":"module"} is what lets Node import the ESM
  // bridge at all in a packaged app. One packager skipping it ships an exe that
  // boots into a dead UI, so all five packagers are pinned to the shared writer.
  ok('the shared manifest writer pins type: module', /type:\s*'module'/.test(read('scripts/pack-common.mjs')));
  for (const p of ['desktop/package-win.mjs', 'desktop/package-mac.mjs', 'desktop/package-linux.mjs', 'ide/package-ide.mjs', 'grokbot/package-grokbot.mjs']) {
    ok(`packager writes the ESM runtime manifest (${p})`, /writeRuntimeManifest\(/.test(read(p)));
  }
  const main = read('desktop/main.mjs');
  ok('a failed local-server bind surfaces natively, never a hang', /showErrorBox\(/.test(main) && /boot: 'failed'/.test(main));
  ok('the packaged boot smoke imports the lib modules main uses via libURL', /SMOKE FAIL lib import/.test(main) && /await import\(libURL\(mod\)\)/.test(main));
}
{
  const main = read('desktop/main.mjs');
  const updater = read('desktop/updater.mjs');
  const preload = read('desktop/preload.mjs');
  ok('no source hardcodes its own version number', !/['"]0\.1\.\d['"]/.test(main) && !/['"]0\.1\.\d['"]/.test(updater) && !/['"]0\.1\.\d['"]/.test(preload));
  ok('the version the app reports matches the packaged app', new RegExp(`"version":\\s*"${DESKTOP_PKG.version}"`).test(read('desktop/package.json')));
  ok('and matches what the website shows as its build', read('lib/keys.js').includes(`export const VERSION = '${DESKTOP_PKG.version}';`));
  const yml = read('.github/workflows/release.yml');
  ok('the release workflow does not pin a version in the asset name', !/ANTICODEX-0\.1\.\d/.test(yml));
  ok('this suite runs in CI', /test-desktop\.mjs/.test(yml) && /test-desktop\.mjs/.test(read('package.json')));
}

// ===========================================================================
console.log('- mac packaging never logs notarization credentials -');
{
  const source = read('desktop/package-mac.mjs');
  const runSource = source.slice(source.indexOf('const run ='), source.indexOf('const capture ='));
  const sentinel = 'NOTARY-PASSWORD-SENTINEL';
  for (const passwordArgs of [['--password', sentinel], [`--password=${sentinel}`], ['-p', sentinel]]) {
    for (const fail of [false, true]) {
      const logs = [];
      let received, thrown;
      const run = new Function('log', 'execFileSync', 'HERE', `${runSource}\nreturn run;`)(
        (line) => logs.push(line),
        (cmd, args, opts) => {
          received = { cmd, args, opts };
          if (fail) {
            const error = new Error(`notarytool failed: ${sentinel}`);
            error.stderr = Buffer.from(sentinel);
            error.spawnargs = args;
            throw error;
          }
          return Buffer.from(`notarytool accepted ${sentinel}`);
        }, path.join(ROOT, 'desktop')
      );
      try { run('xcrun', ['notarytool', 'submit', 'fixture.zip', ...passwordArgs], { stdio: 'inherit' }); }
      catch (error) { thrown = error; }
      ok(`notarization ${passwordArgs[0].split('=')[0]} ${fail ? 'failure' : 'success'} redacts logs`, !logs.join('\n').includes(sentinel) && logs.some((line) => line.includes('[REDACTED]')));
      ok('sensitive subprocess output cannot bypass redaction', received.opts.stdio.join(',') === 'ignore,pipe,pipe');
      ok('the real subprocess still receives the unchanged password argument', received.args.slice(-passwordArgs.length).join('|') === passwordArgs.join('|'));
      if (fail) {
        ok('error messages, stacks and attached fields do not expose the password', !!thrown && !`${thrown.stack}${JSON.stringify(thrown)}`.includes(sentinel) && /notarytool failed/.test(thrown.message));
      } else ok('a successful notarization command still succeeds', !thrown);
    }
  }
}

// ===========================================================================
console.log('- desktop static paths are refused before a file is read -');
{
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'acx-static-'));
  const dist = path.join(tmp, 'dist');
  const sibling = path.join(tmp, 'dist-private');
  fs.mkdirSync(dist);
  fs.mkdirSync(sibling);
  fs.writeFileSync(path.join(dist, 'index.html'), 'SPA');
  fs.writeFileSync(path.join(dist, 'app.js'), 'bundled script');
  fs.writeFileSync(path.join(sibling, 'secret.txt'), 'must not be read');
  fs.symlinkSync(path.join(sibling, 'secret.txt'), path.join(dist, 'escape.txt'));
  fs.symlinkSync(sibling, path.join(dist, 'escape-dir'), 'junction');
  fs.symlinkSync(path.join(dist, 'app.js'), path.join(dist, 'inside.js'));
  const source = read('desktop/main.mjs');
  const handlerSource = source.slice(source.indexOf('  const MIME ='), source.indexOf('  await new Promise((resolve, reject) => {'));
  let reads = [];
  const handler = new Function('http', 'fs', 'path', 'WEB_DIST', 'bridge', `${handlerSource}\nreturn server;`)(
    { createServer: (callback) => callback },
    { ...fs, createReadStream: (file) => { reads.push(file); return { pipe: (res) => res.end(fs.readFileSync(file, 'utf8')) }; } },
    path, dist, null
  );
  const request = (url) => {
    reads = [];
    const response = { status: 0, body: '', writeHead(code) { this.status = code; }, end(body) { this.body = body; } };
    let thrown = null;
    try { handler({ url }, response); } catch (error) { thrown = error; }
    return { ...response, thrown, reads };
  };
  try {
    for (const url of ['/%', '/%E0%A4%A', '/%00', 'http://[invalid']) {
      const result = request(url);
      ok(`malformed path ${url} returns 400 without reading`, result.status === 400 && !result.thrown && result.reads.length === 0);
    }
    for (const url of ['/..%2fdist-private/secret.txt', '/%2e%2e%2fdist-private/secret.txt', '/escape.txt', '/escape-dir/secret.txt', '/escape-dir/missing']) {
      const result = request(url);
      ok(`escaping path ${url} returns 403 before read`, result.status === 403 && !result.thrown && result.reads.length === 0);
    }
    for (const url of ['/app.js', '/inside.js']) {
      const result = request(url);
      ok(`contained asset ${url} is still served`, result.status === 200 && result.body === 'bundled script' && result.reads.length === 1);
    }
    for (const url of ['/', '/settings/models']) {
      const result = request(url);
      ok(`SPA route ${url} still falls back to index`, result.status === 200 && result.body === 'SPA');
    }
    fs.unlinkSync(path.join(dist, 'index.html'));
    fs.symlinkSync(path.join(sibling, 'secret.txt'), path.join(dist, 'index.html'));
    const fallback = request('/missing');
    ok('an escaping SPA fallback is refused before read', fallback.status === 403 && fallback.reads.length === 0);
    fs.unlinkSync(path.join(dist, 'index.html'));
    const missing = request('/missing');
    ok('a missing bundle still gives reinstall guidance', missing.status === 200 && /reinstall/.test(missing.body) && missing.reads.length === 0);
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
}

// ===========================================================================
console.log('- the updater can only help if the version moved -');
{
  const realFetch = globalThis.fetch;
  const release = (tag) => { globalThis.fetch = async () => ({ ok: true, json: async () => ({ tag_name: tag, body: 'notes', published_at: '2026-10-19T00:00:00Z', assets: [{ name: 'ANTICODEX.zip', size: 10, browser_download_url: 'https://example.invalid/a.zip' }] }) }); };
  try {
    release(`v${DESKTOP_PKG.version}`);
    const same = await createUpdater(DESKTOP_PKG.version).check();
    ok('the installed build is not offered an update to itself', same.ok === true && same.available === false, JSON.stringify(same));
    release(`v${DESKTOP_PKG.version}`);
    const older = await createUpdater('0.0.1').check();
    ok('an older install IS offered this release (that is how it gets the fixes)', older.available === true && older.version === DESKTOP_PKG.version, JSON.stringify(older));
    globalThis.fetch = async () => ({ ok: false, status: 404, json: async () => ({}) });
    const gone = await createUpdater(DESKTOP_PKG.version).check();
    ok('a missing release feed is reported, not thrown', gone.ok === false && /release feed/.test(gone.error), JSON.stringify(gone));
  } finally { globalThis.fetch = realFetch; }
}

// ===========================================================================
console.log('- keys on this machine are protected where the OS allows it -');
{
  const fakeSafe = {
    isEncryptionAvailable: () => true,
    encryptString: (s) => Buffer.from(`enc:${s}`, 'utf8'),
    decryptString: (b) => b.toString('utf8').replace(/^enc:/, '')
  };
  let file = {};
  const state = () => file;
  const write = (patch) => { file = { ...file, ...patch }; };

  let kc = createKeychain({ safeStorage: fakeSafe, readState: state, writeState: write });
  const r = kc.save({ NVIDIA_API_KEY: 'nvapi-secret-1234', lowercase_ok: 'ignored', A: 'too short', EMPTY_KEY: '  ' });
  ok('a save reports what it stored', r.ok === true && r.encrypted === true && r.saved.join(',') === 'NVIDIA_API_KEY', JSON.stringify(r));
  ok('the value on disk is not the value you typed', !JSON.stringify(file).includes('nvapi-secret-1234'), JSON.stringify(file));
  ok('…but reading it back gives you exactly that key', kc.load().keys.NVIDIA_API_KEY === 'nvapi-secret-1234');
  ok('anything that is not an env name never reaches disk', !JSON.stringify(file).includes('ignored') && !JSON.stringify(file).includes('too short'));

  // the older layout: plaintext map, no ciphertext field
  file = { providerKeys: { OPENAI_API_KEY: 'sk-old-plaintext' }, theme: 'dark' };
  const log = [];
  kc = createKeychain({ safeStorage: fakeSafe, readState: state, writeState: write, log: (m) => log.push(m) });
  const migrated = kc.load();
  ok('an existing plaintext keychain is read, then upgraded', migrated.keys.OPENAI_API_KEY === 'sk-old-plaintext' && migrated.migrated === true, JSON.stringify(migrated));
  ok('and the plaintext copy is gone afterwards', file.providerKeys === null && !JSON.stringify(file).includes('sk-old-plaintext'), JSON.stringify(file));
  ok('unrelated app state survives the migration', file.theme === 'dark');

  // a DPAPI blob belongs to one Windows user; a copied profile cannot read it
  file = { providerKeysEnc: 'not-a-real-ciphertext' };
  kc = createKeychain({
    safeStorage: { ...fakeSafe, decryptString: () => { throw new Error('Unable to decrypt'); } },
    readState: state, writeState: write, log: (m) => log.push(m)
  });
  const broken = kc.load();
  ok('an unreadable blob comes back empty instead of as a corrupt key', broken.keys && Object.keys(broken.keys).length === 0, JSON.stringify(broken));
  ok('and the reason is written to the app log', log.some((m) => /keychain unreadable/i.test(m)), log.join('|'));

  // no OS keyring (Linux without libsecret): say so, do not pretend
  file = {};
  kc = createKeychain({ safeStorage: { isEncryptionAvailable: () => false }, readState: state, writeState: write });
  const plain = kc.save({ NVIDIA_API_KEY: 'nvapi-visible' });
  ok('without secure storage the keys still work', plain.ok === true && kc.load().keys.NVIDIA_API_KEY === 'nvapi-visible');
  ok('…and the app records that they are NOT encrypted', plain.encrypted === false && kc.status().backend === 'plaintext-file' && kc.status().encrypted === false, JSON.stringify(kc.status()));

  file = { providerKeysEnc: 'x' };
  kc = createKeychain({ safeStorage: fakeSafe, readState: state, writeState: write });
  kc.setOne('GROQ_API_KEY', 'gsk_1');
  ok('one key can be set without touching the others', kc.load().keys.GROQ_API_KEY === 'gsk_1');
  kc.remove('GROQ_API_KEY');
  ok('and removed again', !('GROQ_API_KEY' in kc.load().keys));
}

// ===========================================================================
const local = await bootServer({ local: true });
const pub = await bootServer({ local: false });
try {
  console.log('- an offline desktop still proves the key it just saved -');
  {
    const r = await call(local.base, 'test_endpoint', { provider: 'custom_desktop', provider_defs: [DESKTOP_DEF] }, LOCAL_HDR);
    ok('test_endpoint answers with no web session at all', r.status === 200 && r.data.ok === true, JSON.stringify(r.data).slice(0, 200));
    ok('…and says which model replied', typeof r.data.model === 'string' && LIVE.includes(r.data.model), JSON.stringify(r.data).slice(0, 200));
    ok('the key from the payload never reaches the wire', !/LEAKED/.test(String(hits.at(-1)?.auth || '')), JSON.stringify(hits.at(-1)?.auth));
    ok('and no "Bearer undefined" is sent to an open gateway', !/undefined/.test(String(hits.at(-1)?.auth || '')), JSON.stringify(hits.at(-1)?.auth));
    const noHdr = await call(local.base, 'test_endpoint', { provider: 'custom_desktop', provider_defs: [DESKTOP_DEF] });
    ok('without the local token the gate is still closed', noHdr.status === 401, JSON.stringify(noHdr.data).slice(0, 120));
    const spoof = await call(local.base, 'test_endpoint', { provider: 'custom_desktop', provider_defs: [DESKTOP_DEF] }, { ...LOCAL_HDR, 'x-forwarded-for': '203.0.113.7' });
    ok('a proxied request cannot claim to be the machine itself', spoof.status === 401, JSON.stringify(spoof.data).slice(0, 120));
    const wrong = await call(local.base, 'test_endpoint', { provider: 'custom_desktop' }, { 'x-anticodex-local': 'guess'.repeat(4) });
    ok('a guessed token is refused', wrong.status === 401);

    const sync = await call(local.base, 'sync_models', { provider: 'custom_desktop', provider_defs: [DESKTOP_DEF] }, LOCAL_HDR);
    ok('a gateway on this machine can be synced while signed out', sync.data.ok === true && sync.data.models.some((m) => m.id === 'mock/desktop-live'), JSON.stringify(sync.data).slice(0, 200));

    const chat = await call(local.base, 'chat', {
      provider: 'custom_desktop', model: 'default',
      messages: [{ role: 'user', content: 'hi' }],
      provider_defs: [DESKTOP_DEF], provider_keys: { CUSTOM_DESKTOP_API_KEY: 'desktop-key' }
    }, LOCAL_HDR);
    ok('chat reaches the user’s own gateway', chat.data.model && String(chat.data.content || chat.data.text).includes('gateway answered with'), JSON.stringify(chat.data).slice(0, 200));
    const last = hits.at(-1);
    ok('with the key from the device store, not the key in the gateway row', last?.auth === 'Bearer desktop-key', JSON.stringify(last?.auth));
    ok('and a live model id, never the word “default”', LIVE.includes(String(last?.body?.model)), JSON.stringify(last?.body?.model));
    ok('a stale catalog id was replaced by one that exists', chat.data.retried_with || LIVE.includes(String(last?.body?.model)), JSON.stringify(chat.data).slice(0, 160));

    const cfg = await call(local.base, 'config', {
      provider_defs: [DESKTOP_DEF], provider_keys: { CUSTOM_DESKTOP_API_KEY: 'desktop-key' }
    }, LOCAL_HDR);
    const row = (cfg.data.providers || []).find((p) => p.id === 'custom_desktop');
    ok('the device gateway shows up as configured on this machine', Boolean(row) && row.configured === true, JSON.stringify(row).slice(0, 200));
    ok('with the ids the endpoint really listed', row?.models?.some((m) => m.id === 'mock/desktop-live' && m.live === true), JSON.stringify(row?.models).slice(0, 200));
    ok('and the row is marked verified', row?.verified === true, JSON.stringify(row).slice(0, 200));
    const pickerRow = (await call(local.base, 'models', {
      provider_defs: [DESKTOP_DEF], provider_keys: { CUSTOM_DESKTOP_API_KEY: 'desktop-key' }
    }, LOCAL_HDR)).data.picker?.providers?.find((p) => p.id === 'custom_desktop');
    ok('the top-bar picker lists this machine’s gateway too', pickerRow?.verified === true && pickerRow.models.some((m) => m.live === true), JSON.stringify(pickerRow).slice(0, 240));
    const keyless = await call(local.base, 'config', {
      provider_defs: [{ ...DESKTOP_DEF, key_env: undefined, api_key: 'LEAKED-FROM-PAYLOAD' }]
    }, LOCAL_HDR);
    ok('a keyless local gateway is still usable, not called unconfigured', (keyless.data.providers || []).find((p) => p.id === 'custom_desktop')?.models?.length > 0, JSON.stringify(keyless.data.providers?.find((p) => p.id === 'custom_desktop')).slice(0, 220));
    ok('config states that private gateways are allowed here', cfg.data.local_gateway_allowed === true, JSON.stringify(cfg.data.local_gateway_allowed));
    ok('nothing had to be dropped, so no warning is shown', cfg.data.provider_defs_note === undefined);
    ok('the desktop build reports its version', cfg.data.version === DESKTOP_PKG.version, JSON.stringify(cfg.data.version));
  }

  console.log('- the same server without that trust -');
  {
    const r = await call(pub.base, 'test_endpoint', { endpoint: UP, api_key: 'x' });
    ok('a public instance will not dial a loopback address', r.status === 401 || r.status === 403, JSON.stringify(r.data).slice(0, 140));
    const cfg = await call(pub.base, 'config', { provider_defs: [DESKTOP_DEF] });
    ok('and will not show a private gateway as usable', !(cfg.data.providers || []).some((p) => p.id === 'custom_desktop'));
    ok('it says so in one line the UI can print', /desktop/i.test(cfg.data.provider_defs_note || ''), JSON.stringify(cfg.data.provider_defs_note));
    ok('local_gateway_allowed is false for a browser', cfg.data.local_gateway_allowed === false);
    const chat = await call(pub.base, 'chat', { provider: 'custom_desktop', model: 'x', messages: [{ role: 'user', content: 'hi' }], provider_defs: [DESKTOP_DEF] });
    ok('and it refuses that chat rather than answering from another model', chat.data.ok === false && chat.data.verdict === 'blocked' && !/Demo Core/.test(chat.data.text || ''), JSON.stringify(chat.data).slice(0, 160));
  }

  console.log('- a website in the user’s browser is not "this machine" -');
  {
    // The loopback socket alone used to be the whole gate: any site the user
    // visits could POST a simple request (no preflight) and run code here.
    const port = new URL(local.base).port;
    const evil = { ...LOCAL_HDR, Origin: 'https://evil.example' };
    const evilRef = { ...LOCAL_HDR, Referer: 'https://evil.example/page' };
    const same = { ...LOCAL_HDR, Origin: `http://127.0.0.1:${port}` };
    const sb = await call(local.base, 'sandbox', { op: 'status' }, evil);
    ok('a cross-origin loopback POST cannot reach the sandbox', sb.status === 403, JSON.stringify(sb.data).slice(0, 120));
    const sbRef = await call(local.base, 'sandbox', { op: 'status' }, evilRef);
    ok('…a foreign Referer is refused the same way', sbRef.status === 403);
    const ws = await call(local.base, 'workspace_fs', { op: 'status' }, evil);
    ok('…nor the workspace filesystem', ws.status === 403, JSON.stringify(ws.data).slice(0, 120));
    const eg = await call(local.base, 'egress', { op: 'start', mode: 'allowlist', allow: ['api.openai.com'] }, evil);
    ok('…nor start an egress proxy on this machine', eg.data.ok === false && eg.data.needs_local === true, JSON.stringify(eg.data).slice(0, 120));
    const okSb = await call(local.base, 'sandbox', { op: 'status' }, same);
    ok('the app’s own same-origin pages still work', okSb.status === 200 && okSb.data.ok === true, JSON.stringify(okSb.data).slice(0, 120));
    const okPlain = await call(local.base, 'sandbox', { op: 'status' }, LOCAL_HDR);
    ok('…and header-less local callers (IPC proxy, CLI)', okPlain.status === 200);
    const localhostOrigin = await call(local.base, 'sandbox', { op: 'status' }, { ...LOCAL_HDR, Origin: `http://localhost:${port}` });
    ok('…including localhost origins', localhostOrigin.status === 200);

    const stream = await fetch(`${local.base}/api/bridge`, {
      method: 'POST', headers: { 'Content-Type': 'application/json', ...LOCAL_HDR },
      body: JSON.stringify({ action: 'chat_stream', provider: 'anticodex', model: 'anticodex/demo-core', messages: [{ role: 'user', content: 'hi' }] })
    });
    ok('streamed chat carries no wildcard CORS for other sites to read', stream.headers.get('access-control-allow-origin') === null, String(stream.headers.get('access-control-allow-origin')));
    await stream.body?.cancel().catch(() => {});

    const apiSrc = read('web/src/lib/api.js');
    ok('keychain-dependent actions ride the IPC proxy', /DESKTOP_PROXY = \[[^\]]*'config'\]/.test(apiSrc));
    ok('the renderer never fetches raw keychain keys', !/getKeys\(\)/.test(apiSrc));
    ok('…and no raw-key channel exists in preload or main', !/acx:getKeys/.test(read('desktop/preload.mjs')) && !/acx:getKeys/.test(read('desktop/main.mjs')));
  }

  console.log('- the web UI still matches the packaged one -');
  {
    const settings = read('web/src/pages/Settings.jsx');
    ok('Settings reads the gateway list from the app, not only localStorage', /desktop\?\.getCustoms/.test(settings));
    ok('one write path keeps both copies in step', /function writeCustoms/.test(settings) && /desktop\.saveCustoms/.test(settings));
    ok('a key typed into the gateway form is stored, not embedded in the row', !/acx_custom_providers',\s*JSON\.stringify\(\[\.\.\.customs,\s*\{\s*id:.*\.\.\.v\s*\}\]\)/.test(settings) && /storeKey\(key_env, v\.api_key\)/.test(settings));
    ok('custom gateways get the same card as every provider', /customs\.map[\s\S]{0,1800}<ProviderCard/.test(settings));
    ok('…including Sync, whose result decides whether it looks ready', /const live = providers\.find\(\(p\) => p\.id === c\.id\)/.test(settings));
    ok('the desktop tab tells the truth about the keychain', /encrypted \? 'encrypted' : 'plaintext'/.test(settings));
    ok('the default model is the real picker, not a stale <select>', !/Default model[\s\S]{0,200}<select/.test(settings) && /<ModelPicker \/>/.test(settings));
    const client = read('web/src/lib/api.js');
    ok('the browser sends its own gateways on the actions that need them', /GATEWAY_ACTIONS[\s\S]{0,400}provider_defs/.test(client));
  }
  console.log('\n- the desktop app reads this machine\'s skill registry -');
  {
    const localSkills = await call(local.base, 'skills', { op: 'list' });
    const pubSkills = await call(pub.base, 'skills', { op: 'list' });
    ok('the in-process bridge the .exe runs answers `skills`', localSkills.status === 200 && Array.isArray(localSkills.data.skills));
    ok('the bundled skills ship with the app', (localSkills.data.skills || []).some((s) => s.name === 'reverse-engineer-anything'));
    ok('a loopback caller is told the registry is local', localSkills.data.local === true);
    ok('the plain website server lists the same registry', (pubSkills.data.skills || []).length === (localSkills.data.skills || []).length);
    ok('each skill says what it is and where it came from',
      (localSkills.data.skills || []).every((s) => s.name && s.description && s.path && s.scope && /SKILL\.md$/.test(s.path)));
    ok('a skill can be loaded by name, as the chat page does',
      (await call(local.base, 'skills', { op: 'get', name: 'reverse-engineer-anything' })).data.instructions.startsWith('# Skill: reverse-engineer-anything'));
    ok('the page reaches the registry through the same bridge action', /api\('skills'/.test(read('web/src/lib/api.js')));

    // Network policy is a running proxy, so it has to work through the same
    // in-process bridge the packaged app uses - and stop cleanly.
    const started = await call(local.base, 'egress', { op: 'start', mode: 'allowlist', allow: ['api.openai.com'] });
    ok('the desktop bridge starts an egress proxy', started.status === 200 && started.data.port > 0);
    ok('…and returns the environment a child process needs', started.data.env?.HTTPS_PROXY === started.data.url);
    ok('…with loopback excluded so local calls still work', /127\.0\.0\.1/.test(started.data.env?.NO_PROXY || ''));
    const runningStatus = await call(local.base, 'egress', { op: 'status' });
    ok('the status is readable while it runs', runningStatus.data.running === true && runningStatus.data.local === true);
    const verdict = await call(local.base, 'egress', { op: 'check', host: 'example.com', mode: 'allowlist', allow: ['api.openai.com'] });
    ok('a host off the list is refused with a reason', verdict.data.allowed === false && /allowlist/.test(verdict.data.reason));
    const stopped = await call(local.base, 'egress', { op: 'stop' });
    ok('it stops on request', stopped.data.stopped === true && (await call(local.base, 'egress', { op: 'status' })).data.running === false);
    ok('a bad mode is a 400, not a 500', (await call(local.base, 'egress', { op: 'start', mode: 'yolo' })).status === 400);
    ok('the network switch drives the proxy, not a label', /toggleNet[\s\S]{0,400}egressApi\.start/.test(read('web/src/pages/Codex.jsx')));

    // Artifact templates: the packaged app is the only place a template grid can
    // be read from the ChatGPT home, so prove the in-process bridge serves it -
    // and that the checks from lib/artifacts.js are the ones doing the filtering.
    const fixture = fs.mkdtempSync(path.join(os.tmpdir(), 'acx-tpl-'));
    const templateDir = path.join(fixture, 'skills', 'remote-skills', 'skill-personal');
    fs.mkdirSync(path.join(templateDir, 'agents'), { recursive: true });
    fs.mkdirSync(path.join(templateDir, 'assets'), { recursive: true });
    fs.writeFileSync(path.join(templateDir, 'SKILL.md'), '---\nname: artifact-template-personal\ndescription: Create a document using the smoke template.\n---\n');
    fs.writeFileSync(path.join(templateDir, 'artifact-template.json'), JSON.stringify({ schemaVersion: 1, kind: 'document', reference: 'assets/reference.docx', preview: 'assets/preview.png' }));
    fs.writeFileSync(path.join(templateDir, 'agents', 'openai.yaml'), 'interface:\n  display_name: "Smoke template"\n  icon_large: "assets/preview.png"\n');
    fs.writeFileSync(path.join(templateDir, 'assets', 'reference.docx'), 'fixture');
    fs.writeFileSync(path.join(templateDir, 'assets', 'preview.png'), Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=', 'base64'));

    const kinds = await call(local.base, 'artifacts', { op: 'kinds' });
    ok('the desktop bridge enumerates the artifact kinds', kinds.data.kinds?.length === 6 && kinds.data.local === true);
    const listed = await call(local.base, 'artifacts', { op: 'list', artifact_kind: 'document', codex_home: fixture });
    ok('a template on disk reaches the picker as a card', listed.data.cards?.length === 1 && listed.data.cards[0].title === 'Smoke template');
    ok('…with its preview inlined for the grid', /^data:image\/png;base64,/.test(listed.data.cards[0].preview || ''));
    const deck = await call(local.base, 'artifacts', { op: 'list', artifact_kind: 'presentation', codex_home: fixture });
    ok('a deck request does not offer a document template', deck.data.cards?.length === 0);
    const chosen = await call(local.base, 'artifacts', { op: 'choose', artifact_kind: 'document', selection: listed.data.cards[0].id, codex_home: fixture });
    ok('choosing a card returns the selected skill', chosen.data.ok === true && chosen.data.skillName === 'artifact-template-personal');
    const bogus = await call(local.base, 'artifacts', { op: 'list', artifact_kind: 'video', codex_home: fixture });
    ok('an unknown artifact kind is a 400, not an empty grid', bogus.status === 400 && bogus.data.code === 'InvalidArtifactKind');
    fs.rmSync(fixture, { recursive: true, force: true });
    ok('the picker is reachable from the chat composer', /api\.artifacts\.list/.test(read('web/src/pages/Chat.jsx')));

    // --- streamed chat reaches the packaged app -----------------------------
    // The renderer cannot stream by itself: it has neither the keychain keys nor
    // the local token. The main process makes the request and forwards events.
    const mainSrc = read('desktop/main.mjs');
    const preloadSrc = read('desktop/preload.mjs');
    ok('the desktop proxies a streamed chat', /acx:api:stream/.test(mainSrc));
    ok('…with the keychain keys attached', /acx:api:stream[\s\S]{0,1600}provider_keys: getKeychain\(\)\.load\(\)\.keys/.test(mainSrc));
    ok('…and the local token for gateways on this machine', /x-anticodex-local/.test(mainSrc.slice(mainSrc.indexOf('acx:api:stream'))));
    ok('a cancel really aborts it', /acx:api:stream:abort/.test(mainSrc) && /streamControllers/.test(mainSrc));
    ok('the preload exposes it as one call with a callback', /streamApi: \(action, payload, onEvent, streamId\)/.test(preloadSrc));
    ok('…filters events by stream id', /msg\?\.streamId !== id/.test(preloadSrc));
    // A Stop that only hides the typing dots is the bug this pins: the renderer
    // has to name the stream it started, or the abort has no controller to reach.
    ok('…and the caller names the stream, so Stop can reach that controller',
      /const id = String\(streamId \|\|/.test(preloadSrc) && /acx:api:stream', action, payload, id/.test(preloadSrc));
    ok('every event is forwarded, heartbeats included', /\n\s+send\(evt\);\n/.test(mainSrc) && !/\|\| true/.test(mainSrc));
    const apiSrc = read('web/src/lib/api.js');
    ok('the web client uses it when the app is there', /hasDesktop\(\) && window\.anticodexDesktop\.streamApi/.test(apiSrc));
    ok('…aborts the main process by the same id when the view stops', /abortStream\?\.\(streamId\)/.test(apiSrc) && /addEventListener\('abort', cancel/.test(apiSrc));
    ok('…and plain HTTP everywhere else', /fetch\('\/api\/bridge'/.test(apiSrc));

    // --- speed, thinking, and the sandbox (desktop parity) -------------------
    ok('the app does not re-spawn MCP servers on every message', /toolsFor\(conns\)/.test(read('api/bridge.js')) && !/collectTools\(conns\)\)\.filter/.test(read('api/bridge.js')));
    ok('the speed dial is in the topbar of the packaged app too', /EffortPicker/.test(read('web/src/App.jsx')) && /effort-btn/.test(read('web/src/EffortPicker.jsx')));
    ok('the message carries the chosen effort', /effort,/.test(read('web/src/pages/Chat.jsx')) && /const \{ messages, model, system, temperature, max_tokens, images, provider, use_mcp, effort \} = body/.test(read('api/bridge.js')));
    ok('the reasoning is shown, not dropped', /ThinkingBlock/.test(read('web/src/pages/Chat.jsx')) && /reasoning_chars/.test(read('lib/providers.js')));
    ok('the Sandbox page ships in the app', /path="\/sandbox"/.test(read('web/src/App.jsx')) && /export const sandbox = \{/.test(read('web/src/lib/api.js')));
    ok('…and the desktop server it talks to can run code locally', /case 'sandbox':/.test(read('api/bridge.js')) && /isLoopback\(req\)/.test(read('api/bridge.js')));

    // --- the desktop sign-in handoff -----------------------------------------
    // The app opens the website to sign in, and the *website* mints the pairing
    // code, so the website owns the row the app has to read. Polling 127.0.0.1
    // first is the bug behind "signed in on the site, still signed out in the app".
    const pairSrc = mainSrc.slice(mainSrc.indexOf('async function pairStatus'), mainSrc.indexOf("ipcMain.handle('acx:githubLogin'"));
    ok('the app polls the website that minted the code', /siteBridge\(\{ action: 'pair', op: 'status', code \}\)/.test(pairSrc));
    ok('…then this machine, never the other way round', pairSrc.indexOf('siteBridge') < pairSrc.indexOf('localBridge') && /localBridge\(\{ action: 'pair', op: 'status', code \}\)/.test(pairSrc));
    ok('the pairing poll uses the shared status helper', /await pairStatus\(code\)/.test(mainSrc));
    ok('…and a typed code claims on the site first too', /await pairClaim\(code, \{ user_id: 'desktop' \}\)/.test(mainSrc));
    const authSrc = read('web/src/pages/Auth.jsx');
    ok('a pair code carried in the OAuth state is claimed by the callback', /claimDesktopPair\(r\.user, r\.token, r\.pair_code\)/.test(authSrc));
    ok('an already signed-in browser links the app on load', /export function DesktopLinkHandler/.test(authSrc) && /localStorage\.getItem\('acx_token'\)/.test(authSrc));
    ok('…mounted beside the other link handlers', /<DesktopLinkHandler \/>/.test(read('web/src/App.jsx')));
    ok('the app accepts anticodex:// links, cold start included', /app\.on\('open-url'/.test(mainSrc) && /deepArgv\(\)/.test(mainSrc) && /flushDeepLinks/.test(mainSrc));
    ok('…and the renderer claims the code such a link carries', /export function DesktopDeepLinkHandler/.test(authSrc) && /desk\.pairWait\(code\)/.test(authSrc));

    // --- REA -----------------------------------------------------------------
    ok('the desktop reports why it can run REA', /acx:reaEnv/.test(mainSrc) && /canSpawn: true/.test(mainSrc));
    ok('the REA page exists and is routed', /path="\/rea"/.test(read('web/src/App.jsx')) && /ReaPage/.test(read('web/src/App.jsx')));
    const reaPage = read('web/src/pages/Rea.jsx');
    ok('…it shows the plan before applying', /Show the setup plan/.test(reaPage) && /Approve and apply/.test(reaPage));
    ok('…it verifies with a handshake', /reaApi\.verify/.test(reaPage) && /MCP handshake/.test(reaPage));
    ok('…and registers the connection last', /reaApi\.register/.test(reaPage));
    // Setup succeeding is not the same as being able to decompile: REA ships no
    // engine, so the page asks doctor and names what is missing.
    ok('…asks REA which analysis engines this machine has', /reaApi\.engines\(\)/.test(reaPage) && /op === 'engines'/.test(read('api/bridge.js')));
    ok('…and says what to install when one is missing', /Analysis engines/.test(reaPage) && /Copy steps/.test(reaPage) && /Variable:/.test(reaPage));

    // --- the Qoder CLI agent, from Chat --------------------------------------
    // The agent is a provider row with no key, and its answer travels the same
    // SSE frames as a model's - that is what makes it render in the same view.
    const bridgeSrc = read('api/bridge.js');
    const provSrc = read('lib/providers.js');
    ok('a local agent is offered as a pickable provider', /agentProviderDef\(qoderCliCached\(\)\)/.test(provSrc));
    ok('…the picker asks for it once, not per keystroke', /refreshQoderCli\(\)/.test(bridgeSrc) && /canSpawnLocalMcp\(\) && isLoopback\(req\)\) await refreshQoderCli/.test(bridgeSrc));
    ok('chat_stream routes the agent before any HTTP model call', bridgeSrc.indexOf('if (isAgentRef(model))') < bridgeSrc.indexOf('let out = await chatStream('));
    ok('…and drives it through the ACP adapter', /streamAcpAnswer\(\{/.test(bridgeSrc));
    ok('…refusing to pretend when the machine cannot spawn', /const local = canSpawnLocalMcp\(\) && isLoopback\(req\);/.test(bridgeSrc));
    ok('the HTTP path refuses an agent ref instead of guessing', /isAgentRef\(model\)\) \{[\s\S]{0,200}throw new Error/.test(provSrc));
    ok('a thought chunk is rendered as reasoning, not as text', /agent_thought_chunk/.test(read('lib/qoder.js')));

    // --- model health --------------------------------------------------------
    const settings = read('web/src/pages/Settings.jsx');
    ok('Model health is a Settings tab', /ModelHealthPanel/.test(settings) && /'models'/.test(settings));
    ok('…reachable straight from the picker', /\/settings\?tab=models/.test(read('web/src/ModelPicker.jsx')));
    ok('the picker shows a speed badge', /mp-speed/.test(read('web/src/ModelPicker.jsx')));
    ok('the chat shows the live phase and a stop button', /LIVE_PHASES/.test(read('web/src/pages/Chat.jsx')) && /abortRef/.test(read('web/src/pages/Chat.jsx')));

    // The ChatGPT webview's skill channels (skills/list, skills/manage,
    // skills/config, skills/plugins) are one page here, and both of its data
    // sources have to be the real endpoints.
    ok('the Skills route exists', /path="\/skills"/.test(read('web/src/App.jsx')) && /SkillsPage/.test(read('web/src/App.jsx')));
    const skillsPage = read('web/src/pages/Skills.jsx');
    // Rewritten 2026-11 for the 2,208-skill atlas: the registry read is now the
    // skillkit engine (`skillkit.list` = the pinned atlas + hybrid retrieval), the
    // template roots still come from the artifact picker, and the config view now
    // reports refused roots with the reason the runtime would give.
    ok('…and reads the registry', /skillkit\.(list|stats|get)/.test(skillsPage));
    ok('…and the template roots for the plugins tab', /api\.artifacts\.list/.test(skillsPage));
    ok('…with per-account toggles rather than per-browser ones', /userKey\('acx_enabled_skills'/.test(skillsPage));
    ok('…and a config view that shows refused roots', /Refused/.test(skillsPage) && /refused/.test(skillsPage));

    // Installing a packaged skill is a write to this machine, so it goes through
    // the main process (file picker + the registry's own extractor), never the page.
    const main = read('desktop/main.mjs');
    const preload = read('desktop/preload.mjs');
    ok('the app can install a .skill through a native file picker', /acx:skillInstall/.test(main) && /installSkillArchive/.test(main));
    ok('…using the registry\'s extractor, not a second implementation', /extractSkillArchive/.test(main) && /readSkillArchive/.test(main));
    ok('…into this machine\'s skill root', /\.codex.*'skills'|'skills'\)/.test(main));
    ok('…and refuses an archive with no SKILL.md before writing', /does not contain a SKILL\.md/.test(main));
    ok('…asks before replacing an installed skill', /already installed/.test(main) && /overwrite: true/.test(main));
    ok('the renderer reaches it through the preload bridge only', /installSkill: \(opts = \{\}\) => ipcRenderer\.invoke\('acx:skillInstall', opts\)/.test(preload));
    ok('the install button only exists where the bridge does', /canInstall[\s\S]{0,160}installSkill/.test(read('web/src/pages/Claude.jsx')));

    const relative = await call(local.base, 'skills', { op: 'install', file: 'notes.skill' });
    ok('a relative path is refused', relative.status === 400 && /absolute/.test(relative.data.error));
    const notASkill = await call(local.base, 'skills', { op: 'install', file: '/tmp/whatever.txt' });
    ok('a file that is not a .skill is refused', notASkill.status === 400 && /\.skill/.test(notASkill.data.error));
  }
} finally {
  local.proc.kill('SIGTERM');
  pub.proc.kill('SIGTERM');
  UPSTREAM.close();
}

// ===========================================================================
// The auto-update state machine: download → extract → stage → apply. These use
// an injected spawn and a temp userData so they exercise the real updater.mjs
// logic (extraction staging, the dismissed gate, the state file, the detached
// helper written before quit) without a network, a Windows box or an .exe.
// ===========================================================================
console.log('\n- the updater actually applies the release it downloads -');
{
  // A fake extractor: returns a child whose 'close' fires on the next tick, and
  // simulates the portable zip layout by creating ANTICODEX-win32-x64/ANTICODEX.exe
  // inside the pending dir (the real extractor would produce this).
  function extractorChild(stagedDir) {
    const h = {};
    fs.mkdirSync(stagedDir, { recursive: true });
    fs.writeFileSync(path.join(stagedDir, 'ANTICODEX.exe'), 'fake-binary');
    setTimeout(() => (h.close || []).forEach((cb) => cb(0)), 0);
    return { on: (e, cb) => { (h[e] = h[e] || []).push(cb); }, unref() {} };
  }
  const release = (tag, assetName) => ({
    ok: true,
    json: async () => ({
      tag_name: tag, body: 'release notes here', html_url: `https://github.com/ThaddeusHackz/ANTICODEX/releases/tag/${tag}`,
      published_at: '2026-01-01T00:00:00Z',
      assets: [{ name: assetName, size: 5, browser_download_url: `https://example.invalid/${assetName}` }]
    })
  });
  const assetFetch = () => ({ ok: true, arrayBuffer: async () => Uint8Array.from([1, 2, 3, 4]).buffer });

  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'acx-upd-dl-'));
  const pending = path.join(tmp, 'pending-update');
  const stagedDir = path.join(pending, 'ANTICODEX-win32-x64');
  const spawnCalls = [];
  const fakeSpawn = (cmd, args, o) => { spawnCalls.push({ cmd, args, o }); return extractorChild(stagedDir); };
  const fakeFetch = async (url) => (String(url).includes('releases/latest') ? release('v9.9.9', 'ANTICODEX-9.9.9-win32-x64.zip') : assetFetch());

  const up = createUpdater('1.0.0', {
    fs, spawn: fakeSpawn, fetch: fakeFetch, platform: 'win32',
    userData: () => tmp, execPath: 'C:\\app\\ANTICODEX-win32-x64\\ANTICODEX.exe', appPid: () => 4242
  });
  const info = await up.check();
  const dl = await up.download();
  ok('the payload carries version, notes and url', info.ok === true && info.version === '9.9.9' && /release notes here/.test(info.notes) && /releases\/tag/.test(info.url), JSON.stringify(info));
  ok('download() extracts instead of only fetching the bytes', dl.ok === true && dl.stage === 'ready', JSON.stringify(dl));
  ok('the staged payload is the extracted app folder', dl.stagedDir === stagedDir, JSON.stringify(dl.stagedDir));
  ok('a real extractor is spawned on win32 (PowerShell Expand-Archive)', spawnCalls.some((c) => /powershell/i.test(c.cmd) && /Expand-Archive/.test(c.args.join(' '))), JSON.stringify(spawnCalls.map((c) => c.cmd)));
  ok('the extracted zip is not left next to the running app unsafely', fs.existsSync(path.join(pending, 'ANTICODEX-9.9.9-win32-x64.zip')) === false || fs.existsSync(stagedDir), JSON.stringify(dl));
  const stateOnDisk = (() => { try { return JSON.parse(fs.readFileSync(path.join(tmp, 'update-state.json'), 'utf8')); } catch { return {}; } })();
  ok('the state file records the staged version', stateOnDisk.staged_version === '9.9.9' && stateOnDisk.staged_dir === stagedDir, JSON.stringify(stateOnDisk));

  // the non-win32 dev path uses unzip
  const tmp2 = fs.mkdtempSync(path.join(os.tmpdir(), 'acx-upd-zip-'));
  const staged2 = path.join(tmp2, 'pending-update', 'ANTICODEX-win32-x64');
  const calls2 = [];
  const up2 = createUpdater('1.0.0', {
    fs, spawn: (c, a, o) => { calls2.push({ c, a, o }); return extractorChild(staged2); },
    fetch: async (u) => (String(u).includes('releases/latest') ? release('v9.9.9', 'ANTICODEX-9.9.9-linux-x64.zip') : assetFetch()),
    platform: 'linux', userData: () => tmp2
  });
  const dl2 = await up2.download();
  ok('a non-win32 dev box extracts with unzip', dl2.ok === true && calls2.some((x) => x.c === 'unzip' && x.a.includes('-d')), JSON.stringify(calls2.map((x) => x.c)));

  // a release with no installable asset fails honestly
  const up3 = createUpdater('1.0.0', { fs, spawn: fakeSpawn, platform: 'win32', userData: () => fs.mkdtempSync(path.join(os.tmpdir(), 'acx-upd-e-')), fetch: async () => ({ ok: true, json: async () => ({ tag_name: 'v9.9.9', body: '', assets: [] }) }) });
  const dl3 = await up3.download();
  ok('a release with no installable asset is an error, not a fake success', dl3.ok === false && /asset/.test(dl3.error) && dl3.fix, JSON.stringify(dl3));
  for (const d of [tmp, tmp2]) fs.rmSync(d, { recursive: true, force: true });
}

console.log('\n- a dismissed update is only nagged about when it actually changes -');
{
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'acx-upd-gate-'));
  const release = (tag) => async (url) => ({ ok: true, json: async () => ({ tag_name: tag, body: '', html_url: '', published_at: '', assets: [{ name: `a-${tag}.zip`, browser_download_url: `https://e/${tag}.zip` }] }) });
  const noopSpawn = () => ({ on() {}, unref() {} });

  fs.writeFileSync(path.join(tmp, 'update-state.json'), JSON.stringify({ dismissed_version: '2.0.0' }));
  const same = await createUpdater('1.0.0', { fs, fetch: release('v2.0.0'), platform: 'win32', userData: () => tmp, spawn: noopSpawn }).check();
  ok('the same version the user dismissed is suppressed', same.available === true && same.dismissed === true, JSON.stringify(same));

  const newer = await createUpdater('1.0.0', { fs, fetch: release('v2.1.0'), platform: 'win32', userData: () => tmp, spawn: noopSpawn }).check();
  ok('a newer release notifies even though an older one was dismissed', newer.available === true && newer.dismissed === false, JSON.stringify(newer));

  const sameNoDismiss = await createUpdater('1.0.0', { fs, fetch: release('v2.0.0'), platform: 'win32', userData: () => fs.mkdtempSync(path.join(os.tmpdir(), 'acx-upd-fresh-')), spawn: noopSpawn }).check();
  ok('nothing is dismissed by default, so a fresh install notifies', sameNoDismiss.available === true && sameNoDismiss.dismissed === false, JSON.stringify(sameNoDismiss));

  fs.rmSync(tmp, { recursive: true, force: true });
}

console.log('\n- the state file round-trips and is honest about what happened -');
{
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'acx-upd-state-'));
  const up = createUpdater('1.0.0', { fs, userData: () => tmp });
  const d = up.dismiss('3.4.5');
  ok('dismiss reports the version it persisted', d.ok === true && d.dismissed_version === '3.4.5', JSON.stringify(d));
  const raw = JSON.parse(fs.readFileSync(path.join(tmp, 'update-state.json'), 'utf8'));
  ok('update-state.json holds dismissed_version', raw.dismissed_version === '3.4.5', JSON.stringify(raw));
  const st = up.status();
  ok('status() reads back the persisted state', st.dismissed_version === '3.4.5' && st.stage === 'idle', JSON.stringify(st));
  // a check() stamps last_checked_at through the real fs
  const up2 = createUpdater('1.0.0', { fs, userData: () => tmp, platform: 'win32', fetch: async () => ({ ok: true, json: async () => ({ tag_name: 'v1.0.0', body: '', assets: [] }) }) });
  await up2.check();
  const raw2 = JSON.parse(fs.readFileSync(path.join(tmp, 'update-state.json'), 'utf8'));
  ok('checking stamps last_checked_at', typeof raw2.last_checked_at === 'string' && raw2.dismissed_version === '3.4.5', JSON.stringify(raw2));
  fs.rmSync(tmp, { recursive: true, force: true });
}

console.log('\n- apply writes a detached helper and quits only after it is running -');
{
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'acx-upd-apply-'));
  const stagedDir = path.join(tmp, 'pending-update', 'ANTICODEX-win32-x64');
  fs.mkdirSync(stagedDir, { recursive: true });
  fs.writeFileSync(path.join(stagedDir, 'ANTICODEX.exe'), 'x');
  fs.writeFileSync(path.join(tmp, 'update-state.json'), JSON.stringify({ staged_version: '9.9.9', staged_dir: stagedDir }));

  const order = [];
  let spawnOpts = null;
  const fakeSpawn = (cmd, args, o) => {
    order.push('spawn'); spawnOpts = { cmd, args, o };
    const h = {};
    setTimeout(() => (h.spawn || []).forEach((cb) => cb()), 0);
    return { on: (e, cb) => { (h[e] = h[e] || []).push(cb); }, unref() {} };
  };
  const up = createUpdater('1.0.0', {
    fs, spawn: fakeSpawn, platform: 'win32', userData: () => tmp,
    execPath: '/opt/ANTICODEX-win32-x64/ANTICODEX.exe', appPid: () => 4242, env: () => ({ PATH: '/bin' })
  });
  const res = await up.apply(() => order.push('quit'));
  ok('apply() stages the swap and reports applying', res.ok === true && res.stage === 'applying', JSON.stringify(res));
  ok('…it spawns the helper BEFORE quitting the app', order[0] === 'spawn' && order[1] === 'quit', JSON.stringify(order));
  ok('…detached, in node mode, so it survives the quit', !!spawnOpts && spawnOpts.o.detached === true && spawnOpts.o.env.ELECTRON_RUN_AS_NODE === '1', JSON.stringify(spawnOpts && spawnOpts.o));

  const helperPath = path.join(tmp, 'update-helper.cjs');
  ok('a real helper script is written into userData', fs.existsSync(helperPath), helperPath);
  const helper = fs.existsSync(helperPath) ? fs.readFileSync(helperPath, 'utf8') : '';
  ok('the helper waits for the app PID to exit', /process\.kill\(/.test(helper) && /alive\(/.test(helper), helper.slice(0, 60));
  ok('…copies the staged files over the install dir', /cpSync\(/.test(helper) && /CFG\.installDir/.test(helper));
  ok('…and relaunches the app without node mode leaking', /CFG\.exePath/.test(helper) && /delete env\.ELECTRON_RUN_AS_NODE/.test(helper));
  const cfgArg = spawnOpts && spawnOpts.args && spawnOpts.args[1] ? JSON.parse(spawnOpts.args[1]) : {};
  ok('the helper is told the right install dir and staged folder', cfgArg.installDir === '/opt/ANTICODEX-win32-x64' && cfgArg.staged === stagedDir && cfgArg.appPid === 4242, JSON.stringify(cfgArg));

  // apply with nothing staged must fail honestly, not fake success
  const up2 = createUpdater('1.0.0', { fs, userData: () => fs.mkdtempSync(path.join(os.tmpdir(), 'acx-upd-empty-')), spawn: () => ({ on() {}, unref() {} }) });
  let quitRan = false;
  const bad = await up2.apply(() => { quitRan = true; });
  ok('apply with nothing staged reports failure', bad.ok === false && /staged/.test(bad.error) && bad.fix, JSON.stringify(bad));
  ok('…and does NOT quit the app on that failure', quitRan === false, JSON.stringify({ quitRan }));
  fs.rmSync(tmp, { recursive: true, force: true });
}

console.log('\n- the updater downloads the build for THIS machine, not the first zip -');
{
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'acx-upd-pick-'));
  const assets = [
    { name: 'ANTICODEX-9.9.9-win32-x64.zip', size: 1, browser_download_url: 'https://example.invalid/win.zip' },
    { name: 'ANTICODEX-darwin-arm64.zip', size: 1, browser_download_url: 'https://example.invalid/mac-arm.zip' },
    { name: 'ANTICODEX-darwin-x64.zip', size: 1, browser_download_url: 'https://example.invalid/mac-x64.zip' }
  ];
  const feed = (list) => async () => ({ ok: true, json: async () => ({ tag_name: 'v9.9.9', body: '', assets: list }) });
  const pick = (platform, arch, list = assets) => createUpdater('1.0.0', { fs, fetch: feed(list), platform, arch, userData: () => tmp }).check();

  const mac = await pick('darwin', 'arm64');
  ok('a Mac is offered the darwin build, never the Windows zip', mac.asset === 'ANTICODEX-darwin-arm64.zip', JSON.stringify(mac.asset));
  const macIntel = await pick('darwin', 'x64');
  ok('…and the architecture matches too', macIntel.asset === 'ANTICODEX-darwin-x64.zip', JSON.stringify(macIntel.asset));
  const win = await pick('win32', 'x64');
  ok('Windows still gets the win32 build', win.asset === 'ANTICODEX-9.9.9-win32-x64.zip', JSON.stringify(win.asset));
  const generic = await pick('win32', 'x64', [{ name: 'ANTICODEX.zip', size: 1, browser_download_url: 'https://example.invalid/g.zip' }]);
  ok('a zip that names no OS is still usable', generic.asset === 'ANTICODEX.zip', JSON.stringify(generic.asset));

  const lin = createUpdater('1.0.0', { fs, fetch: feed([assets[0]]), platform: 'linux', userData: () => tmp, spawn: () => ({ on() {}, unref() {} }) });
  const dl = await lin.download();
  ok('a release with only another OS’s build refuses instead of installing it', dl.ok === false && /asset/.test(dl.error) && Boolean(dl.fix), JSON.stringify(dl));
  fs.rmSync(tmp, { recursive: true, force: true });
}

console.log('\n- a multi-product release never hands Desktop another app’s zip -');
{
  // The real v3.2.0 feed shape: 15 Electron zips across three products, GROK BOT
  // listed FIRST. The old OS/arch-only matcher picked GROKBOT/IDE zips for
  // Desktop, whose extract then had no ANTICODEX.exe to apply.
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'acx-upd-multi-'));
  const names = [
    'ANTICODEX-GROKBOT-9.9.9-win32-x64.zip', 'ANTICODEX-V3CODE-9.9.9-win32-x64.zip',
    'ANTICODEX-GROKBOT-9.9.9-darwin-arm64.zip', 'ANTICODEX-V3CODE-9.9.9-darwin-arm64.zip',
    'ANTICODEX-GROKBOT-9.9.9-linux-x64.zip', 'ANTICODEX-V3CODE-9.9.9-linux-x64.zip',
    'ANTICODEX-HARNESS-9.9.9-win32-x64.zip', 'ANTICODEX-9.9.9-win32-x64.zip', 'ANTICODEX-HARNESS-9.9.9-darwin-arm64.zip', 'ANTICODEX-9.9.9-darwin-arm64.zip', 'ANTICODEX-HARNESS-9.9.9-linux-x64.zip', 'ANTICODEX-9.9.9-linux-x64.zip',
    'anticodex-9.9.9.tgz', 'anticodex-sdk-9.9.9.tgz'
  ];
  const feed = async () => ({ ok: true, json: async () => ({ tag_name: 'v9.9.9', body: '', assets: names.map((name) => ({ name, size: 1, browser_download_url: `https://example.invalid/${name}` })) }) });
  const pick = (platform, arch, product) => createUpdater('1.0.0', { fs, fetch: feed, platform, arch, product, userData: () => tmp }).check();
  const win = await pick('win32', 'x64');
  ok('Harness on Windows gets the canonical HARNESS zip, not GROK BOT/V3Code/alias', win.asset === 'ANTICODEX-HARNESS-9.9.9-win32-x64.zip', JSON.stringify(win.asset));
  const mac = await pick('darwin', 'arm64');
  ok('Harness on macOS gets the Harness darwin zip', mac.asset === 'ANTICODEX-HARNESS-9.9.9-darwin-arm64.zip', JSON.stringify(mac.asset));
  const ide = await pick('win32', 'x64', 'ide');
  ok('a V3Code install matches only V3Code assets', ide.asset === 'ANTICODEX-V3CODE-9.9.9-win32-x64.zip', JSON.stringify(ide.asset));
  const grok = await pick('linux', 'x64', 'grokbot');
  ok('a GROK BOT install matches only GROK BOT assets', grok.asset === 'ANTICODEX-GROKBOT-9.9.9-linux-x64.zip', JSON.stringify(grok.asset));
  const onlyOthers = names.filter((n) => !/^ANTICODEX-(?:HARNESS-)?\d/.test(n));
  const none = await createUpdater('1.0.0', { fs, fetch: async () => ({ ok: true, json: async () => ({ tag_name: 'v9.9.9', body: '', assets: onlyOthers.map((name) => ({ name, size: 1, browser_download_url: `https://example.invalid/${name}` })) }) }), platform: 'win32', arch: 'x64', userData: () => tmp }).check();
  ok('a feed with no Desktop zip offers no asset rather than a wrong product', none.asset === null && none.format === 'none', JSON.stringify({ asset: none.asset, format: none.format }));
  fs.rmSync(tmp, { recursive: true, force: true });
}

console.log('\n- a helper that fails to spawn never takes the app down with it -');
{
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'acx-upd-fail-'));
  const stagedDir = path.join(tmp, 'pending-update', 'ANTICODEX-win32-x64');
  fs.mkdirSync(stagedDir, { recursive: true });
  fs.writeFileSync(path.join(stagedDir, 'ANTICODEX.exe'), 'x');
  fs.writeFileSync(path.join(tmp, 'update-state.json'), JSON.stringify({ staged_version: '9.9.9', staged_dir: stagedDir }));
  const opts = { fs, platform: 'win32', userData: () => tmp, execPath: '/opt/ANTICODEX/ANTICODEX.exe', appPid: () => 4242 };

  const errSpawn = () => {
    const h = {};
    setTimeout(() => (h.error || []).forEach((cb) => cb(new Error('EACCES: permission denied'))), 0);
    return { on: (e, cb) => { (h[e] = h[e] || []).push(cb); }, unref() {} };
  };
  let quitRan = false;
  const up = createUpdater('1.0.0', { ...opts, spawn: errSpawn });
  const res = await up.apply(() => { quitRan = true; });
  ok('a spawn error is reported with its reason', res.ok === false && /helper/.test(res.error) && /EACCES/.test(res.error), JSON.stringify(res));
  ok('…the app does NOT quit into a swap that will never happen', quitRan === false);
  ok('…and the update stays staged, ready to retry', up.status().stage === 'ready', JSON.stringify(up.status()));
  const raw = JSON.parse(fs.readFileSync(path.join(tmp, 'update-state.json'), 'utf8'));
  ok('…with no applying_version written for a helper that never ran', !raw.applying_version, JSON.stringify(raw));

  let quitRan2 = false;
  const up2 = createUpdater('1.0.0', { ...opts, spawn: () => { throw new Error('ENOENT'); } });
  const res2 = await up2.apply(() => { quitRan2 = true; });
  ok('a synchronous spawn failure is just as honest', res2.ok === false && /ENOENT/.test(res2.error) && quitRan2 === false, JSON.stringify(res2));
  fs.rmSync(tmp, { recursive: true, force: true });
}

console.log('\n- the one bridge, the preload and the page all agree on the flow -');
{
  const mainSrc = read('desktop/main.mjs');
  const preloadSrc = read('desktop/preload.mjs');
  ok('main offers update-dismiss', /ipcMain\.handle\('acx:update-dismiss'/.test(mainSrc));
  ok('…update-apply, quitting only after the helper is up', /ipcMain\.handle\('acx:update-apply'/.test(mainSrc) && /updater\.apply\(/.test(mainSrc));
  ok('…and update-status for real state', /ipcMain\.handle\('acx:update-status'/.test(mainSrc));
  ok('…and download now routes to the extract step, not downloadAndInstall', /acx:update:download'[^]*updater\.download\(\)/.test(mainSrc) && !/downloadAndInstall/.test(mainSrc));
  ok('the pushed notification honours the dismissed gate', /info\.available && !info\.dismissed/.test(mainSrc));
  ok('preload exposes dismissUpdate', /dismissUpdate:\s*\(version\)\s*=>\s*ipcRenderer\.invoke\('acx:update-dismiss'/.test(preloadSrc));
  ok('…and applyUpdate', /applyUpdate:\s*\(\)\s*=>\s*ipcRenderer\.invoke\('acx:update-apply'/.test(preloadSrc));

  const settings = read('web/src/pages/Settings.jsx');
  ok('Settings subscribes to onUpdateAvailable', /desktop\.onUpdateAvailable/.test(settings));
  ok('…Accept downloads then applies', /await desktop\.downloadUpdate\(\)/.test(settings) && /await desktop\.applyUpdate\(\)/.test(settings));
  ok('…with a Dismiss that persists the version', /desktop\?\.dismissUpdate\?\.\(v\)/.test(settings));
  ok('…rendering real states, not a fake spinner', /updateStage === 'downloading'/.test(settings) && /updateStage === 'applying'/.test(settings));
}

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);

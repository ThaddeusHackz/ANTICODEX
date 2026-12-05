// ANTICODEX GROK BOT: the bridge `grokbot` action (sessions, chat, key, gating)
// exercised against the real server on loopback, plus static checks on the
// standalone app (UI, mascot, shell, packaging). Fixtures only — no live keys.

import { spawn } from 'node:child_process';
import net from 'node:net';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('../', import.meta.url));
const DATA_TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'anticodex-grokbot-'));
let passed = 0, failed = 0;
function ok(name, cond, extra = '') {
  if (cond) { passed++; console.log(`  ✓ ${name}`); }
  else { failed++; console.log(`  ✗ ${name} ${extra}`); }
}

const TEST_ENV = Object.fromEntries(Object.entries(process.env).filter(([k]) =>
  !/^(SUPABASE_|ADMIN_|OWNER_|BOOTSTRAP_|GITHUB_|VERCEL|AWS_|NETLIFY|FUNCTION_|K_SERVICE$|ANTICODEX_LOCAL|NODE_ENV$)/.test(k) &&
  !/_API_KEY$|^XAI_|^NVIDIA_|^NUMES_/.test(k)));

function freePort() {
  return new Promise((resolve, reject) => {
    const probe = net.createServer();
    probe.once('error', reject);
    probe.listen(0, '127.0.0.1', () => { const p = probe.address().port; probe.close(() => resolve(p)); });
  });
}

const PORT = await freePort();
const BASE = `http://127.0.0.1:${PORT}`;
async function api(op, extra = {}) {
  const res = await fetch(`${BASE}/api/bridge`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action: 'grokbot', op, ...extra })
  });
  return { status: res.status, data: await res.json().catch(() => ({})) };
}

const server = spawn('node', ['server.mjs'], {
  cwd: ROOT,
  env: { ...TEST_ENV, PORT: String(PORT), HOST: '127.0.0.1', NODE_ENV: 'development', ANTICODEX_DATA: DATA_TMP },
  stdio: 'ignore'
});

let up = false;
for (let i = 0; i < 40 && !up; i++) {
  try { await fetch(`${BASE}/api/bridge`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'health' }) }); up = true; }
  catch { await new Promise((r) => setTimeout(r, 250)); }
}
if (!up) { console.error('server did not start'); server.kill(); process.exit(1); }

try {
  console.log('\n— grokbot bridge action —');
  let r = await api('state');
  ok('state answers on loopback', r.status === 200 && r.data.ok === true);
  ok('state routes to the demo core with no keys', r.data.target && r.data.target.source === 'demo', JSON.stringify(r.data.target));
  ok('state carries the persona', typeof r.data.persona === 'string' && r.data.persona.includes('Grok bot'));
  ok('state starts with no sessions', Array.isArray(r.data.sessions) && r.data.sessions.length === 0);

  r = await api('chat', { message: 'hello fixture' });
  ok('chat answers on the demo core', r.status === 200 && r.data.ok === true && typeof r.data.text === 'string' && r.data.text.length > 0);
  ok('chat creates a session id', /^grok-/.test(r.data.session_id || ''));
  ok('chat flags demo output honestly', r.data.demo === true);
  const sid = r.data.session_id;

  r = await api('state');
  ok('the new session is listed', r.data.sessions.some((s) => s.id === sid));
  ok('the session preview is the first message', (r.data.sessions.find((s) => s.id === sid) || {}).preview === 'hello fixture');

  r = await api('load', { session_id: sid });
  ok('load returns the persisted messages', r.data.ok && r.data.session.messages.length === 3);
  ok('load keeps the system persona first', r.data.session.messages[0].role === 'system');

  r = await api('chat', { message: 'second turn', session_id: sid });
  ok('a second turn resumes the same session', r.data.ok && r.data.session_id === sid);
  r = await api('load', { session_id: sid });
  ok('history grows to five messages', r.data.session.messages.length === 5);

  r = await api('rename', { session_id: sid, name: 'Fixture Bot' });
  ok('rename persists', r.data.ok && r.data.name === 'Fixture Bot');
  r = await api('state');
  ok('the renamed session shows its name', (r.data.sessions.find((s) => s.id === sid) || {}).name === 'Fixture Bot');

  r = await api('clear', { session_id: sid });
  ok('clear resets to the persona', r.data.ok);
  r = await api('load', { session_id: sid });
  ok('cleared session has one system message', r.data.session.messages.length === 1 && r.data.session.messages[0].role === 'system');

  console.log('— validation & gating —');
  r = await api('chat', { message: '   ' });
  ok('empty message is refused', r.status === 400 && r.data.ok === false);
  r = await api('load', { session_id: '../etc/passwd' });
  ok('path-traversal session id is refused', r.status === 400);
  r = await api('load', { session_id: 'does-not-exist' });
  ok('unknown session is a 404', r.status === 404);
  r = await api('key', { key_env: 'not-a-slot', value: 'x' });
  ok('unmanaged key slot is refused', r.status === 400);
  r = await api('key', { key_env: 'XAI_API_KEY', value: '' });
  ok('empty key value is refused', r.status === 400);
  r = await api('nonsense');
  ok('unknown op is a 400', r.status === 400);

  // A hosted-style request (forwarded for) must never reach this machine's store.
  const forwarded = await fetch(`${BASE}/api/bridge`, {
    method: 'POST', headers: { 'Content-Type': 'application/json', 'x-forwarded-for': '203.0.113.9' },
    body: JSON.stringify({ action: 'grokbot', op: 'state' })
  }).then((x) => x.json());
  ok('a forwarded (non-loopback) caller is refused', forwarded.ok === false && forwarded.needs_local === true, JSON.stringify(forwarded));

  r = await api('delete', { session_id: sid });
  ok('delete removes the session', r.data.ok && r.data.deleted === true);
  r = await api('state');
  ok('deleted session is gone from the list', !r.data.sessions.some((s) => s.id === sid));

  console.log('— standalone app files —');
  const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
  ok('grokbot/package.json exists', fs.existsSync(path.join(ROOT, 'grokbot/package.json')));
  const pkg = JSON.parse(read('grokbot/package.json'));
  ok('package main is main.mjs', pkg.main === 'main.mjs');
  ok('grokbot UI index exists', fs.existsSync(path.join(ROOT, 'grokbot/ui/index.html')));
  const html = read('grokbot/ui/index.html');
  ok('UI loads mascot + app scripts', html.includes('/mascot.js') && html.includes('/app.js'));
  ok('UI has the three places (sidebar/chat/panel)', html.includes('id="sidebar"') && html.includes('class="chat"') && html.includes('id="panel"'));
  ok('UI has no sign-in surface', !/sign in|login|password/i.test(html.replace(/type="password"/g, '')));
  const appjs = read('grokbot/ui/app.js');
  ok('app talks to the grokbot action', appjs.includes("action: 'grokbot'"));
  ok('app renders a typing indicator', appjs.includes('typing'));
  const mascot = read('grokbot/ui/mascot.js');
  ok('mascot is an original character (Grokkit)', mascot.includes('Grokkit') && mascot.includes('aria-label="Grokkit mascot"'));
  ok('mascot attributes SupaMaus as a trademark, not its own', !/supamaus/i.test(mascot) || /trademark/i.test(mascot));
  ok('mascot respects reduced motion', mascot.includes('prefers-reduced-motion'));
  ok('mascot generates inline SVG', mascot.includes('<svg') && mascot.includes('viewBox'));
  const mainmjs = read('grokbot/main.mjs');
  ok('shell serves the ui dir', mainmjs.includes('UI_ROOT'));
  ok('shell is loopback-only', mainmjs.includes("server.listen(0, '127.0.0.1'"));
  ok('shell has a single-instance lock', mainmjs.includes('requestSingleInstanceLock'));
  ok('shell keeps context isolation on', mainmjs.includes('contextIsolation: true') && mainmjs.includes('nodeIntegration: false'));
  ok('packaging script exists', fs.existsSync(path.join(ROOT, 'grokbot/package-grokbot.mjs')));
  const packager = read('grokbot/package-grokbot.mjs');
  ok('packager ships ui + api + lib', packager.includes("'ui'") && packager.includes("'api'") && packager.includes("'lib'"));
  ok('packager targets all five platforms', ['win32-x64', 'darwin-arm64', 'darwin-x64', 'linux-x64', 'linux-arm64'].every((t) => packager.includes(t)));

  console.log('— shared grok store —');
  const grok = await import('../lib/grok.js');
  ok('lib/grok exports deleteSession', typeof grok.deleteSession === 'function');
  ok('deleteSession refuses a bad id', grok.deleteSession('../x') === false);
} finally {
  server.kill();
  fs.rmSync(DATA_TMP, { recursive: true, force: true });
}

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);

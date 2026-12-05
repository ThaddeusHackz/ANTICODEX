// Desktop email accounts: one authority per attempt, no silent fallback,
// no keys across the boundary. Fixture transports + one real local bridge.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'anticodex-accounts-'));
process.env.ANTICODEX_DATA = dir;
for (const k of Object.keys(process.env)) if (/^(SUPABASE_|VERCEL|REQUIRE_EMAIL_VERIFICATION|OWNER_|ADMIN_|GITHUB_CLIENT_|EXPOSE_RESET_CODES)/.test(k)) delete process.env[k];

const { createAccountBridge } = await import('../desktop/account-bridge.mjs');
const { default: bridge } = await import('../api/bridge.js');

test.after(() => { fs.rmSync(dir, { recursive: true, force: true }); });

function fixture() {
  const hits = [];
  const sessions = [];
  const logouts = [];
  let responder = async () => ({ ok: true, token: 'site-token', user: { id: 7, email: 'person@custom.test' } });
  const fetchImpl = async (url, opts) => {
    hits.push({ url, body: JSON.parse(opts.body) });
    const out = await responder(url, opts);
    if (out instanceof Error) throw out;
    return { ok: true, status: 200, text: async () => JSON.stringify(out) };
  };
  const bridge = createAccountBridge({
    site: 'https://site.fixture',
    localBase: () => 'http://127.0.0.1:9999',
    fetchImpl,
    onSession: (s) => sessions.push(s),
    onLogout: () => logouts.push(true)
  });
  return { hits, sessions, logouts, bridge, setResponder: (r) => { responder = r; } };
}

test('online register goes to the website, adopts the session, strips non-auth fields', async () => {
  const f = fixture();
  const r = await f.bridge('register', { email: 'person@custom.test', password: 'fixture-pass', name: 'Zoë 李', mode: 'online', provider_key: 'sk-should-not-cross', role: 'admin' });
  assert.equal(r.ok, true);
  assert.equal(r.authority, 'online');
  assert.equal(f.hits.length, 1);
  assert.equal(f.hits[0].url, 'https://site.fixture/api/bridge');
  assert.equal(f.hits[0].body.provider_key, undefined);
  assert.equal(f.hits[0].body.role, undefined);
  assert.equal(f.hits[0].body.mode, undefined);
  assert.deepEqual(f.sessions, [{ token: 'site-token', user: { id: 7, email: 'person@custom.test' }, mode: 'online' }]);
});

test('device mode goes to the local bridge only', async () => {
  const f = fixture();
  await f.bridge('register', { email: 'a@b.test', password: 'fixture-pass', mode: 'device' });
  assert.equal(f.hits[0].url, 'http://127.0.0.1:9999/api/bridge');
  assert.equal(f.sessions[0].mode, 'device');
});

test('a network failure never falls back to the other ledger', async () => {
  const f = fixture();
  f.setResponder(async () => { throw new Error('ENOTFOUND'); });
  const r = await f.bridge('login', { email: 'a@b.test', password: 'fixture-pass', mode: 'online' });
  assert.equal(r.ok, false);
  assert.equal(r.offline, true);
  assert.equal(f.hits.length, 1, 'exactly one authority was contacted');
  assert.equal(f.sessions.length, 0);
  assert.match(r.error, /Use only on this device/);
});

test('a wrong password stays a wrong password, not a network error', async () => {
  const f = fixture();
  f.setResponder(async () => ({ ok: false, error: 'Invalid email or password' }));
  const r = await f.bridge('login', { email: 'a@b.test', password: 'nope', mode: 'online' });
  assert.equal(r.ok, false);
  assert.equal(r.offline, undefined);
  assert.equal(r.error, 'Invalid email or password');
  assert.equal(f.sessions.length, 0);
});

test('verification lifecycle: no session until a token is issued, then adopt', async () => {
  const f = fixture();
  f.setResponder(async () => ({ ok: true, message: 'Check your email to finish' }));
  const pending = await f.bridge('register', { email: 'a@b.test', password: 'fixture-pass' });
  assert.equal(pending.ok, true);
  assert.equal(f.sessions.length, 0);
  f.setResponder(async () => ({ ok: true, token: 'verified-token', user: { id: 8, email: 'a@b.test' } }));
  const verified = await f.bridge('verify_code', { email: 'a@b.test', code: '123456', purpose: 'signup' });
  assert.equal(verified.ok, true);
  assert.equal(f.sessions.length, 1);
  assert.equal(f.hits[1].body.action, 'verify_code');
});

test('logout clears the remembered session; unknown actions are refused', async () => {
  const f = fixture();
  f.setResponder(async () => ({ ok: true }));
  await f.bridge('logout', { token: 'site-token' });
  assert.equal(f.logouts.length, 1);
  const bad = await f.bridge('save_keys', { keys: { NVIDIA_API_KEY: 'x' } });
  assert.equal(bad.ok, false);
  assert.equal(f.hits.length, 1, 'the refused action never hit the wire');
});

test('real local bridge: device-only register, login and me work end to end', async () => {
  const server = http.createServer((req, res) => bridge(req, res));
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${server.address().port}`;
  try {
    const sessions = [];
    const acct = createAccountBridge({ site: 'https://unused.fixture', localBase: () => base, onSession: (s) => sessions.push(s) });
    const reg = await acct('register', { email: 'device.user@custom.test', password: 'fixture-password-only', name: '', mode: 'device' });
    assert.equal(reg.ok, true, JSON.stringify(reg).slice(0, 200));
    assert.ok(reg.token);
    assert.equal(sessions.length, 1);
    const login = await acct('login', { email: 'device.user@custom.test', password: 'fixture-password-only', mode: 'device' });
    assert.equal(login.ok, true);
    const me = await (await fetch(base + '/api/bridge', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ action: 'me', token: login.token }) })).json();
    assert.equal(me.user.email, 'device.user@custom.test');
    const wrong = await acct('login', { email: 'device.user@custom.test', password: 'wrong-password', mode: 'device' });
    assert.equal(wrong.ok, false);
    assert.equal(wrong.offline, undefined);
  } finally {
    server.closeAllConnections();
    await new Promise((r) => server.close(r));
  }
});
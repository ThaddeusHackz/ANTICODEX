// Brute-force lockout — ported from security draft #11. main had timing-safe
// credentials but no throttle on repeated wrong passwords. This pins the
// per-(email+IP) failure counter, the cooldown lockout, reset-on-success, and
// that the bridge actually wires it for both user and admin sign-in.
//
// Run: node tests/test-login-guard.mjs

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import net from 'node:net';
import { spawn } from 'node:child_process';
import { loginKey, checkLogin, noteFailure, noteSuccess, resetLoginGuard, LOGIN_GUARD_LIMITS } from '../lib/login-guard.js';

const ROOT = path.resolve(new URL('..', import.meta.url).pathname);
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
let passed = 0; let failed = 0;
function ok(name, cond, extra = '') {
  if (cond) { passed++; console.log(`  ✓ ${name}`); } else { failed++; console.log(`  ✗ ${name} ${extra}`); }
}

console.log('— the failure counter locks and resets —');
{
  resetLoginGuard();
  const k = loginKey('User@Example.com', '203.0.113.9');
  ok('key normalises email case', k === 'user@example.com|203.0.113.9', k);
  ok('a fresh key is allowed', checkLogin(k).allowed === true);
  const { MAX_FAILS } = LOGIN_GUARD_LIMITS;
  for (let i = 0; i < MAX_FAILS - 1; i++) noteFailure(k);
  ok('below the threshold still allowed', checkLogin(k).allowed === true);
  noteFailure(k); // reaches MAX_FAILS
  const gate = checkLogin(k);
  ok('the threshold trip locks the key', gate.allowed === false && gate.retryAfterMs > 0, JSON.stringify(gate));
  noteSuccess(k);
  ok('success clears the lock', checkLogin(k).allowed === true);

  // A different IP for the same email is independent (no global account lockout).
  const k2 = loginKey('user@example.com', '198.51.100.1');
  for (let i = 0; i < MAX_FAILS; i++) noteFailure(k2);
  ok('one IP locked does not lock the account everywhere', checkLogin(k).allowed === true && checkLogin(k2).allowed === false);

  // Failures decay after the window.
  resetLoginGuard();
  const k3 = loginKey('decay@x.test', '1.2.3.4');
  const t0 = 1_000_000;
  for (let i = 0; i < MAX_FAILS; i++) noteFailure(k3, t0);
  ok('locked at t0', checkLogin(k3, t0).allowed === false);
  const later = t0 + LOGIN_GUARD_LIMITS.WINDOW_MS + LOGIN_GUARD_LIMITS.LOCK_MS + 1;
  ok('after the window + cooldown the key is usable again', checkLogin(k3, later).allowed === true);
  resetLoginGuard();
}

console.log('— the bridge wires the guard for user and admin sign-in —');
{
  const bridge = read('api/bridge.js');
  ok('user login checks the gate before authenticating', /case 'login':[\s\S]{0,400}checkLogin\(key\)/.test(bridge));
  ok('user login counts only wrong-password failures', /noteFailure\(key\)/.test(bridge) && /wrong email or password/i.test(bridge));
  ok('user login clears on success', /noteSuccess\(key\)/.test(bridge));
  ok('admin login has its own keyed gate', /adminKey = loginKey\(`admin:/.test(bridge) && /checkLogin\(adminKey\)/.test(bridge));
  ok('a locked key answers 429, not a fake success', /json\(res, 429/.test(bridge));
  ok('this suite runs in CI', /test-login-guard\.mjs/.test(read('.github/workflows/release.yml')) && /test-login-guard\.mjs/.test(read('package.json')));
}

// Integration: a real server locks after repeated wrong passwords.
function freePort() {
  return new Promise((resolve, reject) => {
    const probe = net.createServer();
    probe.once('error', reject);
    probe.listen(0, '127.0.0.1', () => { const p = probe.address().port; probe.close(() => resolve(p)); });
  });
}
console.log('— a real server refuses a password grind —');
{
  const port = await freePort();
  const data = fs.mkdtempSync(path.join(os.tmpdir(), 'acx-lock-'));
  const proc = spawn(process.execPath, ['server.mjs'], { cwd: ROOT, stdio: 'ignore', env: { ...process.env, PORT: String(port), HOST: '127.0.0.1', ANTICODEX_DATA: data } });
  const base = `http://127.0.0.1:${port}`;
  const call = (action, payload, headers = {}) => fetch(`${base}/api/bridge`, { method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify({ action, ...payload }) }).then(async (r) => ({ status: r.status, data: await r.json().catch(() => ({})) }));
  let up = false;
  for (let i = 0; i < 60 && !up; i++) { try { await call('health'); up = true; } catch { await new Promise((r) => setTimeout(r, 200)); } }
  try {
    const email = `grind-${Date.now()}@fixture.test`;
    const reg = await call('register', { email, password: 'correct-pass-1', name: 'Grind Fixture' });
    ok('fixture account registered', reg.data.ok === true, JSON.stringify(reg.data).slice(0, 120));
    const { MAX_FAILS } = LOGIN_GUARD_LIMITS;
    let last;
    for (let i = 0; i < MAX_FAILS; i++) last = await call('login', { email, password: 'wrong-pass' });
    ok('the last counted failure still reports wrong password', last.data.ok === false && /wrong email or password/i.test(last.data.error || ''), JSON.stringify(last.data).slice(0, 120));
    const blocked = await call('login', { email, password: 'wrong-pass' });
    ok('the next attempt is locked with 429', blocked.status === 429 && blocked.data.ok === false && blocked.data.retry_after_ms > 0, JSON.stringify(blocked.data));
    const evenCorrect = await call('login', { email, password: 'correct-pass-1' });
    ok('even the correct password is refused during the cooldown', evenCorrect.status === 429, JSON.stringify(evenCorrect.data).slice(0, 120));
    // A different client IP is not locked (key includes IP).
    const otherIp = await call('login', { email, password: 'correct-pass-1' }, { 'x-forwarded-for': '198.51.100.77' });
    ok('a different network can still sign in', otherIp.status === 200 && otherIp.data.ok === true, JSON.stringify(otherIp.data).slice(0, 120));
  } finally {
    proc.kill('SIGTERM');
    fs.rmSync(data, { recursive: true, force: true });
  }
}

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);

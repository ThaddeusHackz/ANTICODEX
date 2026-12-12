// Tests for PR 6: Upstash Redis REST persistent store, auth round-trip across
// simulated cold starts, and strictly account-scoped chat/activity retrieval.
import { insert, activeStoreBackend } from '../lib/store.js';
import * as authx from '../lib/authx.js';
import v4Handler from '../api/v4.js';

let pass = 0, fail = 0;
function ok(name, cond, detail = '') {
  if (cond) { pass++; console.log(`  ✓ ${name}`); }
  else { fail++; console.error(`  ✗ ${name}${detail ? ` - ${detail}` : ''}`); }
}

const redisHashes = new Map();
const origFetch = globalThis.fetch;
globalThis.fetch = async (url, opts = {}) => {
  if (String(url).startsWith('https://mock-upstash.test')) {
    const [op, key, field, val] = JSON.parse(opts.body || '[]');
    if (!redisHashes.has(key)) redisHashes.set(key, new Map());
    const h = redisHashes.get(key);
    let result = null;
    if (op === 'HSET') { h.set(field, val); result = 1; }
    else if (op === 'HGET') { result = h.get(field) ?? null; }
    else if (op === 'HVALS') { result = [...h.values()]; }
    else if (op === 'HDEL') { result = h.delete(field) ? 1 : 0; }
    return { ok: true, status: 200, json: async () => ({ result }), text: async () => JSON.stringify({ result }) };
  }
  return origFetch(url, opts);
};

process.env.UPSTASH_REDIS_REST_URL = 'https://mock-upstash.test';
process.env.UPSTASH_REDIS_REST_TOKEN = 'mock_token';
delete process.env.SUPABASE_URL;
delete process.env.SUPABASE_SERVICE_ROLE_KEY;

ok('activeStoreBackend selects upstash when configured', activeStoreBackend() === 'upstash');
const regA = await authx.register({ email: 'alice@anticodex.test', password: 'StrongPassword123!', name: 'Alice' });
const regB = await authx.register({ email: 'bob@anticodex.test', password: 'AnotherPassword456!', name: 'Bob' });
ok('Alice sign-up succeeds and returns session token', regA.ok === true && Boolean(regA.token));
ok('Bob sign-up succeeds and returns session token', regB.ok === true && Boolean(regB.token));
const loginA = await authx.login({ email: 'alice@anticodex.test', password: 'StrongPassword123!' });
ok('Alice logs back in with persisted Upstash credential', loginA.ok === true && Boolean(loginA.token));
ok('Wrong password is refused cleanly', (await authx.login({ email: 'alice@anticodex.test', password: 'WrongPassword!' })).ok === false);

await insert('threads', { id: 'thr_alice_1', user_id: regA.user.id, user_email: 'alice@anticodex.test', title: 'Alice Private Plan', messages: [{ role: 'user', content: 'secret alice chat' }] });
await insert('threads', { id: 'thr_bob_1', user_id: regB.user.id, user_email: 'bob@anticodex.test', title: 'Bob Private Plan', messages: [{ role: 'user', content: 'secret bob chat' }] });

const mockRes = () => {
  const out = { statusCode: 200, headers: {}, body: '' };
  out.setHeader = (k, v) => { out.headers[k] = v; };
  out.writeHead = (c, h) => { out.statusCode = c; Object.assign(out.headers, h || {}); };
  out.end = (chunk) => { out.body += String(chunk || ''); };
  return out;
};

const rAnon = mockRes();
await v4Handler({ method: 'GET', url: '/api/v4?action=account_history&op=list', headers: {} }, rAnon);
ok('unauthenticated account_history is refused with 401', rAnon.statusCode === 401);

const rAlice = mockRes();
await v4Handler({ method: 'GET', url: '/api/v4?action=account_history&op=list', headers: { authorization: `Bearer ${loginA.token}` } }, rAlice);
const jAlice = JSON.parse(rAlice.body);
ok('Alice retrieves her own persisted chats and ZERO of Bob chats', rAlice.statusCode === 200 && jAlice.ok === true && jAlice.threads.some((t) => t.id === 'thr_alice_1') && !jAlice.threads.some((t) => t.id === 'thr_bob_1'));

const rBob = mockRes();
await v4Handler({ method: 'GET', url: '/api/v4?action=account_history&op=list', headers: { authorization: `Bearer ${regB.token}` } }, rBob);
const jBob = JSON.parse(rBob.body);
ok('Bob retrieves only his own persisted chats', rBob.statusCode === 200 && jBob.ok === true && jBob.threads.some((t) => t.id === 'thr_bob_1') && !jBob.threads.some((t) => t.id === 'thr_alice_1'));

globalThis.fetch = origFetch;
delete process.env.UPSTASH_REDIS_REST_URL;
delete process.env.UPSTASH_REDIS_REST_TOKEN;
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);

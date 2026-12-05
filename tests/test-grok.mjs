// Grok bot: target resolution, persistent sessions, one-shot events, REPL.
// Fixtures only: no live provider calls, no real keys.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { PassThrough } from 'node:stream';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';

const cwd = fileURLToPath(new URL('../', import.meta.url));
const exec = promisify(execFile);
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'anticodex-grok-'));
process.env.ANTICODEX_DATA = dir;
for (const k of Object.keys(process.env)) if (/_API_KEY$|^XAI_|^NVIDIA_|^NUMES_/.test(k)) delete process.env[k];

const { resolveGrokTarget, runGrok, grokRepl, loadSession, listSessions, PERSONA } = await import('../lib/grok.js');
const { PROVIDER_DIRECTORY } = await import('../lib/catalog.js');

test.after(() => { fs.rmSync(dir, { recursive: true, force: true }); });

test('target resolution: flag > xAI key > any provider key > demo', () => {
  assert.equal(resolveGrokTarget('openai::gpt-5.2').source, 'flag');
  assert.equal(resolveGrokTarget(null).source, 'demo');
  process.env.XAI_API_KEY = 'fixture-not-a-real-key';
  const xai = resolveGrokTarget(null);
  assert.equal(xai.provider, 'xai');
  assert.equal(xai.model, PROVIDER_DIRECTORY.find((p) => p.id === 'xai').models[0].id);
  delete process.env.XAI_API_KEY;
  process.env.NVIDIA_API_KEY = 'fixture-not-a-real-key';
  assert.equal(resolveGrokTarget(null).provider, 'nvidia');
  delete process.env.NVIDIA_API_KEY;
  assert.equal(resolveGrokTarget(null).ref, 'anticodex/demo-core');
});

test('one-shot answers, persists the session and resumes with history', async () => {
  const seen = [];
  const callChat = async ({ messages }) => { seen.push(messages.map((m) => m.role)); return { content: 'fixture answer', provider: 'demo', model: 'anticodex/demo-core' }; };
  const r = await runGrok({ argv: ['hello', '--session', 's1'], callChat, out: () => {}, err: () => {} });
  assert.equal(r.code, 0);
  assert.equal(r.text, 'fixture answer');
  assert.deepEqual(seen[0], ['system', 'user']);
  const s = loadSession('s1');
  assert.equal(s.messages.length, 3);
  assert.equal(s.messages[0].content, PERSONA);
  const r2 = await runGrok({ argv: ['again', '--resume', 's1'], callChat, out: () => {}, err: () => {} });
  assert.equal(r2.code, 0);
  assert.deepEqual(seen[1], ['system', 'user', 'assistant', 'user']);
  assert.ok(listSessions().some((x) => x.id === 's1'));
});

test('one-shot failure modes: missing prompt, unknown session, provider error', async () => {
  const ok = async () => ({ content: 'x' });
  assert.equal((await runGrok({ argv: [], callChat: ok, out: () => {}, err: () => {} })).code, 2);
  assert.equal((await runGrok({ argv: ['hi', '--resume', 'nope'], callChat: ok, out: () => {}, err: () => {} })).code, 1);
  const events = [];
  const bad = await runGrok({ argv: ['hi', '--json'], callChat: async () => { throw new Error('fixture down'); }, out: (s) => events.push(JSON.parse(s)), err: () => {} });
  assert.equal(bad.code, 1);
  assert.deepEqual(events.map((e) => e.type), ['start', 'error']);
});

test('JSON mode emits start and done with the session id', async () => {
  const events = [];
  const r = await runGrok({ argv: ['hi', '--json', '--session', 's2'], callChat: async () => ({ content: 'json answer' }), out: (s) => events.push(JSON.parse(s)), err: () => {} });
  assert.equal(r.code, 0);
  assert.deepEqual(events.map((e) => e.type), ['start', 'done']);
  assert.equal(events[1].text, 'json answer');
  assert.equal(events[1].session, 's2');
});

test('REPL: turns, /model, /clear, failed turn survives, /exit', async () => {
  const input = new PassThrough();
  const output = new PassThrough();
  const answers = [];
  const errors = [];
  let calls = 0;
  const callChat = async ({ messages }) => {
    calls++;
    if (calls === 2) throw new Error('fixture hiccup');
    return { content: `answer ${calls}` };
  };
  const done = grokRepl({ callChat, input, output, sessionId: 'repl1', out: (s) => answers.push(s), err: (s) => errors.push(s) });
  input.write('first question\n');
  await new Promise((r) => setTimeout(r, 30));
  input.write('second question\n');
  await new Promise((r) => setTimeout(r, 30));
  input.write('third question\n');
  await new Promise((r) => setTimeout(r, 30));
  input.write('/model\n/clear\n/exit\n');
  input.end();
  const code = await done;
  assert.equal(code, 0);
  assert.deepEqual(answers, ['answer 1', 'answer 3']);
  assert.ok(errors.some((e) => e.includes('fixture hiccup')));
  assert.ok(errors.some((e) => e.includes('demo-core')));
  const s = loadSession('repl1');
  // /clear ran last: the persisted session must be the cleared one, not the old history.
  assert.equal(s.messages.length, 1);
  assert.equal(s.messages[0].role, 'system');
});

test('installed-style CLI: grok one-shot on the demo core, no keys needed', async () => {
  const env = { ...process.env, ANTICODEX_DATA: dir };
  for (const k of Object.keys(env)) if (/_API_KEY$/.test(k)) delete env[k];
  const r = await exec(process.execPath, ['bin/anticodex.mjs', 'grok', 'hello fixture', '--json', '--session', 'cli1'], { cwd, env });
  const events = r.stdout.trim().split('\n').map((l) => JSON.parse(l));
  assert.deepEqual(events.map((e) => e.type), ['start', 'done']);
  assert.equal(events[0].source, 'demo');
  assert.ok(events[1].text.length > 0);
});
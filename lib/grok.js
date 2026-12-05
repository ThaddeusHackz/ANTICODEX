// ANTICODEX Grok bot: a fast terminal companion on xAI Grok when you have a
// key, on any other provider you have configured, and on the local demo core
// when you have neither. Persistent sessions (V3Code-style memory) and an
// explicit start/done/error event stream (OpenManus-style observable loop).
// No file tools here: this is the conversation bot; `anticodex "task"` is the
// agent that edits your repo.

import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { DATA_PATH, getKey } from './keys.js';
import { PROVIDER_DIRECTORY } from './catalog.js';

export const PERSONA = 'You are the ANTICODEX Grok bot: direct, fast and technically precise. Answer in plain text without filler. Say so when you are unsure. Never invent file contents, command output or model ids.';

const grokDir = () => path.join(DATA_PATH, 'grok');

export function newSessionId() { return 'grok-' + crypto.randomBytes(4).toString('hex'); }

export function loadSession(id) {
  if (!/^[a-zA-Z0-9_-]{1,64}$/.test(String(id || ''))) return null;
  try { return JSON.parse(fs.readFileSync(path.join(grokDir(), `${id}.json`), 'utf8')); } catch { return null; }
}

export function saveSession(id, data) {
  fs.mkdirSync(grokDir(), { recursive: true });
  const file = path.join(grokDir(), `${id}.json`);
  fs.writeFileSync(file, JSON.stringify({ id, updated_at: new Date().toISOString(), ...data }, null, 2));
  return file;
}

export function listSessions() {
  try {
    return fs.readdirSync(grokDir()).filter((f) => f.endsWith('.json')).map((f) => {
      try {
        const s = JSON.parse(fs.readFileSync(path.join(grokDir(), f), 'utf8'));
        const msgs = s.messages || [];
        const lastUser = [...msgs].reverse().find((m) => m.role === 'user');
        return {
          id: s.id || f.slice(0, -5), updated_at: s.updated_at || null,
          turns: msgs.filter((m) => m.role === 'user').length, target: s.target || null,
          name: s.name || null, preview: lastUser ? String(lastUser.content).slice(0, 80) : null
        };
      } catch { return null; }
    }).filter(Boolean).sort((a, b) => String(b.updated_at).localeCompare(String(a.updated_at)));
  } catch { return []; }
}

/** Delete one session file. The id is validated exactly like loadSession. */
export function deleteSession(id) {
  if (!/^[a-zA-Z0-9_-]{1,64}$/.test(String(id || ''))) return false;
  const file = path.join(grokDir(), `${id}.json`);
  try { fs.unlinkSync(file); return true; } catch { return false; }
}

/** Flag > xAI key > any configured provider key > local demo. Never invents a key. */
export function resolveGrokTarget(explicit) {
  if (explicit) {
    const [pid, mid] = String(explicit).includes('::') ? String(explicit).split('::') : [null, String(explicit)];
    return { ref: String(explicit), provider: pid, model: mid, source: 'flag' };
  }
  if (getKey('XAI_API_KEY')) {
    const xai = PROVIDER_DIRECTORY.find((p) => p.id === 'xai');
    const first = xai?.models?.[0]?.id;
    if (first) return { ref: `xai::${first}`, provider: 'xai', model: first, source: 'xai-key' };
  }
  for (const p of PROVIDER_DIRECTORY) {
    if (p.key_env && getKey(p.key_env) && p.models?.length) {
      return { ref: `${p.id}::${p.models[0].id}`, provider: p.id, model: p.models[0].id, source: 'byok' };
    }
  }
  return { ref: 'anticodex/demo-core', provider: 'demo', model: 'anticodex/demo-core', source: 'demo' };
}

export function parseGrokArgs(argv) {
  const out = { prompt: [], model: null, json: false, session: null, resume: null, list: false, save: true };
  const rest = [...argv];
  for (let i = 0; i < rest.length; i++) {
    const a = rest[i];
    if (a === '--json') out.json = true;
    else if (a === '--list') out.list = true;
    else if (a === '--no-save') out.save = false;
    else if (a === '--model') out.model = rest[++i] || null;
    else if (a === '--session') out.session = rest[++i] || null;
    else if (a === '--resume') out.resume = rest[++i] || null;
    else if (a.startsWith('--')) { /* unknown flags are ignored like the main CLI */ }
    else out.prompt.push(a);
  }
  return out;
}

/** One-shot: `anticodex grok "question"` (also the non-TTY and --json path). */
export async function runGrok({ argv = [], callChat, out = console.log, err = console.error }) {
  const args = parseGrokArgs(argv);
  const emit = (ev) => { if (args.json) out(JSON.stringify(ev)); };

  if (args.list) {
    const sessions = listSessions();
    if (args.json) out(JSON.stringify({ type: 'sessions', sessions }));
    else if (!sessions.length) out('No grok sessions yet. Start one with: anticodex grok');
    else for (const s of sessions) out(`${s.id}  ${s.updated_at || ''}  ${s.turns} turn${s.turns === 1 ? '' : 's'}  ${s.target || ''}`);
    return { ok: true, code: 0, sessions };
  }

  const prompt = args.prompt.join(' ').trim();
  if (!prompt) {
    err('Usage: anticodex grok "question" [--model provider::id] [--json] [--session id | --resume id] [--list]');
    emit({ type: 'error', error: 'missing prompt' });
    return { ok: false, code: 2, error: 'missing prompt' };
  }

  const target = resolveGrokTarget(args.model);
  const sessionId = args.resume || args.session || newSessionId();
  const prior = args.resume || args.session ? loadSession(sessionId) : null;
  if (args.resume && !prior) {
    err(`No session named ${sessionId}. List them with: anticodex grok --list`);
    emit({ type: 'error', error: 'unknown session', session: sessionId });
    return { ok: false, code: 1, error: 'unknown session' };
  }
  const messages = prior?.messages?.length ? [...prior.messages] : [{ role: 'system', content: PERSONA }];
  messages.push({ role: 'user', content: prompt });
  emit({ type: 'start', session: sessionId, provider: target.provider, model: target.model, source: target.source });

  try {
    const res = await callChat({ model: target.ref, messages });
    const text = String(res?.content ?? res?.text ?? '');
    messages.push({ role: 'assistant', content: text });
    if (args.save) saveSession(sessionId, { messages, target: target.ref });
    emit({ type: 'done', text, session: sessionId, provider: res?.provider || target.provider, model: res?.model || target.model });
    if (!args.json) out(text);
    return { ok: true, code: 0, text, sessionId };
  } catch (e) {
    const error = String(e?.message || e);
    emit({ type: 'error', error, session: sessionId });
    if (!args.json) err(error);
    return { ok: false, code: 1, error, sessionId };
  }
}

/** Interactive REPL. Streams are injectable so tests drive it without a TTY. */
export async function grokRepl({ callChat, out = console.log, err = console.error, input = process.stdin, output = process.stderr, model = null, sessionId = null, save = true }) {
  const readline = await import('node:readline');
  const target = resolveGrokTarget(model);
  const id = sessionId || newSessionId();
  const prior = sessionId ? loadSession(sessionId) : null;
  const messages = prior?.messages?.length ? [...prior.messages] : [{ role: 'system', content: PERSONA }];
  const rl = readline.createInterface({ input, output, terminal: false });
  err(`ANTICODEX grok bot · ${target.ref} (${target.source}) · session ${id}`);
  err('Commands: /exit /clear /model /help. Every turn is saved; continue later with --resume ' + id);
  let code = 0;
  try {
    for await (const line of rl) {
      const text = line.trim();
      if (!text) continue;
      if (text === '/exit' || text === '/quit') break;
      if (text === '/help') { err('/exit quit · /clear forget this conversation · /model show the current target'); continue; }
      if (text === '/model') { err(`${target.ref} (${target.source})`); continue; }
      if (text === '/clear') { messages.length = 0; messages.push({ role: 'system', content: PERSONA }); if (save) saveSession(id, { messages, target: target.ref }); err('Cleared.'); continue; }
      messages.push({ role: 'user', content: text });
      try {
        const res = await callChat({ model: target.ref, messages });
        const answer = String(res?.content ?? res?.text ?? '');
        messages.push({ role: 'assistant', content: answer });
        if (save) saveSession(id, { messages, target: target.ref });
        out(answer);
      } catch (e) {
        // A failed turn must not kill the session: drop it and keep the REPL.
        messages.pop();
        err(String(e?.message || e));
        code = 0;
      }
    }
  } finally { rl.close(); }
  return code;
}
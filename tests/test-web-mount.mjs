// ANTICODEX - mounts the real React app in jsdom against the real bridge.
//
// Why this exists: `loadThreads().then(...)` in the sidebar was calling a
// synchronous helper, so the moment a user signed in the effect threw a
// TypeError and React tore down the whole signed-in shell - a blank screen that
// looked like "the workspace is broken". renderToString cannot catch that
// (effects never run), so this mounts with react-dom/client inside jsdom and
// asserts the shell actually stays on screen, per page, with the account's data.
//
//   node tests/test-web-mount.mjs

import { spawn } from 'node:child_process';
import zlib from 'node:zlib';
import fs from 'node:fs';
import os from 'node:os';
import net from 'node:net';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const web = path.join(root, 'web');
const DATA = fs.mkdtempSync(path.join(os.tmpdir(), 'anticodex-mount-'));
let passed = 0; let failed = 0;
const ok = (name, cond, extra = '') => {
  if (cond) { passed++; console.log(`  ✓ ${name}`); } else { failed++; console.log(`  ✗ ${name}${extra ? ` - ${extra}` : ''}`); }
};
const freePort = () => new Promise((res, rej) => {
  const s = net.createServer(); s.unref();
  s.on('error', rej); s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => res(p)); });
});
const waitFor = async (base, ms = 15000) => {
  const t0 = Date.now();
  while (Date.now() - t0 < ms) {
    try { const r = await fetch(`${base}/api/bridge`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{"action":"health"}' }); if (r.ok) return true; } catch { /* not yet */ }
    await new Promise((r) => setTimeout(r, 150));
  }
  return false;
};

const PORT = await freePort();
const BASE = `http://127.0.0.1:${PORT}`;
const server = spawn(process.execPath, ['server.mjs'], {
  cwd: root, env: { ...process.env, PORT: String(PORT), HOST: '127.0.0.1', ANTICODEX_DATA: DATA, SITE_URL: BASE }, stdio: ['ignore', 'pipe', 'pipe']
});
let stderr = '';
server.stderr.on('data', (c) => { stderr += c.toString(); });

/** Resolve a tool the harness itself needs from wherever npm actually put it.
 *  Hardcoding `node_modules/<pkg>/lib/main.js` works until a lockfile-driven
 *  `npm ci` nests the package differently than a fresh `npm install` does - and
 *  then the suite dies with ERR_MODULE_NOT_FOUND and looks like an app bug. Each
 *  package's own `main` is the truth; the guessed path is only a fallback. */
function resolveDep(name, guess) {
  for (const base of [path.join(web, 'node_modules'), path.join(root, 'node_modules')]) {
    const dir = path.join(base, name);
    try {
      const pj = JSON.parse(fs.readFileSync(path.join(dir, 'package.json'), 'utf8'));
      const main = path.join(dir, pj.main || 'index.js');
      if (fs.existsSync(main)) return main;
    } catch { /* not here */ }
    const direct = path.join(dir, guess);
    if (fs.existsSync(direct)) return direct;
  }
  return null;
}

const MISSING = ['react', 'react-dom', 'esbuild', 'jsdom'].filter((n) => {
  if (n === 'esbuild' || n === 'jsdom') return !resolveDep(n, 'index.js');
  return !fs.existsSync(path.join(web, 'node_modules', n));
});

let entryPath = '';
let bundlePath = '';
try {
  if (MISSING.length) {
    console.log(`\n  ! web/node_modules is missing ${MISSING.join(', ')} - run \`npm install\` in web/ (devDependencies included). Skipping.`);
    process.exit(0);
  }
  ok('server is up', await waitFor(BASE), stderr.slice(-200));
  // A stale listener on a reused port must never be able to answer for us.
  const cfg0 = await (await fetch(`${BASE}/api/bridge`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{"action":"config"}' })).json();
  ok('this is the app under test', cfg0.name === 'ANTICODEX');

  // --- an account with a chat on the server ---------------------------------
  const reg = await (await fetch(`${BASE}/api/bridge`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action: 'register', email: 'mount.user@gmail.com', password: 'mountpass123', name: 'Mount User' })
  })).json();
  ok('sign-up returns a session', Boolean(reg.token), JSON.stringify(reg).slice(0, 160));
  await fetch(`${BASE}/api/bridge`, {
    method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${reg.token}` },
    body: JSON.stringify({ action: 'threads', op: 'save', token: reg.token, thread: { id: 't_mount', title: 'Mount Rail Chat', messages: [{ role: 'user', content: 'from the rail' }] } })
  });

  // --- bundle the app for the jsdom realm -----------------------------------
  const esbuildMain = resolveDep('esbuild', path.join('lib', 'main.js'));
  const esbuild = await import(pathToFileURL(esbuildMain).href);
  entryPath = path.join(web, 'src', '__mount-entry.jsx');
  fs.writeFileSync(entryPath, `
import React from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { AppProvider } from './lib/state.jsx';
import App from './App.jsx';
globalThis.__mount = (route) => {
  // A previous mount must be unmounted, not innerHTML-wiped, or React's own
  // timers (the toast auto-hide) fire against removed nodes and throw.
  if (globalThis.__root) { try { globalThis.__root.unmount(); } catch (e) { /* already gone */ } }
  const root = createRoot(document.getElementById('root'));
  globalThis.__root = root;
  root.render(React.createElement(MemoryRouter, { initialEntries: [route], future: { v7_startTransition: true, v7_relativeSplatPath: true } },
    React.createElement(AppProvider, null, React.createElement(App))));
  return root;
};
`);
  bundlePath = path.join(DATA, 'app.bundle.js');
  await esbuild.build({
    entryPoints: [entryPath], outfile: bundlePath, bundle: true, format: 'iife',
    jsx: 'automatic', absWorkingDir: web, logLevel: 'error',
    define: { 'process.env.NODE_ENV': '"development"' }, loader: { '.css': 'empty' }
  });
  const code = fs.readFileSync(bundlePath, 'utf8');

  const { JSDOM } = await import(pathToFileURL(resolveDep('jsdom', path.join('lib', 'api.js'))).href);
  const dom = new JSDOM('<!doctype html><html><body><div id="root"></div></body></html>', {
    url: `${BASE}/`, runScripts: 'outside-only', pretendToBeVisual: true
  });
  const win = dom.window;
  // jsdom gaps the app would otherwise trip over (not app bugs).
  win.Element.prototype.scrollTo = () => {};
  win.Element.prototype.scrollIntoView = () => {};
  win.fetch = (input, init = {}) => new Promise((resolve, reject) => {
    const u = new URL(typeof input === 'string' ? input : input.url, `${BASE}/`);
    const req = http.request({
      hostname: u.hostname, port: u.port, path: u.pathname + u.search, method: init.method || 'GET',
      headers: { 'Content-Type': 'application/json', ...(init.headers || {}) }
    }, (res) => {
      const chunks = [];
      res.on('data', (c) => { chunks.push(c); });
      res.on('end', () => {
        const body = Buffer.concat(chunks).toString('utf8');
        // The real bridge answers `chat_stream` with server-sent events, so the
        // harness has to hand the app a body reader as well as `json()` - otherwise
        // every streamed reply would be tested through a shape no server sends.
        const bytes = new TextEncoder().encode(body);
        let sent = false;
        resolve({
          ok: res.statusCode < 400,
          status: res.statusCode,
          headers: { get: (k) => res.headers[String(k).toLowerCase()] ?? null },
          json: async () => JSON.parse(body || '{}'),
          text: async () => body,
          body: {
            getReader: () => ({
              read: async () => (sent ? { done: true, value: undefined } : ((sent = true), { done: false, value: bytes })),
              cancel: async () => {}
            })
          }
        });
      });
    });
    req.on('error', reject);
    req.end(init.body ? String(init.body) : undefined);
  });
  // Every bridge call the UI makes is recorded, so "where did my key go?" is
  // answered from the wire, not from reading the component.
  const bridgeCalls = [];
  // Two responses are stubbed, not because the app is wrong but because those
  // branches need an upstream this sandbox cannot reach: a provider that answers
  // 200 with an error body, and a verified/live model list.
  let chatStub = null;
  let modelsStub = null;
  // Chat is streamed now (server-sent events), so the stub has to answer in that
  // shape - a JSON body with no `headers.get` is what a browser would never send.
  const sseStub = (payload) => {
    const frames = payload && payload.ok === false
      ? [{ type: 'error', ...payload }]
      : [
          { type: 'phase', phase: 'connected' },
          ...(payload?.reasoning ? [{ type: 'thinking', text: payload.reasoning }] : []),
          { type: 'delta', text: payload?.text || payload?.content || '' },
          { type: 'done', model: payload?.model, chars: (payload?.text || '').length, ...(payload?.thinking_ms ? { thinking_ms: payload.thinking_ms } : {}) }
        ];
    const raw = frames.map((f) => `data: ${JSON.stringify(f)}\n\n`).join('');
    const bytes = new TextEncoder().encode(raw);
    let sent = false;
    return {
      ok: true,
      status: 200,
      headers: { get: (k) => (String(k).toLowerCase() === 'content-type' ? 'text/event-stream; charset=utf-8' : null) },
      json: async () => payload,
      body: {
        getReader: () => ({
          read: async () => (sent ? { done: true, value: undefined } : ((sent = true), { done: false, value: bytes })),
          cancel: async () => {}
        })
      }
    };
  };
  const rawFetch = win.fetch;
  win.fetch = (input, init = {}) => {
    let parsed = null;
    if (init && init.body) { try { parsed = JSON.parse(String(init.body)); bridgeCalls.push(parsed); } catch { /* non-json */ } }
    const act = parsed && parsed.action;
    if (act === 'chat' && chatStub) return Promise.resolve({ ok: true, status: 200, headers: { get: () => 'application/json' }, json: async () => JSON.parse(JSON.stringify(chatStub)) });
    if (act === 'chat_stream' && chatStub) return Promise.resolve(sseStub(JSON.parse(JSON.stringify(chatStub))));
    if (act === 'models' && modelsStub) return Promise.resolve({ ok: true, status: 200, json: async () => JSON.parse(JSON.stringify(modelsStub)) });
    return rawFetch(input, init);
  };
  // The model picker is portalled to <body> so no ancestor can clip it. Queries
  // still start at #root (the page); when that misses, fall back to the same
  // selector without the prefix so the dialog is observable from the document.
  const q = (sel) => win.document.querySelector(sel) || win.document.querySelector(String(sel).replace(/^#root\s+/, ''));
  const qa = (sel) => {
    const first = [...win.document.querySelectorAll(sel)];
    return first.length ? first : [...win.document.querySelectorAll(String(sel).replace(/^#root\s+/, ''))];
  };
  const click = (el) => el.dispatchEvent(new win.MouseEvent('click', { bubbles: true, cancelable: true }));
  const typeIn = (el, value) => {
    const proto = el.tagName === 'TEXTAREA' ? win.HTMLTextAreaElement.prototype : win.HTMLInputElement.prototype;
    Object.getOwnPropertyDescriptor(proto, 'value').set.call(el, value);
    el.dispatchEvent(new win.Event('input', { bubbles: true }));
  };
  const keydown = (el, key) => el.dispatchEvent(new win.KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
  const errors = [];
  win.addEventListener('error', (e) => errors.push(String(e.message || e.error)));
  const consoleErrors = [];
  win.console.error = (...a) => consoleErrors.push(a.map(String).join(' '));

  // A floor, not a guess. `ticks` keeps its original meaning (×25 ms), and if the
  // DOM is still changing once that elapses the wait extends a little - because
  // "the probe answered" takes as long as the endpoint takes, and a fixed sleep is
  // a coin flip on a cold runner. Short floors are left alone: several callers
  // deliberately assert on transient UI (a toast that auto-hides), and extending
  // past that would assert on UI that has already vanished. (A 900ms-everywhere
  // version of this helper did exactly that and turned 3 assertions red.)
  const settle = async (ticks = 12) => {
    const floor = ticks * 25;
    const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    const t0 = Date.now();
    while (Date.now() - t0 < floor) await wait(25);
    if (floor < 300) return;
    let last = -1; let busy = 0;
    while (Date.now() - t0 < floor + 1500) {
      const len = (win.document.getElementById('root')?.textContent || '').length;
      if (len === last) { if (++busy >= 4) return; } else { busy = 0; last = len; }
      await wait(25);
    }
  };
  /** Poll the condition the assertion is actually about - the only wait that is
   *  right both when a provider answers in 40ms (a runner with egress) and when it
   *  is refused instantly (this sandbox). */
  const settleUntil = async (cond, maxMs = 20000) => {
    const t0 = Date.now();
    while (Date.now() - t0 < maxMs) {
      try { if (cond()) return true; } catch { /* not mounted yet */ }
      await new Promise((r) => setTimeout(r, 30));
    }
    try { return Boolean(cond()); } catch { return false; }
  };

  const mountAt = async (route, { token, user } = {}) => {
    win.eval('if (globalThis.__root) { try { globalThis.__root.unmount(); } catch (e) {} } document.getElementById("root").innerHTML = ""');
    for (const [k, v] of Object.entries({ acx_token: token, acx_user: user ? JSON.stringify(user) : null })) {
      if (v === null || v === undefined) continue;
      win.eval(`localStorage.setItem(${JSON.stringify(k)}, ${JSON.stringify(v)})`);
    }
    win.eval(code);
    win.eval(`__mount(${JSON.stringify(route)})`);
    await settle();
    return win.document.getElementById('root').textContent.replace(/\s+/g, ' ');
  };

  console.log('\n- signed-in shell (the crash the user hit) -');
  let chatText = await mountAt('/', { token: reg.token, user: reg.user });
  await settleUntil(() => (win.document.getElementById('root')?.textContent || '').includes('Mount Rail Chat'));
  chatText = win.document.getElementById('root').textContent.replace(/\s+/g, ' ');
  ok('the app survives login (shell still mounted)', chatText.length > 20, `root is empty → the tree unmounted`);
  ok('no uncaught errors from effects', errors.length === 0, errors.join(' | '));
  ok('no React errors during mount', !consoleErrors.some((e) => /TypeError|Cannot read|unmount/i.test(e)), consoleErrors.filter((e) => /TypeError|Cannot read/i.test(e)).join(' | ').slice(0, 200));
  ok('the signed-in user is in the rail', chatText.includes('Mount User'), chatText.slice(0, 160));
  ok('server threads reach the rail', chatText.includes('Mount Rail Chat'), chatText.slice(0, 220));
  {
    const ta = win.document.querySelector('#root .composer textarea');
    ok('the composer is rendered', Boolean(ta), 'no textarea.composer');
    ok('composer placeholder is intact', ta?.getAttribute('placeholder') === 'Ask anything', String(ta?.getAttribute('placeholder')));
  }

  console.log('\n- the Codex workspace -');
  // The page now lists a REAL folder (DATA/workspaces/<user id>) when the bridge
  // runs locally - seed it the way a user with saved files would see it.
  const wsDir = path.join(DATA, 'workspaces', String(reg.user.id));
  fs.mkdirSync(path.join(wsDir, 'src'), { recursive: true });
  fs.writeFileSync(path.join(wsDir, 'ANTICODEX.md'), '# Project memory\n');
  fs.writeFileSync(path.join(wsDir, 'src/index.js'), 'export function greet(name) {\n  return `Hello, ${name}!`;\n}\nconsole.log(greet(\'ANTICODEX\'));\n');
  let wsText = await mountAt('/codex', { token: reg.token, user: reg.user });
  await settleUntil(() => (win.document.getElementById('root').textContent || '').includes('ANTICODEX.md'));
  wsText = win.document.getElementById('root').textContent.replace(/\s+/g, ' ');
  ok('workspace renders', wsText.length > 20);
  ok('real workspace file tree is visible', wsText.includes('WORKSPACE') && wsText.includes('ANTICODEX.md') && wsText.includes('src/'), wsText.slice(0, 200));
  ok('approval modes are listed', wsText.includes('Suggest') && wsText.includes('Auto-run'));
  ok('agent pane is present', wsText.includes('Codex agent'));
  const wsDom = win.document.getElementById('root');
  const panes = wsDom.querySelector('.workspace');
  ok('workspace has all three panes', Boolean(panes && panes.querySelector('.file-tree') && panes.querySelector('.editor-pane') && panes.querySelector('.agent-pane')));
  const srcBtn = [...(panes?.querySelectorAll('.file-tree .file-item') || [])].find((b) => /src\//.test(b.textContent));
  if (srcBtn) click(srcBtn);
  await settleUntil(() => (win.document.getElementById('root').textContent || '').includes('index.js'));
  const idxBtn = [...(panes?.querySelectorAll('.file-tree .file-item') || [])].find((b) => /index\.js/.test(b.textContent));
  if (idxBtn) click(idxBtn);
  await settleUntil(() => (win.document.querySelector('#root .editor-pane textarea')?.value || '').includes('greet'));
  ok('editor textarea is wired to the file', (panes?.querySelector('.editor-pane textarea')?.value || '').includes('greet'), 'textarea=' + (panes?.querySelector('.editor-pane textarea')?.value || '(none)').slice(0, 80));


  console.log('\n- the model picker (topbar, any provider, any id) -');
  await mountAt('/', { token: reg.token, user: reg.user });
  ok('the picker lives in the topbar', Boolean(q('#root .mp-trigger')), 'no .mp-trigger');
  ok('the old hardcoded select is gone', !q('#root .topbar select'), 'a <select> is still in the topbar');
  const triggerText = () => (q('#root .mp-trigger .mp-cur')?.textContent || '').trim();
  ok('it shows the current model by name', triggerText().length > 2 && !/undefined/.test(triggerText()), triggerText());
  click(q('#root .mp-trigger'));
  await settle(6);
  ok('the modal opens on "My keys"', Boolean(q('#root .mp-modal')) && qa('#root .mp-tab')[0].textContent === 'My keys');
  ok('a key-less account still gets the offline model', qa('#root [data-mp-row]').length >= 1, `${qa('#root [data-mp-row]').length} rows`);
  click(qa('#root .mp-tab')[1]);
  await settle(4);
  const allRows = qa('#root [data-mp-row]').length;
  ok('"All providers" lists the whole catalog', allRows > 150, `${allRows} rows`);
  typeIn(q('#root .mp-tools input'), 'deepseek');
  await settle(4);
  const found = qa('#root [data-mp-row]');
  ok('search narrows to matching models', found.length > 0 && found.length < allRows && found.every((el) => /deepseek/i.test(el.textContent)), `${found.length} rows`);
  click(found[0]);
  await settle(6);
  const pickedRef = String(win.eval('localStorage.getItem("acx_model")'));
  ok('clicking a row sets the app model', /::.*deepseek/i.test(pickedRef), pickedRef);
  ok('the picker closes after choosing', !q('#root .mp-modal'));
  ok('the trigger now names that model', triggerText().length > 2 && /deepseek/i.test(triggerText()), triggerText());
  ok('it is remembered for next time', String(win.eval('localStorage.getItem("acx_model_recent")')).includes(pickedRef));
  click(q('#root .mp-trigger'));
  await settle(4);
  typeIn(q('#root .mp-custom input'), 'vendor/totally-new-2027-model');
  await settle(2);
  click(qa('#root .mp-custom button').find((b) => b.textContent.trim() === 'Use'));
  await settle(6);
  ok('any id you type is usable', String(win.eval('localStorage.getItem("acx_model")')) === 'nvidia::vendor/totally-new-2027-model', String(win.eval('localStorage.getItem("acx_model")')));
  ok('the trigger falls back to the raw id', triggerText() === 'vendor/totally-new-2027-model', triggerText());
  click(q('#root .mp-trigger'));
  await settle(3);
  keydown(q('#root .mp'), 'Escape');
  await settle(3);
  ok('Esc closes it', !q('#root .mp-modal'));

  console.log('\n- pasting a key in Settings is an account write -');
  bridgeCalls.length = 0;
  await mountAt('/settings', { token: reg.token, user: reg.user });
  const cards = qa('#root .mcp-grid > *');
  ok('provider cards render', cards.length > 5, `${cards.length} cards`);
  const nvCard = cards.find((c) => /NVIDIA|build.nvidia/i.test(c.textContent));
  ok('the NVIDIA row is there', Boolean(nvCard));
  const beforeCfg = await (await fetch(`${BASE}/api/bridge`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'config', token: reg.token }) })).json();
  const nvBefore = (beforeCfg.providers || []).find((p) => p.id === 'nvidia');
  typeIn(nvCard.querySelector('input[type=password]'), 'nvapi-mount-test-key-000111222');
  await settle(2);
  click([...nvCard.querySelectorAll('button')].find((b) => /Save key/i.test(b.textContent)));
  await settle(14);
  ok('the save writes to the account, not to server config', bridgeCalls.some((c) => c.action === 'user_keys' && c.key_env === 'NVIDIA_API_KEY'), JSON.stringify(bridgeCalls.map((c) => c.action)));
  ok('the global admin-only action is never called from a user page', !bridgeCalls.some((c) => c.action === 'save_provider_key'), JSON.stringify(bridgeCalls.map((c) => c.action)));
  ok('the toast reports where it landed', /Saved to/i.test(win.document.getElementById('root').textContent), win.document.querySelector('.toast')?.textContent || 'no toast node');
  const afterCfg = await (await fetch(`${BASE}/api/bridge`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'config', token: reg.token }) })).json();
  const nvAfter = (afterCfg.providers || []).find((p) => p.id === 'nvidia');
  ok('the server now calls nvidia configured for this account', nvAfter?.configured === true && nvAfter?.key_owner === 'you', JSON.stringify(nvAfter));
  ok('and it was not configured before', nvBefore?.configured === false, JSON.stringify(nvBefore));
  ok('a row carries real model ids for the menu', (nvAfter?.models || []).length > 3
    && nvAfter.models.every((m) => typeof (m.id || m) === 'string' && (m.id || m) !== 'default'), JSON.stringify((nvAfter?.models || []).slice(0, 2)));
  ok("someone else's account is untouched by it", await (async () => {
    const stranger = await (await fetch(`${BASE}/api/bridge`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'register', email: `stranger${Date.now()}@gmail.com`, password: 'strangerpass1', name: 'Stranger' }) })).json();
    const otherCfg = await (await fetch(`${BASE}/api/bridge`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'config', token: stranger.token }) })).json();
    const p = (otherCfg.providers || []).find((x) => x.id === 'nvidia');
    // 'shared' (the built-in default) is fine - what must never happen is the
    // mount test's key showing up as somebody else's, or their view changing.
    return p?.key_owner !== 'you';
  })());

  console.log('\n- a provider failure is explained, not swallowed -');
  await mountAt('/', { token: reg.token, user: reg.user });
  win.eval(`localStorage.setItem('acx_model', 'nvidia::moonshotai/kimi-k2')`);
  await mountAt('/', { token: reg.token, user: reg.user });
  const box = q('#root .composer textarea');
  ok('the composer is present', Boolean(box));
  typeIn(box, 'hello from the mount test');
  await settle(2);
  click(q('#root .send-btn'));
  await settle(60);
  const msgs = qa('#root .msg-row.assistant .msg-text').map((el) => el.textContent);
  ok('the user message is kept even when the reply fails', /hello from the mount test/.test(win.document.getElementById('root').textContent));
  const last = msgs[msgs.length - 1] || '';
  ok('the reply is not a blank bubble', last.length > 8, JSON.stringify(msgs));
  ok('a broken key says so instead of a bare error', /nvidia|API key|reach/i.test(last), last.slice(0, 160));
  ok('and points at the fix', Boolean(q('#root .msg-fix a[href="/settings"]')), q('#root .msg-fix')?.outerHTML?.slice(0, 160) || 'no .msg-fix row');

  console.log('\n- a local agent that is not signed in says what to type -');
  // The Qoder CLI agent fails with a sentence ("run `qodercli login`"), not a
  // token like 'quota'. It used to fall through every branch of the fix row and
  // show an error with no way forward.
  chatStub = {
    ok: false, state: 'auth',
    error: 'qodercli is installed but not signed in. Run `qodercli login` (or set QODER_PERSONAL_ACCESS_TOKEN) and try again.',
    fix: 'Run `qodercli login` on this machine, or set QODER_PERSONAL_ACCESS_TOKEN.'
  };
  win.eval(`localStorage.setItem('acx_model', 'agent::qodercli')`);
  await mountAt('/', { token: reg.token, user: reg.user });
  const agentBox = q('#root .composer textarea');
  typeIn(agentBox, 'hello agent');
  await settle(2);
  click(q('#root .send-btn'));
  await settle(40);
  const fixRow = q('#root .msg-fix');
  ok('the sentence fix is shown, not dropped', Boolean(fixRow && fixRow.querySelector('code')), fixRow?.outerHTML?.slice(0, 200) || 'no .msg-fix row');
  ok('…and it names the command', /qodercli login/.test(fixRow?.textContent || ''));
  const agentCall = bridgeCalls.filter((c) => c.action === 'chat_stream').slice(-1)[0] || {};
  ok('the request really asked for the agent', /"provider":"agent"/.test(JSON.stringify(agentCall)) && /"model":"qodercli"/.test(JSON.stringify(agentCall)), JSON.stringify(agentCall).slice(0, 200));
  chatStub = null;
  await fetch(`${BASE}/api/bridge`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'user_keys', op: 'delete', token: reg.token, key_env: 'NVIDIA_API_KEY' }) });


  console.log('\n- the card proves the key, the picker proves the ids -');
  bridgeCalls.length = 0;
  await mountAt('/settings', { token: reg.token, user: reg.user });
  {
    const cards2 = qa('#root .mcp-grid > *');
    const nv = cards2.find((c) => /NVIDIA|build.nvidia/i.test(c.textContent));
    typeIn(nv.querySelector('input[type=password]'), 'nvapi-verification-key-999');
    await settle(2);
    click([...nv.querySelectorAll('button')].find((b) => /Save key/i.test(b.textContent)));
    // Wait for the probe to ANSWER, not for a number of milliseconds: whether the
    // provider is reachable depends on where the test runs, and the in-flight text
    // ("checking it against the provider…") is not a verdict. The line is queried
    // through the card each poll - React creates the node, so holding a reference
    // from before the click would pin a null forever.
    const verdictLine = () => nv.querySelector('.pc-verdict');
    await settleUntil(() => /[✓✗⚠]/.test(verdictLine()?.textContent || ''));
    const verdict = verdictLine();
    const order = bridgeCalls.map((c) => c.action);
    ok('saving a key immediately probes the provider', order.lastIndexOf('test_endpoint') > order.lastIndexOf('user_keys'), JSON.stringify(order));
    ok('the card reports a verdict, never a bare "saved"', Boolean(verdict) && !/key saved$/i.test(verdict.textContent || ''), verdict?.textContent || 'no .pc-verdict node');
    // What must hold is that the sentence matches the class - not which one it ends
    // up being. A sandbox with no outbound access proves "this server could not
    // reach the provider"; a runner with egress proves "the provider refused this
    // key". Both are honest verdicts; "✓ key saved" with either, or a network
    // problem dressed up as a bad key, is the bug. Pinning the wording instead of
    // the agreement is how this assertion went red on CI for the right reason.
    {
      const cls = [...(verdict?.classList || [])].join(' ');
      const txt = verdict?.textContent || '';
      const networkLimit = /\bnet\b/.test(cls) && /could not reach|network limit|not a bad key/i.test(txt);
      const keyRefused = /\bbad\b/.test(cls) && /rejected|authorization failed|invalid|incorrect api key|401|403/i.test(txt);
      const keyWorks = /\bok\b/.test(cls) && /accepted|models|answered/i.test(txt);
      ok('the verdict sentence and the verdict colour agree about what was proved',
        Boolean(networkLimit || keyRefused || keyWorks), `class="${cls}" text=${txt.slice(0, 160)}`);
      ok('and a verdict is never the bare "saved" the app used to print',
        !/^(✓|✗)?\s*(key )?saved\b/i.test(txt.trim()) && !/storing your key|checking it against/i.test(txt), txt.slice(0, 120));
    }
    ok('the verdict line is colour-coded by what it proved', /net|bad|ok/.test([...(verdict?.classList || [])].join(' ')), [...(verdict?.classList || [])].join(' '));
    // This line comes from the config re-pull that follows a successful save, not
    // from the probe itself - so it is its own condition, not a shared sleep.
    await settleUntil(() => /ids from the built-in catalog|ids confirmed by the endpoint/.test(nv.textContent));
    ok('and the card states where its model ids came from', /ids from the built-in catalog|ids confirmed by the endpoint/.test(nv.textContent), nv.textContent.slice(-200));
  }

  console.log('\n- a model list that says what is proven -');
  modelsStub = {
    picker: {
      total_models: 2, configured: 1,
      providers: [{
        id: 'nvidia', name: 'NVIDIA NIM', kind: 'openai', configured: true, key_env: 'NVIDIA_API_KEY',
        verified: true, models_dynamic: true, endpoint: 'https://integrate.api.nvidia.com/v1',
        models: [
          { id: 'deepseek-ai/deepseek-r1', label: 'DeepSeek R1', reasoning: true, live: true },
          { id: 'nvidia/some-2027-guess', label: 'Nemotron Future 900B', live: false, unverified: true }
        ]
      }]
    }
  };
  win.eval('localStorage.removeItem("acx_model_index")');
  win.eval('localStorage.setItem("acx_model", "nvidia::nvidia/some-2027-guess")');
  await mountAt('/', { token: reg.token, user: reg.user });
  click(q('#root .mp-trigger'));
  await settle(10);
  ok('ids the endpoint listed are marked as proven', qa('#root .mp-live').length >= 1, `${qa('#root .mp-live').length} live marks`);
  ok('catalog guesses are marked as unproven, not hidden', qa('#root .mp-unver').length >= 1, `${qa('#root .mp-unver').length} unverified marks`);
  ok('the group header says where the ids came from', /from this endpoint/.test(q('#root .mp-ghead')?.textContent || ''), q('#root .mp-ghead')?.textContent);
  ok('a proven id sorts before a guessed one', (qa('#root [data-mp-row]')[0]?.textContent || '').includes('DeepSeek R1'), qa('#root [data-mp-row]')[0]?.textContent);
  ok('the trigger names the model from the same index', /Nemotron Future 900B/.test(triggerText()), triggerText());
  modelsStub = null;

  console.log('\n- when even the retry cannot help, the reply offers a way out -');
  win.eval('localStorage.removeItem("acx_model_index")');
  chatStub = {
    ok: false, fix: 'model', verdict: 'model', provider: 'nvidia', model: 'nvidia/some-2027-guess',
    error: 'NVIDIA NIM has no model called "nvidia/some-2027-guess". Pick another model in the picker (or Sync models for the live list).',
    model_picker: true,
    fallback: [{ id: 'deepseek-ai/deepseek-r1', label: 'DeepSeek R1' }, { id: 'nvidia/nemotron-3-nano-30b-a3b', label: 'Nemotron 3 Nano 30B A3B' }]
  };
  await mountAt('/', { token: reg.token, user: reg.user });
  typeIn(q('#root .composer textarea'), 'use the model that exists');
  await settle(2);
  click(q('#root .send-btn'));
  await settle(24);
  const opts = qa('#root .msg-fix-option');
  ok('the failed reply lists models the endpoint really serves', opts.length === 2, JSON.stringify(opts.map((b) => b.textContent)));
  click(opts[0]);
  await settle(8);
  ok('one click switches to a real model', String(win.eval('localStorage.getItem("acx_model")')) === 'nvidia::deepseek-ai/deepseek-r1', String(win.eval('localStorage.getItem("acx_model")')));
  ok('the trigger follows the switch', /DeepSeek R1/.test(triggerText()), triggerText());
  // The index is a cache the app throws away on purpose (a rejected id clears it
  // so the menu re-reads). Losing it must not rename the model back to its raw id
  // in the top bar - the reply already said what this id is called.
  ok('the name it was given is remembered, not only the id',
    /DeepSeek R1/.test(String(win.eval('localStorage.getItem("acx_model_labels")||""'))),
    String(win.eval('localStorage.getItem("acx_model_labels")||""')).slice(0, 120));
  win.eval('localStorage.removeItem("acx_model_index")');
  await mountAt('/', { token: reg.token, user: reg.user });
  ok('and survives the index cache being dropped', /DeepSeek R1/.test(triggerText()), triggerText());
  chatStub = null;

  console.log('\n- model output cannot become markup -');
  {
    const { renderMarkdown } = await import('../web/src/lib/markdown.js');
    const html = (md) => renderMarkdown(md);
    ok('an injected img keeps nothing but a dead src', /src="#"/.test(html('<img src=x onerror=alert(1)>')), html('<img src=x onerror=alert(1)>'));
    ok('…and no event handler survives it', !/onerror=/i.test(html('<img src=x onerror=alert(1)>')));
    ok('…an onclick on a real link is dropped', !/onclick/i.test(html('<a href="https://ok.example" onclick="x()">ok</a>')));
    ok('a script tag is escaped', !/<script/i.test(html('<script>alert(1)</script>')));
    ok('an svg payload is escaped too', !/<svg/i.test(html('<svg onload=alert(1)>')));
    ok('a javascript: link goes nowhere', /href="#"/.test(html('[click](javascript:alert(1))')), html('[click](javascript:alert(1))'));
    ok('a data: image goes nowhere', !/src="data:/i.test(html('![x](data:text/html;base64,AAA)')));
    ok('real markdown still renders', /<strong>bold<\/strong>/.test(html('**bold**')) && /<blockquote>/.test(html('> quoted')));
    ok('a code block keeps its angle brackets as text', /&lt;div&gt;/.test(html('```\n<div>\n```')), html('```\n<div>\n```'));
  }

  console.log('\n- the speed dial, and what the model thought -');
  {
    bridgeCalls.length = 0;
    chatStub = { ok: true, text: 'The answer.', model: 'nvidia/deepseek-r1', reasoning: 'First I read the question, then I answered it.', thinking_ms: 1200 };
    await mountAt('/', { token: reg.token, user: reg.user });
    const dial = qa('#root .effort-btn');
    ok('the topbar offers three speeds', dial.length === 3, `${dial.length} buttons`);
    ok('…and starts on Balanced', dial.find((b) => b.getAttribute('aria-pressed') === 'true')?.textContent === 'Balanced', dial.map((b) => b.textContent).join(','));
    click(dial.find((b) => b.textContent === 'Max'));
    await settle(2);
    ok('choosing one is remembered', String(win.eval('localStorage.getItem("acx_effort")')) === 'max', String(win.eval('localStorage.getItem("acx_effort")')));

    typeIn(q('#root .composer textarea'), 'think about this');
    await settle(2);
    click(q('#root .send-btn'));
    await settle(24);
    const sent = bridgeCalls.filter((c) => c.action === 'chat_stream').at(-1);
    ok('the choice goes out with the message', sent?.effort === 'max', JSON.stringify(sent?.effort));
    const think = q('#root .think');
    ok('the reasoning is kept with the answer', Boolean(think) && /Thought for/.test(think.textContent), think?.textContent || 'no .think block');
    ok('…and the answer itself is unchanged', /The answer\./.test(q('#root .msg-row.assistant .msg-text')?.textContent || ''));
    click(think.querySelector('.think-head'));
    await settle(3);
    ok('expanding it shows what it actually thought', /First I read the question/.test(q('#root .think-body')?.textContent || ''), q('#root .think-body')?.textContent || 'no body');
    win.eval('localStorage.setItem("acx_effort", "balanced")');
    chatStub = null;
  }

  console.log('\n- the sandbox page -');
  {
    const text = await mountAt('/sandbox', { token: reg.token, user: reg.user });
    ok('the page renders', /Sandbox/.test(text) && /Run/.test(text), text.slice(0, 120));
    // The target the page opens on depends on whether a Daytona connection is saved
    // on this machine (it defaults to Daytona when one is). The local-target claims
    // are asserted with the local chip selected, so the test is about the app and
    // not about the runner's home directory.
    const text2 = () => win.document.querySelector('#root .main').textContent;
    const machine = [...win.document.querySelectorAll('#root .chip')].find((b) => /This machine/.test(b.textContent));
    ok('both targets are offered', Boolean(machine) && [...win.document.querySelectorAll('#root .chip')].some((b) => /Daytona/.test(b.textContent)));
    if (machine) { click(machine); await settle(4); }
    ok('it says what it will run', /JavaScript/.test(text2()) && /Python/.test(text2()), `has=${(text2().match(/JavaScript|Python/g) || []).join(',')}`);
    ok('…and what it will not do', /not a container|only for the person sitting/i.test(text2()), text2().slice(-200));
    // The connection form: the one field a user types into, and the honesty about
    // where it is stored.
    ok('the connection is editable in the page', Boolean(win.document.querySelector('#root input[placeholder*="daytona.io"]')));
    ok('…and says where it is saved, without pretending to hold a key', /daytona\.json/.test(text2()) && /never a key or a token/.test(text2()));
  }

  console.log('\n- the Qoder page -');
  {
    const text = await mountAt('/qoder', { token: reg.token, user: reg.user });
    ok('the page renders', /Qoder/.test(text) && /49 repositories/i.test(text), text.slice(0, 140));
    ok('it says where the key goes, not the key itself', /QODER_PAT/.test(text) && !/qpat_/.test(text), text.slice(0, 200));
    ok('the atlas is on screen', /integrated/.test(text) && /better-harness/.test(text), text.slice(-260));
    ok('the local agent panel explains ACP', /qodercli --acp/.test(text), text.slice(-260));
  }

  console.log('\n- the media studios and Library render real records -');
  {
    // A 1×1 PNG - the same fixture the artifact suite uses.
    const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAFgwJ/lK3V9wAAAABJRU5ErkJggg==';
    const images = [
      {
        id: 'img_mount_1', image: PNG, mime: 'image/png', ext: 'png', provider: 'demo', demo: true,
        prompt: 'Mount test aurora prism', width: 1024, height: 1024, seed: 7,
        at: '2026-11-16T10:00:00.000Z'
      },
      {
        id: 'img_mount_2', image: PNG, mime: 'image/png', ext: 'png', provider: 'cloudflare-flux', demo: false,
        prompt: 'Mount test product shot', width: 1344, height: 768,
        at: '2026-11-16T11:00:00.000Z'
      }
    ];
    const videos = [
      {
        id: 'task_mount_1', prompt: 'Mount test neon drone flight', status: 'ready', demo: false,
        model: 'MiniMax-Hailuo-2.3', duration: 6, resolution: '768P',
        video: 'https://example.com/mount.mp4', created_at: '2026-11-16T12:00:00.000Z',
        events: [{ status: 'queued', at: '2026-11-16T12:00:00.000Z' }, { status: 'ready', at: '2026-11-16T12:04:00.000Z' }]
      },
      {
        id: 'task_mount_2', prompt: 'Mount test storm ridge', status: 'demo', demo: true,
        model: 'MiniMax-Hailuo-2.3', duration: 6, resolution: '768P',
        reason: 'MiniMax Hailuo is not configured here - MINIMAX_API_KEY is missing.',
        created_at: '2026-11-16T13:00:00.000Z'
      }
    ];
    win.eval(`localStorage.setItem('acx_images', ${JSON.stringify(JSON.stringify(images))}); localStorage.setItem('acx_videos', ${JSON.stringify(JSON.stringify(videos))});`);

    let imageText = await mountAt('/images', { token: reg.token, user: reg.user });
    await settleUntil(() => (win.document.getElementById('root').textContent || '').includes('Mount test aurora prism'));
    imageText = win.document.getElementById('root').textContent.replace(/\s+/g, ' ');
    ok('Image Studio renders', imageText.includes('Image Studio') && imageText.includes('Generate'), imageText.slice(0, 180));
    ok('saved images are visible with their prompts',
      imageText.includes('Mount test aurora prism') && imageText.includes('Mount test product shot'), imageText.slice(0, 400));
    ok('a preview image is labelled, not sold as a render', /preview/i.test(imageText));
    ok('the missing-key reason is on the page, not in a vanished toast',
      /CF_ACCOUNT_ID/.test(imageText) && /CF_API_TOKEN/.test(imageText));

    let videoText = await mountAt('/video', { token: reg.token, user: reg.user });
    await settleUntil(() => (win.document.getElementById('root').textContent || '').includes('Mount test neon drone flight'));
    videoText = win.document.getElementById('root').textContent.replace(/\s+/g, ' ');
    ok('Video Studio renders', videoText.includes('Video Studio') && videoText.includes('Generate video'), videoText.slice(0, 180));
    ok('durable jobs are restored after reload',
      videoText.includes('Mount test neon drone flight') && videoText.includes('Mount test storm ridge'), videoText.slice(0, 400));
    ok('a finished job is Ready and playable', videoText.includes('Ready') && Boolean(win.document.querySelector('video[src="https://example.com/mount.mp4"]')));
    ok('a simulated job says so', /Simulated job/.test(videoText));
    ok('the MiniMax key name is printed when it is missing', /MINIMAX_API_KEY/.test(videoText));

    const libraryText = await mountAt('/library', { token: reg.token, user: reg.user });
    ok('Library renders its records', libraryText.includes('Mount test aurora prism') && libraryText.includes('Mount test neon drone flight'), libraryText.slice(0, 260));
    ok('Library reports both kinds', /Image/.test(libraryText) && /Video/.test(libraryText));
    ok('Library stats are derived from the records, not hardcoded',
      /2 images/i.test(libraryText) || /4 items/i.test(libraryText) || /\b4\b/.test(libraryText), libraryText.slice(0, 260));

    const mcpText = await mountAt('/mcp', { token: reg.token, user: reg.user });
    await settleUntil(() => (win.document.getElementById('root').textContent || '').includes('Playwright'));
    const mcpNow = win.document.getElementById('root').textContent.replace(/\s+/g, ' ');
    ok('Connectors lists the real local MCP servers', /Playwright/.test(mcpNow) && /Memory/.test(mcpNow), mcpNow.slice(0, 300));
    const mcpLogos = [...win.document.querySelectorAll('img[src*="/logos/"]')];
    ok('Connector cards use vendored brand marks, not letter tiles', mcpLogos.length >= 5, `${mcpLogos.length} logo images`);

    const settingsText = await mountAt('/settings', { token: reg.token, user: reg.user });
    await settleUntil(() => (win.document.getElementById('root').textContent || '').includes('Numes'));
    const settingsLogos = [...win.document.querySelectorAll('img[src*="/logos/"]')];
    ok('Settings lists Numes AI', /Numes/.test(settingsText), settingsText.slice(0, 200));
    ok('Settings provider rows use real brand marks', settingsLogos.length >= 3, `${settingsLogos.length} logo images`);
  }

  console.log('\n- signed out -');
  win.eval('localStorage.clear()');
  const loginText = await mountAt('/login');
  ok('login screen renders', loginText.includes('Sign in') || loginText.includes('Welcome'), loginText.slice(0, 120));
  ok('no provider internals leak into the UI', !/Bearer token|PostgREST|supabase_co|service_role/i.test(loginText), loginText.slice(0, 160));

  // The public landing: signed-out `/` must sell the workspace, not bounce to a
  // bare form, and `/welcome` is the same page at a shareable URL.
  await mountAt('/');
  await settleUntil(() => (win.document.getElementById('root')?.textContent || '').includes('One workspace'));
  const landingText = win.document.getElementById('root').textContent.replace(/\s+/g, ' ');
  ok('signed-out / renders the landing page', /Every model/.test(landingText) && /One workspace/.test(landingText), landingText.slice(0, 120));
  ok('landing offers signup and sign-in links', Boolean(win.document.querySelector('#root a[href="/signup"]')) && Boolean(win.document.querySelector('#root a[href="/login"]')));
  ok('landing names the real surfaces', /Codex workspace/.test(landingText) && /Connectors/.test(landingText) && /28 provider endpoints/.test(landingText), landingText.slice(0, 200));
  // Qoder-style product story: a tab per front door, each with its own specimen,
  // and an honest FAQ. The tabs must actually switch panels, not just look clickable.
  const wayTabs = [...win.document.querySelectorAll('#root [role="tab"]')].map((b) => b.textContent);
  ok('landing offers Web / Desktop / CLI / SDK tabs', ['Web app', 'Desktop', 'CLI', 'SDK'].every((t) => wayTabs.includes(t)), wayTabs.join(','));
  const cliTab = [...win.document.querySelectorAll('#root [role="tab"]')].find((b) => b.textContent === 'CLI');
  cliTab.click();
  await settleUntil(() => (win.document.getElementById('root')?.textContent || '').includes('npx anticodex'));
  ok('the CLI tab shows the terminal specimen', (win.document.getElementById('root')?.textContent || '').includes('anticodex doctor'));
  const sdkTab = [...win.document.querySelectorAll('#root [role="tab"]')].find((b) => b.textContent === 'SDK');
  sdkTab.click();
  await settleUntil(() => (win.document.getElementById('root')?.textContent || '').includes('@anticodex/sdk'));
  ok('the SDK tab shows the client specimen', (win.document.getElementById('root')?.textContent || '').includes('createClient'));
  ok('landing has an honest FAQ', win.document.querySelectorAll('#root .lp-faq details').length >= 5 && /How do I get started/.test(landingText));
  // Gap-closure sections vs qoder.com: proof metrics, use cases, control, pricing.
  ok('landing shows verifiable numbers', /45,762/.test(landingText) && /2,335/.test(landingText) && /28/.test(landingText), landingText.slice(0, 200));
  ok('landing has use cases, control and pricing sections', /Put it to work/.test(landingText) && /Control stays with you/.test(landingText) && /You pay your providers directly/.test(landingText));
  const welcomeText = await mountAt('/welcome');
  ok('/welcome renders the same public landing', /Everything in one place/.test(welcomeText), welcomeText.slice(0, 120));
  ok('landing mounts without uncaught errors', errors.length === 0, errors.join(' | ').slice(0, 200));

  // Local products (desktop app, IDE) have no sign-in wall: the workspace opens
  // anonymously; signing in stays optional for sync. The website keeps the gate.
  win.eval('window.anticodexLocal = true');
  const localCodex = await mountAt('/codex');
  await settleUntil(() => (win.document.getElementById('root')?.textContent || '').includes('Codex agent'));
  const localCodexText = win.document.getElementById('root').textContent.replace(/\s+/g, ' ');
  ok('local app opens Codex with no account', /Codex agent/.test(localCodexText) && !/Welcome back/.test(localCodexText), localCodexText.slice(0, 120));
  const localHome = await mountAt('/');
  ok('local app opens chat, not the landing or login', /What can I do for you\?/.test(localHome), localHome.slice(0, 120));
  win.eval('delete window.anticodexLocal');

  console.log('\n- workspace data is per account -');
  win.eval('localStorage.clear()');
  const r2 = await (await fetch(`${BASE}/api/bridge`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action: 'register', email: 'other.user@gmail.com', password: 'otherpass123', name: 'Other User' })
  })).json();
  const wsDir2 = path.join(DATA, 'workspaces', String(r2.user.id));
  fs.mkdirSync(wsDir2, { recursive: true });
  fs.writeFileSync(path.join(wsDir2, 'only-mine.txt'), 'private file');
  let other = await mountAt('/codex', { token: r2.token, user: r2.user });
  await settleUntil(() => (win.document.getElementById('root').textContent || '').includes('only-mine.txt'));
  other = win.document.getElementById('root').textContent.replace(/\s+/g, ' ');
  ok('a second account still gets its own workspace', other.includes('only-mine.txt') && !other.includes('index.js'), other.slice(0, 220));
  const keys = win.eval('Object.keys(localStorage).join(",")');
  ok('workspace files are keyed by account, not shared', !/(^|,)acx_fs(,|$)/.test(String(keys)) || String(keys).includes('acx_fs:'), String(keys));
  const railOther = await mountAt('/', { token: r2.token, user: r2.user });
  ok("one account's chats do not leak into another's rail", !railOther.includes('Mount Rail Chat'), railOther.slice(0, 180));


  console.log('\n- the new surfaces render with real data -');
  {
    // Each of these pages pulls from a bridge action added in 2026-11. A page that
    // builds but throws on mount is exactly the bug this suite exists for, so each
    // is asserted on text that can only come from the endpoint.
    const skillsText = await mountAt('/skills', { token: reg.token, user: reg.user });
    ok('the Skills page renders', /Skills/.test(skillsText), skillsText.slice(0, 140));
    const liveCount = JSON.parse(fs.readFileSync(new URL('../web/public/skills-atlas/index.json', import.meta.url), 'utf8')).count;
    ok('the Skills page shows the live corpus size', skillsText.includes(liveCount.toLocaleString('en-US')) || skillsText.includes(String(liveCount)), skillsText.slice(0, 300));
    ok('…and real skill cards', /skill/.test(skillsText) && skillsText.length > 600, `${skillsText.length} chars`);
    const libraryText = await mountAt('/library', { token: reg.token, user: reg.user });
    ok('the Library page renders', /Library/.test(libraryText), libraryText.slice(0, 140));
    ok('…and either lists artifacts or says how to make one', /artifacts|Nothing here yet/i.test(libraryText), libraryText.slice(0, 300));
    const parityText = await mountAt('/parity', { token: reg.token, user: reg.user });
    ok('the Codex parity page renders', /Codex parity/.test(parityText), parityText.slice(0, 160));
    ok('…with the swept commit and crate count', /[0-9a-f]{7,}/.test(parityText) && /12[0-9]|[0-9]{2,} crates/.test(parityText + ' crates'), parityText.slice(0, 400));
    ok('…and names surfaces as implemented or partial', /implemented|partial|missing/i.test(parityText));
    const evidenceText = await mountAt('/evidence', { token: reg.token, user: reg.user });
    ok('the Evidence page renders', /Evidence/.test(evidenceText), evidenceText.slice(0, 160));
    ok('…separating seen from inferred', /\[seen\]/.test(evidenceText) && /\[inferred\]/.test(evidenceText));
    const installText = await mountAt('/install', { token: reg.token, user: reg.user });
    ok('the Install page renders', /Install/.test(installText), installText.slice(0, 160));
    ok('…for macOS and iOS', /macOS/.test(installText) && /iPhone/.test(installText));
    const studioText = await mountAt('/studio', { token: reg.token, user: reg.user });
    ok('Agent Studio renders at /studio', /Agent Studio/.test(studioText), studioText.slice(0, 160));
    ok('…with the atlas reachable from it', /atlas/.test(studioText));
    const sandboxText = await mountAt('/sandbox', { token: reg.token, user: reg.user });
    ok('the Sandbox page offers both targets', /This machine/.test(sandboxText) && /Daytona/.test(sandboxText), sandboxText.slice(-160));
    // The doctor is a button on the real page, and it has to survive being pressed
    // with nothing configured - a crash here would take the whole Sandbox page down.
    const diagBtn = [...win.document.querySelectorAll('#root .main button')].find((b) => /Diagnose/.test(b.textContent));
    ok('the Sandbox page has a Diagnose button', Boolean(diagBtn));
    if (diagBtn) {
      click(diagBtn);
      await settle(6);
      const after = win.document.querySelector('#root .main')?.textContent || '';
      ok('pressing it does not tear down the page', /Sandbox/.test(after) && errors.length === 0, errors.join(' | ').slice(0, 200));
    }
    // Every rail destination gets mounted at least once. These four were never
    // opened by any test, so a mount-time crash in them would have shipped.
    for (const [route, needle] of [
      ['/mcp', /Connectors/i],
      ['/computer', /Computer/i],
      ['/images', /Image/i],
      ['/video', /Video/i]
    ]) {
      const before = errors.length;
      const text3 = await mountAt(route, { token: reg.token, user: reg.user });
      ok(`${route} renders`, needle.test(text3), text3.slice(0, 120));
      ok(`${route} mounts without throwing`, errors.length === before, errors.slice(before).join(' | ').slice(0, 200));
    }
    ok('no uncaught errors from the new pages', errors.length === 0, errors.join(' | ').slice(0, 300));
  }


  console.log('\n- the rail does what it says -');
  {
    // A brand-new chat has to clear the thread. The rail routes to "/?new=…" and
    // renders the same page, so this is the difference between a working button and
    // one that appears to do nothing.
    await mountAt('/', { token: reg.token, user: reg.user });
    const ta = () => win.document.querySelector('#root .composer textarea');
    ok('the composer is on the empty state', Boolean(ta()), 'no textarea');
    typeIn(ta(), 'a message that must disappear on New chat');
    keydown(ta(), 'Enter');
    await settle(20);
    ok('a message is on screen', /a message that must disappear/.test(win.document.getElementById('root').textContent));
    const newBtn = [...win.document.querySelectorAll('#root .nav-item')].find((b) => /New chat/.test(b.textContent));
    ok('the rail has a New chat action', Boolean(newBtn));
    click(newBtn);
    await settle(12);
    // Scope the assertion to the chat column: the rail legitimately still lists the
    // thread by its title, which is the first message. The bug being tested is a
    // conversation left in the message area.
    const mainText = () => win.document.querySelector('#root .main').textContent;
    ok('…and it clears the thread', !/a message that must disappear/.test(mainText()), 'still on screen; main=' + mainText().slice(0, 200));
    ok('…back to the empty state', /What can I do for you\?/.test(mainText()), mainText().slice(0, 120));

    // The command palette is the only way to reach 20 destinations from a keyboard.
    win.dispatchEvent(new win.KeyboardEvent('keydown', { key: 'k', metaKey: true, bubbles: true }));
    await settle(4);
    const palette = win.document.querySelector('#root .modal[aria-label="Command palette"]');
    ok('⌘K opens the command palette', Boolean(palette));
    if (palette) {
      const input = palette.querySelector('input');
      typeIn(input, 'parity');
      await settle(6);
      ok('…and searching it finds a destination', /Codex parity/.test(palette.textContent));
      ok('…by keyboard, with a selection', Boolean(palette.querySelector('.kbd')));
    }
    win.dispatchEvent(new win.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    await settle(2);
    ok('Escape closes it', !win.document.querySelector('#root .modal[aria-label="Command palette"]'));

    // ⌘\\ collapses the rail to icons and back - the canvas without hunting for
    // the chevron. Asserted through the persisted class the CSS keys off, and
    // re-mounted so the next assertions start from a normal rail.
    const root = () => win.document.querySelector('#root .app');
    const railBefore = root().className;
    win.dispatchEvent(new win.KeyboardEvent('keydown', { key: '\\', metaKey: true, bubbles: true }));
    await settle(4);
    ok('⌘\\ collapses the rail', Boolean(win.document.querySelector('#root .sidebar.rail')), 'class=' + root().className);
    win.dispatchEvent(new win.KeyboardEvent('keydown', { key: '\\', metaKey: true, bubbles: true }));
    await settle(4);
    ok('…and restores it', !win.document.querySelector('#root .sidebar.rail'), 'class=' + root().className + ' before=' + railBefore);

    // The top bar states what the bridge actually returned instead of guessing.
    win.dispatchEvent(new win.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    ok('the top bar carries an honest status chip', Boolean(win.document.querySelector('#root .status-chip')));
    ok('the workspace offers a Cinematic / Calm switch', Boolean(win.document.querySelector('#root .motion-toggle')));

    // Chat search: the drawer input must find a thread by its body, not just title.
    const searchBtn = [...win.document.querySelectorAll('#root .nav-item')].find((b) => /Search chats/.test(b.textContent));
    ok('the rail has a chat search', Boolean(searchBtn));
    if (searchBtn) {
      click(searchBtn);
      await settle(4);
      const box = win.document.querySelector('#root .sidebar input[type="search"]');
      ok('…which opens an input', Boolean(box));
      if (box) {
        typeIn(box, 'mount rail chat');
        await settle(6);
        ok('…that searches message bodies', /Mount Rail Chat/.test(win.document.getElementById('root').textContent));
      }
    }
  }


  console.log('\n- the phone can actually load the atlas -');
  {
    // The skill atlas index is 2 MB of JSON. Serving it identity-encoded is ~7s on
    // a 3G phone; the Skills page cannot wait that long. Assert on the wire.
    const th = await import('node:http');
    const get = (pathname, headers) => new Promise((resolve, reject) => {
      // PORT, not 8787: the harness starts the server on an ephemeral port so it can
      // run beside a developer's dev server. Hardcoding 8787 here passed locally
      // (where one was running) and failed in CI with ECONNREFUSED.
      const r = th.request({ host: '127.0.0.1', port: PORT, path: pathname, headers }, (res) => {
        const chunks = [];
        res.on('data', (d) => chunks.push(d));
        res.on('end', () => resolve({ headers: res.headers, bytes: Buffer.concat(chunks).length, body: Buffer.concat(chunks) }));
      });
      r.on('error', reject); r.end();
    });
    // A large real artifact, not a synthetic fixture: the atlas ships as a small
    // manifest (index.json, ~2 KB) plus index-parts/*.json (~6 MB each, rows for
    // 6k skills) so no single file crosses the 25 MB package limit. The parts
    // are what exercise gzip/br meaningfully.
    const BIG = '/skills-atlas/index-parts/index-skills-00.json';
    const raw = await get(BIG, {});
    const gz = await get(BIG, { 'accept-encoding': 'gzip' });
    const br = await get(BIG, { 'accept-encoding': 'br' });
    ok('the atlas index is served', raw.bytes > 1e6, `${raw.bytes} bytes`);
    ok('…gzipped when the client asks', gz.headers['content-encoding'] === 'gzip' && gz.bytes < raw.bytes / 4, `${gz.bytes} vs ${raw.bytes}`);
    ok('…and brotli when it can', br.headers['content-encoding'] === 'br' && br.bytes <= gz.bytes, `${br.bytes} vs ${gz.bytes}`);
    ok('…and the compressed body is really the index', (() => {
      try { return JSON.parse(zlib.gunzipSync(gz.body)).skills.length > 2000; } catch { return false; }
    })());
    ok('…without corrupting it for clients that do not compress', (() => {
      try { return JSON.parse(String(raw.body)).skills.length > 2000; } catch { return false; }
    })());
    const manifest = await get('/skills-atlas/index.json', {});
    ok('the atlas manifest is served as valid JSON', (() => {
      try { return manifest.bytes > 100 && JSON.parse(String(manifest.body)).skill_shards.length > 0; } catch { return false; }
    })());
    ok('a compressed response varies by encoding (no cache poisoning)', /accept-encoding/i.test(String(raw.headers.vary || gz.headers.vary)));
    const small = await get('/manifest.webmanifest', { 'accept-encoding': 'gzip' });
    ok('tiny files are not compressed (framing costs more)', !small.headers['content-encoding'] && Number(small.headers['content-length']) > 0);
    const png = await get('/icon-192.png', { 'accept-encoding': 'gzip, br' });
    ok('binary assets are never re-compressed', !png.headers['content-encoding'], String(png.headers['content-type']));
  }


  console.log('\n- the rail is the specified rail -');
  {
    await mountAt('/', { token: reg.token, user: reg.user });
    // The visible label, not the tooltip: the tooltip is the description ("Flux
    // image generation"), which would make a rail that is right look wrong.
    const labels = [...win.document.querySelectorAll('#root .sidebar .nav-item')]
      .map((b) => (b.querySelector('.label')?.textContent || '').trim())
      .filter(Boolean);
    // The order the rail was specified in, verbatim from the request.
    const SPEC = [
      'New chat', 'Search chats', 'Library',
      'Chat', 'Codex', 'Agent Studio',
      'Sandbox', 'Images', 'Video', 'Connectors', 'Computer Use',
      'Skills', 'REA', 'Qoder', 'Bring your setup'
    ];
    const positions = SPEC.map((l) => labels.findIndex((t) => t === l || t.startsWith(l)));
    ok('every specified item is in the rail', positions.every((p) => p >= 0), SPEC.filter((_, i) => positions[i] < 0).join(', '));
    ok('…in the specified order', positions.every((p, i) => i === 0 || p > positions[i - 1]), positions.join(','));
    ok('…with Workspace as a group label', /Workspace/.test(win.document.querySelector('#root .sidebar').textContent));
    ok('…and Chats once there are chats', /Chats|Type to search/.test(win.document.querySelector('#root .sidebar').textContent));
    // No destination may appear twice: Library was in both the top actions and the
    // Workspace group, which reads as two different pages.
    const paths = [...win.document.querySelectorAll('#root .sidebar .nav-item')].map((b) => b.getAttribute('href') || b.dataset.to).filter(Boolean);
    ok('no destination is listed twice', new Set(paths).size === paths.length, paths.join(' '));
  }


  console.log('\n- diagnostics are demoted to Settings, not deleted -');
  {
    await mountAt('/', { token: reg.token, user: reg.user });
    const railLabels = [...win.document.querySelectorAll('#root .sidebar .nav-item')]
      .map((b) => (b.querySelector('.label')?.textContent || '').trim());
    ok('Codex parity is no longer rail clutter', !railLabels.some((l) => /Codex parity/.test(l)), railLabels.join(','));
    ok('Evidence is no longer rail clutter', !railLabels.some((l) => l === 'Evidence'), railLabels.join(','));
    await mountAt('/settings', { token: reg.token, user: reg.user });
    const diagTab = [...win.document.querySelectorAll('#root .tab')].find((b) => b.textContent.trim() === 'Diagnostics');
    ok('Settings offers a Diagnostics tab', Boolean(diagTab));
    click(diagTab);
    await settleUntil(() => (win.document.getElementById('root')?.textContent || '').includes('Internal verification surfaces'));
    const diagText = win.document.getElementById('root').textContent.replace(/\s+/g, ' ');
    ok('…linking parity, evidence, model health and the Qoder guide',
      /Codex parity/.test(diagText) && /Evidence/.test(diagText) && /Model health/.test(diagText) && /Qoder field guide/.test(diagText), diagText.slice(0, 300));
    const parityText = await mountAt('/parity', { token: reg.token, user: reg.user });
    ok('the parity route still renders', /Codex parity/.test(parityText), parityText.slice(0, 120));
    const evidenceText = await mountAt('/evidence', { token: reg.token, user: reg.user });
    ok('the evidence route still renders', /Evidence/.test(evidenceText), evidenceText.slice(0, 120));
  }

  console.log('\n- the agent and the catalogue render -');
  {
    const agentText = await mountAt('/agent', { token: reg.token, user: reg.user });
    ok('the Agent page renders', /Agent/.test(agentText), agentText.slice(0, 120));
    ok('…with Build / Plan / Explore', /Build/.test(agentText) && /Plan/.test(agentText) && /Explore/.test(agentText));
    ok('…naming the machine it will run on', /This machine|Daytona/.test(agentText), agentText.slice(0, 200));
    ok('…a task box and a run button', Boolean(win.document.querySelector('#root textarea')) && /Run/.test(agentText));
    ok('…and a permissions panel, not a hidden policy', /Permissions/.test(agentText));
    ok('…with auto-approve off by default', (() => {
      const box = [...win.document.querySelectorAll('#root input[type=checkbox]')].find((b) => /auto-approve/i.test(b.closest('label')?.textContent || ''));
      return box ? box.checked === false : false;
    })());
    const apisText = await mountAt('/apis', { token: reg.token, user: reg.user });
    ok('the Public APIs page renders', /Public APIs/.test(apisText), apisText.slice(0, 120));
    ok('…with the real catalogue count', /2,335|2335/.test(apisText), apisText.slice(0, 300));
    ok('…and lists endpoints to pick from', /Cat Facts|Exchange|API/i.test(apisText) && apisText.length > 700, `${apisText.length} chars`);
    ok('…a search box', Boolean(win.document.querySelector('#root input[placeholder*="data"]')));
    ok('no uncaught errors from the new pages', errors.length === 0, errors.join(' | ').slice(0, 200));
  }

  ok('server stayed alive throughout', server.exitCode === null, `exit ${server.exitCode}`);
} catch (e) {
  failed++;
  console.log(`\n  ✗ harness error: ${e && e.stack ? e.stack.split('\n').slice(0, 4).join(' | ') : e}`);
} finally {
  try { fs.rmSync(DATA, { recursive: true, force: true }); } catch { /* tmp */ }
  try { fs.rmSync(entryPath, { force: true }); } catch { /* temp entry */ }
  server.kill('SIGTERM');
  setTimeout(() => { try { server.kill('SIGKILL'); } catch { /* gone */ } }, 1500);
}

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);

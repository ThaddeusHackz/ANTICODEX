// ANTICODEX Desktop - Electron main process.
// Features: bundled web UI, computer-use bridge, auto-update with accept flow,
// desktop↔website account pairing, deep links (anticodex://).

import { app, BrowserWindow, ipcMain, shell, dialog, desktopCapturer, screen, globalShortcut, safeStorage } from 'electron';
import path from 'node:path';
import fs from 'node:fs';
import os from 'node:os';
import crypto from 'node:crypto';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createComputerUse } from './computer-use.mjs';
import { createUpdater } from './updater.mjs';
import { createKeychain } from './keychain.mjs';
import { createAccountWindow } from './website-account.mjs';
import { createAccountBridge } from './account-bridge.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
// One source of truth for the version: the packager stamps this same string into
// the .exe and the zip name, and the updater compares it with the latest GitHub
// Release tag - so getting fixes onto installed desktops is this number.
function readAppVersion() {
  try { return JSON.parse(fs.readFileSync(path.join(__dirname, 'package.json'), 'utf8')).version || '0.0.0'; } catch { return '0.0.0'; }
}
const VERSION = readAppVersion();
// Works both from the repo (../web/dist) and packaged (extra-resource dist).
const RES_ROOT = process.resourcesPath || path.join(__dirname, '..');
const WEB_DIST_CANDIDATES = [
  path.join(__dirname, '..', 'web', 'dist'),
  path.join(__dirname, '..', 'dist'),
  path.join(RES_ROOT, 'dist')
];
const WEB_DIST = WEB_DIST_CANDIDATES.find((p) => fs.existsSync(path.join(p, 'index.html'))) || WEB_DIST_CANDIDATES[0];
const BRIDGE_CANDIDATES = [
  path.join(__dirname, '..', 'api', 'bridge.js'),
  path.join(RES_ROOT, 'api', 'bridge.js')
];
// lib/ ships as an extra resource (resources/lib). In a packaged run
// __dirname/../lib points INSIDE app.asar, and ESM import() cannot read the
// archive - that import throws and the feature dies. Resolve from RES_ROOT
// first (packaged) and fall back to the repo layout (dev). The resources/
// package.json that packagers now write (type: module) is what makes Node
// treat resources/api/bridge.js as ESM at all.
const LIB_DIR = [path.join(RES_ROOT, 'lib'), path.join(__dirname, '..', 'lib')]
  .find((p) => fs.existsSync(path.join(p, 'release-assets.js'))) || path.join(__dirname, '..', 'lib');
const libURL = (name) => pathToFileURL(path.join(LIB_DIR, name)).href;
const STATE_FILE = path.join(app.getPath('userData'), 'anticodex-state.json');

// A `.skill` is a ZIP holding `<name>/SKILL.md` - the packaged form both shipped
// desktop assistants exchange. The installer is the registry's own, so the app
// and the bridge cannot disagree about what a valid archive is.
async function installSkillArchive({ dest: destArg, target = 'codex' } = {}) {
  const { extractSkillArchive, readSkillArchive } = await import(libURL('skills.js'));
  const parent = win && !win.isDestroyed() ? win : null;
  const dialogOpts = {
    title: 'Install a skill',
    properties: ['openFile'],
    filters: [{ name: 'Skill archive', extensions: ['skill', 'zip'] }]
  };
  const picked = parent ? await dialog.showOpenDialog(parent, dialogOpts) : await dialog.showOpenDialog(dialogOpts);
  if (picked.canceled || !picked.filePaths?.length) return { ok: false, canceled: true };
  const file = picked.filePaths[0];
  const peek = readSkillArchive(file, { scope: 'user' });
  // A file that is not a skill is refused before anything is written.
  if (!peek.skills.length) {
    return { ok: false, error: peek.errors[0]?.message || 'that archive does not contain a SKILL.md' };
  }
  const dest = destArg || path.join(process.env.CODEX_HOME || path.join(os.homedir(), '.codex'), 'skills');
  try {
    const result = extractSkillArchive(file, dest);
    return { ok: true, ...result, target, description: peek.skills[0].description };
  } catch (e) {
    if (e.code === 'Exists') {
      const boxOpts = {
        type: 'question', buttons: ['Replace', 'Cancel'], defaultId: 1, cancelId: 1,
        message: `${peek.skills[0].name} is already installed`,
        detail: 'Replacing it overwrites the copy on this machine.'
      };
      const go = parent ? await dialog.showMessageBox(parent, boxOpts) : await dialog.showMessageBox(boxOpts);
      if (go.response !== 0) return { ok: false, canceled: true };
      const result = extractSkillArchive(file, dest, { overwrite: true });
      return { ok: true, ...result, target, replaced: true, description: peek.skills[0].description };
    }
    return { ok: false, error: String(e.message || e) };
  }
}

// Runtime data (config.json / db.json) lives in userData so the packaged app is
// writable everywhere.
process.env.ANTICODEX_DATA = process.env.ANTICODEX_DATA || path.join(app.getPath('userData'), 'data');

// --- in-process API + static server (the .exe is self-sufficient) -----------

let apiBase = '';
// A per-install secret that lets *this* app's own UI (bundled, possibly offline,
// possibly signed out) through the gates a public deployment has to keep: testing
// an endpoint, syncing a model list, or pointing a chat at a gateway on the LAN.
// Memory-only, never written to disk, and the bridge honours it only from a
// loopback peer - see isDesktopLocal() in api/bridge.js.
process.env.ANTICODEX_LOCAL_TOKEN = crypto.randomBytes(24).toString('hex');

// What the bridge import actually did, recorded by writeStartupLog so a "the app
// opens to nothing" report carries evidence instead of a guess.
let bridgeStatus = 'loaded';

// Structured startup log (userData/startup-log.json). Every boot milestone
// overwrites the same file; diagnostics must never break the boot itself.
function writeStartupLog(patch) {
  try {
    const file = path.join(app.getPath('userData'), 'startup-log.json');
    let prev = {};
    try { prev = JSON.parse(fs.readFileSync(file, 'utf8')); } catch { /* first boot */ }
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, JSON.stringify({
      ...prev, ...patch,
      version: VERSION, platform: process.platform, electron: process.versions.electron,
      updated_at: new Date().toISOString()
    }, null, 2) + '\n');
  } catch { /* diagnostics must never break the boot */ }
}

async function startLocalServer() {
  const bridgePath = BRIDGE_CANDIDATES.find((p) => fs.existsSync(p));
  const http = await import('node:http');
  let bridge = null;
  if (!bridgePath) bridgeStatus = 'bridge file not found: tried BRIDGE_CANDIDATES';
  else {
    try { bridge = (await import(pathToFileURL(bridgePath))).default; } catch (e) {
      bridgeStatus = `import failed: ${(e && e.message) || e}`;
      console.error('bridge import failed', e);
    }
  }
  const MIME = {
    '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
    '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.svg': 'image/svg+xml',
    '.png': 'image/png', '.jpg': 'image/jpeg', '.ico': 'image/x-icon', '.woff2': 'font/woff2', '.map': 'application/json',
    '.webmanifest': 'application/manifest+json'
  };
  const server = http.createServer((req, res) => {
    let url, pathname;
    try {
      url = new URL(req.url, 'http://127.0.0.1');
      pathname = decodeURIComponent(url.pathname);
      if (pathname.includes('\0')) throw new URIError('invalid path');
    } catch {
      res.writeHead(400);
      return res.end('Bad request');
    }
    if (url.pathname.startsWith('/api/')) {
      if (bridge) return bridge(req, res);
      res.writeHead(500, { 'Content-Type': 'application/json' });
      return res.end(JSON.stringify({ error: 'bridge unavailable' }));
    }
    const contains = (root, file) => {
      const relative = path.relative(root, file);
      return relative !== '..' && !relative.startsWith(`..${path.sep}`) && !path.isAbsolute(relative);
    };
    const safePath = (file) => {
      if (!contains(WEB_DIST, file)) return false;
      if (!fs.existsSync(WEB_DIST)) return true;
      let existing = file;
      while (!fs.existsSync(existing)) existing = path.dirname(existing);
      return contains(fs.realpathSync(WEB_DIST), fs.realpathSync(existing));
    };
    let filePath = path.join(WEB_DIST, pathname);
    try {
      if (!safePath(filePath)) {
        res.writeHead(403);
        return res.end('Forbidden');
      }
      if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
        filePath = path.join(WEB_DIST, 'index.html');
      }
      if (!safePath(filePath)) {
        res.writeHead(403);
        return res.end('Forbidden');
      }
      if (fs.existsSync(filePath)) filePath = fs.realpathSync(filePath);
    } catch {
      res.writeHead(500);
      return res.end('Unable to read web bundle');
    }
    if (!fs.existsSync(filePath)) {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      return res.end('<!doctype html><html><body style="font-family:system-ui;background:#0b0d14;color:#e8ebf6;display:flex;align-items:center;justify-content:center;height:100vh"><div style="text-align:center"><h1>ANTICODEX</h1><p>Web bundle missing - reinstall the app.</p></div></body></html>');
    }
    res.writeHead(200, { 'Content-Type': MIME[path.extname(filePath).toLowerCase()] || 'application/octet-stream' });
    fs.createReadStream(filePath).pipe(res);
  });
  // listen(0) on 127.0.0.1 still fails on hardened hosts (loopback blocked by
  // endpoint security, FD exhaustion). Without an 'error' handler the promise
  // never settles: whenReady hangs, no splash and no window is ever created -
  // the "clicked the exe, nothing happened" report. Settle it either way.
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => { server.removeListener('error', reject); resolve(); });
  });
  const { port } = server.address();
  apiBase = `http://127.0.0.1:${port}`;
  return apiBase;
}

let win = null;
const computer = createComputerUse();
// The updater owns the real state machine on disk, so it needs this app's data
// folder, platform and its own process handle: the staged zip and the detached
// apply helper all live under userData, and the helper waits on this PID before
// swapping files.
const updater = createUpdater(VERSION, {
  userData: () => app.getPath('userData'),
  platform: process.platform,
  execPath: process.execPath,
  env: () => process.env,
  appPid: () => process.pid
});

function loadState() {
  try { return JSON.parse(fs.readFileSync(STATE_FILE, 'utf8')); } catch { return {}; }
}
function saveState(patch) {
  const next = { ...loadState(), ...patch };
  fs.mkdirSync(path.dirname(STATE_FILE), { recursive: true });
  fs.writeFileSync(STATE_FILE, JSON.stringify(next, null, 2));
  return next;
}

// --- launch splash -----------------------------------------------------------
// The v4 animated mark plays while the shell boots, then the splash closes the
// moment the main window is ready to show. A 10 s failsafe and a did-fail-load
// handler guarantee the splash can never trap the user behind a dead window.
function splashSvg() {
  const candidates = [
    path.join(WEB_DIST, 'brand', 'anticodex-mark-animated.svg'),
    path.join(__dirname, '..', 'web', 'public', 'brand', 'anticodex-mark-animated.svg')
  ];
  for (const p of candidates) {
    try { if (fs.existsSync(p)) return fs.readFileSync(p, 'utf8'); } catch { /* try next */ }
  }
  return null;
}

function showSplash() {
  const svg = splashSvg();
  const mark = svg
    ? svg.replace('<svg ', '<svg width="120" height="120" ')
    : null;
  const html = `<!doctype html><html><head><meta charset="utf-8"><style>
    html,body{margin:0;height:100%}
    body{background:#0b0d14;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:20px;
         font-family:ui-sans-serif,system-ui,'Segoe UI',sans-serif;user-select:none}
    .word{font-size:13px;font-weight:700;letter-spacing:.34em;text-indent:.34em;color:#f7f7f4}
    .word i{font-style:normal;background:linear-gradient(90deg,#22d3ee,#6c8cff,#a78bfa);
            -webkit-background-clip:text;background-clip:text;color:transparent}
    .sub{font-size:10px;letter-spacing:.14em;color:#f7f7f4;opacity:.42}
    .tile{width:120px;height:120px;border-radius:30px;background:linear-gradient(135deg,#17123a,#0e092b);
          display:flex;align-items:center;justify-content:center;color:#8c97fb;font-size:44px;font-weight:700;
          animation:pulse 1.6s ease-in-out infinite}
    @keyframes pulse{0%,100%{opacity:.7}50%{opacity:1}}
    @media (prefers-reduced-motion: reduce){ .tile{animation:none} }
  </style></head><body>
    ${mark ? `<div class="mark">${mark}</div>` : `<div class="tile">a·c</div>`}
    <div class="word">ANTI<i>CODEX</i></div>
    <div class="sub">EVERY MODEL · ONE WORKSPACE · YOUR KEYS</div>
  </body></html>`;
  const splash = new BrowserWindow({
    width: 340, height: 400, useContentSize: true,
    frame: false, resizable: false, minimizable: false, maximizable: false,
    fullscreenable: false, skipTaskbar: true, center: true,
    backgroundColor: '#0b0d14',
    show: true,
    webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false }
  });
  splash.setAlwaysOnTop(true, 'screen-saver');
  splash.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(html)}`);
  return splash;
}

function createWindow() {
  win = new BrowserWindow({
    width: 1360, height: 900, minWidth: 960, minHeight: 640,
    backgroundColor: '#0b0d14',
    title: 'ANTICODEX Harness',
    icon: fs.existsSync(path.join(__dirname, 'icons', 'icon.png')) ? path.join(__dirname, 'icons', 'icon.png') : undefined,
    autoHideMenuBar: true,
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.mjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
      // The renderer may not read package.json or app paths, so what it needs in
      // order to be honest (app version, whether keys are encrypted at rest) is
      // passed as launch arguments instead of through an extra IPC round-trip.
      additionalArguments: [
        `--anticodex-version=${VERSION}`,
        `--anticodex-keychain=${getKeychain().status().backend}`
      ]
    }
  });

  const startUrl = loadState().startUrl;
  if (startUrl) win.loadURL(startUrl);
  else if (apiBase) win.loadURL(`${apiBase}/`);
  else if (fs.existsSync(path.join(WEB_DIST, 'index.html'))) win.loadFile(path.join(WEB_DIST, 'index.html'));
  else win.loadURL('https://github.com/ThaddeusHackz/ANTICODEX');

  // Splash lifecycle: close when the app is ready to show, on a load failure,
  // when the main window closes first, or after the 10 s failsafe - whichever
  // comes first. The window is shown even when the splash path is the fallback.
  const splash = showSplash();
  let splashClosed = false;
  const closeSplash = () => {
    if (splashClosed) return;
    splashClosed = true;
    try { if (!splash.isDestroyed()) splash.destroy(); } catch { /* gone already */ }
  };
  win.once('ready-to-show', () => { closeSplash(); win.show(); });
  win.webContents.on('did-fail-load', () => { closeSplash(); if (!win.isVisible()) win.show(); });
  win.once('closed', closeSplash);
  setTimeout(() => {
    closeSplash();
    if (win && !win.isDestroyed() && !win.isVisible()) win.show();
  }, 10000);

  win.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('http')) shell.openExternal(url);
    return { action: 'deny' };
  });
}

// --- IPC: bridge visible to the renderer as window.anticodexDesktop ----------

// --- provider keys on this machine -----------------------------------------
// These used to sit in anticodex-state.json as readable JSON. They now go through
// Electron's safeStorage when the OS offers it (DPAPI / Keychain / libsecret), and
// when it does not, the renderer is told so in as many words rather than being
// shown a lock icon.
let keychain = null;
function getKeychain() {
  if (!keychain) {
    keychain = createKeychain({
      safeStorage,
      readState: () => loadState(),
      writeState: (patch) => saveState(patch),
      log: (m) => console.warn('[keychain]', m)
    });
  }
  return keychain;
}

ipcMain.handle('acx:saveKeys', (_e, keys) => {
  const kc = getKeychain();
  const out = kc.save({ ...kc.load().keys, ...(keys || {}) });
  return { ...out, backend: kc.status().backend };
});

ipcMain.handle('acx:keychainStatus', () => getKeychain().status());

// Custom gateways (Ollama, LM Studio, a LAN vLLM box) belong to this machine, so
// the main process keeps the list and attaches it to every request it makes. The
// website has no reason to know they exist, and a public server must not be made
// to dial them - the bridge only honours private addresses for a local instance.
ipcMain.handle('acx:saveCustoms', (_e, list) => {
  const next = Array.isArray(list) ? list.slice(0, 40) : [];
  saveState({ customProviders: next });
  return { ok: true, count: next.length };
});

ipcMain.handle('acx:getCustoms', () => {
  const list = loadState().customProviders;
  return Array.isArray(list) ? list : [];
});

// Installing a skill has two shapes in this app and they used to be two
// different code paths that disagreed about the destination: the picker wrote to
// ~/.codex/skills only, while the Skills page exported to ~/.qoder/skills. A
// skill installed from Browse therefore could not be seen by the Installed tab.
// One handler now serves both, and the root is explicit.
const SKILL_TARGETS = {
  qoder: () => path.join(os.homedir(), '.qoder', 'skills'),
  codex: () => path.join(process.env.CODEX_HOME || path.join(os.homedir(), '.codex'), 'skills'),
  claude: () => path.join(os.homedir(), '.claude', 'skills')
};

ipcMain.handle('acx:skillInstall', async (_e, opts = {}) => {
  try {
    const target = SKILL_TARGETS[opts.target] ? opts.target : 'qoder';
    if (opts.slug) {
      // From the atlas: the body ships with the app, so this works offline and the
      // file written is byte-identical to what would be installed from the web UI.
      const { exportSkill } = await import(libURL('skillkit.js'));
      const out = exportSkill(String(opts.slug), SKILL_TARGETS[target](), { overwrite: opts.overwrite === true });
      return { ...out, target, root: SKILL_TARGETS[target]() };
    }
    const out = await installSkillArchive({ dest: SKILL_TARGETS[target](), target });
    return { ...out, target, root: SKILL_TARGETS[target]() };
  } catch (e) { return { ok: false, error: String(e?.message || e) }; }
});

ipcMain.handle('acx:skillRoots', () => Object.fromEntries(Object.entries(SKILL_TARGETS).map(([k, f]) => [k, f()])));

// --- Daytona -----------------------------------------------------------------
// SSH lives in the main process, never the renderer: the private key never enters
// a page, and a page cannot open an arbitrary socket. Either an explicit API key is
// configured or the machine's TCP 22 does the work; both are reported honestly
// (`mode: 'api' | 'ssh' | 'unconfigured'`) so the UI never claims a sandbox it
// does not have.
ipcMain.handle('acx:daytona', async (_e, op, args = {}) => {
  try {
    // Same RES_ROOT-first resolution as the skill handlers above: a packaged
    // build keeps lib/ outside the ASAR, and import() cannot read the archive.
    const d = await import(libURL('daytona.js'));
    switch (op) {
      case 'status': {
        const st = d.daytonaStatus();
        return { ok: true, ...st, recipe: d.setupRecipe(), config: d.daytonaConfig(), session_token: st.token };
      }
      case 'config': {
        // Same normalisation as the bridge: one canonical target, never a ragged
        // `ssh user@host:port` that only some code paths understand.
        const set = { ...(args.set || {}) };
        if (set.target) {
          const t = d.normaliseTarget(set.target, set.user);
          const [user, hostPort] = t.split('@');
          set.user = user || undefined;
          set.host = (hostPort || '').split(':')[0] || undefined;
          const port = (hostPort || '').split(':')[1];
          if (port) set.port = port;
          delete set.target;
        }
        if (set.user) set.user = d.normaliseUser(set.user);
        return { ...d.saveDaytonaConfig(set), status: d.daytonaStatus() };
      }
      case 'key': return { ok: true, ...d.publicKey() };
      case 'probe': return { ok: true, ...(await d.sshProbe()) };
      case 'exec': return await d.sshExec(String(args.command || ''), { timeoutMs: args.timeout_ms, cwd: args.cwd || undefined });
      case 'list': return await d.sshList(args.path === undefined ? '.' : String(args.path));
      case 'read': return await d.sshRead(String(args.path || ''));
      case 'write': return await d.sshWrite(String(args.path || ''), args.content);
      case 'anywhere': return await d.execAnywhere(String(args.command || ''), { target: args.target, timeoutMs: args.timeout_ms, cwd: args.cwd });
      case 'steps': return { ok: true, steps: d.PROVISION_STEPS.map((x) => ({ id: x.id, label: x.label, why: x.why, optional: Boolean(x.optional) })), session_token: d.daytonaStatus().token };
      case 'provision': return await d.provisionWorkspace({ only: args.only || null, timeoutMs: args.timeout_ms });
      case 'diagnose': return await d.diagnose({ timeoutMs: args.timeout_ms });
      case 'revoke': {
        const out = d.saveDaytonaConfig({ clear_token: true, user: null });
        return { ok: true, cleared: true, file: out.file, note: 'The saved token is gone from this machine. To invalidate it for real, rotate or delete the workspace user in Daytona.' };
      }
      default: return { ok: false, error: `unknown daytona op: ${op}` };
    }
  } catch (e) { return { ok: false, error: String(e?.message || e) }; }
});

ipcMain.handle('acx:api', async (_e, action, payload) => {
  if (['login','register','verify_code','resend_code','forgot','reset'].includes(action)) return {ok:false,error:'Use the dedicated account form.'};
  // Provider calls run in the main process - no CORS, keys stay local.
  const state = loadState();
  const base = state.apiBase || apiBase || 'http://127.0.0.1:8787';
  const headers = { 'Content-Type': 'application/json' };
  // Carry the signed-in session through the proxy hop so /me, threads and
  // per-user keys authenticate exactly like they do in the browser.
  if (state.desktopToken) headers.Authorization = `Bearer ${state.desktopToken}`;
  // The in-process server is the only peer that gets the local token.
  if (apiBase && base === apiBase) headers['x-anticodex-local'] = process.env.ANTICODEX_LOCAL_TOKEN || '';
  const body = {
    action,
    ...payload,
    token: payload?.token || state.desktopToken || undefined,
    provider_keys: getKeychain().load().keys,
    _desktop: true
  };
  if (Array.isArray(state.customProviders) && state.customProviders.length) body.provider_defs = state.customProviders;
  const res = await fetch(`${base}/api/bridge`, { method: 'POST', headers, body: JSON.stringify(body) });
  const text = await res.text();
  let data;
  try { data = JSON.parse(text); } catch { return { ok: false, error: `bridge answered HTTP ${res.status}: ${text.slice(0, 200)}` }; }

  return data;
});

// --- streamed chat -----------------------------------------------------------
// The renderer cannot call /api/bridge itself for a streamed answer: it would
// arrive without this machine's keychain keys and without the local token that
// lets a loopback request reach a LAN gateway. So the main process makes the
// request exactly like `acx:api` does and forwards the events as they arrive.
//
// Events go to the window that asked, tagged with an id, so two streams (or a
// stream and a stale one) can never interleave.
const streamControllers = new Map();

ipcMain.handle('acx:api:stream', async (event, action, payload, streamId) => {
  const state = loadState();
  const base = state.apiBase || apiBase || 'http://127.0.0.1:8787';
  const headers = { 'Content-Type': 'application/json', Accept: 'text/event-stream' };
  if (state.desktopToken) headers.Authorization = `Bearer ${state.desktopToken}`;
  if (apiBase && base === apiBase) headers['x-anticodex-local'] = process.env.ANTICODEX_LOCAL_TOKEN || '';
  const body = {
    action,
    ...payload,
    token: payload?.token || state.desktopToken || undefined,
    provider_keys: getKeychain().load().keys,
    _desktop: true
  };
  if (Array.isArray(state.customProviders) && state.customProviders.length) body.provider_defs = state.customProviders;

  const controller = new AbortController();
  streamControllers.set(streamId, controller);
  const send = (evt) => {
    try { if (!event.sender.isDestroyed()) event.sender.send('acx:stream:event', { streamId, evt }); } catch { /* window gone */ }
  };
  try {
    const res = await fetch(`${base}/api/bridge`, {
      method: 'POST', headers, body: JSON.stringify(body), signal: controller.signal
    });
    if (!res.ok || !String(res.headers.get('content-type') || '').includes('text/event-stream')) {
      const text = await res.text();
      try { return JSON.parse(text); } catch { return { ok: false, error: `bridge answered HTTP ${res.status}: ${text.slice(0, 200)}` }; }
    }
    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buf = '';
    let text = '';
    let final = null;
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      buf += decoder.decode(value, { stream: true });
      let idx;
      while ((idx = buf.indexOf('\n\n')) !== -1) {
        const block = buf.slice(0, idx);
        buf = buf.slice(idx + 2);
        const data = block.split('\n').filter((l) => l.startsWith('data:')).map((l) => l.slice(5).trim()).join('');
        if (!data) continue;
        let evt;
        try { evt = JSON.parse(data); } catch { continue; }
        if (evt.type === 'delta') text += evt.text || '';
        send(evt);
        if (evt.type === 'done' || evt.type === 'error' || evt.type === 'aborted') final = evt;
      }
    }
    if (final?.type === 'error') return { ok: false, ...final };
    return { ok: true, text, content: text, model: final?.model, first_token_ms: final?.first_token_ms, elapsed_ms: final?.elapsed_ms, aborted: final?.type === 'aborted' };
  } catch (e) {
    if (controller.signal.aborted) return { ok: true, aborted: true, text: '' };
    return { ok: false, error: String(e?.message || e) };
  } finally {
    streamControllers.delete(streamId);
  }
});

ipcMain.handle('acx:api:stream:abort', (_e, streamId) => {
  const c = streamControllers.get(streamId);
  if (!c) return { ok: false };
  c.abort();
  streamControllers.delete(streamId);
  return { ok: true };
});

// Why the desktop can run REA: the setup command and the MCP server are local
// processes, and the app is the thing that owns them. This is only a fact the
// UI shows next to the Node version.
ipcMain.handle('acx:reaEnv', () => ({
  node: process.version,
  platform: process.platform,
  canSpawn: true,
  codexHome: process.env.CODEX_HOME || path.join(os.homedir(), '.codex')
}));

ipcMain.handle('acx:computer', async (_e, cmd, args) => {
  switch (cmd) {
    case 'screenshot': {
      const sources = await desktopCapturer.getSources({ types: ['screen'], thumbnailSize: { width: 1600, height: 900 } });
      const img = sources[0]?.thumbnail?.toDataURL();
      return { image: img, width: 1600, height: 900 };
    }
    case 'move': return computer.moveMouse(args.x, args.y);
    case 'click': return computer.click(args.x, args.y, args.button || 'left', args.count || 1);
    case 'type': return computer.type(args.text || '');
    case 'key': return computer.key(args.combo || '');
    case 'windows': return computer.listWindows();
    case 'launch': {
      const okToRun = args.confirmed === true;
      if (!okToRun) return { needsConfirmation: true, action: 'launch', target: args.target };
      return computer.launch(args.target, args.args || []);
    }
    case 'shell': {
      if (args.confirmed !== true) return { needsConfirmation: true, action: 'shell', command: args.command };
      return computer.shell(args.command);
    }
    default: return { error: `unknown computer command: ${cmd}` };
  }
});

ipcMain.handle('acx:state', (_e, patch) => {
  const next = (patch ? saveState(patch) : loadState()) || {};
  // Key material never travels on the generic state channel - or any channel:
  // the main process attaches keychain keys in-process when proxying API calls.
  const { providerKeys, providerKeysEnc, ...rest } = next;
  return { ...rest, keychain: getKeychain().status() };
});

// --- GitHub sign-in / account linking --------------------------------------
// The desktop opens the SYSTEM browser at the website's GitHub login with a
// pairing code; when the user finishes signing in there, the site claims the
// code and the desktop picks up the linked account automatically.
const SITE = process.env.ANTICODEX_SITE || 'https://anticodex.vercel.app';
ipcMain.handle('acx:websiteAccount',createAccountWindow({BrowserWindow,owner:()=>win,localOrigin:()=>apiBase,site:SITE}));

// Email accounts: one authority per attempt. Online (the website ledger) is the
// default; device-only is an explicit renderer choice. A successful online
// session is adopted by the local bridge so /me and /threads work offline-ish,
// and remembered for the next launch. Keys never cross this handler.
ipcMain.handle('acx:account', createAccountBridge({
  site: SITE,
  localBase: () => apiBase || 'http://127.0.0.1:8787',
  onSession: ({ token, user, mode }) => {
    saveState({ desktopToken: token, user, pairedAt: new Date().toISOString() });
    if (mode === 'online') {
      localBridge({ action: 'pair', op: 'adopt', token, user }).catch(() => { /* adoption is best-effort; the website session still works */ });
    }
  },
  onLogout: () => saveState({ desktopToken: null, user: null })
}));

async function siteBridge(body) {
  const res = await fetch(`${SITE}/api/bridge`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(12000)
  });
  return res.json();
}

async function localBridge(body) {
  const base = loadState().apiBase || apiBase;
  if (!base) return null;
  const res = await fetch(`${base}/api/bridge`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(8000)
  });
  return res.json();
}

/**
 * Read a pairing code from whichever ledger actually owns it.
 *
 * `acx:githubLogin` mints the code with `siteBridge` (the website), so the row
 * lives in the site's ledger. Polling the *local* bridge first meant a user who
 * was already signed in on the website claimed the code remotely while this
 * process watched a local table that never saw the claim - the app "opened the
 * browser and never logged in". Website first, this machine second.
 */
async function pairStatus(code) {
  let lastError = null;
  for (const attempt of [
    () => siteBridge({ action: 'pair', op: 'status', code }),
    () => localBridge({ action: 'pair', op: 'status', code })
  ]) {
    try {
      const s = await attempt();
      if (s && !s.error) return s;
      if (s?.error) lastError = s.error;
    } catch (e) { lastError = lastError || String(e.message || e); }
  }
  return { ok: false, error: lastError || 'pairing unavailable' };
}

/** Same provenance rule for claiming: the website minted it, the website claims it. */
async function pairClaim(code, extra = {}) {
  let lastError = null;
  for (const attempt of [
    () => siteBridge({ action: 'pair', op: 'claim', code, ...extra }),
    () => localBridge({ action: 'pair', op: 'claim', code, ...extra })
  ]) {
    try {
      const s = await attempt();
      if (s?.ok) return s;
      if (s?.error) lastError = s.error;
    } catch (e) { lastError = lastError || String(e.message || e); }
  }
  return { ok: false, error: lastError || 'pairing unavailable' };
}

ipcMain.handle('acx:githubLogin', async () => {
  // Preferred: sign in on the website, which claims a pairing code and hands
  // this install the session (plus the shared provider keys).
  let code = null;
  let online = true;
  try {
    const data = await siteBridge({ action: 'pair', op: 'create' });
    code = data?.code || null;
  } catch { online = false; }

  if (code) {
    let url = `${SITE}/login?desktop=${code}&provider=github`;
    try {
      // Ask the site where GitHub sign-in points, so a half-configured server
      // does not open a browser tab that dead-ends.
      const gh = await siteBridge({ action: 'github_login', redirect_to: `${SITE}/`, pair_code: code });
      if (gh?.url) {
        await shell.openExternal(gh.url);
        return { ok: true, code, url: gh.url, mode: 'site-oauth' };
      }
      if (gh?.needs_setup) {
        await shell.openExternal(url);
        return { ok: true, code, url, mode: 'pairing', notice: gh.error || 'GitHub sign-in is not configured on the website yet - sign in with email there and this app links automatically.' };
      }
    } catch { /* fall through to the plain login link */ }
    await shell.openExternal(url);
    return { ok: true, code, url, mode: 'pairing' };
  }

  // Offline / no website: link whatever session this install already has, or
  // send the user to the local sign-in screen.
  const state = loadState();
  if (state.desktopToken && state.user) return { ok: true, signedIn: true, user: state.user };
  const local = `${apiBase || 'http://127.0.0.1:8787'}/login?desktop=local`;
  if (online) { await shell.openExternal(local).catch(() => {}); }
  return {
    ok: false, offline: true, url: local,
    error: 'ANTICODEX could not reach the website to link a GitHub account. Sign in on this machine instead - your email and password work here too.',
    local_login: local
  };
});

ipcMain.handle('acx:pairWait', async (_e, code) => {
  const deadline = Date.now() + 5 * 60 * 1000;
  while (Date.now() < deadline) {
    try {
      const s = await pairStatus(code);
      if (s?.claimed) {
        saveState({ desktopToken: s.token, user: s.user, pairedAt: new Date().toISOString() });
        // Teach this install's own bridge about the linked session, otherwise
        // /me and /threads would 401 against the local copy of the ledger.
        try { await localBridge({ action: 'pair', op: 'adopt', token: s.token, user: s.user }); } catch { /* non-fatal */ }
        // Bring the account's keys (NVIDIA, Tavily, Flux, MiniMax, ElevenLabs,
        // Whisper, …) across so the desktop works exactly like the website. They
        // land in this install's own keychain - which every provider call in this
        // app resolves *first* - instead of being POSTed into the bridge as
        // server-global config (an admin-level write that a paired user must not
        // need, and that silently 401s now that global keys are admin-only).
        const mirrored = s.service_keys ? Object.keys(s.service_keys) : [];
        if (mirrored.length) getKeychain().save({ ...getKeychain().load().keys, ...s.service_keys });
        return {
          ok: true, token: s.token, user: s.user, synced_keys: mirrored.length,
          keys_encrypted: getKeychain().status().encrypted, keychain: getKeychain().status().backend
        };
      }
    } catch { /* network hiccup - keep polling */ }
    await new Promise((r) => setTimeout(r, 3000));
  }
  return { ok: false, error: 'pairing timed out' };
});

ipcMain.handle('acx:pair', async (_e, code) => {
  const data = await pairClaim(code, { user_id: 'desktop' });
  if (data.ok) {
    saveState({ desktopToken: data.token, pairedAt: new Date().toISOString() });
    try { await localBridge({ action: 'pair', op: 'adopt', token: data.token, user: data.user || { email: data.email } }); } catch { /* non-fatal */ }
  }
  return data;
});

ipcMain.handle('acx:update', async () => {
  const info = await updater.check();
  return info;
});

// The renderer only ever reaches these through the preload bridge. Each returns the
// updater's real status - a failed step comes back {ok:false,error,fix}, and the
// apply flow shuts the app down only after the detached helper is running.
ipcMain.handle('acx:update:download', async () => updater.download());

ipcMain.handle('acx:update-apply', async () => updater.apply(() => {
  setTimeout(() => app.quit(), 0);
}));

ipcMain.handle('acx:update-dismiss', async (_e, version) => updater.dismiss(version));

ipcMain.handle('acx:update-status', async () => updater.status());

// --- lifecycle --------------------------------------------------------------

// --- deep links -------------------------------------------------------------
// `anticodex://pair?code=123456` is how the website hands a session to this app.
// Windows/Linux deliver it as an argv on a *second* launch, macOS through
// `open-url`, and both can deliver it on a **cold start**, before any window (or
// renderer listener) exists. Queue those instead of dropping them.
const deepLinks = [];
const deepArgv = (argv = process.argv) => argv.find((a) => typeof a === 'string' && a.startsWith('anticodex://')) || null;

function deliverDeepLink(url) {
  if (!url) return;
  if (!win || win.webContents.isLoading()) { deepLinks.push(url); return; }
  if (win.isMinimized()) win.restore();
  win.show();
  win.focus();
  win.webContents.send('acx:deep-link', url);
}

function flushDeepLinks() {
  while (deepLinks.length) {
    const url = deepLinks.shift();
    win?.webContents.send('acx:deep-link', url);
  }
}

// Must be registered before `whenReady` for macOS to route the link here.
app.on('open-url', (e, url) => { e.preventDefault(); deliverDeepLink(url); });

// --- packaged-binary boot smoke test -----------------------------------------
// CI extracts the shipped zip, launches the real binary with --smoke-test and
// requires the in-process bridge to answer /api/health with ok:true at the
// packaged version. A binary that cannot do that never reaches a release.
// No window, no updater, no protocol registration - boot, probe, exit.
async function runSmokeTest() {
  const say = (s) => process.stdout.write(`${s}\n`);
  try {
    const base = await startLocalServer();
    const res = await fetch(`${base}/api/health`);
    const body = await res.json().catch(() => ({}));
    if (!res.ok || body.ok !== true || !body.version) {
      say(`SMOKE FAIL health status=${res.status} body=${JSON.stringify(body).slice(0, 200)}`);
      return app.exit(1);
    }
    if (body.version !== VERSION) {
      say(`SMOKE FAIL version mismatch: bridge=${body.version} app=${VERSION}`);
      return app.exit(1);
    }
    // A packaged build that boots clean but cannot import lib/ from resources/
    // dies later, the first time a feature is used. Smoke imports every module
    // the main process resolves through libURL, so that failure lands in CI
    // instead of on a user machine.
    for (const mod of ['daytona.js', 'skills.js', 'skillkit.js', 'release-assets.js']) {
      try { await import(libURL(mod)); } catch (e) {
        say(`SMOKE FAIL lib import ${mod}: ${String((e && e.message) || e)}`);
        return app.exit(1);
      }
    }
    say(`SMOKE OK version=${body.version} api=${base}`);
    return app.exit(0);
  } catch (e) {
    say(`SMOKE FAIL ${String((e && e.stack) || e)}`);
    return app.exit(1);
  }
}

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) app.quit();
else {
  if (process.argv.includes('--smoke-test')) runSmokeTest();
  app.on('second-instance', (_e, argv) => {
    const deep = deepArgv(argv);
    if (win) {
      if (win.isMinimized()) win.restore();
      win.focus();
      if (deep) win.webContents.send('acx:deep-link', deep);
    } else if (deep) {
      deepLinks.push(deep);
    }
  });

  app.whenReady().then(async () => {
    try { app.setAsDefaultProtocolClient('anticodex'); } catch { /* non-fatal */ }
    writeStartupLog({ boot: 'starting' });
    try {
      await startLocalServer();
    } catch (e) {
      // Without the in-process server there is nothing to render, so a bind
      // failure must surface natively - a process with no window and no dialog
      // is exactly the crash a user cannot describe and nobody can fix.
      const error = String((e && e.message) || e);
      const logFile = path.join(app.getPath('userData'), 'startup-log.json');
      writeStartupLog({ boot: 'failed', stage: 'local-server-bind', error });
      try {
        dialog.showErrorBox(
          'ANTICODEX Harness could not start',
          `The bundled API bridge could not bind to 127.0.0.1.\n\nError: ${error}\n\n` +
          `What usually fixes this:\n` +
          `  1. Quit and relaunch the app (a stale instance can hold the port).\n` +
          `  2. Check whether security software is blocking loopback connections.\n` +
          `  3. If it persists, attach this log when reporting:\n     ${logFile}`
        );
      } catch { /* headless environment - the non-zero exit is the signal */ }
      return app.exit(1);
    }
    writeStartupLog({ boot: 'ready', server: apiBase, bridge: bridgeStatus });
    createWindow();
    win?.webContents.on('did-finish-load', flushDeepLinks);
    // Cold start from a link: the argv that launched us, or one macOS queued
    // while the app was booting.
    const cold = deepArgv();
    if (cold) deliverDeepLink(cold);
    // Offer updates once per session after a delay (the user must accept before
    // anything is downloaded). A version this machine already dismissed is not
    // nagged about again; any newer release notifies once more.
    setTimeout(async () => {
      try {
        const info = await updater.check();
        if (info.available && !info.dismissed && win) {
          win.webContents.send('acx:update-available', info);
        }
      } catch { /* offline is fine */ }
    }, 15000);
  });

  app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow();
      win?.webContents.on('did-finish-load', flushDeepLinks);
    }
  });
}

export { VERSION };

// ANTICODEX V3Code IDE: a dedicated Electron shell for the Codex workspace.
// Serves the web bundle, api/bridge.js, and api/v4.js, hydrating keys from the
// shared encrypted ANTICODEX desktop vault so all desktop apps stay in sync.

import { app, BrowserWindow, safeStorage, Menu, dialog, shell } from 'electron';
import path from 'node:path';
import fs from 'node:fs';
import http from 'node:http';
import { fileURLToPath, pathToFileURL } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const RES_ROOT = process.resourcesPath || path.join(__dirname, '..');
const WEB_DIST = [
  path.join(__dirname, '..', 'web', 'dist'),
  path.join(__dirname, '..', 'dist'),
  path.join(RES_ROOT, 'dist')
].find((p) => fs.existsSync(path.join(p, 'index.html'))) || path.join(RES_ROOT, 'dist');
const BRIDGE = [
  path.join(__dirname, '..', 'api', 'bridge.js'),
  path.join(RES_ROOT, 'api', 'bridge.js')
].find((p) => fs.existsSync(p));
const V4_BRIDGE = [
  path.join(__dirname, '..', 'api', 'v4.js'),
  path.join(RES_ROOT, 'api', 'v4.js')
].find((p) => fs.existsSync(p));
const SHARED_VAULT = [
  path.join(__dirname, '..', 'lib', 'shared-vault.js'),
  path.join(RES_ROOT, 'lib', 'shared-vault.js')
].find((p) => fs.existsSync(p));

async function hydrateSharedVault() {
  if (!SHARED_VAULT) return;
  try {
    const { createSharedVault } = await import(pathToFileURL(SHARED_VAULT));
    createSharedVault({ safeStorage }).hydrateProcessEnv();
  } catch { /* non-fatal on smoke boot */ }
}

const ICON = [
  path.join(__dirname, '..', 'desktop', 'icons', 'icon.png'),
  path.join(RES_ROOT, 'icons', 'icon.png')
].find((p) => fs.existsSync(p));

const BG = '#0d0e12';

const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.svg': 'image/svg+xml',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.ico': 'image/x-icon', '.woff2': 'font/woff2',
  '.map': 'application/json', '.ttf': 'font/ttf', '.webmanifest': 'application/manifest+json'
};

let apiBase = null;
let win = null;

const stateFile = () => path.join(app.getPath('userData'), 'window-state.json');
function loadState() {
  try { return JSON.parse(fs.readFileSync(stateFile(), 'utf8')) || {}; } catch { return {}; }
}
function saveState(w) {
  if (!w || w.isDestroyed() || w.isMinimized()) return;
  try {
    const bounds = w.isMaximized() ? loadState().bounds || w.getNormalBounds() : w.getBounds();
    fs.mkdirSync(path.dirname(stateFile()), { recursive: true });
    fs.writeFileSync(stateFile(), JSON.stringify({ bounds, maximized: w.isMaximized(), zoom: w.webContents.getZoomLevel() }));
  } catch { /* read-only userData */ }
}

async function startLocalServer() {
  await hydrateSharedVault();
  let bridge = null;
  let v4Bridge = null;
  if (V4_BRIDGE) {
    try { v4Bridge = (await import(pathToFileURL(V4_BRIDGE))).default; } catch {}
  }
  if (BRIDGE) {
    try { bridge = (await import(pathToFileURL(BRIDGE))).default; }
    catch (e) { console.error('bridge import failed', e); }
  }
  const contains = (root, file) => {
    const rel = path.relative(root, file);
    return rel !== '..' && !rel.startsWith(`..${path.sep}`) && !path.isAbsolute(rel);
  };
  const server = http.createServer((req, res) => {
    let url;
    try { url = new URL(req.url, 'http://127.0.0.1'); } catch { res.writeHead(400); return res.end('Bad request'); }
    if ((url.pathname === '/api/v4' || url.pathname.startsWith('/api/v4/')) && v4Bridge) {
      return v4Bridge(req, res);
    }
    if (url.pathname.startsWith('/api/')) {
      if (bridge) return bridge(req, res);
      res.writeHead(500, { 'Content-Type': 'application/json' });
      return res.end(JSON.stringify({ error: 'bridge unavailable' }));
    }
    let pathname;
    try { pathname = decodeURIComponent(url.pathname); } catch { res.writeHead(400); return res.end('Bad request'); }
    if (pathname.includes('\0')) { res.writeHead(400); return res.end('Bad request'); }
    let file = path.join(WEB_DIST, pathname);
    if (!contains(WEB_DIST, file)) { res.writeHead(403); return res.end('Forbidden'); }
    if (!fs.existsSync(file) || fs.statSync(file).isDirectory()) file = path.join(WEB_DIST, 'index.html');
    if (!contains(WEB_DIST, file) || !fs.existsSync(file)) {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      return res.end(`<!doctype html><html><body style="font-family:system-ui;background:${BG};color:#ececec;display:flex;align-items:center;justify-content:center;height:100vh"><div style="text-align:center"><h1>ANTICODEX V3Code IDE</h1><p>Web bundle missing. Reinstall the app.</p></div></body></html>`);
    }
    res.writeHead(200, { 'Content-Type': MIME[path.extname(file).toLowerCase()] || 'application/octet-stream' });
    fs.createReadStream(file).pipe(res);
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  apiBase = `http://127.0.0.1:${server.address().port}`;
}

function wireWindow(w) {
  const saved = loadState();
  if (typeof saved.zoom === 'number') w.webContents.setZoomLevel(saved.zoom);
  let t = null;
  const queueSave = () => { clearTimeout(t); t = setTimeout(() => saveState(w), 400); };
  w.on('resize', queueSave);
  w.on('move', queueSave);
  w.on('maximize', queueSave);
  w.on('unmaximize', queueSave);
  w.on('close', () => saveState(w));
  w.webContents.on('render-process-gone', (_e, details) => {
    if (details.reason !== 'clean-exit' && !w.isDestroyed()) w.webContents.reload();
  });
  w.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('https://') || url.startsWith('http://')) shell.openExternal(url);
    return { action: 'deny' };
  });
}

function createWindow(url = `${apiBase}/codex`) {
  const saved = loadState();
  const b = saved.bounds || {};
  win = new BrowserWindow({
    width: b.width || 1440, height: b.height || 920,
    x: b.x, y: b.y,
    minWidth: 960, minHeight: 640,
    backgroundColor: BG,
    title: 'ANTICODEX V3Code IDE',
    icon: ICON,
    autoHideMenuBar: false,
    show: false,
    webPreferences: { preload: path.join(__dirname, 'preload.cjs'), contextIsolation: true, nodeIntegration: false, sandbox: true }
  });
  if (saved.maximized) win.maximize();
  wireWindow(win);
  win.loadURL(url);
  win.on('closed', () => { win = null; });

  const splash = showSplash(BG);
  let splashClosed = false;
  const closeSplash = () => {
    if (splashClosed) return;
    splashClosed = true;
    try { if (!splash.isDestroyed()) splash.destroy(); } catch {}
  };
  win.once('ready-to-show', () => { closeSplash(); win.show(); });
  win.webContents.on('did-fail-load', () => { closeSplash(); if (win && !win.isDestroyed() && !win.isVisible()) win.show(); });
  win.once('closed', closeSplash);
  setTimeout(() => { closeSplash(); if (win && !win.isDestroyed() && !win.isVisible()) win.show(); }, 10000);
}

function showSplash(bg = BG) {
  const mark = splashMarkSvg();
  const html = `<!doctype html><html><head><meta charset="utf-8"><style>
    html,body{margin:0;height:100%}
    body{background:${bg};display:flex;flex-direction:column;align-items:center;justify-content:center;gap:20px;font-family:ui-sans-serif,system-ui,'Segoe UI',sans-serif;user-select:none}
    .word{font-size:13px;font-weight:700;letter-spacing:.34em;text-indent:.34em;color:#f7f7f4}
    .word i{font-style:normal;background:linear-gradient(90deg,#22d3ee,#6c8cff,#a78bfa);-webkit-background-clip:text;background-clip:text;color:transparent}
    .sub{font-size:10px;letter-spacing:.14em;color:#f7f7f4;opacity:.42}
    .tile{width:120px;height:120px;border-radius:30px;background:linear-gradient(135deg,#17123a,#0e092b);display:flex;align-items:center;justify-content:center;color:#8c97fb;font-size:44px;font-weight:700;animation:pulse 1.6s ease-in-out infinite}
    @keyframes pulse{0%,100%{opacity:.7}50%{opacity:1}}
    @media (prefers-reduced-motion: reduce){ .tile{animation:none} }
  </style></head><body>${mark ? `<div class="mark">${mark}</div>` : `<div class="tile">a·c</div>`}<div class="word">ANTI<i>CODEX</i></div><div class="sub">EVERY MODEL · ONE WORKSPACE · YOUR KEYS</div></body></html>`;
  const splash = new BrowserWindow({
    width: 340, height: 400, useContentSize: true, frame: false, resizable: false, minimizable: false, maximizable: false,
    fullscreenable: false, skipTaskbar: true, center: true, backgroundColor: bg, show: true,
    webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false }
  });
  splash.setAlwaysOnTop(true, 'screen-saver');
  splash.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(html)}`);
  return splash;
}

function splashMarkSvg() {
  for (const p of [path.join(WEB_DIST, 'brand', 'anticodex-mark-animated.svg'), path.join(__dirname, '..', 'web', 'public', 'brand', 'anticodex-mark-animated.svg')]) {
    try { if (fs.existsSync(p)) return fs.readFileSync(p, 'utf8').replace('<svg ', '<svg width="120" height="120" '); } catch {}
  }
  return null;
}

async function openFolder() {
  const target = win || BrowserWindow.getAllWindows()[0];
  const r = await dialog.showOpenDialog(target, { title: 'Open a workspace folder', properties: ['openDirectory', 'createDirectory'] });
  if (r.canceled || !r.filePaths?.[0]) return;
  const url = `${apiBase}/codex?root=${encodeURIComponent(r.filePaths[0])}`;
  if (target) target.loadURL(url); else createWindow(url);
}

function buildMenu() {
  Menu.setApplicationMenu(Menu.buildFromTemplate([
    { label: 'File', submenu: [
      { label: 'Open Folder…', accelerator: 'CmdOrCtrl+O', click: openFolder },
      { label: 'New Workspace Window', accelerator: 'CmdOrCtrl+Shift+N', click: () => createWindow(`${apiBase}/codex`) },
      { label: 'New Chat Window', click: () => { const w = new BrowserWindow({ width: 1200, height: 860, backgroundColor: BG, title: 'ANTICODEX', icon: ICON, webPreferences: { preload: path.join(__dirname, 'preload.cjs'), contextIsolation: true, nodeIntegration: false, sandbox: true } }); wireWindow(w); w.loadURL(`${apiBase}/`); } },
      { type: 'separator' }, { role: 'quit' }
    ] },
    { label: 'View', submenu: [
      { label: 'Reload Workspace', accelerator: 'CmdOrCtrl+R', click: () => win?.webContents.reload() },
      { role: 'toggleDevTools' }, { type: 'separator' },
      { role: 'resetZoom' }, { role: 'zoomIn' }, { role: 'zoomOut' }, { type: 'separator' }, { role: 'togglefullscreen' }
    ] },
    { label: 'Help', submenu: [
      { label: 'ANTICODEX on GitHub', click: () => shell.openExternal('https://github.com/ThaddeusHackz/ANTICODEX') },
      { label: 'Releases and Downloads', click: () => shell.openExternal('https://github.com/ThaddeusHackz/ANTICODEX/releases') }
    ] }
  ]));
}

async function runSmokeTest() {
  const say = (s) => process.stdout.write(`${s}\n`);
  const version = (() => { try { return JSON.parse(fs.readFileSync(path.join(__dirname, 'package.json'), 'utf8')).version || '0.0.0'; } catch { return '0.0.0'; } })();
  try {
    await startLocalServer();
    const res = await fetch(`${apiBase}/api/health`);
    const body = await res.json().catch(() => ({}));
    if (!res.ok || body.ok !== true || !body.version) { say(`SMOKE FAIL health status=${res.status}`); return app.exit(1); }
    if (body.version !== version) { say(`SMOKE FAIL version mismatch: bridge=${body.version} app=${version}`); return app.exit(1); }
    say(`SMOKE OK version=${body.version} api=${apiBase}`);
    return app.exit(0);
  } catch (e) { say(`SMOKE FAIL ${String((e && e.stack) || e)}`); return app.exit(1); }
}

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  if (process.argv.includes('--smoke-test')) runSmokeTest();
  app.on('second-instance', () => { if (win) { if (win.isMinimized()) win.restore(); win.focus(); } else createWindow(); });
  app.whenReady().then(async () => {
    await startLocalServer();
    buildMenu();
    createWindow();
    app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) createWindow(); });
  });
  app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });
}

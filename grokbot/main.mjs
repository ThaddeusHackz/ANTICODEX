// ANTICODEX GROK BOT: a standalone Electron messenger where every chat is a real
// AI bot on your own key. It serves a dedicated UI (grokbot/ui) and the SAME
// api/bridge.js as the website, desktop and IDE — the `grokbot` action is the
// whole backend, and sessions persist to the same store the CLI's `anticodex
// grok` uses. No accounts, no sign-in: this is a local, BYOK companion.
//
// Design language borrowed (with attribution) from the open-source openmausbot
// project's DESIGN.md: three places only (sidebar / chat / bot panel), calm by
// default, every state designed. The mascot here is ORIGINAL ANTICODEX artwork,
// not SupaMaus (a trademark of Supamaus Software Pvt Ltd) — see ui/mascot.js.

import { app, BrowserWindow, Menu, shell } from 'electron';
import path from 'node:path';
import fs from 'node:fs';
import http from 'node:http';
import { fileURLToPath, pathToFileURL } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const RES_ROOT = process.resourcesPath || path.join(__dirname, '..');
const UI_ROOT = [
  path.join(__dirname, 'ui'),
  path.join(RES_ROOT, 'ui')
].find((p) => fs.existsSync(path.join(p, 'index.html'))) || path.join(RES_ROOT, 'ui');
const BRIDGE = [
  path.join(__dirname, '..', 'api', 'bridge.js'),
  path.join(RES_ROOT, 'api', 'bridge.js')
].find((p) => fs.existsSync(p));
const ICON = [
  path.join(__dirname, '..', 'desktop', 'icons', 'icon.png'),
  path.join(RES_ROOT, 'icons', 'icon.png')
].find((p) => fs.existsSync(p));

const BG = '#0b0d13';

const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.svg': 'image/svg+xml',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.ico': 'image/x-icon', '.woff2': 'font/woff2',
  '.map': 'application/json', '.ttf': 'font/ttf', '.webmanifest': 'application/manifest+json'
};

let apiBase = null;
let win = null;

const stateFile = () => path.join(app.getPath('userData'), 'window-state.json');
function loadState() { try { return JSON.parse(fs.readFileSync(stateFile(), 'utf8')) || {}; } catch { return {}; } }
function saveState(w) {
  if (!w || w.isDestroyed() || w.isMinimized()) return;
  try {
    const bounds = w.isMaximized() ? loadState().bounds || w.getNormalBounds() : w.getBounds();
    fs.mkdirSync(path.dirname(stateFile()), { recursive: true });
    fs.writeFileSync(stateFile(), JSON.stringify({ bounds, maximized: w.isMaximized() }));
  } catch { /* read-only userData is not a reason to crash */ }
}

async function startLocalServer() {
  let bridge = null;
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
    if (url.pathname.startsWith('/api/')) {
      if (bridge) return bridge(req, res);
      res.writeHead(500, { 'Content-Type': 'application/json' });
      return res.end(JSON.stringify({ ok: false, error: 'bridge unavailable' }));
    }
    let pathname;
    try { pathname = decodeURIComponent(url.pathname); } catch { res.writeHead(400); return res.end('Bad request'); }
    if (pathname.includes('\0')) { res.writeHead(400); return res.end('Bad request'); }
    let file = path.join(UI_ROOT, pathname === '/' ? 'index.html' : pathname);
    if (!contains(UI_ROOT, file)) { res.writeHead(403); return res.end('Forbidden'); }
    if (!fs.existsSync(file) || fs.statSync(file).isDirectory()) file = path.join(UI_ROOT, 'index.html');
    if (!contains(UI_ROOT, file) || !fs.existsSync(file)) {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      return res.end(`<!doctype html><html><body style="font-family:system-ui;background:${BG};color:#ececec;display:flex;align-items:center;justify-content:center;height:100vh"><div style="text-align:center"><h1>ANTICODEX GROK BOT</h1><p>UI bundle missing. Reinstall the app.</p></div></body></html>`);
    }
    res.writeHead(200, { 'Content-Type': MIME[path.extname(file).toLowerCase()] || 'application/octet-stream' });
    fs.createReadStream(file).pipe(res);
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  apiBase = `http://127.0.0.1:${server.address().port}`;
}

function wireWindow(w) {
  let t = null;
  const queueSave = () => { clearTimeout(t); t = setTimeout(() => saveState(w), 400); };
  w.on('resize', queueSave); w.on('move', queueSave);
  w.on('maximize', queueSave); w.on('unmaximize', queueSave);
  w.on('close', () => saveState(w));
  w.webContents.on('render-process-gone', (_e, details) => {
    if (details.reason !== 'clean-exit' && !w.isDestroyed()) w.webContents.reload();
  });
  w.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('https://') || url.startsWith('http://')) shell.openExternal(url);
    return { action: 'deny' };
  });
}

function createWindow() {
  const saved = loadState();
  const b = saved.bounds || {};
  win = new BrowserWindow({
    width: b.width || 1240, height: b.height || 840, x: b.x, y: b.y,
    minWidth: 880, minHeight: 560,
    backgroundColor: BG, title: 'ANTICODEX GROK BOT', icon: ICON,
    autoHideMenuBar: false,
    webPreferences: { preload: path.join(__dirname, 'preload.cjs'), contextIsolation: true, nodeIntegration: false, sandbox: true }
  });
  if (saved.maximized) win.maximize();
  wireWindow(win);
  win.loadURL(`${apiBase}/`);
  win.on('closed', () => { win = null; });
}

function buildMenu() {
  const template = [
    { label: 'File', submenu: [
      { label: 'New Bot', accelerator: 'CmdOrCtrl+N', click: () => win?.webContents.send('grokbot:new') },
      { type: 'separator' }, { role: 'quit' }
    ] },
    { label: 'View', submenu: [
      { label: 'Reload', accelerator: 'CmdOrCtrl+R', click: () => win?.webContents.reload() },
      { role: 'toggleDevTools' }, { type: 'separator' },
      { role: 'resetZoom' }, { role: 'zoomIn' }, { role: 'zoomOut' }, { type: 'separator' },
      { role: 'togglefullscreen' }
    ] },
    { label: 'Help', submenu: [
      { label: 'ANTICODEX on GitHub', click: () => shell.openExternal('https://github.com/ThaddeusHackz/ANTICODEX') },
      { label: 'Releases and Downloads', click: () => shell.openExternal('https://github.com/ThaddeusHackz/ANTICODEX/releases') }
    ] }
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', () => { if (win) { if (win.isMinimized()) win.restore(); win.focus(); } else createWindow(); });
  app.whenReady().then(async () => {
    await startLocalServer();
    buildMenu();
    createWindow();
    app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) createWindow(); });
  });
  app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });
}

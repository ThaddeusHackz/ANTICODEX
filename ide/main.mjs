// ANTICODEX IDE: a dedicated Electron shell for the Codex workspace.
// It serves the same web bundle and the same api/bridge.js as the website and
// the desktop app, and opens straight into /codex: Monaco editor, file tree,
// agent with approvals, terminal runner. Keys resolve from the environment or
// your account, exactly like the web app; nothing is hardcoded here.
//
// Deliberately slim next to desktop/main.mjs: no computer-use, no updater, no
// pairing. This is the code workspace as its own app.

import { app, BrowserWindow, Menu, shell } from 'electron';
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

const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.svg': 'image/svg+xml',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.ico': 'image/x-icon', '.woff2': 'font/woff2',
  '.map': 'application/json', '.ttf': 'font/ttf', '.webmanifest': 'application/manifest+json'
};

let apiBase = null;
let win = null;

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
      return res.end('<!doctype html><html><body style="font-family:system-ui;background:#212121;color:#ececec;display:flex;align-items:center;justify-content:center;height:100vh"><div style="text-align:center"><h1>ANTICODEX IDE</h1><p>Web bundle missing. Reinstall the app.</p></div></body></html>');
    }
    res.writeHead(200, { 'Content-Type': MIME[path.extname(file).toLowerCase()] || 'application/octet-stream' });
    fs.createReadStream(file).pipe(res);
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  apiBase = `http://127.0.0.1:${server.address().port}`;
}

function createWindow() {
  win = new BrowserWindow({
    width: 1440, height: 920, minWidth: 960, minHeight: 640,
    backgroundColor: '#212121',
    title: 'ANTICODEX IDE',
    autoHideMenuBar: false,
    webPreferences: { preload: path.join(__dirname, 'preload.cjs'), contextIsolation: true, nodeIntegration: false, sandbox: true }
  });
  win.loadURL(`${apiBase}/codex`);
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('https://') || url.startsWith('http://')) shell.openExternal(url);
    return { action: 'deny' };
  });
  win.on('closed', () => { win = null; });
}

function buildMenu() {
  const template = [
    {
      label: 'File',
      submenu: [
        { label: 'New Chat Window', click: () => { const w = new BrowserWindow({ width: 1200, height: 860, backgroundColor: '#212121', title: 'ANTICODEX', webPreferences: { preload: path.join(__dirname, 'preload.cjs'), contextIsolation: true, nodeIntegration: false, sandbox: true } }); w.loadURL(`${apiBase}/`); } },
        { type: 'separator' },
        { role: 'quit' }
      ]
    },
    {
      label: 'View',
      submenu: [
        { label: 'Reload Workspace', accelerator: 'CmdOrCtrl+R', click: () => win?.webContents.reload() },
        { role: 'toggleDevTools' },
        { type: 'separator' },
        { role: 'resetZoom' }, { role: 'zoomIn' }, { role: 'zoomOut' },
        { type: 'separator' },
        { role: 'togglefullscreen' }
      ]
    },
    {
      label: 'Help',
      submenu: [
        { label: 'ANTICODEX on GitHub', click: () => shell.openExternal('https://github.com/ThaddeusHackz/ANTICODEX') },
        { label: 'Releases and Downloads', click: () => shell.openExternal('https://github.com/ThaddeusHackz/ANTICODEX/releases') }
      ]
    }
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

app.whenReady().then(async () => {
  await startLocalServer();
  buildMenu();
  createWindow();
  app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) createWindow(); });
});
app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });
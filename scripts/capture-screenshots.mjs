#!/usr/bin/env node
// Captures real 2x Retina screenshots of every ANTICODEX UI surface by booting
// the real local server (server.mjs) and the real GROK BOT static UI on loopback.
// Zero mocked UI screenshots: every PNG is rendered from the shipped bundle.
//
// Usage:
//   npm run build
//   node scripts/capture-screenshots.mjs

import { spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(ROOT, 'web', 'public', 'landing');
fs.mkdirSync(OUT, { recursive: true });

function freePort() {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.once('error', reject);
    srv.listen(0, '127.0.0.1', () => { const p = srv.address().port; srv.close(() => resolve(p)); });
  });
}

async function waitHealth(base) {
  for (let i = 0; i < 60; i++) {
    try {
      const r = await fetch(`${base}/api/bridge`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'health' })
      });
      if (r.ok) return true;
    } catch { /* retry */ }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(`bridge at ${base} did not start`);
}


const { chromium } = await import('playwright');
const tmpData = fs.mkdtempSync(path.join(os.tmpdir(), 'acx-shots-'));
const port = await freePort();
const base = `http://127.0.0.1:${port}`;
const server = spawn(process.execPath, ['server.mjs'], {
  cwd: ROOT,
  env: { ...process.env, PORT: String(port), HOST: '127.0.0.1', NODE_ENV: 'production', ANTICODEX_DATA: tmpData },
  stdio: 'ignore'
});

let browser = null;
try {
  await waitHealth(base);

  // Seed a clean local account so authenticated workspaces render realistic UI
  const reg = await (await fetch(`${base}/api/bridge`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action: 'register', email: 'builder@anticodex.local', password: 'anticodex-shot-pass', name: 'Builder' })
  })).json();

  browser = await chromium.launch({ headless: true });
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 });
  const page = await ctx.newPage();

  // 1. Public Website Landing Page
  await page.goto(`${base}/welcome`, { waitUntil: 'networkidle' });
  await page.waitForTimeout(800);
  await page.screenshot({ path: path.join(OUT, 'app-landing.png') });
  console.log('✓ captured web/public/landing/app-landing.png');

  // Inject local workspace auth + local flag for app surfaces
  await page.addInitScript(({ token, user }) => {
    window.anticodexLocal = true;
    if (token) localStorage.setItem('acx_token', token);
    if (user) localStorage.setItem('acx_user', JSON.stringify(user));
  }, { token: reg.token, user: reg.user });

  // 2. Chat Workspace
  await page.goto(`${base}/`, { waitUntil: 'networkidle' });
  await page.waitForTimeout(900);
  await page.screenshot({ path: path.join(OUT, 'app-chat.png') });
  console.log('✓ captured web/public/landing/app-chat.png');

  // 3. V3Code IDE / Codex Workspace
  await page.goto(`${base}/codex`, { waitUntil: 'networkidle' });
  await page.waitForTimeout(1400);
  await page.screenshot({ path: path.join(OUT, 'app-codex.png') });
  console.log('✓ captured web/public/landing/app-codex.png');

  // 4. Agent Studio
  await page.goto(`${base}/studio`, { waitUntil: 'networkidle' });
  await page.waitForTimeout(900);
  await page.screenshot({ path: path.join(OUT, 'app-agent.png') });
  console.log('✓ captured web/public/landing/app-agent.png');

} finally {
  if (browser) await browser.close();
  server.kill();
  fs.rmSync(tmpData, { recursive: true, force: true });
}

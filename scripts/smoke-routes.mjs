#!/usr/bin/env node
// Route smoke test - proves the key routes actually answer HTTP 200.
//
//   node scripts/smoke-routes.mjs                 boots server.mjs on a free
//                                                 loopback port and probes it
//   node scripts/smoke-routes.mjs --base URL      probes a deployed origin
//                                                 (e.g. https://anticodex.vercel.app)
//
// A SPA route must return the app shell (200 + HTML), /api/health must return
// the bridge's real health JSON, and the manifest must be served. Anything else
// exits non-zero with the failing route named - the check that would have caught
// the live site serving DEPLOYMENT_NOT_FOUND on every path.

import { spawn } from 'node:child_process';
import net from 'node:net';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SPA_ROUTES = ['/', '/welcome', '/install', '/codex', '/studio', '/agent', '/library', '/mcp', '/skills', '/settings', '/login'];

function arg(name) {
  const i = process.argv.indexOf(name);
  return i > -1 ? process.argv[i + 1] : null;
}

function freePort() {
  return new Promise((resolve, reject) => {
    const probe = net.createServer();
    probe.once('error', reject);
    probe.listen(0, '127.0.0.1', () => { const p = probe.address().port; probe.close(() => resolve(p)); });
  });
}

async function probe(base, route) {
  const res = await fetch(`${base}${route}`, { redirect: 'manual' });
  const type = res.headers.get('content-type') || '';
  const body = await res.text().catch(() => '');
  if (route.startsWith('/api/')) {
    let okJson = false;
    try { okJson = JSON.parse(body).ok === true; } catch { /* not json */ }
    return { route, status: res.status, pass: res.status === 200 && okJson, detail: okJson ? '' : body.slice(0, 120) };
  }
  const isShell = /text\/html/.test(type) && /<div id="root">|<script/.test(body);
  const isManifest = route.endsWith('.webmanifest') ? /json|manifest/.test(type) && body.includes('"name"') : isShell;
  return { route, status: res.status, pass: res.status === 200 && isManifest, detail: isManifest ? '' : `${type} ${body.slice(0, 80)}` };
}

async function main() {
  let base = arg('--base');
  let proc = null;
  let data = null;
  if (!base) {
    if (!fs.existsSync(path.join(ROOT, 'web', 'dist', 'index.html'))) {
      console.error('✗ web/dist missing - run `npm run build` first.');
      process.exit(1);
    }
    const port = await freePort();
    data = fs.mkdtempSync(path.join(os.tmpdir(), 'acx-smoke-'));
    proc = spawn(process.execPath, ['server.mjs'], {
      cwd: ROOT, stdio: 'ignore',
      env: { ...process.env, PORT: String(port), HOST: '127.0.0.1', ANTICODEX_DATA: data }
    });
    base = `http://127.0.0.1:${port}`;
    let up = false;
    for (let i = 0; i < 60 && !up; i++) {
      try { await fetch(`${base}/api/health`); up = true; } catch { await new Promise((r) => setTimeout(r, 200)); }
    }
    if (!up) { console.error('✗ local server did not start'); proc.kill('SIGTERM'); process.exit(1); }
  }

  const routes = [...SPA_ROUTES, '/manifest.webmanifest', '/api/health'];
  let failed = 0;
  for (const route of routes) {
    try {
      const r = await probe(base, route);
      if (r.pass) console.log(`  ✓ ${route} → 200`);
      else { failed++; console.log(`  ✗ ${route} → ${r.status} ${r.detail}`); }
    } catch (e) {
      failed++;
      console.log(`  ✗ ${route} → ${e.message || e}`);
    }
  }
  // The bridge action path must agree with the probe path.
  try {
    const res = await fetch(`${base}/api/bridge`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'health' }) });
    const j = await res.json().catch(() => ({}));
    if (res.status === 200 && j.ok) console.log('  ✓ POST /api/bridge {action:health} → 200');
    else { failed++; console.log(`  ✗ POST /api/bridge {action:health} → ${res.status}`); }
  } catch (e) { failed++; console.log(`  ✗ POST /api/bridge → ${e.message || e}`); }

  if (proc) proc.kill('SIGTERM');
  if (data) fs.rmSync(data, { recursive: true, force: true });
  console.log(failed ? `\n${failed} route(s) failed on ${base}` : `\nall ${routes.length + 1} routes healthy on ${base}`);
  process.exit(failed ? 1 : 0);
}

main();

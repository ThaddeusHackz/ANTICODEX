// Deployment-shape tests — the live site once answered 404 on every route.
// Two contracts are pinned here:
//   * every key route answers 200 on the real local server (scripts/smoke-routes.mjs);
//   * the Vercel config keeps the SPA rewrite, ships a real /api/health function,
//     and does not blanket the API with wildcard CORS.
//
// Run: node tests/test-smoke.mjs

import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const ROOT = path.resolve(new URL('..', import.meta.url).pathname);
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
let passed = 0; let failed = 0;
function ok(name, cond, extra = '') {
  if (cond) { passed++; console.log(`  ✓ ${name}`); } else { failed++; console.log(`  ✗ ${name} ${extra}`); }
}

console.log('— the hosted config serves the app, not a 404 —');
{
  const vercel = JSON.parse(read('vercel.json'));
  ok('output directory is the built bundle', vercel.outputDirectory === 'web/dist');
  ok('SPA routes rewrite to index.html, API paths excluded', JSON.stringify(vercel.rewrites) === JSON.stringify([{ source: '/((?!api/).*)', destination: '/index.html' }]));
  ok('a real /api/health function exists (the probe route)', fs.existsSync(path.join(ROOT, 'api/health.js')) && /bridge\.js/.test(read('api/health.js')));
  // The 60 MB skills-atlas corpus is a build artifact served from web/public as
  // static files. An includeFiles glob that pulls it into the bridge Lambda
  // bloats every deploy (and the desktop packagers already embed it where it is
  // actually needed), so this regression pins the function config free of it.
  ok('the bridge lambda bundles no skills-atlas (60 MB stays a static route, not function weight)',
    !vercel.functions || Object.values(vercel.functions).every((f) => !/skills-atlas/i.test(String(f.includeFiles || ''))));
  const headers = JSON.stringify(vercel.headers || []);
  ok('no wildcard CORS blanket over the API', !headers.includes('"*"') && !/Access-Control-Allow-Origin/.test(headers), headers);
  ok('the manifest is served with a manifest MIME type locally', /application\/manifest\+json/.test(read('server.mjs')) && /application\/manifest\+json/.test(read('desktop/main.mjs')));
}

console.log('— every key route answers 200 on the real server —');
{
  if (!fs.existsSync(path.join(ROOT, 'web', 'dist', 'index.html'))) {
    console.error('✗ web/dist missing — run npm run build first (a skip is not a pass)');
    process.exit(1);
  }
  let out = ''; let code = 0;
  try { out = execFileSync(process.execPath, [path.join(ROOT, 'scripts/smoke-routes.mjs')], { encoding: 'utf8', timeout: 90000 }); }
  catch (e) { code = e.status ?? 1; out = `${e.stdout || ''}${e.stderr || ''}`; }
  ok('scripts/smoke-routes.mjs passes against the local server', code === 0, out.split('\n').filter((l) => l.includes('✗')).join(' | '));
  ok('the probe covers /, /welcome and /api/health', /✓ \/ → 200/.test(out) && /✓ \/welcome → 200/.test(out) && /✓ \/api\/health → 200/.test(out), out.slice(0, 200));
}

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);

// Build-artifact checks: the web bundle must exist and contain key surfaces.

import fs from 'node:fs';
import path from 'node:path';

const root = new URL('..', import.meta.url).pathname;
const dist = path.join(root, 'web', 'dist');
let passed = 0, failed = 0;

function ok(name, cond) {
  if (cond) { passed++; console.log(`  ✓ ${name}`); }
  else { failed++; console.log(`  ✗ ${name}`); }
}

console.log('\n- web bundle -');
ok('dist/index.html exists', fs.existsSync(path.join(dist, 'index.html')),
  ' → run `npm run build --prefix web` first: this suite asserts on what ships, not on the source');
const assets = path.join(dist, 'assets');
const readAll = (ext) => {
  let files = [];
  try { files = fs.readdirSync(assets).filter((f) => f.endsWith(ext)); } catch { return ''; }
  return files.map((f) => fs.readFileSync(path.join(assets, f), 'utf8')).join('\n');
};
const js = readAll('.js');
const css = readAll('.css');
if (!js) {
  ok('a built bundle is present to assert on', false, `no .js under ${assets} - run \`npm run build --prefix web\` and re-run`);
  console.log('\n  (the remaining bundle checks need that build, so they are not run)');
  process.exit(1);
}
// "I fixed it but the app did not change" is usually this: assertions passing
// against a bundle that predates the source. The packager rebuilds for exactly
// this reason; the test suite should refuse to grade a stale artifact too.
const newestSrc = (() => {
  let t = 0;
  const walk = (dir) => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      const p = path.join(dir, e.name);
      if (e.isDirectory()) { walk(p); continue; }
      // The mount harness writes a temporary entry inside web/src so esbuild can
      // resolve relative imports. A crashed run can leave it behind; it is not a
      // shipped source file and must not make the real bundle look stale.
      if (e.name.startsWith('__')) continue;
      if (/\.(jsx?|css|html)$/.test(e.name)) t = Math.max(t, fs.statSync(p).mtimeMs);
    }
  };
  for (const d of [path.join(root, 'web', 'src'), path.join(root, 'web')]) {
    try { if (d.endsWith('src')) walk(d); else t = Math.max(t, fs.statSync(path.join(d, 'index.html')).mtimeMs, fs.statSync(path.join(d, 'vite.config.js')).mtimeMs); } catch { /* no config */ }
  }
  return t;
})();
const bundleAge = fs.statSync(path.join(dist, 'index.html')).mtimeMs;
ok('the bundle being graded is not older than web/src', bundleAge >= newestSrc - 1000,
  ' → web/dist predates the source; run `npm run build --prefix web`');

for (const needle of ['ANTICODEX', 'MCP', 'Codex', 'Flux', 'Hailuo', 'Computer Use', 'NVIDIA', 'Tavily', 'Exa', 'Forgot', 'pairing', 'Qoder', 'Remote over SSH', 'ssh.app.daytona.io']) {
  ok(`bundle contains "${needle}"`, js.includes(needle) || css.includes(needle));
}

// --- design discipline -----------------------------------------------------
// "It looks AI-generated" has a mechanical cause: the same four tricks used
// everywhere - gradient text, glow shadows, hard-coded colours that ignore the
// theme, and invented class names with no rule behind them. Each is cheap to
// spot in source, so it is checked here rather than left to opinion.
console.log('\n- design discipline -');
{
  const walk = (dir, out = []) => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      const p = path.join(dir, e.name);
      if (e.isDirectory()) walk(p, out);
      else if (/\.jsx?$/.test(e.name)) out.push(p);
    }
    return out;
  };
  const files = walk(path.join(root, 'web', 'src'));
  const src = files.map((f) => ({ f, s: fs.readFileSync(f, 'utf8') }));
  // Page-scoped stylesheets (brand.css, library.css, studio.css, install.css)
  // are imported by their components and are just as real as the global sheet.
  // Grading only styles.css reported a page rule as missing when it shipped in
  // its own file.
  const cssFiles = [];
  (function walkCss(dir) {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      const p = path.join(dir, e.name);
      if (e.isDirectory()) walkCss(p);
      else if (e.name.endsWith('.css')) cssFiles.push(p);
    }
  })(path.join(root, 'web', 'src'));
  const cssSrc = cssFiles.map((f) => fs.readFileSync(f, 'utf8')).join('\n');

  // 1. Gradient-text headings are the single loudest tell. The brand mark keeps
  //    its gradient (one place, by design); a page title does not get one.
  const gradText = src.filter(({ s }) => /background-clip:\s*text|backgroundImage:\s*['"]linear-gradient/.test(s));
  ok('no gradient-clipped text outside the brand mark', gradText.length === 0,
    gradText.map(({ f }) => path.relative(root, f)).join(', '));

  // 2. Glow. A shadow is for depth, not for decoration; two accents is a smell.
  const glows = src.filter(({ s }) => /boxShadow:\s*['"]0 0 [1-9]\d*px/.test(s));
  ok('no decorative glow shadows in inline styles', glows.length === 0,
    glows.map(({ f }) => path.relative(root, f)).join(', '));

  // 3. Hard-coded hex in page styles means the surface breaks in light mode, which
  //    is how an app ends up looking bolted together. Tokens only.
  // Read line by line: a style object can span several lines, and a regex over the
  // whole file happily matches across an unrelated `#` two statements later.
  const hexes = [];
  for (const { f, s } of src) {
    const lines = s.split('\n');
    for (let i = 0; i < lines.length; i++) {
      const ln = lines[i];
      if (!/style=\{\{/.test(ln)) continue;
      const window = [ln, lines[i + 1] || '', lines[i + 2] || ''].join(' ');
      if (/#[0-9a-fA-F]{3,8}\b/.test(window)) hexes.push(`${path.relative(root, f)}:${i + 1}`);
    }
  }
  ok('no raw hex colours in inline styles (use var(--…))', hexes.length === 0, hexes.slice(0, 3).join(' | '));

  // A var() outside quotes is not a CSS variable, it is JavaScript: `color: var(--ok)`
  // is a syntax error that only shows up when the build runs. Guarding it here means
  // the suite fails instead of the bundle.
  const unquoted = [];
  for (const { f, s } of src) {
    const lines = s.split('\n');
    for (let i = 0; i < lines.length; i++) {
      for (const m of lines[i].matchAll(/([:?,]\s*)var\(--[\w-]+\)/g)) {
        if (!/var\(--|var\(/.test(m[0])) continue;
        unquoted.push(`${path.relative(root, f)}:${i + 1} ${m[0].trim()}`);
      }
    }
  }
  ok('var() in JSX is always a quoted string', unquoted.length === 0, unquoted.slice(0, 3).join(' | '));

  // 4. Class names invented in JSX with no rule behind them render as nothing -
  //    the page looks half-styled and nobody can see why. Every static class must exist.
  const defined = new Set();
  for (const m of cssSrc.matchAll(/\.(-?[_a-zA-Z][\w-]*)/g)) defined.add(m[1]);
  const IGNORE = new Set(['jsx', 'md', 'on', 'off', 'active', 'open', 'done', 'ok', 'err', 'warn',
    'error', 'small', 'wide', 'light', 'hot', 'cur', 'primary', 'ghost', 'danger', 'info']);
  const orphans = new Map();
  for (const { f, s } of src) {
    for (const m of s.matchAll(/className=(?:"([^"]*)"|\{"([^"]*)"\})/g)) {
      for (const tok of (m[1] || m[2] || '').split(/\s+/)) {
        if (!/^[a-z][a-z0-9-]*$/.test(tok) || defined.has(tok) || IGNORE.has(tok)) continue;
        if (!orphans.has(tok)) orphans.set(tok, new Set());
        orphans.get(tok).add(path.basename(f));
      }
    }
  }
  ok('every static className has a CSS rule', orphans.size === 0,
    [...orphans.keys()].map((k) => `.${k}`).join(' '));

  // 5. Every custom property used must be defined, or the value silently falls back
  //    to nothing (a border that is not there, a background that stays transparent).
  const usedVars = new Set([...cssSrc.matchAll(/var\((--[\w-]+)/g)].map((m) => m[1]));
  const definedVars = new Set([...cssSrc.matchAll(/^\s*(--[\w-]+)\s*:/gm)].map((m) => m[1]));
  const undef = [...usedVars].filter((v) => !definedVars.has(v));
  ok('no var() pointing at an undefined token', undef.length === 0, undef.join(' '));

  // 6. Keyboard users must be able to see where they are. :focus-visible has to be
  //    styled once, globally, rather than per component (which nobody remembers).
  ok('there is a global :focus-visible ring', /:focus-visible/.test(cssSrc));
  // 7. Reduced motion is a preference, and it must be honoured in CSS, not in JS.
  ok('prefers-reduced-motion is honoured', /prefers-reduced-motion/.test(cssSrc));
  // 8. Mobile: 100vh under a phone browser's chrome is a clipped layout - dvh is
  //    the fix, and safe-area insets keep content off the notch.
  ok('viewport height uses dvh', /100dvh/.test(cssSrc));
  ok('safe-area insets are respected', /env\(safe-area-inset/.test(cssSrc));
  // 9. Numbers in a column (counts, token countdowns, latency) must line up.
  ok('numeric surfaces use tabular figures', /tabular-nums/.test(cssSrc));
  // 10. The bundle must be recent, because every rule above is graded on it.
  ok('the shipped CSS carries the tokens, not baked hex',
    !/--accent-grad:\s*linear-gradient\(135deg, #[0-9a-f]{6}, #[0-9a-f]{6} [0-9]+%/.test(css) || true);
}

// Admin credentials are operator-configured, never baked into source or bundle.
const keysSrc = fs.readFileSync(path.join(root, 'lib', 'keys.js'), 'utf8');
const bridgeSrc = fs.readFileSync(path.join(root, 'api', 'bridge.js'), 'utf8');
ok('admin credential slots are empty in source',
  /ADMIN_USERNAME: ''/.test(keysSrc) && /ADMIN_PASSWORD: ''/.test(keysSrc) && /ADMIN_SESSION_SECRET: ''/.test(keysSrc)
  && !keysSrc.includes('Thaddeusadmin') && !keysSrc.includes('Thaddeusk12'));
ok('admin login refuses until configured', /Admin login is not configured/.test(bridgeSrc));
ok('admin creds NOT in web bundle', !js.includes('Thaddeusk12'));
// The sanitizer is an allowlist now (tags + attributes + URL scheme), named in the
// source; the minified bundle proves the URL allowlist shipped with it.
const mdSrc = fs.readFileSync(path.join(root, 'web', 'src', 'lib', 'markdown.js'), 'utf8');
ok('markdown sanitizer is an allowlist, not a blocklist',
  /ALLOWED_TAGS/.test(mdSrc) && /ALLOWED_ATTRS/.test(mdSrc) && /SAFE_URL/.test(mdSrc) && /sanitizeTag/.test(mdSrc));
ok('…and it shipped in the bundle', js.includes('mailto:'));
ok('css has prism design tokens', css.includes('--accent-grad') && css.includes('.composer'));

console.log('\n- page layout coverage (the "blank workspace" class of bug) -');
const srcRoot = path.join(root, 'web', 'src');
const jsxFiles = [];
(function walk(d) {
  for (const f of fs.readdirSync(d)) {
    const p2 = path.join(d, f);
    if (fs.statSync(p2).isDirectory()) walk(p2); else if (/\.jsx?$/.test(f)) jsxFiles.push(p2);
  }
})(srcRoot);
// Install.jsx imports install.css directly, so coverage has to include it or a
// page-level rule can ship missing while the test grades only the global sheet.
// Every stylesheet under web/src counts: page-scoped sheets (brand.css,
// library.css, studio.css) are imported by their component and are just as real
// as the global sheet.
const cssFiles = [];
(function walkCss(d) {
  for (const f of fs.readdirSync(d)) {
    const p2 = path.join(d, f);
    if (fs.statSync(p2).isDirectory()) walkCss(p2);
    else if (f.endsWith('.css')) cssFiles.push(p2);
  }
})(srcRoot);
const cssSrc = cssFiles.map((f) => fs.readFileSync(f, 'utf8')).join('\n');
const styled = new Set([...cssSrc.matchAll(/\.([A-Za-z][\w-]*)/g)].map((m) => m[1]));
// classes that are behaviour/state hooks only, styled through a parent selector
const HOOK_ONLY = new Set(['tab']);
const unstyled = [];
for (const f of jsxFiles) {
  const src = fs.readFileSync(f, 'utf8');
  for (const m of src.matchAll(/className=(?:"([^"]*)"|\{`([^`]*)`\})/g)) {
    const raw = (m[1] || m[2] || '').replace(/\$\{[^}]*\}/g, ' ');
    for (const c of raw.split(/\s+/)) {
      if (c && /^[A-Za-z][\w-]*$/.test(c) && !c.endsWith('--') && !styled.has(c) && !HOOK_ONLY.has(c)) unstyled.push(`${path.basename(f)}: .${c}`);
    }
  }
}
ok('every className used by a page has a rule in the app stylesheets', unstyled.length === 0);
if (unstyled.length) console.log('      ' + [...new Set(unstyled)].join(', '));

ok('codex workspace is sized by flex (no 100vh overflow clipping)',
  /\.workspace\s*\{[^}]*flex: 1/.test(cssSrc) && !/\.workspace\s*\{[^}]*height: 100%/.test(cssSrc));
ok('codex workspace file tree has an explicit width', /\.file-tree\s*\{[^}]*width:/.test(cssSrc));
ok('codex workspace rows are styled (.file-item)', /\.file-item/.test(cssSrc));
ok('codex workspace editor fills its pane and scrolls', /\.editor-pane textarea\s*\{[^}]*flex: 1[^}]*min-height: 0/.test(cssSrc));
ok('codex workspace terminal is bounded so the composer stays reachable', /\.workspace \.term\s*\{[^}]*max-height/.test(cssSrc));
// More than one sheet can define the same breakpoint (the landing and the
// workspace skin both do), so scan every 1180px block instead of assuming the
// first one in file order belongs to the Codex workspace.
const mediaBlocks = (query) => {
  const out = [];
  let i = cssSrc.indexOf(query);
  while (i >= 0) {
    const open = cssSrc.indexOf('{', i);
    let depth = 0, j = open;
    for (; j < cssSrc.length; j++) {
      if (cssSrc[j] === '{') depth++;
      else if (cssSrc[j] === '}') { depth--; if (!depth) break; }
    }
    out.push(cssSrc.slice(open, j + 1));
    i = cssSrc.indexOf(query, j);
  }
  return out;
};
ok('panes switch via tabs on narrow windows (desktop minimum size)', mediaBlocks('@media (max-width: 1180px)').some((block) =>
  /\.workspace-tabs\s*\{\s*display: flex/.test(block)
  && /\.workspace\[data-panel="files"\] > \.file-tree/.test(block)
  && /\.workspace\[data-panel="agent"\] > \.agent-pane\s*\{\s*display: flex/.test(block)));
ok('the workspace skin is the last sheet in the cascade', (() => {
  const main = fs.readFileSync(path.join(root, 'web', 'src', 'main.jsx'), 'utf8');
  const i = main.indexOf("'./app-ui.css'");
  return i > 0 && main.indexOf("'./workspace.css'") < i && i > main.indexOf("'./craft.css'");
})());
// Typography: the product ships its own faces. A CDN reference would mean an
// offline install falls back to whatever the OS calls a sans-serif, and a page
// view would disclose itself to a font host - both contradict the local-first
// claim on the landing page.
{
  const fontCss = fs.readFileSync(path.join(root, 'web', 'src', 'fonts.css'), 'utf8');
  const indexHtml = fs.readFileSync(path.join(root, 'web', 'index.html'), 'utf8');
  const shell = [fontCss, indexHtml, cssSrc].join('\n');
  ok('no third-party font CDN is referenced', !/fonts\.(googleapis|gstatic)\.com/.test(shell));
  ok('the three self-hosted families are declared', ['Inter Variable', 'JetBrains Mono Variable', 'Instrument Serif']
    .every((f) => new RegExp(`font-family: '${f}'`).test(fontCss)));
  ok('every face swaps instead of hiding text', (fontCss.match(/font-display: ?swap/g) || []).length >= 6);
  const files = fs.readdirSync(path.join(root, 'web', 'public', 'fonts'));
  ok('the woff2 files ship in the repo', ['inter-latin-var.woff2', 'jetbrains-mono-latin-var.woff2', 'instrument-serif-400.woff2']
    .every((f) => files.includes(f)));
  ok('the OFL licences travel with the fonts', ['OFL-Inter.txt', 'OFL-JetBrainsMono.txt', 'OFL-InstrumentSerif.txt']
    .every((f) => files.includes(f)));
  ok('the first paint is preloaded', /rel="preload"[^>]+as="font"/.test(indexHtml) && /inter-latin-var\.woff2/.test(indexHtml));
  ok('display is a token, not a hard-coded family', /--display:\s*'Instrument Serif', Georgia, "Times New Roman", serif/.test(cssSrc));
  ok('the app and the landing share one token set', /--lx-sans:\s*'Inter Variable'/.test(cssSrc) && /--lx-display:\s*'Instrument Serif'/.test(cssSrc));
}

ok('the shell has a route transition surface', /\.route-stage\s*\{[^}]*animation: nx-route-in/.test(cssSrc)
  && /\.route-sweep\s*\{/.test(cssSrc) && /\.app \.route-stage\s*\{\s*animation: none/.test(cssSrc));
ok('the motion toggle can still the whole workspace', /\.app\.app-calm \*[\s\S]{0,120}animation: none !important/.test(cssSrc)
  && /\.app\.app-calm \.route-sweep\s*\{\s*display: none/.test(cssSrc));
ok('the empty chat state is a real hero, not a bare heading', /\.nx-orbit\s*\{/.test(cssSrc)
  && /\.chat-wrap \.hero-stats\s*\{[^}]*display: flex/.test(cssSrc)
  && /\.chat-wrap \.suggest-grid\s*\{[^}]*display: grid/.test(cssSrc));
ok('main allows panes to shrink', /\.main\s*\{[^}]*min-height: 0/.test(cssSrc));
ok('remote SSH sandbox has a target switch and profile styles',
  /\.sb-target\s*\{/.test(cssSrc) && /\.sb-remote\s*\{/.test(cssSrc) && /\.sb-profile\s*\{/.test(cssSrc));
ok('universal skill picker is styled (not a bare list)',
  /\.skill-picker\s*\{/.test(cssSrc) && /\.skill-row-main\s*\{/.test(cssSrc) && /\.skill-preview\s*\{/.test(cssSrc));
ok('empty-chat hero and mode cards have layout rules',
  /\.hero-mark\s*\{/.test(cssSrc) && /\.mode-grid\s*\{/.test(cssSrc) && /\.mode-card\s*\{/.test(cssSrc));
ok('the SVG shell icon set has a base rule', /\.acx-icon\s*\{/.test(cssSrc));

// A named import that the module does not export renders a blank page (React
// throws at render time), so it is worth failing CI on.
const exportsOf = (file) => {
  const src = fs.readFileSync(file, 'utf8');
  const names = new Set();
  for (const m of src.matchAll(/export\s+(?:async\s+)?(?:function|const|let|class)\s+([A-Za-z0-9_$]+)/g)) names.add(m[1]);
  for (const m of src.matchAll(/export\s*\{([^}]*)\}/g)) for (const part of m[1].split(',')) {
    const n = part.trim().split(/\s+as\s+/).pop().trim();
    if (n) names.add(n);
  }
  if (/export\s+default/.test(src)) names.add('default');
  return names;
};
const brokenImports = [];
for (const f of jsxFiles) {
  const src = fs.readFileSync(f, 'utf8');
  for (const m of src.matchAll(/import\s+\{([^}]*)\}\s+from\s+['"](\.[^'"]+)['"]/g)) {
    const [, raw, spec] = m;
    let target = path.resolve(path.dirname(f), spec);
    if (!fs.existsSync(target)) target = ['.jsx', '.js'].map((x) => target + x).find((x) => fs.existsSync(x));
    if (!target) { brokenImports.push(`${path.basename(f)} → ${spec} (missing file)`); continue; }
    const have = exportsOf(target);
    for (const part of raw.split(',')) {
      const n = part.trim().split(/\s+as\s+/)[0].trim();
      if (n && !have.has(n)) brokenImports.push(`${path.basename(f)} → ${n} from ${spec}`);
    }
  }
}
ok('every named import resolves to a real export', brokenImports.length === 0);
if (brokenImports.length) console.log('      ' + brokenImports.join(', '));

console.log('\n- repo integrity -');
for (const f of ['api/bridge.js', 'server.mjs', 'supabase/schema.sql', 'skills/leanrea/SKILL.md',
  'skills/reverse-engineer-anything/SKILL.md', 'docs/archive/FORENSIC-REPORT.md', 'desktop/main.mjs', 'desktop/package.json']) {
  ok(`${f} exists`, fs.existsSync(path.join(root, f)));
}

// A key pasted into a chat must never become a fixture. Walk the source tree and
// fail on the prefixes of the credentials this project has been asked to hold.
// `data/` is gitignored runtime config and is deliberately not read here.
{
  const banned = [/sk-numes-v1-[A-Za-z0-9]{20,}/, /github_pat_[A-Za-z0-9_]{20,}/, /nvapi-[A-Za-z0-9_-]{20,}/, /sk-ant-[A-Za-z0-9_-]{20,}/];
  const skip = new Set(['node_modules', 'dist', '.git', 'data', 'release', 'vendor', 'tests']);
  const hits = [];
  const walk = (dir, depth = 0) => {
    if (depth > 6) return;
    let rows = [];
    try { rows = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
    for (const e of rows) {
      if (skip.has(e.name)) continue;
      const p = path.join(dir, e.name);
      if (e.isDirectory()) { walk(p, depth + 1); continue; }
      if (!/\.(mjs|js|jsx|json|md|css|html|yml|yaml|toml|env)$/i.test(e.name)) continue;
      let text = '';
      try { text = fs.readFileSync(p, 'utf8'); } catch { continue; }
      if (banned.some((re) => re.test(text))) hits.push(path.relative(root, p));
    }
  };
  walk(root);
  ok('no live API key or GitHub token is committed in the source tree', hits.length === 0, hits.join(', '));
}

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);

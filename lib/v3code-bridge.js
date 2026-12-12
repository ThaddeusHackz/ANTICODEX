// ANTICODEX V3Code Context Bridge & Semantic Index
// Inspired by v3code.dev structural editor intelligence:
//  - Context Bridge: definitions, exports, imports, callers/references, project notes
//  - Semantic Index: weighted symbol + path + content search across the workspace
//  - Built-in Modes: Chat, Read, Build, Design (with craft laws & Love/No/Note locks)
//  - Edit Layers: V3Code Tab, V Go, Turbo Draft

import fs from 'node:fs';
import path from 'node:path';

export const V3_MODES = [
  { id: 'chat', label: 'Chat', tools: false, writes: false, summary: 'Conversation without callable tools for rapid architectural discussion.' },
  { id: 'read', label: 'Read', tools: true, writes: false, summary: 'Read-only structural investigation with Context Bridge, Semantic Index, and memory.' },
  { id: 'build', label: 'Build', tools: true, writes: true, summary: 'Full multi-file editing, diffs, approvals, and terminal verification.' },
  { id: 'design', label: 'Design', tools: true, writes: true, summary: 'Section-by-section UI design with DESIGN.md tokens, craft laws, and Love/No/Note locks.' }
];

export const V3_EDIT_LAYERS = [
  { id: 'tab', label: 'V3Code Tab', trigger: 'Tab', scope: 'Line or block ghost completion at cursor' },
  { id: 'v_go', label: 'V Go', trigger: 'Tab', scope: 'Predicted next edit jump point after a pause' },
  { id: 'turbo_draft', label: 'Turbo Draft', trigger: 'Cmd+Shift+Enter', scope: 'Whole-file or coordinated multi-file change' }
];

export const DESIGN_CRAFT_LAWS = [
  { id: 'visible-by-default', label: 'Content visible by default', check: 'Never trap above-the-fold text at opacity: 0 waiting for JS.' },
  { id: 'reduced-motion', label: 'Honors prefers-reduced-motion', check: 'Every spring/blur transition has a reduced-motion reset.' },
  { id: 'no-em-dash', label: 'House typography hygiene', check: 'Zero em-dashes in UI copy; use clean dashes, colons, or interpuncts.' },
  { id: 'token-driven', label: 'Design tokens over raw hex', check: 'Surface colors, glass blur, and rims come from CSS custom properties.' },
  { id: 'contrast-aa', label: 'WCAG AA legibility', check: 'Body copy and controls maintain >= 4.5:1 contrast over translucent layers.' }
];

const IGNORE_DIRS = new Set(['node_modules', '.git', 'dist', '.next', 'build', 'coverage', '.venv', '__pycache__']);
const CODE_EXTS = new Set(['.js', '.mjs', '.cjs', '.jsx', '.ts', '.tsx', '.py', '.css', '.json', '.md']);

function walkFiles(rootDir, maxFiles = 250) {
  const out = [];
  const walk = (dir, depth) => {
    if (out.length >= maxFiles || depth > 6) return;
    let entries = [];
    try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
    for (const e of entries) {
      if (out.length >= maxFiles) return;
      if (IGNORE_DIRS.has(e.name) || e.name.startsWith('.')) continue;
      const full = path.join(dir, e.name);
      if (e.isDirectory()) walk(full, depth + 1);
      else if (CODE_EXTS.has(path.extname(e.name).toLowerCase())) {
        try { if (fs.statSync(full).size <= 350_000) out.push(full); } catch {}
      }
    }
  };
  walk(rootDir, 0);
  return out;
}

export function extractSymbols(content, relPath = '') {
  const lines = String(content || '').split(/\r?\n/);
  const symbols = [];
  const imports = [];
  const patterns = [
    { kind: 'function', re: /^(?:export\s+(?:default\s+)?)?(?:async\s+)?function\s+([A-Za-z_$][\w$]*)/ },
    { kind: 'class', re: /^(?:export\s+(?:default\s+)?)?class\s+([A-Za-z_$][\w$]*)/ },
    { kind: 'const', re: /^export\s+const\s+([A-Za-z_$][\w$]*)/ },
    { kind: 'py_def', re: /^(?:async\s+)?def\s+([A-Za-z_][\w]*)/ },
    { kind: 'py_class', re: /^class\s+([A-Za-z_][\w]*)/ }
  ];
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();
    const imp = line.match(/^import\s+.+\s+from\s+['"]([^'"]+)['"]/);
    if (imp) imports.push({ specifier: imp[1], line: i + 1 });
    for (const p of patterns) {
      const m = line.match(p.re);
      if (m) { symbols.push({ name: m[1], kind: p.kind, line: i + 1, file: relPath, exported: line.startsWith('export') }); break; }
    }
  }
  return { symbols, imports };
}

export function semanticSearch(rootDir, query, limit = 18) {
  const q = String(query || '').trim().toLowerCase();
  if (!q) return { ok: true, query: '', matches: [] };
  const terms = q.split(/\s+/).filter((t) => t.length >= 2);
  if (!terms.length) return { ok: true, query: q, matches: [] };
  const files = walkFiles(rootDir, 220);
  const scored = [];
  for (const abs of files) {
    const rel = path.relative(rootDir, abs);
    let content = '';
    try { content = fs.readFileSync(abs, 'utf8'); } catch { continue; }
    const { symbols } = extractSymbols(content, rel);
    const relLow = rel.toLowerCase();
    let score = 0;
    const matchedSymbols = [];
    for (const term of terms) {
      if (relLow.includes(term)) score += 6;
      for (const s of symbols) {
        if (s.name.toLowerCase().includes(term)) {
          score += s.exported ? 10 : 7;
          if (!matchedSymbols.includes(s.name)) matchedSymbols.push(s.name);
        }
      }
    }
    const lines = content.split(/\r?\n/);
    let bestLine = null;
    for (let i = 0; i < lines.length; i++) {
      const low = lines[i].toLowerCase();
      let lineHits = 0;
      for (const term of terms) if (low.includes(term)) lineHits++;
      if (lineHits > 0) {
        score += lineHits * 2;
        if (!bestLine || lineHits > bestLine.hits) bestLine = { line: i + 1, text: lines[i].trim().slice(0, 180), hits: lineHits };
      }
    }
    if (score > 0) scored.push({ file: rel, score, symbols: matchedSymbols.slice(0, 6), preview: bestLine });
  }
  scored.sort((a, b) => b.score - a.score);
  return { ok: true, query: q, indexed_files: files.length, matches: scored.slice(0, Math.min(limit, 40)) };
}

export function buildContextBridge(rootDir, targetRel = '') {
  const files = walkFiles(rootDir, 220);
  const absTarget = targetRel ? path.resolve(rootDir, targetRel) : null;
  let targetSymbols = [], targetImports = [];
  if (absTarget && fs.existsSync(absTarget) && fs.statSync(absTarget).isFile()) {
    const ex = extractSymbols(fs.readFileSync(absTarget, 'utf8'), path.relative(rootDir, absTarget));
    targetSymbols = ex.symbols; targetImports = ex.imports;
  }
  const references = [];
  const exportedNames = targetSymbols.filter((s) => s.exported).map((s) => s.name).slice(0, 12);
  if (exportedNames.length) {
    for (const abs of files) {
      if (abs === absTarget) continue;
      let content = '';
      try { content = fs.readFileSync(abs, 'utf8'); } catch { continue; }
      for (const sym of exportedNames) {
        if (content.includes(sym)) { references.push({ symbol: sym, file: path.relative(rootDir, abs) }); if (references.length >= 40) break; }
      }
      if (references.length >= 40) break;
    }
  }
  const notes = ['ANTICODEX.md', 'DESIGN.md', 'AGENTS.md'].map((f) => path.join(rootDir, f)).filter((p) => fs.existsSync(p)).map((p) => ({ file: path.basename(p), bytes: fs.statSync(p).size }));
  return { ok: true, root: path.basename(rootDir), indexed_files: files.length, target_file: targetRel || null, definitions: targetSymbols, dependencies: targetImports, callers: references, memory_files: notes };
}

export function auditDesignTokens(rootDir) {
  const files = walkFiles(rootDir, 220).filter((f) => f.endsWith('.css'));
  const tokens = [];
  let hasReducedMotion = false, emDashFiles = 0;
  for (const abs of files) {
    const css = fs.readFileSync(abs, 'utf8');
    if (css.includes('prefers-reduced-motion')) hasReducedMotion = true;
    if (css.includes('—')) emDashFiles++;
    for (const m of css.matchAll(/(--[a-z0-9-]+)\s*:\s*([^;]+);/gi)) {
      if (tokens.length < 48) tokens.push({ name: m[1], value: m[2].trim().slice(0, 60), file: path.relative(rootDir, abs) });
    }
  }
  return {
    ok: true, css_files: files.length, token_count: tokens.length, tokens: tokens.slice(0, 32),
    craft_checks: [
      { id: 'reduced-motion', ok: hasReducedMotion, detail: hasReducedMotion ? 'prefers-reduced-motion rules present' : 'Missing reduced-motion guard' },
      { id: 'token-driven', ok: tokens.length >= 8, detail: `${tokens.length} CSS custom properties detected` },
      { id: 'no-em-dash', ok: emDashFiles === 0, detail: emDashFiles === 0 ? 'Zero em-dashes in CSS' : `${emDashFiles} file(s) contain em-dashes` }
    ],
    laws: DESIGN_CRAFT_LAWS
  };
}

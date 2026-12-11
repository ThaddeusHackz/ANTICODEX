// ANTICODEX V3Code IDE Intelligence Engine
// Inspired by v3code.dev: Context Bridge (structural definitions, imports,
// callers, dependency graph, persistent project notes), local Semantic Index
// (fast intent-weighted code search on your own hardware), Built-in Modes
// (Chat / Read / Build / Design), and Design Mode craft-law verification.

import fs from 'node:fs';
import path from 'node:path';

export const V3CODE_MODES = Object.freeze([
  { id: 'chat', label: 'Chat', tools: false, edits: false, description: 'Fast conversation over attached context without running workspace tools.' },
  { id: 'read', label: 'Read', tools: true, edits: false, description: 'Read-only structural exploration via Context Bridge, Semantic Index, and notes.' },
  { id: 'build', label: 'Build', tools: true, edits: true, description: 'Full code editing with cumulative diffs, approvals, and verification.' },
  { id: 'design', label: 'Design', tools: true, edits: true, description: 'Token-driven UI creation using DESIGN.md, craft laws, and Love/No/Note section locking.' }
]);

export const V3CODE_ASSIST_LAYERS = Object.freeze([
  { id: 'tab', label: 'V3Code Tab', trigger: 'Tab', scope: 'Finish the current line, block, or idiom at the cursor.' },
  { id: 'vgo', label: 'V Go', trigger: 'Tab (pause)', scope: 'Jump to the predicted next edit point across open files.' },
  { id: 'turbo', label: 'Turbo Draft', trigger: 'Cmd/Ctrl+Shift+Enter', scope: 'Synthesize a coherent whole-file or multi-file draft with unified diff preview.' }
]);

const SKIP_DIRS = new Set(['.git', 'node_modules', 'dist', 'build', '.next', '.vercel', 'coverage', 'skills-atlas', 'skills', 'animations', 'relay']);
const CODE_EXT = /\.(mjs|cjs|js|jsx|ts|tsx|css|json|md|py|go|rs|sql|html)$/i;

function walkFiles(root, maxFiles = 600) {
  const out = [];
  const absRoot = path.resolve(String(root || process.cwd()));
  const visit = (dir, depth) => {
    if (out.length >= maxFiles || depth > 6) return;
    let list = [];
    try { list = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
    for (const ent of list) {
      if (out.length >= maxFiles) return;
      if (ent.name.startsWith('.') && ent.name !== '.mcp.json') continue;
      if (SKIP_DIRS.has(ent.name)) continue;
      const full = path.join(dir, ent.name);
      if (ent.isDirectory()) visit(full, depth + 1);
      else if (CODE_EXT.test(ent.name)) out.push(full);
    }
  };
  visit(absRoot, 0);
  return out;
}

export function analyzeFileStructure(filePath, rootDir = process.cwd()) {
  const absRoot = path.resolve(String(rootDir || process.cwd()));
  const abs = path.isAbsolute(filePath) ? filePath : path.resolve(absRoot, String(filePath || ''));
  if (!abs.startsWith(absRoot) || !fs.existsSync(abs)) return { ok: false, error: 'File outside workspace or not found.' };
  const text = fs.readFileSync(abs, 'utf8').slice(0, 200_000);
  const lines = text.split(/\r?\n/);
  const symbols = [];
  const imports = [];

  for (let i = 0; i < lines.length; i++) {
    const l = lines[i];
    const imp = l.match(/^\s*import\s+.*?\s+from\s+['"]([^'"]+)['"]/);
    if (imp) imports.push({ target: imp[1], line: i + 1 });
    const fn = l.match(/^\s*(export\s+)?(default\s+)?(async\s+)?function\s+([A-Za-z0-9_$]+)/);
    if (fn) symbols.push({ name: fn[4], kind: 'function', exported: Boolean(fn[1]), line: i + 1 });
    const cls = l.match(/^\s*(export\s+)?(default\s+)?class\s+([A-Za-z0-9_$]+)/);
    if (cls) symbols.push({ name: cls[3], kind: 'class', exported: Boolean(cls[1]), line: i + 1 });
    const cst = l.match(/^\s*export\s+(?:const|let|var)\s+([A-Za-z0-9_$]+)/);
    if (cst) symbols.push({ name: cst[1], kind: 'const', exported: true, line: i + 1 });
  }
  return { ok: true, file: path.relative(absRoot, abs), lines: lines.length, symbols: symbols.slice(0, 120), imports: imports.slice(0, 80) };
}

export function findSymbolReferences(symbol, rootDir = process.cwd(), limit = 40) {
  const sym = String(symbol || '').trim();
  if (!sym || sym.length < 2) return { ok: false, error: 'Symbol name must be at least 2 characters.' };
  const absRoot = path.resolve(String(rootDir || process.cwd()));
  const re = new RegExp(`\\b${sym.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`);
  const hits = [];
  for (const full of walkFiles(absRoot)) {
    if (hits.length >= limit) break;
    let text = '';
    try { text = fs.readFileSync(full, 'utf8'); } catch { continue; }
    if (!re.test(text)) continue;
    const rel = path.relative(absRoot, full);
    const lines = text.split(/\r?\n/);
    for (let i = 0; i < lines.length; i++) {
      if (re.test(lines[i])) {
        hits.push({ file: rel, line: i + 1, preview: lines[i].trim().slice(0, 140) });
        if (hits.length >= limit) break;
      }
    }
  }
  return { ok: true, symbol: sym, count: hits.length, references: hits };
}

export function searchSemanticIndex(query, rootDir = process.cwd(), limit = 16) {
  const q = String(query || '').trim().toLowerCase();
  if (!q) return { ok: false, error: 'Search query required.' };
  const tokens = [...new Set(q.split(/[^a-z0-9_]+/).filter((t) => t.length >= 2))];
  if (!tokens.length) return { ok: false, error: 'Provide meaningful search terms.' };
  const absRoot = path.resolve(String(rootDir || process.cwd()));
  const files = walkFiles(absRoot);
  const scored = [];

  for (const full of files) {
    let text = '';
    try {
      if (fs.statSync(full).size > 250_000) continue;
      text = fs.readFileSync(full, 'utf8');
    } catch { continue; }
    const rel = path.relative(absRoot, full);
    const relLow = rel.toLowerCase();
    const low = text.toLowerCase();
    let score = 0;
    const matchedTokens = [];
    for (const tok of tokens) {
      if (relLow.includes(tok)) score += 12;
      const count = low.split(tok).length - 1;
      if (count > 0) { score += Math.min(count, 10) * 2; matchedTokens.push(tok); }
    }
    if (score > 0) {
      const lines = text.split(/\r?\n/);
      const snippetLine = lines.findIndex((l) => tokens.some((t) => l.toLowerCase().includes(t)));
      scored.push({ file: rel, score, matched: matchedTokens, line: snippetLine >= 0 ? snippetLine + 1 : 1, excerpt: snippetLine >= 0 ? lines[snippetLine].trim().slice(0, 160) : '' });
    }
  }
  scored.sort((a, b) => b.score - a.score);
  return { ok: true, query, indexed_files: files.length, results: scored.slice(0, limit) };
}

const memoryNotes = new Map();
export function saveWorkspaceNote(key, text) {
  const k = String(key || '').trim().slice(0, 80);
  if (!k) return { ok: false, error: 'Note key required.' };
  const entry = { key: k, text: String(text || '').slice(0, 4000), updated_at: new Date().toISOString() };
  memoryNotes.set(k, entry);
  return { ok: true, note: entry, all: [...memoryNotes.values()] };
}
export function listWorkspaceNotes() { return [...memoryNotes.values()]; }

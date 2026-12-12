// Tests for PR 4: V3Code Context Bridge, Semantic Index, and Design Mode craft audit.
import path from 'node:path';
import { V3_MODES, V3_EDIT_LAYERS, extractSymbols, semanticSearch, buildContextBridge, auditDesignTokens } from '../lib/v3code-bridge.js';

let pass = 0, fail = 0;
function ok(name, cond, detail = '') {
  if (cond) { pass++; console.log(`  ✓ ${name}`); }
  else { fail++; console.error(`  ✗ ${name}${detail ? ` - ${detail}` : ''}`); }
}

const root = process.cwd();
ok('4 built-in V3Code modes registered (Chat, Read, Build, Design)', V3_MODES.length === 4 && V3_MODES.some((m) => m.id === 'design'));
ok('3 edit layers defined (Tab, V Go, Turbo Draft)', V3_EDIT_LAYERS.length === 3);

const ex = extractSymbols("import fs from 'node:fs';\nexport function runDemo() {}\nexport const KEY = 1;\n", 'demo.js');
ok('extractSymbols parses exports and imports', ex.symbols.length === 2 && ex.imports.length === 1 && ex.symbols[0].exported === true);

const idx = semanticSearch(root, 'universal tools elevenlabs', 10);
ok('semanticSearch locates relevant source files', idx.ok && idx.matches.length > 0 && idx.matches.some((m) => m.file.includes('universal-tools')));

const cb = buildContextBridge(root, 'lib/keys.js');
ok('buildContextBridge maps exported definitions and callers', cb.ok && cb.definitions.length > 0 && cb.callers.length > 0 && cb.memory_files.some((f) => f.file === 'AGENTS.md'));

const da = auditDesignTokens(path.join(root, 'web', 'src'));
ok('auditDesignTokens reads real CSS custom properties and craft checks', da.ok && da.token_count >= 10 && da.craft_checks.every((c) => c.ok));

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);

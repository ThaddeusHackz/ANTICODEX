// Tests for PR 4: ANTICODEX V3Code IDE Context Bridge & Local Semantic Index.

import { V3CODE_MODES, V3CODE_ASSIST_LAYERS, analyzeFileStructure, findSymbolReferences, searchSemanticIndex, saveWorkspaceNote, listWorkspaceNotes } from '../lib/v3code-engine.js';

let pass = 0, fail = 0;
function ok(name, cond, detail = '') {
  if (cond) { pass++; console.log(`  ✓ ${name}`); }
  else { fail++; console.error(`  ✗ ${name}${detail ? ` - ${detail}` : ''}`); }
}

ok('4 built-in V3Code modes exposed (Chat, Read, Build, Design)', V3CODE_MODES.length === 4 && V3CODE_MODES.some((m) => m.id === 'design'));
ok('3 editing assist layers exposed (Tab, V Go, Turbo Draft)', V3CODE_ASSIST_LAYERS.length === 3);

const st = analyzeFileStructure('lib/keys.js', process.cwd());
ok('Context Bridge extracts exported symbols from lib/keys.js', st.ok === true && st.symbols.some((s) => s.name === 'getKey') && st.symbols.some((s) => s.name === 'HARDCODED'));

const refs = findSymbolReferences('getKeyCandidates', process.cwd(), 15);
ok('Context Bridge finds cross-file references to getKeyCandidates', refs.ok === true && refs.count >= 2);

const sem = searchSemanticIndex('liquid glass specular backdrop', process.cwd(), 10);
ok('Local Semantic Index ranks liquid-glass.css for glass queries', sem.ok === true && sem.results.some((r) => r.file.includes('liquid-glass.css')));

const note = saveWorkspaceNote('design-system', 'Obsidian & porcelain Liquid Glass tokens');
ok('persistent project memory notes save & list cleanly', note.ok === true && listWorkspaceNotes().some((n) => n.key === 'design-system'));

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);

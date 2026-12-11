// Tests for PR 2: 2026 Liquid Glass design layer and 9-Domain AI Ecosystem Hub.

import fs from 'node:fs';
import { AI_ECOSYSTEM_DOMAINS } from '../web/src/lib/ai-ecosystem.js';
import { isUniversalTool } from '../lib/universal-tools.js';

let pass = 0, fail = 0;
function ok(name, cond, detail = '') {
  if (cond) { pass++; console.log(`  ✓ ${name}`); }
  else { fail++; console.error(`  ✗ ${name}${detail ? ` - ${detail}` : ''}`); }
}

const css = fs.readFileSync('web/src/liquid-glass.css', 'utf8');
ok('liquid-glass.css defines backdrop-filter glass materials', css.includes('backdrop-filter:') && css.includes('.lg-panel') && css.includes('prefers-reduced-motion'));
ok('liquid-glass.css has zero em-dashes', !css.includes('—'));
ok('main.jsx imports liquid-glass.css', fs.readFileSync('web/src/main.jsx', 'utf8').includes('./liquid-glass.css'));
ok('all 9 AI capability domains are registered', AI_ECOSYSTEM_DOMAINS.length === 9);
ok('every domain tool references a real universal tool', AI_ECOSYSTEM_DOMAINS.every((d) => d.tools.every((t) => isUniversalTool(t))));
ok('Agent page wires EcosystemHub', fs.readFileSync('web/src/pages/Agent.jsx', 'utf8').includes('EcosystemHub'));

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);

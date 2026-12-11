// Tests for PR 3: ANTICODEX Harness ADE (ZCode / QwenWork inspired orchestration).

import { HARNESS_MODES, REMOTE_TARGETS, inspectWorkspace, createGoalWorkflow, listGoalWorkflows, advanceGoalPhase } from '../lib/harness-ade.js';

let pass = 0, fail = 0;
function ok(name, cond, detail = '') {
  if (cond) { pass++; console.log(`  ✓ ${name}`); }
  else { fail++; console.error(`  ✗ ${name}${detail ? ` - ${detail}` : ''}`); }
}

ok('4 ADE execution modes exposed', HARNESS_MODES.length === 4 && HARNESS_MODES.some((m) => m.id === 'workflow'));
ok('4 remote connection targets exposed', REMOTE_TARGETS.length === 4 && REMOTE_TARGETS.some((t) => t.id === 'daytona'));

const ws = inspectWorkspace(process.cwd());
ok('inspectWorkspace returns honest repo metadata', ws.ok === true && ws.git.is_repo === true && Array.isArray(ws.entries));

const bad = createGoalWorkflow({ goal: '' });
ok('empty goal is rejected honestly', bad.ok === false);

const created = createGoalWorkflow({ goal: 'Refactor auth persistence and verify end-to-end', mode: 'workflow', target: 'daytona' });
ok('createGoalWorkflow builds 4-phase orchestration with parallel subagents',
  created.ok === true && created.task.phases.length === 4 && created.task.phases[2].kind === 'parallel' && created.task.phases[2].subagents.length === 3);
ok('listGoalWorkflows tracks active tasks', listGoalWorkflows().some((t) => t.id === created.task.id));

const adv = advanceGoalPhase(created.task.id, 'p1_survey', 'done', 'Surveyed repository');
ok('completing phase 1 promotes phase 2 to ready', adv.ok === true && adv.task.phases[0].status === 'done' && adv.task.phases[1].status === 'ready');

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);

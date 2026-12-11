// ANTICODEX Harness ADE Engine
// Inspired by ZCode (zai-org/ZCode) and QwenWork Agentic Development Environment
// patterns: workspace-scoped Window Host, remote connection registry (Local,
// Daytona, SSH/WSL, Docker), long-horizon /goal dynamic workflow orchestration,
// parallel subagent phase planning, and live Git/workspace inspection.

import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

export const HARNESS_MODES = Object.freeze([
  { id: 'build', label: 'Build', description: 'Long-horizon implementation with workspace edits, commands, and diff review.' },
  { id: 'plan', label: 'Plan', description: 'Read-only architecture mapping and phase decomposition before changing files.' },
  { id: 'workflow', label: 'Dynamic Workflow', description: 'Orchestrate parallel subagents phase-by-phase and consolidate results into one diff.' },
  { id: 'review', label: 'Diff Review', description: 'Audit git changes, test contracts, security boundaries, and rollback points.' }
]);

export const REMOTE_TARGETS = Object.freeze([
  { id: 'local', label: 'Local Window Host', transport: 'stdio', note: 'Runs directly in the isolated local workspace process.' },
  { id: 'daytona', label: 'Daytona Cloud Sandbox', transport: 'ssh', note: 'Persistent remote Linux container over SSH.' },
  { id: 'ssh', label: 'Remote SSH / WSL Pool', transport: 'ssh-pool', note: 'Pooled remote developer host keyed by workspace.' },
  { id: 'docker', label: 'Dedicated Docker Container', transport: 'docker', note: 'Ephemeral isolated container per workspace task.' }
]);

const taskStore = new Map();

export function inspectWorkspace(rootDir = process.cwd()) {
  const abs = path.resolve(String(rootDir || process.cwd()));
  if (!fs.existsSync(abs)) return { ok: false, root: abs, error: 'Workspace directory does not exist.' };
  const runGit = (args) => {
    try { return execFileSync('git', args, { cwd: abs, encoding: 'utf8', timeout: 3000, stdio: ['ignore', 'pipe', 'ignore'] }).trim(); }
    catch { return null; }
  };
  const branch = runGit(['rev-parse', '--abbrev-ref', 'HEAD']);
  const sha = runGit(['rev-parse', '--short', 'HEAD']);
  const statusRaw = runGit(['status', '--porcelain']) || '';
  const changed = statusRaw ? statusRaw.split(/\r?\n/).filter(Boolean).slice(0, 60).map((line) => ({
    code: line.slice(0, 2).trim() || 'M',
    path: line.slice(3).trim()
  })) : [];
  let topEntries = [];
  try {
    topEntries = fs.readdirSync(abs, { withFileTypes: true })
      .filter((e) => !e.name.startsWith('.') && e.name !== 'node_modules')
      .slice(0, 40)
      .map((e) => ({ name: e.name, kind: e.isDirectory() ? 'dir' : 'file' }));
  } catch {}
  return {
    ok: true, root: abs, name: path.basename(abs),
    git: { is_repo: Boolean(branch), branch: branch || 'detached', head: sha || null, dirty_count: changed.length, changed },
    entries: topEntries
  };
}

export function createGoalWorkflow({ goal, mode = 'workflow', target = 'local', workspace = process.cwd(), contextFiles = [], browserElement = null } = {}) {
  const cleanGoal = String(goal || '').trim();
  if (!cleanGoal) return { ok: false, error: 'goal is required' };
  const validMode = HARNESS_MODES.some((m) => m.id === mode) ? mode : 'workflow';
  const validTarget = REMOTE_TARGETS.some((t) => t.id === target) ? target : 'local';
  const id = `goal_${crypto.randomBytes(6).toString('hex')}`;
  const now = new Date().toISOString();

  const phases = [
    { id: 'p1_survey', title: 'Workspace & Context Survey', kind: 'sequential', status: 'ready', subagents: [{ id: 'sa_ctx', role: 'Context Mapper', scope: 'Inspect repo structure, git state, and attached files' }] },
    { id: 'p2_plan', title: 'Architecture & Task Graph', kind: 'sequential', status: 'pending', subagents: [{ id: 'sa_plan', role: 'Lead Architect', scope: 'Break goal into verifiable file edits and test contracts' }] },
    { id: 'p3_parallel', title: 'Parallel Subagent Execution', kind: 'parallel', status: 'pending', subagents: [
      { id: 'sa_core', role: 'Core Implementation Agent', scope: 'Implement backend/logic changes with minimal diff' },
      { id: 'sa_ui', role: 'Interface Craft Agent', scope: 'Update UI surfaces with Liquid Glass & accessibility compliance' },
      { id: 'sa_tests', role: 'Verification Agent', scope: 'Write and execute unit + integration assertions' }
    ] },
    { id: 'p4_review', title: 'Cumulative Diff Review & Browser Check', kind: 'sequential', status: 'pending', subagents: [{ id: 'sa_rev', role: 'Diff Auditor', scope: 'Review hunks, check security boundaries, and capture verification evidence' }] }
  ];

  const task = {
    id, goal: cleanGoal, mode: validMode, target: validTarget,
    workspace: path.resolve(String(workspace || process.cwd())),
    context_files: Array.isArray(contextFiles) ? contextFiles.slice(0, 30) : [],
    browser_element: browserElement || null,
    phases, status: 'active', created_at: now, updated_at: now
  };
  taskStore.set(id, task);
  return { ok: true, task };
}

export function listGoalWorkflows() {
  return [...taskStore.values()].sort((a, b) => (b.created_at > a.created_at ? 1 : -1)).slice(0, 30);
}

export function advanceGoalPhase(taskId, phaseId, nextStatus = 'done', summary = '') {
  const task = taskStore.get(String(taskId || ''));
  if (!task) return { ok: false, error: `Unknown goal task: ${taskId}` };
  const idx = task.phases.findIndex((p) => p.id === phaseId);
  if (idx < 0) return { ok: false, error: `Unknown phase: ${phaseId}` };
  task.phases[idx].status = ['pending', 'ready', 'running', 'done', 'failed'].includes(nextStatus) ? nextStatus : 'done';
  if (summary) task.phases[idx].summary = String(summary).slice(0, 600);
  if (task.phases[idx].status === 'done' && task.phases[idx + 1] && task.phases[idx + 1].status === 'pending') {
    task.phases[idx + 1].status = 'ready';
  }
  task.status = task.phases.every((p) => p.status === 'done') ? 'completed' : 'active';
  task.updated_at = new Date().toISOString();
  return { ok: true, task };
}

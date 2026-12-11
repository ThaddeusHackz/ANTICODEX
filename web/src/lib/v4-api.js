// Client helper for ANTICODEX /api/v4 modular gateway (Universal Tools Hub,
// Infron/failover chat, Harness orchestrator, V3Code Context Bridge).

async function callV4(action, payload = {}) {
  const token = typeof localStorage !== 'undefined' ? localStorage.getItem('acx_token') || '' : '';
  const headers = { 'Content-Type': 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch('/api/v4', { method: 'POST', headers, body: JSON.stringify({ action, ...payload }) });
  return res.json().catch(() => ({ ok: false, error: `HTTP ${res.status}` }));
}

export const v4 = {
  status: () => callV4('status'),
  tools: {
    status: () => callV4('universal_tools', { op: 'status' }),
    list: (configuredOnly = false) => callV4('universal_tools', { op: 'list', configured_only: configuredOnly }),
    run: (name, args = {}) => callV4('universal_tools', { op: 'run', name, args }),
    parseEnv: (text) => callV4('universal_tools', { op: 'parse_env', text }),
    chatFailover: (opts) => callV4('universal_tools', { op: 'chat_failover', ...opts })
  },
  harness: {
    status: (workspace) => callV4('harness', { op: 'status', workspace }),
    createGoal: (opts) => callV4('harness', { op: 'create_goal', ...opts }),
    advancePhase: (task_id, phase_id, status = 'done', summary = '') => callV4('harness', { op: 'advance_phase', task_id, phase_id, status, summary }),
    inspect: (workspace) => callV4('harness', { op: 'inspect', workspace })
  },
  v3code: {
    status: () => callV4('v3code', { op: 'status' }),
    structure: (file, workspace) => callV4('v3code', { op: 'structure', file, workspace }),
    references: (symbol, workspace, limit = 40) => callV4('v3code', { op: 'references', symbol, workspace, limit }),
    search: (query, workspace, limit = 16) => callV4('v3code', { op: 'search', query, workspace, limit }),
    saveNote: (key, text) => callV4('v3code', { op: 'save_note', key, text })
  }
};

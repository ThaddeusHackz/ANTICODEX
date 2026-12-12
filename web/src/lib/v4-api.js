// Client helper for ANTICODEX /api/v4 modular gateway
async function callV4(action, payload = {}) {
  const token = typeof localStorage !== 'undefined' ? localStorage.getItem('acx_token') || '' : '';
  const headers = { 'Content-Type': 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch('/api/v4', { method: 'POST', headers, body: JSON.stringify({ action, ...payload }) });
  return res.json().catch(() => ({ ok: false, error: `HTTP ${res.status}` }));
}

export const v4 = {
  status: () => callV4('status'),
  authStatus: () => callV4('auth_status'),
  history: {
    list: () => callV4('account_history', { op: 'list' }),
    saveThread: (thread) => callV4('account_history', { op: 'save_thread', thread }),
    deleteThread: (id) => callV4('account_history', { op: 'delete_thread', id })
  },
  tools: {
    status: () => callV4('universal_tools', { op: 'status' }),
    list: (configuredOnly = false) => callV4('universal_tools', { op: 'list', configured_only: configuredOnly }),
    run: (name, args = {}) => callV4('universal_tools', { op: 'run', name, args }),
    parseEnv: (text) => callV4('universal_tools', { op: 'parse_env', text }),
    chatFailover: (opts) => callV4('universal_tools', { op: 'chat_failover', ...opts })
  },
  harness: {
    status: (workspace) => callV4('harness', { op: 'status', workspace }),
    createGoal: (goal, mode = 'workflow') => callV4('harness', { op: 'create_goal', goal, mode }),
    advancePhase: (task_id, phase_id, status, summary) => callV4('harness', { op: 'advance_phase', task_id, phase_id, status, summary })
  },
  v3code: {
    status: () => callV4('v3code', { op: 'status' }),
    contextBridge: (file = '') => callV4('v3code', { op: 'context_bridge', file }),
    semanticSearch: (query, limit = 18) => callV4('v3code', { op: 'semantic_search', query, limit }),
    designAudit: () => callV4('v3code', { op: 'design_audit' })
  }
};

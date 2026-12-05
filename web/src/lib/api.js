// ANTICODEX API client — talks to /api/bridge (or the desktop bridge when present).

const hasDesktop = () => typeof window !== 'undefined' && window.anticodexDesktop;

// Actions the desktop main process runs itself (no CORS, keychain keys attached
// in-process). Listing/testing/syncing models belongs here too: the keychain
// never leaves the main process, so the renderer must not fetch keys to send.
const DESKTOP_PROXY = ['chat', 'search', 'image', 'video_start', 'video_status', 'models', 'sync_models', 'test_endpoint', 'config'];

/** Gateways this device knows about (Ollama, LM Studio, a LAN box). The server has
 *  no copy of them, so a request that names one has to carry its definition —
 *  endpoint and wire type only; the key is resolved from the account/keychain by
 *  key_env, which is why a raw `api_key` in that list is never sent. */
const GATEWAY_ACTIONS = ['models', 'sync_models', 'test_endpoint', 'config', 'chat', 'search', 'image', 'video_start'];
function localGateways() {
  try {
    const list = JSON.parse(localStorage.getItem('acx_custom_providers') || '[]');
    if (!Array.isArray(list)) return [];
    return list.map((p) => ({
      id: p.id, name: p.name, type: p.type, endpoint: p.endpoint, key_env: p.key_env, default_model: p.default_model
    }));
  } catch { return []; }
}

export async function api(action, payload = {}) {
  const body = { action, ...payload };
  const token = localStorage.getItem('acx_token');
  if (!body.provider_defs && GATEWAY_ACTIONS.includes(action)) {
    const defs = localGateways();
    if (defs.length) body.provider_defs = defs;
  }
  // The token also goes in the body: Electron webviews and some corporate
  // proxies drop or rewrite Authorization on same-origin POSTs.
  if (token) body.token = token;

  if (hasDesktop() && DESKTOP_PROXY.includes(action)) {
    try {
      return await window.anticodexDesktop.api(action, payload);
    } catch { /* fall through to network */ }
  }

  const opts = {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body)
  };
  if (token) opts.headers.Authorization = `Bearer ${token}`;
  const adminToken = localStorage.getItem('acx_admin_token');
  if (adminToken) opts.headers['X-Admin-Token'] = adminToken;

  const res = await fetch('/api/bridge', opts);
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data.error || `HTTP ${res.status}`);
    err.status = res.status;
    err.data = data;
    throw err;
  }
  return data;
}

export const chat = (payload) => api('chat', payload);

/**
 * Streamed chat.
 *
 * The request is the same shape as `chat`; the answer arrives as server-sent
 * events so the UI can show what is happening (contacting → connected →
 * streaming) instead of a spinner that might mean anything. Events are:
 * `phase`, `heartbeat`, `delta`, `tool`, `done`, `error`, `aborted`.
 *
 * Returns the same promise shape either way: `{ ok, text, model, ... }`, so a
 * caller that does not care about streaming can await it and ignore `onEvent`.
 */
export async function chatStream(payload, { onEvent, signal } = {}) {
  // In the packaged app the main process makes the request: it is the only place
  // that has this machine's keychain keys and the local token a LAN gateway
  // needs. It forwards the same events over IPC.
  if (hasDesktop() && window.anticodexDesktop.streamApi) {
    try {
      // The main process cancels by stream id, so the id has to be ours: the
      // Stop button aborts `signal`, and that has to reach the fetch the main
      // process is holding — otherwise it only hides the typing dots.
      const streamId = globalThis.crypto?.randomUUID
        ? `s_${globalThis.crypto.randomUUID()}`
        : `s_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
      const cancel = () => { try { window.anticodexDesktop.abortStream?.(streamId); } catch { /* window gone */ } };
      if (signal) {
        if (signal.aborted) cancel();
        else signal.addEventListener('abort', cancel, { once: true });
      }
      try {
        return await window.anticodexDesktop.streamApi('chat_stream', payload, (evt) => {
          try { onEvent?.(evt); } catch { /* view error */ }
        }, streamId);
      } finally {
        try { signal?.removeEventListener('abort', cancel); } catch { /* no signal */ }
      }
    } catch (e) {
      // Fall through to the HTTP path; the bundled server serves it too.
      if (e?.name === 'AbortError') return { ok: true, aborted: true, text: '' };
    }
  }
  const body = { action: 'chat_stream', ...payload };
  const token = localStorage.getItem('acx_token');
  if (token) body.token = token;
  if (!body.provider_defs) {
    const defs = localGateways();
    if (defs.length) body.provider_defs = defs;
  }
  const headers = { 'Content-Type': 'application/json', Accept: 'text/event-stream' };
  if (token) headers.Authorization = `Bearer ${token}`;

  // The desktop app runs the same bridge on loopback, so a relative URL is
  // correct in both places; there is no second code path to keep in sync.
  const res = await fetch('/api/bridge', { method: 'POST', headers, body: JSON.stringify(body), signal });
  if (!res.ok || !String(res.headers.get('content-type') || '').includes('text/event-stream')) {
    // A bridge without the stream action (an older deployment) still answers
    // JSON — fall back rather than showing an empty bubble.
    const data = await res.json().catch(() => ({}));
    if (data.text || data.error || data.ok === false) return data;
    throw new Error(data.error || `HTTP ${res.status}`);
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buf = '';
  let text = '';
  let reasoning = '';
  let final = null;
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    buf += decoder.decode(value, { stream: true });
    let idx;
    while ((idx = buf.indexOf('\n\n')) !== -1) {
      const block = buf.slice(0, idx);
      buf = buf.slice(idx + 2);
      const data = block.split('\n').filter((l) => l.startsWith('data:')).map((l) => l.slice(5).trim()).join('');
      if (!data) continue;
      let evt;
      try { evt = JSON.parse(data); } catch { continue; }
      if (evt.type === 'delta') text += evt.text || '';
      if (evt.type === 'thinking') reasoning += evt.text || '';
      if (evt.type === 'done') final = evt;
      if (evt.type === 'error') final = { ...evt, type: 'error' };
      if (evt.type === 'aborted') final = { ...evt, aborted: true };
      try { onEvent?.(evt); } catch { /* the view must not break the stream */ }
    }
  }
  if (final?.type === 'error') return { ok: false, error: final.error, verdict: final.verdict, fix: final.fix, ...final };
  return {
    ok: true,
    text,
    content: text,
    ...(reasoning ? { reasoning } : {}),
    model: final?.model,
    first_token_ms: final?.first_token_ms,
    thinking_ms: final?.thinking_ms,
    elapsed_ms: final?.elapsed_ms,
    aborted: Boolean(final?.aborted)
  };
}
export const search = (payload) => api('search', payload);
// Every local corpus at once — chats, the API catalogue, the skill atlas, this
// machine's connectors. Web search stays separate because it costs money and can
// fail; this one is free, offline and instantaneous.
export const searchAll = (q, opts = {}) => api('search_all', { q, ...opts });
export const image = (payload) => api('image', payload);
export const videoStart = (payload) => api('video_start', payload);
export const videoStatus = (id) => api('video_status', { id });
export const models = (opts) => api('models', opts || {});
export const syncModels = (payload) => api('sync_models', payload);
export const config = () => api('config');
export const testEndpoint = (payload) => api('test_endpoint', payload);

// Desktop email accounts go through the dedicated main-process authority
// (website ledger by default, device-only by explicit choice). The mode is
// remembered for the whole lifecycle: verify, resend, reset and logout all
// submit to the ledger that issued the challenge. In a plain browser this
// falls through to the same-origin bridge exactly as before.
async function authCall(action, payload = {}) {
  if (typeof window !== 'undefined' && window.anticodexDesktop?.account) {
    const mode = sessionStorage.getItem('acx_account_mode') || 'online';
    try {
      return await window.anticodexDesktop.account(action, { ...payload, mode });
    } catch {
      return { ok: false, error: 'The desktop account bridge did not answer. Try again.' };
    }
  }
  return api(action, payload);
}

export const auth = {
  register: (p) => authCall('register', p),
  verifyCode: (p) => authCall('verify_code', p),
  resend: (p) => authCall('resend_code', p),
  login: (p) => authCall('login', p),
  me: () => api('me'),
  logout: () => authCall('logout', {}).catch(() => ({ ok: true })),
  forgot: (p) => authCall('forgot', p),
  reset: (p) => authCall('reset', p),
  github: (p) => api('github_login', p || {}),
  oauthCallback: (p) => api('oauth_callback', p)
};

export const threads = {
  list: () => api('threads', { op: 'list' }),
  save: (thread) => api('threads', { op: 'save', thread }),
  remove: (id) => api('threads', { op: 'delete', id })
};

export const mcp = {
  catalog: () => api('mcp', { op: 'catalog' }),
  list: () => api('mcp', { op: 'list' }),
  save: (connection) => api('mcp', { op: 'save', connection }),
  remove: (id) => api('mcp', { op: 'delete', id }),
  probe: (url, connection_token) => api('mcp', { op: 'probe', url, connection_token }),
  connectBegin: (p) => api('mcp', { op: 'connect_begin', ...p }),
  connectCallback: (p) => api('mcp', { op: 'connect_callback', ...p }),
  test: (connection_id) => api('mcp', { op: 'test', connection_id }),
  call: (connection_id, tool, args) => api('mcp', { op: 'call', connection_id, tool, args })
};

export const admin = {
  login: (p) => api('admin', { op: 'login', ...p }),
  stats: (token) => api('admin', { op: 'stats', token }),
  users: (token) => api('admin', { op: 'users', token }),
  getKeys: (token) => api('admin', { op: 'get_keys', token }),
  setKeys: (token, keys) => api('admin', { op: 'set_keys', token, ...keys }),
  broadcast: (token, message) => api('admin', { op: 'broadcast', token, message })
};

export const pairing = {
  create: () => api('pair', { op: 'create' }),
  claim: (code, user_id, user_token, user) => api('pair', { op: 'claim', code, user_id, user_token, user }),
  status: (code) => api('pair', { op: 'status', code })
};

/** Adopt the config this machine already has (Codex config.toml, Claude settings). */
export const importConfig = (payload) => api('import_config', payload);

// Egress policy: an allowlisting proxy a spawned process is pointed at. Starting
// one listens on this machine, so every write op is desktop/local only.
export const egress = {
  status: () => api('egress', { op: 'status' }),
  presets: () => api('egress', { op: 'presets' }),
  check: (host, p = {}) => api('egress', { op: 'check', host, ...p }),
  start: (p = {}) => api('egress', { op: 'start', ...p }),
  update: (p = {}) => api('egress', { op: 'update', ...p }),
  stop: () => api('egress', { op: 'stop' })
};

// Artifact templates: the picture grid the ChatGPT app shows for a document,
// deck or spreadsheet style. Reads the local ChatGPT home, so it is local-only.
export const artifacts = {
  kinds: () => api('artifacts', { op: 'kinds' }),
  roots: () => api('artifacts', { op: 'roots' }),
  list: (artifactKind, request) => api('artifacts', { op: 'list', artifact_kind: artifactKind, request: request || undefined }),
  choose: (artifactKind, selection) => api('artifacts', { op: 'choose', artifact_kind: artifactKind, selection })
};

// What the picker knows about a model after someone used it: latency, and which
// ids a provider has rejected (those are the ones that answered "there is
// nothing like this model available" and are now hidden by default).
// The Sandbox runs code on the machine that owns the bridge (the desktop app, or
// a server you run yourself) — the whole point is that the code the model wrote
// is executed and its real output is shown, not described.
export const sandbox = {
  status: () => api('sandbox', { op: 'status' }),
  run: (payload) => api('sandbox', { op: 'run', ...payload }),
  read: (runId, name) => api('sandbox', { op: 'read', run_id: runId, name }),
  clear: (runId) => api('sandbox', { op: 'clear', run_id: runId }),
  // Remote SSH (Daytona and other machines). Profiles store host/port/user and
  // an optional key *path*; no key or password ever reaches the browser.
  remoteStatus: (account) => api('sandbox', { op: 'remote_status', account }),
  remoteProfiles: (account) => api('sandbox', { op: 'remote_profiles', account }),
  remoteSave: (account, profile) => api('sandbox', { op: 'remote_save', account, profile }),
  remoteDelete: (account, id) => api('sandbox', { op: 'remote_delete', account, id }),
  remoteTest: (account, profile) => api('sandbox', { op: 'remote_test', account, profile }),
  remoteRun: (account, payload) => api('sandbox', { op: 'remote_run', account, ...payload }),
  // Ask the model for a snippet and hand back the first fenced code block: the
  // "code gen" half of the page, kept separate from running it.
  async generate({ prompt, language = 'node', model, provider, effort }) {
    const out = await chatStream({
      messages: [
        { role: 'system', content: `You write one runnable ${language} program. Reply with the code in a single fenced block and nothing else.` },
        { role: 'user', content: prompt }
      ],
      model, provider, effort, use_mcp: false
    });
    const text = out.text || out.content || '';
    const fence = text.match(/```[\w-]*\n([\s\S]*?)```/);
    return { ok: Boolean(out.ok && (fence || text)), code: (fence ? fence[1] : text).trim(), raw: text, model: out.model };
  }
};

export const modelHealth = {
  list: () => api('model_health', { op: 'list' }),
  clear: (ref) => api('model_health', { op: 'clear', ref }),
  probe: (models, opts = {}) => api('model_health', { op: 'probe', models, ...opts })
};

// REA — Reverse Engineer Anything. `plan` runs REA's own `setup --dry-run`, the
// UI shows it, and `apply` only runs the plan whose id was approved.
export const rea = {
  status: (client) => api('rea', { op: 'status', client }),
  plan: (p = {}) => api('rea', { op: 'plan', ...p }),
  apply: (planId, p = {}) => api('rea', { op: 'apply', plan_id: planId, approve: true, ...p }),
  verify: (p = {}) => api('rea', { op: 'verify', ...p }),
  register: () => api('rea', { op: 'register' }),
  tools: () => api('rea', { op: 'tools' }),
  engines: () => api('rea', { op: 'engines' }),
  run: (tool, args) => api('rea', { op: 'run', tool, args })
};

// Qoder: the Cloud Agents APIs (server-side key) and the local qodercli agent.
export const qoder = {
  status: () => api('qoder', { op: 'status' }),
  repos: () => api('qoder', { op: 'repos' }),
  workflow: (p = {}) => api('qoder', { op: 'action.workflow', ...p }),
  acpProbe: () => api('qoder', { op: 'acp.probe' }),
  acpPrompt: (text, p = {}) => api('qoder', { op: 'acp.prompt', text, ...p }),
  whoami: () => api('qoder', { op: 'cloud.whoami' }),
  identities: (p = {}) => api('qoder', { op: 'cloud.identities', ...p }),
  templates: (p = {}) => api('qoder', { op: 'cloud.templates', ...p }),
  sessions: (p = {}) => api('qoder', { op: 'cloud.sessions', ...p }),
  session: (session_id) => api('qoder', { op: 'cloud.session', session_id }),
  events: (session_id, p = {}) => api('qoder', { op: 'cloud.events', session_id, ...p }),
  send: (session_id, text) => api('qoder', { op: 'cloud.send', session_id, text }),
  stream: (session_id, ms) => api('qoder', { op: 'cloud.stream', session_id, ms })
};

export const skills = {
  list: (p) => api('skills', { op: 'list', ...p }),
  get: (name) => api('skills', { op: 'get', name }),
  resolve: (text) => api('skills', { op: 'resolve', text }),
  // A `.skill` is a ZIP holding `<name>/SKILL.md` — the packaged form the shipped
  // desktop apps use. `archive` inspects one, `install` extracts it into this
  // machine's ~/.codex/skills (local only), `manifest` reads a bundled manifest.
  archive: (file) => api('skills', { op: 'archive', file }),
  install: (file, p = {}) => api('skills', { op: 'install', file, ...p }),
  manifest: (dir) => api('skills', { op: 'manifest', dir }),
  // The registry already scans project, ~/.codex, ~/.claude and ~/.qoder. A
  // caller may add more roots (a Qoder pack checkout, a team skills repo) for
  // this request without writing anything to disk.
  listRoots: (roots = []) => api('skills', { op: 'list', extra_roots: roots })
};

export const workspace = {
  context: (p) => api('workspace', { op: 'context', ...p }),
  set: (p) => api('workspace', { op: 'set', ...p })
};

// The real workspace folder (desktop / local server). Every call carries the
// sidebar's sandbox+approval so the bridge can enforce them server-side;
// `confirm:true` is sent only after the user clicks Allow on a prompt.
export const workspaceFs = {
  status: (p) => api('workspace_fs', { op: 'status', ...p }),
  list: (path, p) => api('workspace_fs', { op: 'list', path, ...p }),
  read: (path, p) => api('workspace_fs', { op: 'read', path, ...p }),
  write: (path, content, p) => api('workspace_fs', { op: 'write', path, content, ...p }),
  mkdir: (path, p) => api('workspace_fs', { op: 'mkdir', path, ...p }),
  rm: (path, p) => api('workspace_fs', { op: 'rm', path, ...p }),
  preview: (path, content, p) => api('workspace_fs', { op: 'preview', path, content, ...p }),
  exec: (command, p) => api('workspace_fs', { op: 'exec', command, ...p })
};

/** Write a Codex-compatible `config.toml` from what this device knows. */
export const exportConfig = (state) => api('export_config', { state });

export const policy = {
  get: () => api('policy', { op: 'get' }),
  set: (patch) => api('policy', { op: 'set', patch })
};

export const extras = (payload) => api('extras', payload);

/**
 * Where a key you type into Settings actually lives:
 *   1. your ACCOUNT (server-side, used by chat/search/image/video for you) — this
 *      is the one that makes a provider work, and it used to be skipped by the
 *      provider cards, which is why a pasted NVIDIA key appeared to do nothing;
 *   2. the desktop keychain, for calls the .exe makes itself;
 *   3. NOT server-global config — that is admin-only (`save_provider_key`) and is
 *      a read-only filesystem on serverless anyway.
 * Returns the scope that succeeded so the UI can say something true.
 */
export async function storeKey(keyEnv, value) {
  const v = String(value || '').trim();
  if (!keyEnv || !v) return { ok: false, error: 'key and value required' };
  const out = { ok: false, scopes: [] };
  try {
    const r = await userKeys.save(keyEnv, v);
    if (r && r.ok !== false) out.scopes.push('account');
    else out.error = r?.error || 'sign in to store your key';
  } catch (e) {
    out.error = e?.status === 401 ? 'sign in first — keys are stored with your account' : String(e.message || e);
  }
  if (hasDesktop() && window.anticodexDesktop.saveKeys) {
    try { await window.anticodexDesktop.saveKeys({ [keyEnv]: v }); out.scopes.push('this device'); } catch { /* optional */ }
  }
  out.ok = out.scopes.length > 0;
  return out;
}
export const userKeys = {
  get: () => api('user_keys', { op: 'get' }),
  save: (key_env, value) => api('user_keys', { op: 'save', key_env, value }),
  remove: (key_env) => api('user_keys', { op: 'delete', key_env })
};
export const updateCheck = () => api('update_check', {});

// --- skills engine ----------------------------------------------------------
// `list` and `resolve` are server-side over the pinned atlas, so the browser never
// re-downloads the 2 MB index just to type in a search box.
export const skillkit = {
  stats: () => api('skillkit', { op: 'stats' }),
  list: (p = {}) => api('skillkit', { op: 'list', ...p }),
  get: (slug) => api('skillkit', { op: 'get', slug }),
  resolve: (text, p = {}) => api('skillkit', { op: 'resolve', text, ...p }),
  ground: (text, p = {}) => api('skillkit', { op: 'ground', text, ...p }),
  scan: (code, p = {}) => api('skillkit', { op: 'scan', code, ...p }),
  sources: () => api('skillkit', { op: 'sources' }),
  installed: () => api('skillkit', { op: 'installed' }),
  export: (slug, p = {}) => api('skillkit', { op: 'export', slug, ...p })
};

// --- Daytona ----------------------------------------------------------------
// In the desktop app these run in the main process: SSH keys stay out of the page,
// and the answer is the same JSON the bridge would have produced.
const desktopDaytona = (op, args) => (typeof window !== 'undefined' && window.anticodexDesktop?.daytona
  ? window.anticodexDesktop.daytona(op, args)
  : api('daytona', { op, ...args }));

export const daytona = {
  status: () => desktopDaytona('status'),
  key: () => desktopDaytona('key'),
  probe: () => desktopDaytona('probe'),
  list: (path) => desktopDaytona('list', { path }),
  read: (path) => desktopDaytona('read', { path }),
  write: (path, content) => desktopDaytona('write', { path, content }),
  exec: (command, p = {}) => desktopDaytona('exec', { command, ...p }),
  anywhere: (command, p = {}) => desktopDaytona('anywhere', { command, ...p }),
  api: (method, p = {}) => api('daytona', { op: 'api', method, ...p }),
  // Save a typed connection to ~/.qoder/daytona.json (local only). The status
  // comes back with it, so the page never renders a stale "not configured".
  configure: (set) => desktopDaytona('config', { set }),
  steps: () => desktopDaytona('steps'),
  provision: (opts = {}) => desktopDaytona('provision', opts),
  diagnose: (opts = {}) => desktopDaytona('diagnose', opts),
  revoke: () => desktopDaytona('revoke')
};


// --- the agent (OpenCode-shaped loop) ---------------------------------------
export const agent = {
  status: (target) => api('agent', { op: 'status', target }),
  tools: (which) => api('agent', { op: 'tools', agent: which }),
  // One-shot: the whole run resolves once. For scripts and tests.
  run: (payload) => api('agent', { op: 'run', ...payload }),
  /**
   * Streamed run. Frames are the loop's own events:
   * session, skills, assistant_delta, tool_start, tool_end, permission, todo,
   * step_limit, done, error. `onEvent` sees every one; the caller renders them.
   */
  stream: async (payload, { onEvent, signal } = {}) => {
    const body = { action: 'agent', op: 'stream', ...payload };
    const token = localStorage.getItem('acx_token');
    if (token) body.token = token;
    if (!body.provider_defs) {
      const defs = localGateways();
      if (defs.length) body.provider_defs = defs;
    }
    const headers = { 'Content-Type': 'application/json', Accept: 'text/event-stream' };
    if (token) headers.Authorization = `Bearer ${token}`;
    const res = await fetch('/api/bridge', { method: 'POST', headers, body: JSON.stringify(body), signal });
    if (!res.ok || !String(res.headers.get('content-type') || '').includes('text/event-stream')) {
      const data = await res.json().catch(() => ({}));
      throw new Error(data.error || `HTTP ${res.status}`);
    }
    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buf = '';
    let text = '';
    let final = null;
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      buf += decoder.decode(value, { stream: true });
      let idx;
      while ((idx = buf.indexOf('\n\n')) !== -1) {
        const block2 = buf.slice(0, idx);
        buf = buf.slice(idx + 2);
        const data = block2.split('\n').filter((l) => l.startsWith('data:')).map((l) => l.slice(5).trim()).join('');
        if (!data) continue;
        let evt;
        try { evt = JSON.parse(data); } catch { continue; }
        if (evt.type === 'assistant_delta') text += (text ? '\n\n' : '') + (evt.text || '');
        if (evt.type === 'done') final = evt;
        if (evt.type === 'error') final = evt;
        try { onEvent?.(evt); } catch { /* a view error must not kill the run */ }
      }
    }
    return final ? { ...final, text: final.text || text } : { type: 'done', text };
  }
};

// --- public-apis (Glasser's replacement) -----------------------------------
export const publicApis = {
  stats: () => api('publicapi', { op: 'stats' }),
  search: (q, opts = {}) => api('publicapi', { op: 'search', q, ...opts }),
  categories: () => api('publicapi', { op: 'categories' }),
  call: (id, opts = {}) => api('publicapi', { op: 'call', id, ...opts })
};

// --- Codex parity map -------------------------------------------------------
export const codexMap = {
  map: () => api('codex_map', { op: 'map' }),
  crate: (name) => api('codex_map', { op: 'crate', name }),
  biggest: (n = 12) => api('codex_map', { op: 'biggest', n })
};

// --- Qoder field guide ------------------------------------------------------
export const fieldKit = () => api('qoder_fieldkit', {});

// --- Library ----------------------------------------------------------------
export const library = {
  list: (p = {}) => api('library', { op: 'list', ...p }),
  summary: () => api('library', { op: 'summary' }),
  kinds: () => api('library', { op: 'kinds' }),
  record: (item) => api('library', { op: 'record', item })
};

// --- thread search ----------------------------------------------------------
// Client-side over the local copy *and* the account copy, because a search that
// only sees the server cannot find the chat you just wrote offline.
export function searchThreads(list, query) {
  const q = String(query || '').trim().toLowerCase();
  if (!q) return [];
  const terms = q.split(/\s+/).filter(Boolean);
  const scored = [];
  for (const t of list || []) {
    if (!t) continue;
    const title = String(t.title || '').toLowerCase();
    const body = (t.messages || []).map((m) => String(m.content || '')).join('\n').toLowerCase();
    let score = 0;
    for (const term of terms) {
      if (title.includes(term)) score += 8;
      if (t.id.toLowerCase().includes(term)) score += 4;
      const hits = body.split(term).length - 1;
      if (hits) score += Math.min(hits, 6);
    }
    if (score > 0) {
      const at = body.indexOf(terms[0]);
      scored.push({
        ...t,
        score,
        snippet: at >= 0 ? body.slice(Math.max(0, at - 50), at + 120).replace(/\s+/g, ' ') : ''
      });
    }
  }
  return scored.sort((a, b) => b.score - a.score).slice(0, 40);
}

/** Escape hatch: call a bridge action by name (used by pages that read one
 *  status endpoint and nothing else, e.g. the install page's release check). */
export const raw = (action, payload = {}) => api(action, payload);

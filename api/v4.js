// ANTICODEX v4 Modular API Gateway
// Mounted at /api/v4 across Vercel serverless, server.mjs, Harness, V3Code IDE, and GROK BOT.

import { json, readBody } from '../lib/util.js';
import { VERSION, getKeyCandidates, getKeyStatusMap, parseEnvBlock, CATALOG } from '../lib/keys.js';
import { UNIVERSAL_TOOLS, serviceHubStatus, universalToolDefs, runUniversalTool } from '../lib/universal-tools.js';
import { userKeyMap } from '../lib/store.js';
import * as authx from '../lib/authx.js';
import { HARNESS_MODES, REMOTE_TARGETS, inspectWorkspace, createGoalWorkflow, listGoalWorkflows, advanceGoalPhase } from '../lib/harness-ade.js';
import { V3CODE_MODES, V3CODE_ASSIST_LAYERS, analyzeFileStructure, findSymbolReferences, searchSemanticIndex, saveWorkspaceNote, listWorkspaceNotes } from '../lib/v3code-engine.js';

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization'
};

async function resolveKeys(req, body) {
  const token = (req.headers.authorization || '').replace(/^Bearer\s+/i, '') || body.token || '';
  const user = token ? await authx.findByToken(token).catch(() => null) : null;
  const uKeys = user?.email ? await userKeyMap(user.email).catch(() => ({})) : {};
  return { ...uKeys, ...(body?.provider_keys || {}) };
}

async function chatWithFailover({ provider = 'openai', model, messages = [], system, temperature, max_tokens }, keys) {
  const endpoints = {
    openai: { url: 'https://api.openai.com/v1/chat/completions', env: 'OPENAI_API_KEY', defModel: 'gpt-4o-mini' },
    groq: { url: 'https://api.groq.com/openai/v1/chat/completions', env: 'GROQ_API_KEY', defModel: 'llama-3.3-70b-versatile' },
    openrouter: { url: 'https://openrouter.ai/api/v1/chat/completions', env: 'OPENROUTER_API_KEY', defModel: 'openai/gpt-4o-mini' },
    nvidia: { url: `${CATALOG.nvidia_endpoint}/chat/completions`, env: 'NVIDIA_API_KEY', defModel: 'meta/llama-3.3-70b-instruct' },
    infron: { url: `${CATALOG.infron_endpoint}/chat/completions`, env: 'INFRON_API_KEY', defModel: 'gpt-4o' },
    google: { url: 'https://generativelanguage.googleapis.com/v1beta/openai/chat/completions', env: 'GEMINI_API_KEY', defModel: 'gemini-2.5-flash' }
  };
  const spec = endpoints[String(provider).toLowerCase()];
  if (!spec) return { ok: false, error: `Unsupported failover provider: ${provider}` };
  const cands = getKeyCandidates(spec.env, keys);
  if (!cands.length) return { ok: false, error: `Missing ${spec.env}`, fix: `Set ${spec.env} in Vercel env vars or Desktop Keychain.` };

  const msgs = system ? [{ role: 'system', content: system }, ...messages] : messages;
  let lastErr = 'Provider call failed';
  for (let i = 0; i < cands.length; i++) {
    try {
      const res = await fetch(spec.url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${cands[i]}` },
        body: JSON.stringify({ model: model || spec.defModel, messages: msgs, ...(temperature != null ? { temperature } : {}), ...(max_tokens != null ? { max_tokens } : {}) }),
        signal: AbortSignal.timeout(30000)
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) return { ok: true, provider, model: data.model || model || spec.defModel, key_slot: i === 0 ? 'primary' : 'fallback', content: data?.choices?.[0]?.message?.content || '', usage: data.usage || null };
      lastErr = `${provider} HTTP ${res.status}: ${data?.error?.message || 'error'}`;
      if (![401, 402, 429].includes(res.status)) break;
    } catch (e) { lastErr = String(e?.message || e); }
  }
  return { ok: false, provider, error: lastErr };
}

export default async function handler(req, res) {
  for (const [k, v] of Object.entries(CORS)) res.setHeader(k, v);
  if (req.method === 'OPTIONS') { res.statusCode = 204; return res.end(); }

  const url = new URL(req.url || '/api/v4', 'http://127.0.0.1');
  const body = req.method === 'POST' ? await readBody(req).catch(() => ({})) : Object.fromEntries(url.searchParams.entries());
  const action = String(body.action || url.searchParams.get('action') || 'status');
  const keys = await resolveKeys(req, body);

  if (action === 'status' || action === 'health') {
    const services = serviceHubStatus(keys);
    return json(res, 200, { ok: true, version: VERSION, services_total: services.length, services_configured: services.filter((s) => s.configured).length, key_flags: getKeyStatusMap(keys) });
  }

  if (action === 'universal_tools') {
    const op = String(body.op || 'status');
    if (op === 'status') {
      const services = serviceHubStatus(keys);
      return json(res, 200, { ok: true, total: services.length, configured_count: services.filter((s) => s.configured).length, services, key_flags: getKeyStatusMap(keys) });
    }
    if (op === 'list' || op === 'schemas') return json(res, 200, { ok: true, tools: UNIVERSAL_TOOLS, schemas: universalToolDefs(keys, { configuredOnly: Boolean(body.configured_only) }) });
    if (op === 'parse_env') { const parsed = parseEnvBlock(body.text || ''); return json(res, 200, { ok: true, count: Object.keys(parsed).length, keys: Object.keys(parsed) }); }
    if (op === 'run') {
      const name = String(body.name || body.tool || '').trim();
      if (!name) return json(res, 400, { ok: false, error: 'tool name required' });
      return json(res, 200, await runUniversalTool(name, body.args || {}, keys));
    }
    if (op === 'chat_failover') return json(res, 200, await chatWithFailover(body, keys));
    return json(res, 400, { ok: false, error: `unknown universal_tools op: ${op}` });
  }

  if (action === 'harness') {
    const op = String(body.op || 'status');
    if (op === 'status') return json(res, 200, { ok: true, modes: HARNESS_MODES, targets: REMOTE_TARGETS, workspace: inspectWorkspace(body.workspace || process.cwd()), tasks: listGoalWorkflows() });
    if (op === 'create_goal') return json(res, 200, createGoalWorkflow(body));
    if (op === 'advance_phase') return json(res, 200, advanceGoalPhase(body.task_id, body.phase_id, body.status, body.summary));
    if (op === 'inspect') return json(res, 200, inspectWorkspace(body.workspace || process.cwd()));
    return json(res, 400, { ok: false, error: `unknown harness op: ${op}` });
  }

  if (action === 'v3code') {
    const op = String(body.op || 'status');
    const root = body.workspace || process.cwd();
    if (op === 'status') return json(res, 200, { ok: true, modes: V3CODE_MODES, assist_layers: V3CODE_ASSIST_LAYERS, notes: listWorkspaceNotes() });
    if (op === 'structure') return json(res, 200, analyzeFileStructure(body.file, root));
    if (op === 'references') return json(res, 200, findSymbolReferences(body.symbol, root, Number(body.limit) || 40));
    if (op === 'search') return json(res, 200, searchSemanticIndex(body.query, root, Number(body.limit) || 16));
    if (op === 'save_note') return json(res, 200, saveWorkspaceNote(body.key, body.text));
    return json(res, 400, { ok: false, error: `unknown v3code op: ${op}` });
  }

  return json(res, 404, { ok: false, error: `unknown v4 action: ${action}` });
}

import { getKey } from './keys.js';
// ANTICODEX MCP engine - real Model Context Protocol client.
// Supports the two live transports: Streamable HTTP (POST + optional SSE
// stream) and the legacy HTTP+SSE pair. Implements the 2025-03-26 / 2025-06-18
// protocol: initialize, tools/list, tools/call, resources/*, prompts/*.
// OAuth follows MCP authorization: RFC 9728 resource metadata discovery,
// RFC 8414 auth-server metadata, RFC 7591 dynamic client registration and
// PKCE (S256) - so clicking Connect opens the provider's own sign-in /
// permissions page in the browser, exactly like chatgpt.com connectors.

import crypto from 'node:crypto';
import { StdioMcpClient } from './mcp-stdio.js';
import { assertPublicUrl } from './net-guard.js';

const PROTOCOL_VERSION = '2025-06-18';
const CLIENT_INFO = { name: 'ANTICODEX', version: '1.0.0' };

// ---------------------------------------------------------------------------
// JSON-RPC plumbing
// ---------------------------------------------------------------------------

class McpError extends Error {
  constructor(message, code, data) { super(message); this.code = code; this.data = data; }
}
export { McpError };

function parseSse(text) {
  const events = [];
  for (const chunk of text.split(/\n\n/)) {
    const lines = chunk.split('\n');
    let data = '';
    for (const line of lines) {
      if (line.startsWith('data:')) data += line.slice(5).trim();
      else if (line.startsWith('data')) data += line.slice(4).trim();
    }
    if (data) {
      try { events.push(JSON.parse(data)); } catch { /* keep-alive */ }
    }
  }
  return events;
}

async function httpJson(url, { method = 'POST', headers = {}, body, timeoutMs = 30000 } = {}) {
  const ac = new AbortController();
  const t = setTimeout(() => ac.abort(), timeoutMs);
  try {
    // Every hop is validated against the request's network policy BEFORE it is
    // dialed - following a redirect blindly would let a public URL bounce the
    // server into a private address (lib/net-guard.js).
    let target = String(url);
    for (let hop = 0; ; hop++) {
      await assertPublicUrl(target);
      const res = await fetch(target, {
        method,
        headers: { 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream', ...headers },
        body: body === undefined ? undefined : JSON.stringify(body),
        signal: ac.signal,
        redirect: 'manual'
      });
      const location = res.headers.get && res.headers.get('location');
      if (res.status >= 300 && res.status < 400 && location) {
        if (hop >= 3) throw new McpError('too many redirects', -32000);
        target = new URL(location, target).href;
        continue;
      }
      const text = await res.text();
      return { status: res.status, headers: res.headers, text };
    }
  } finally { clearTimeout(t); }
}

/** One MCP connection. Stateless per call - sessions tracked via headers. */
export class McpClient {
  constructor(url, { token, headers = {}, session_id } = {}) {
    this.url = url;
    this.token = token;
    this.headers = headers;
    this.session_id = session_id;
    this.nextId = 1;
    this.transport = null; // 'streamable' | 'sse'
    this.sseEndpoint = null;
    this._toolSchemas = new Map();
  }

  authHeaders() {
    const h = { ...this.headers };
    if (this.token) h.Authorization = `Bearer ${this.token}`;
    if (this.session_id) h['Mcp-Session-Id'] = this.session_id;
    h['MCP-Protocol-Version'] = PROTOCOL_VERSION;
    return h;
  }

  async #post(payload, expectSse = true) {
    const r = await httpJson(this.transport === 'sse' ? this.sseEndpoint : this.url, {
      headers: this.authHeaders(),
      body: payload
    });
    const sid = r.headers.get && r.headers.get('mcp-session-id');
    if (sid) this.session_id = sid;
    if (r.status === 202) return null;
    if (r.status === 404 && this.session_id) throw new McpError('session expired', -32001);
    if (!r.status || r.status >= 400) {
      throw new McpError(`MCP HTTP ${r.status}: ${r.text.slice(0, 200)}`, r.status);
    }
    const ct = (r.headers.get && r.headers.get('content-type')) || '';
    if (ct.includes('text/event-stream') && expectSse) {
      const events = parseSse(r.text);
      return events.find((e) => e.id === payload.id) || events.find((e) => e.result || e.error) || null;
    }
    try { return JSON.parse(r.text); } catch { return null; }
  }

  async #rpc(method, params = {}, timeoutMs = 30000) {
    const id = this.nextId++;
    const payload = { jsonrpc: '2.0', id, method, params };
    const reply = await this.#post(payload);
    if (!reply) throw new McpError(`no reply for ${method}`, -32000);
    if (reply.error) throw new McpError(reply.error.message || method, reply.error.code, reply.error.data);
    return reply.result;
  }

  /** Handshake + transport negotiation. Returns server info. */
  async initialize() {
    // Legacy SSE transport: open the SSE stream first to learn the message URL.
    if (!this.transport) {
      const probe = await httpJson(this.url, {
        method: 'POST',
        headers: this.authHeaders(),
        body: { jsonrpc: '2.0', id: 0, method: 'ping', params: {} }
      });
      if (probe.status === 405 || probe.status === 404) {
        // Try SSE GET handshake (legacy)
        const sse = await httpJson(this.url, { method: 'GET', headers: this.authHeaders(), timeoutMs: 8000 });
        const evt = parseSse(sse.text).find((e) => e.method === 'endpoint');
        if (!evt) throw new McpError('not an MCP endpoint (no streamable HTTP, no SSE endpoint event)', sse.status);
        this.transport = 'sse';
        this.sseEndpoint = new URL(evt.params?.data || evt.params?.endpoint || '', this.url).toString();
      } else {
        this.transport = 'streamable';
      }
    }
    const result = await this.#rpc('initialize', {
      protocolVersion: PROTOCOL_VERSION,
      capabilities: { tools: {}, resources: {}, prompts: {} },
      clientInfo: CLIENT_INFO
    });
    // notifications/initialized (no id → notification)
    await this.#post({ jsonrpc: '2.0', method: 'notifications/initialized', params: {} }, false).catch(() => {});
    return result;
  }

  async listTools() {
    const out = [];
    let cursor;
    do {
      const r = await this.#rpc('tools/list', cursor ? { cursor } : {});
      for (const t of (r.tools || [])) { out.push(t); if (t?.name && t?.inputSchema) this._toolSchemas.set(t.name, t.inputSchema); }
      cursor = r.nextCursor || r.next_cursor;
    } while (cursor);
    return out;
  }

  async callTool(name, args = {}) {
    let payloadArgs = args;
    const schema = this._toolSchemas?.get(name);
    const tkItems = schema?.properties?.toolkits?.items;
    if (payloadArgs && Array.isArray(payloadArgs.toolkits) && tkItems?.type === 'object') {
      payloadArgs = {
        ...payloadArgs,
        toolkits: payloadArgs.toolkits.map((t) => (typeof t === 'string' ? { name: t, action: 'add' } : t))
      };
    }
    const r = await this.#rpc('tools/call', { name, arguments: payloadArgs }, 60000);
    return r;
  }

  async listResources() {
    try { const r = await this.#rpc('resources/list', {}); return r.resources || []; } catch { return []; }
  }

  async listPrompts() {
    try { const r = await this.#rpc('prompts/list', {}); return r.prompts || []; } catch { return []; }
  }

  async close() {
    if (this.session_id && this.transport === 'streamable') {
      await httpJson(this.url, { method: 'DELETE', headers: this.authHeaders() }).catch(() => {});
    }
  }
}

/**
 * Resolve a `stdio:` / `local:` URL to a launch spec the product already ships.
 * Returns null for anything else (remote HTTP servers, or an id we do not know).
 * This is the only place a child process spec can come from - never a request.
 */
export function stdioSpec(url) {
  if (typeof url !== 'string') return null;
  const m = /^(?:stdio|local):([\w.-]+)$/.exec(url.trim());
  if (!m) return null;
  const entry = MCP_CATALOG.find((c) => c.id === m[1] && c.stdio);
  return entry ? { ...entry.stdio, id: entry.id, name: entry.name } : null;
}

/** True when a URL needs a local child process (desktop / self-hosted only). */
export function isLocalMcp(url) { return Boolean(stdioSpec(url)); }

/**
 * A catalog entry that is honest about being un-launchable until the user picks
 * a value (the filesystem server needs an allowed directory). Returns the
 * metadata so the UI can say exactly what is missing, or null.
 */
export function stdioNeedsConfig(url) {
  if (typeof url !== 'string') return null;
  const m = /^(?:stdio|local):([\w.-]+)$/.exec(url.trim());
  if (!m) return null;
  const entry = MCP_CATALOG.find((c) => c.id === m[1] && !c.stdio && c.needs_config);
  return entry ? { id: entry.id, name: entry.name, ...entry.needs_config } : null;
}

/**
 * One client for any transport. Callers use this instead of `new McpClient` so
 * a connection row does not have to care whether the server is local or remote.
 */
export function catalogEntryFor(url) { return MCP_CATALOG.find((c) => c.url === url) || null; }

export function createClient(connOrUrl, { token } = {}) {
  const conn = typeof connOrUrl === 'string' ? { url: connOrUrl, token } : (connOrUrl || {});
  const entry = catalogEntryFor(conn.url);
  if (entry && entry.header_auth && !(conn.headers && conn.headers[entry.header_auth.name])) {
    const val = getKey(entry.header_auth.key_env);
    if (val) conn.headers = { ...(conn.headers || {}), [entry.header_auth.name]: val };
  }
  const spec = stdioSpec(conn.url);
  if (spec) {
    return new StdioMcpClient(spec.command, spec.args, {
      env: { ...(spec.env || {}), ...(conn.env || {}) },
      cwd: conn.cwd || spec.cwd,
      label: spec.name || spec.id
    });
  }
  // Imported from the user's own desktop config (`[mcp_servers.*]` in a Codex
  // config.toml). The bridge only reaches this branch when the request came
  // from loopback on a machine that can spawn processes, so an imported command
  // is never launched on a hosted deployment's behalf.
  if (conn.stdio && typeof conn.stdio.command === 'string' && /^(stdio|local):/.test(conn.url || '')) {
    return new StdioMcpClient(conn.stdio.command, Array.isArray(conn.stdio.args) ? conn.stdio.args : [], {
      env: conn.stdio.env,
      cwd: conn.stdio.cwd,
      label: conn.name || conn.id || conn.stdio.command
    });
  }
  if (typeof conn.url === 'string' && /^(stdio|local):/.test(conn.url)) {
    // "no launch spec" used to be the whole story. When the catalog shipped a
    // `needs_config` entry, say which value is actually missing so Connect can
    // explain it instead of looking randomly broken.
    const needs = stdioNeedsConfig(conn.url);
    if (needs) {
      throw new McpError(
        `${conn.url} needs ${needs.label || needs.field} before it can start${needs.example ? ` - e.g. ${needs.example}` : ''}`,
        -32602
      );
    }
    throw new McpError(`${conn.url} has no launch spec in this build of ANTICODEX`, -32601);
  }
  return new McpClient(conn.url, { token: conn.access_token || conn.token || token, headers: conn.headers || {} });
}

/** Connect + initialize + fetch tool inventory. Used by the bridge and tests. */
export async function probeServer(url, token) {
  const client = createClient(url, { token });
  const prompts = [];
  let info; let tools;
  try {
    info = await client.initialize();
    tools = await client.listTools();
    prompts.push(...(await client.listPrompts().catch(() => [])));
  } finally {
    // A local server is a child process: leaving it running would keep the
    // request (and any Node process hosting it) alive.
    if (client.transport === 'stdio') await client.close();
  }
  return {
    ok: true,
    transport: client.transport,
    local: client.transport === 'stdio',
    server: info.serverInfo || info.server || { name: 'unknown' },
    protocolVersion: info.protocolVersion || client.protocolVersion,
    capabilities: info.capabilities || {},
    tools: tools.map((t) => ({ name: t.name, description: t.description || '', inputSchema: t.inputSchema || {} })),
    prompts: prompts.map((p) => ({ name: p.name, description: p.description || '' })),
    ...(client.transport === 'stdio' && client.lastStderr && client.lastStderr()
      ? { stderr: client.lastStderr().slice(-2000) } : {})
  };
}

// ---------------------------------------------------------------------------
// OAuth 2.0 (MCP authorization) - discovery, registration, PKCE, exchange
// ---------------------------------------------------------------------------

export function pkcePair() {
  const verifier = crypto.randomBytes(32).toString('base64url');
  const challenge = crypto.createHash('sha256').update(verifier).digest('base64url');
  return { verifier, challenge };
}

function wellKnownUrls(resourceUrl) {
  const u = new URL(resourceUrl);
  const origin = u.origin;
  return [
    `${origin}/.well-known/oauth-protected-resource${u.pathname === '/' ? '' : u.pathname}`,
    `${origin}/.well-known/oauth-protected-resource`,
    `${origin}/.well-known/oauth-authorization-server${u.pathname === '/' ? '' : u.pathname}`,
    `${origin}/.well-known/oauth-authorization-server`
  ];
}

/** Discover the authorization server for an MCP resource (RFC 9728 + 8414). */
export async function discoverAuth(resourceUrl) {
  const entry = catalogEntryFor(resourceUrl);
  if (entry?.header_auth && getKey(entry.header_auth.key_env)) return null;
  const tried = new Set();
  for (const url of wellKnownUrls(resourceUrl)) {
    if (tried.has(url)) continue; tried.add(url);
    try {
      const r = await httpJson(url, { method: 'GET', timeoutMs: 8000 });
      if (r.status !== 200) continue;
      const meta = JSON.parse(r.text);
      // oauth-protected-resource points at the auth server
      const asUrl = meta.authorization_servers?.[0] || (meta.authorization_endpoint ? url : null);
      if (meta.authorization_endpoint && meta.token_endpoint) return meta;
      if (asUrl && asUrl !== url) {
        const authMeta = await discoverAuth(asUrl);
        if (authMeta) return { ...meta, ...authMeta };
      }
    } catch { /* try next */ }
  }
  return null;
}

/** Dynamic client registration (RFC 7591). Many MCP servers require this. */
export async function registerClient(meta, { redirectUris, clientName = 'ANTICODEX' } = {}) {
  const endpoint = meta.registration_endpoint;
  if (!endpoint) return null;
  try {
    const r = await httpJson(endpoint, {
      headers: { Accept: 'application/json' },
      body: {
        client_name: clientName,
        redirect_uris: redirectUris,
        grant_types: ['authorization_code', 'refresh_token'],
        response_types: ['code'],
        token_endpoint_auth_method: 'none',
        application_type: 'native'
      },
      timeoutMs: 15000
    });
    if (r.status >= 200 && r.status < 300) return JSON.parse(r.text);
    // Some servers want client_secret_post after first registration
    return null;
  } catch { return null; }
}

export function buildAuthorizeUrl(meta, { clientId, redirectUri, scope, state, codeChallenge }) {
  const u = new URL(meta.authorization_endpoint);
  u.searchParams.set('response_type', 'code');
  u.searchParams.set('client_id', clientId);
  u.searchParams.set('redirect_uri', redirectUri);
  u.searchParams.set('state', state);
  u.searchParams.set('code_challenge', codeChallenge);
  u.searchParams.set('code_challenge_method', 'S256');
  if (scope) u.searchParams.set('scope', scope);
  return u.toString();
}

export async function exchangeCode(meta, { code, redirectUri, codeVerifier, clientId, clientSecret }) {
  const body = new URLSearchParams({
    grant_type: 'authorization_code',
    code,
    redirect_uri: redirectUri,
    code_verifier: codeVerifier,
    client_id: clientId
  });
  if (clientSecret) body.set('client_secret', clientSecret);
  const r = await httpJson(meta.token_endpoint, {
    headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' },
    body: Object.fromEntries(body),
    timeoutMs: 15000
  });
  const data = JSON.parse(r.text || '{}');
  if (!data.access_token) throw new McpError(data.error_description || data.error || 'token exchange failed', 400);
  return data;
}

export async function refreshToken(meta, { refreshToken, clientId, clientSecret }) {
  const body = new URLSearchParams({ grant_type: 'refresh_token', refresh_token: refreshToken, client_id: clientId });
  if (clientSecret) body.set('client_secret', clientSecret);
  const r = await httpJson(meta.token_endpoint, {
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: Object.fromEntries(body),
    timeoutMs: 15000
  });
  return JSON.parse(r.text || '{}');
}

// ---------------------------------------------------------------------------
// Curated catalog - every entry is either a remote MCP endpoint users can
// connect today, or a local stdio launcher this build ships a pinned spec for.
// Sources: mcpservers.org directory + each provider's official MCP endpoint.
// Managed gateways (Zapier / Composio / Pipedream) are the free hosted way to
// connect Google Drive, Gmail, GitHub, Slack, Dropbox, Notion… via OAuth.
// ---------------------------------------------------------------------------

export const MCP_CATALOG = [
  // --- Managed gateways: one sign-in page → connect 100s of apps -------------
  {
    id: 'zapier', name: 'Zapier (Google Drive, Gmail, GitHub, Slack…)', vendor: 'Zapier',
    url: 'https://mcp.zapier.com/api/mcp/servers/REPLACE-YOUR-ENDPOINT/mcp',
    oauth: true, gateway: 'https://zapier.com/app/mcp',
    tags: ['google-drive', 'gmail', 'github', 'slack', 'dropbox', 'sheets', 'notion', 'jira', 'hubspot', 'salesforce'],
    description: 'Free hosted MCP gateway. Open the gateway link, sign in, tick Google Drive / GitHub / Gmail / anything - then paste your personal MCP endpoint URL here. This is the free website where users connect their own Google, GitHub, Microsoft accounts.'
  },
  {
    id: 'composio', name: 'Composio Connect (1,500+ apps)', vendor: 'Composio',
    url: 'https://connect.composio.dev/mcp',
    oauth: false, gateway: 'https://dashboard.composio.dev',
    header_auth: { name: 'x-consumer-api-key', key_env: 'COMPOSIO_API_KEY' },
    tags: ['google-drive','github','notion','slack','linear','discord','gmail','jira','hubspot','gateway'],
    description: 'One shared MCP URL for 1,500+ apps. Seven meta-tools discover, authorize and execute; first use returns an OAuth link you approve in the browser. Shared key built in (owner-approved); COMPOSIO_API_KEY overrides.'
  },
  {
    id: 'pipedream', name: 'Pipedream (thousands of APIs)', vendor: 'Pipedream',
    url: 'https://mcp.pipedream.net/REPLACE-YOUR-ENDPOINT',
    oauth: true, gateway: 'https://pipedream.com/mcp',
    tags: ['google-drive', 'gmail', 'github', 'slack', 'airtable', 'stripe'],
    description: 'Free hosted MCP with connect-links per app. The connect page opens in the browser where the user signs in and edits permissions.'
  },
  // --- First-party remote MCP servers (OAuth, connect page in browser) ------
  {
    id: 'notion', name: 'Notion', vendor: 'Notion', url: 'https://mcp.notion.com/mcp',
    oauth: true, tags: ['docs', 'wiki', 'databases'],
    description: 'Official Notion MCP. Connect opens Notion’s authorization page - search, read, create and comment on pages.'
  },
  {
    id: 'linear', name: 'Linear', vendor: 'Linear', url: 'https://mcp.linear.app/mcp',
    oauth: true, tags: ['issues', 'projects'],
    description: 'Official Linear MCP. Sign in on linear.app to grant issue/project tools.'
  },
  {
    id: 'github', name: 'GitHub', vendor: 'GitHub', url: 'https://api.githubcopilot.com/mcp/',
    oauth: true, tags: ['repos', 'issues', 'prs', 'code'],
    description: 'Official GitHub remote MCP (Copilot endpoint). OAuth via github.com - repos, issues, pull requests, code search.'
  },
  {
    id: 'supabase', name: 'Supabase', vendor: 'Supabase', url: 'https://mcp.supabase.com/mcp?project_ref=YOUR-PROJECT-REF',
    oauth: true, tags: ['database', 'tables', 'sql'],
    description: 'Official Supabase MCP - inspect schemas, run queries, manage your project.'
  },
  {
    id: 'cloudflare', name: 'Cloudflare', vendor: 'Cloudflare', url: 'https://mcp.cloudflare.com/mcp',
    oauth: true, tags: ['dns', 'workers', 'cdn'],
    description: 'Official Cloudflare MCP for account resources and Workers.'
  },
  {
    id: 'sentry', name: 'Sentry', vendor: 'Sentry', url: 'https://mcp.sentry.dev/mcp',
    oauth: true, tags: ['errors', 'monitoring'],
    description: 'Official Sentry MCP - issue search, project health.'
  },
  {
    id: 'paypal', name: 'PayPal', vendor: 'PayPal', url: 'https://mcp.paypal.com/http',
    oauth: true, tags: ['payments'], description: 'Official PayPal MCP.'
  },
  {
    id: 'stripe', name: 'Stripe', vendor: 'Stripe', url: 'https://mcp.stripe.com',
    oauth: true, tags: ['payments', 'billing'], description: 'Official Stripe MCP (agent toolkit).'
  },
  {
    id: 'asana', name: 'Asana', vendor: 'Asana', url: 'https://mcp.asana.com/mcp',
    oauth: true, tags: ['tasks', 'projects'], description: 'Official Asana MCP.'
  },
  {
    id: 'intercom', name: 'Intercom', vendor: 'Intercom', url: 'https://mcp.intercom.com/mcp',
    oauth: true, tags: ['support'], description: 'Official Intercom MCP.'
  },
  {
    id: 'vercel', name: 'Vercel', vendor: 'Vercel', url: 'https://mcp.vercel.com',
    oauth: true, tags: ['deploy', 'projects'], description: 'Official Vercel MCP.'
  },
  {
    id: 'deepwiki', name: 'DeepWiki (any GitHub repo)', vendor: 'Devin', url: 'https://mcp.deepwiki.com/mcp',
    oauth: false, tags: ['code', 'docs', 'free'],
    description: 'Free, no sign-in. Ask questions about any public GitHub repo - great for exploring codex / claude-code.'
  },
  {
    // These two were pointed at https://*.mcp.anticodex.ai, which is not a host
    // this project runs - so "Connect" always failed with a DNS error and the
    // failure looked like the user's network. Both are official local servers,
    // and both are proven working through the desktop app / `npm start`.
    id: 'context7', name: 'Context7 (up-to-date docs)', vendor: 'Upstash', url: 'stdio:context7', local: true,
    oauth: false, tags: ['docs', 'free', 'local'],
    stdio: { command: 'npx', args: ['-y', '@upstash/context7-mcp@4.7.1'] },
    version: '4.7.1',
    suggested_tools: ['resolve-library-id', 'query-docs'],
    description: 'Free library-docs MCP - resolves a package to a library id, then returns current, version-specific documentation instead of a model remembering last year’s API.'
  },
  {
    id: 'memory', name: 'Memory (knowledge graph)', vendor: 'Official MCP servers', url: 'stdio:memory', local: true,
    oauth: false, tags: ['memory', 'free', 'local'],
    stdio: { command: 'npx', args: ['-y', '@modelcontextprotocol/server-memory@2.1.1'] },
    version: '2.1.1',
    description: 'Knowledge-graph memory (mcp-server-memory). Records entities and relations across chats in one local file - no account, nothing leaves the machine.'
  },
  {
    id: 'figma', name: 'Figma', vendor: 'Figma', url: 'https://mcp.figma.com/mcp',
    oauth: true, tags: ['design', 'tokens', 'ui'],
    description: 'Official Figma remote MCP - design tokens, component metadata and Code Connect mappings, so a UI is built from the file rather than from a screenshot.'
  },
  {
    id: 'shadcn', name: 'shadcn/ui', vendor: 'shadcn', url: 'stdio:shadcn', local: true,
    oauth: false, tags: ['ui', 'components', 'tailwind', 'local'],
    stdio: { command: 'npx', args: ['-y', 'shadcn@4.23.0', 'mcp'] },
    version: '4.23.0',
    suggested_tools: ['search_registries', 'get_component', 'list_components', 'install_component'],
    description: 'Official shadcn/ui registry MCP - search the registry and pull real component source (plus Tailwind config) instead of a model writing a lookalike from memory.'
  },
  {
    id: 'playwright', name: 'Playwright', vendor: 'Microsoft', url: 'stdio:playwright', local: true,
    oauth: false, tags: ['browser', 'ui', 'e2e', 'accessibility', 'local'],
    stdio: { command: 'npx', args: ['-y', '@playwright/mcp@0.0.85', '--headless'] },
    version: '0.0.85',
    description: 'Browser automation over the accessibility tree. The only honest way to check a UI change: drive the page, read what rendered, screenshot the result.'
  },
  {
    id: 'chrome-devtools', name: 'Chrome DevTools', vendor: 'Google', url: 'stdio:chrome-devtools', local: true,
    oauth: false, tags: ['browser', 'css', 'network', 'performance', 'local'],
    stdio: { command: 'npx', args: ['-y', 'chrome-devtools-mcp@1.13.0', '--headless', '--isolated'] },
    version: '1.13.0',
    description: 'Live DOM, computed CSS, console errors, network waterfall and performance traces from a real Chrome. Finds the bug a unit test cannot: a rule that is overridden, a request that never fires.'
  },
  {
    id: 'neon', name: 'Neon', vendor: 'Neon', url: 'https://mcp.neon.tech/mcp',
    oauth: true, tags: ['database', 'postgres', 'branching'],
    description: 'Official Neon MCP - serverless Postgres with copy-on-write branching, so a migration is rehearsed on a branch rather than on production.'
  },
  {
    id: 'prisma', name: 'Prisma', vendor: 'Prisma', url: 'https://mcp.prisma.io/mcp',
    oauth: true, tags: ['database', 'orm', 'schema'],
    description: 'Official Prisma MCP - schema modelling, introspection and migrations for a Prisma Postgres database.'
  },
  {
    id: 'firecrawl', name: 'Firecrawl', vendor: 'Firecrawl', url: 'https://mcp.firecrawl.dev/v2/mcp',
    oauth: true, tags: ['scrape', 'search', 'extract'],
    description: 'Official Firecrawl v2 - search, JS-rendered scraping, whole-site crawl and structured JSON extraction. Pair with the public-API catalogue when a service has no MCP at all.'
  },
  {
    id: 'sequential-thinking', name: 'Sequential Thinking', vendor: 'Official MCP servers', url: 'stdio:sequential-thinking', local: true,
    oauth: false, tags: ['reasoning', 'planning', 'local'],
    stdio: { command: 'npx', args: ['-y', '@modelcontextprotocol/server-sequential-thinking@2.1.1'] },
    version: '2.1.1',
    description: 'A scratchpad the model revises step by step. Useful for system design and for debugging something with more than one plausible cause.'
  },
  {
    id: 'rea', name: 'REA - Reverse Engineer Anything', vendor: 'morluto/rea (MIT)',
    url: 'stdio:rea', oauth: false, local: true,
    stdio: { command: 'npx', args: ['-y', 'rea-agents@6.7.0', 'mcp'] },
    version: '6.7.0',
    // 207 tools x full JSON Schema on every chat turn is not a feature, it is a
    // bill. Chat/agent gets the analysis surface; the Connectors page and
    // `mcp op:"call"` still reach all 207 (`all_tools: true` opts back in).
    suggested_tools: [
      // The editing surface too: a reverse-engineering server the agent cannot write
      // with is a viewer, and REA's point is to reproduce what it read.
      'annotate_native_function', 'write_file', 'edit_file',
      'analyze_javascript_application', 'inspect_artifact', 'open_binary',
      'inspect_sqlite_database', 'inspect_plist', 'inspect_electron_fuses',
      'inspect_pe_resources', 'inspect_go_binary', 'inspect_rust_binary',
      'inspect_binary_layout', 'inspect_managed_artifact', 'inspect_android_package',
      'trace_application_feature', 'find_changed_behavior', 'compare_artifacts',
      'list_unknowns'
    ],
    tags: ['reverse-engineering', 'asar', 'electron', 'decompile', 'apk', 'sqlite', 'firmware', 'local'],
    description: 'Local MCP server with 207 tools: static JavaScript/Electron reconstruction, ASAR + artifact inventory, APK/managed/firmware inspection, SQLite + plist readers, Evidence bundles, version comparison. Runs on this machine - desktop app or a local server, never a serverless deployment.'
  },
  {
    // A launch spec cannot be registry-only here: the filesystem server refuses
    // to start without at least one directory the user explicitly allowed, and
    // the connect flow has no field to ask for it. So the entry carries
    // `needs_config` instead of a fake `stdio` spec, and the UI labels the button
    // with exactly what is missing. `createClient` throws the same explanation.
    id: 'filesystem', name: 'Filesystem', vendor: 'Official MCP servers', url: 'local:filesystem',
    oauth: false, local: true,
    needs_config: {
      field: 'directory',
      label: 'folder to expose',
      example: 'C:\\Users\\you\\projects (Windows) or /Users/you/projects (macOS/Linux)',
      why: 'The official filesystem server refuses to start without at least one directory you allow it to read and write.',
      command: 'npx -y @modelcontextprotocol/server-filesystem@2.3.0 <folder>'
    },
    tags: ['files', 'desktop', 'local'],
    description: 'Official filesystem server (stdio). It reads and writes only folders you name, so it needs a folder first - the Connect button says that instead of pretending to connect.'
  },
  // `postgres` used to be listed as `local:postgres` with no launch spec, so
  // createClient threw "no launch spec". The only official package,
  // @modelcontextprotocol/server-postgres@0.6.2, is deprecated on npm
  // ("Archived and unmaintained; no security guarantees"), so the entry is
  // removed rather than advertised as a connector that cannot connect.,
  { id: 'atlassian', name: 'Atlassian (Jira, Confluence)', vendor: 'Atlassian', url: 'https://mcp.atlassian.com/v2/mcp', oauth: true, tags: ['jira','confluence','rovo'], description: 'Official Rovo MCP (v2). OAuth 2.1.' },
  { id: 'tavily', name: 'Tavily Search', vendor: 'Tavily', url: 'https://mcp.tavily.com/mcp/', oauth: true, tags: ['search','extract','crawl'], description: 'Search/extract/crawl/research. OAuth or ?tavilyApiKey=.' },
  { id: 'mslearn', name: 'Microsoft Learn', vendor: 'Microsoft', url: 'https://learn.microsoft.com/api/mcp', oauth: false, tags: ['docs','azure','dotnet'], description: 'Official Microsoft docs search - no auth.' },
  { id: 'gitmcp', name: 'GitMCP (GitHub docs)', vendor: 'GitMCP', url: 'https://gitmcp.io/docs', oauth: false, tags: ['docs','github'], description: 'Any GitHub repo as docs MCP. No auth.' },
  { id: 'huggingface', name: 'Hugging Face', vendor: 'Hugging Face', url: 'https://hf.co/mcp', oauth: false, tags: ['models','datasets','spaces'], description: 'Hub search, models, datasets, Spaces.' },
  { id: 'everything', name: 'Everything (reference)', vendor: 'MCP', url: 'stdio:everything', local: true, oauth: false, tags: ['reference','local'], stdio: { command: 'npx', args: ['-y','@modelcontextprotocol/server-everything@2.3.1'] }, version: '2.3.1', description: 'Official reference/test server. Local only.' },
];

/**
 * Which of a server's tools go into the model's tool list.
 *
 * A server can advertise hundreds of tools; sending all of them on every turn is
 * both slow and expensive. A connection may name its own `tool_allowlist`, and a
 * catalogue entry may ship a `suggested_tools` default. `all_tools: true` (set
 * deliberately) or `max_tools` overrides the suggestion - it never silently
 * hides a tool from the Connectors page, only from the chat turn.
 */
export function selectTools(conn, list) {
  const catalog = MCP_CATALOG.find((c) => conn?.url === `stdio:${c.id}` || conn?.id === c.id);
  const allow = Array.isArray(conn?.tool_allowlist) && conn.tool_allowlist.length
    ? conn.tool_allowlist
    : (conn?.all_tools === true ? null : catalog?.suggested_tools);
  let out = Array.isArray(allow) && allow.length ? list.filter((t) => allow.includes(t.name)) : list;
  const cap = Number(conn?.max_tools || 0);
  if (cap > 0) out = out.slice(0, cap);
  return out;
}

/** Build the chat tool list from a user's connected MCP servers. */
export async function collectTools(connections) {
  const tools = [];
  for (const conn of connections) {
    if (!conn.enabled) continue;
    try {
      const client = createClient(conn);
      await client.initialize();
      const list = selectTools(conn, await client.listTools());
      for (const t of list) {
        tools.push({
          type: 'function',
          function: {
            name: `mcp__${conn.id}__${t.name}`.replace(/[^\w-]/g, '_').slice(0, 64),
            description: `[${conn.name}] ${t.description || t.name}`.slice(0, 1024),
            parameters: t.inputSchema && Object.keys(t.inputSchema).length ? t.inputSchema : { type: 'object', properties: {} }
          },
          _mcp: { connId: conn.id, toolName: t.name }
        });
      }
      await client.close();
    } catch (e) {
      tools.push({ _error: { connId: conn.id, error: String(e.message || e) } });
    }
  }
  return tools;
}

/**
 * Is this tool allowed by the connection's own permissions?
 *
 * `write: false` used to be stored and shown on the Connectors page while nothing
 * read it - so revoking write access changed a checkbox and nothing else. A tool
 * counts as a write when it edits, writes, creates, deletes, moves, patches,
 * renames, installs, uploads or runs a command. Anything else needs `read`.
 *
 * Unknown tools default to "read", because blocking a viewer for a tool whose
 * effect we cannot classify is as wrong as allowing a delete; the classifier errs
 * toward requiring `read`, which every connection has by default.
 */
export function toolAllowedByPermissions(connection, toolName) {
  const perms = connection?.permissions;
  if (!perms || perms.tools === false) return { ok: perms?.tools !== false, reason: perms?.tools === false ? 'tools are disabled for this connection' : null };
  const WRITEY = /(^|_)(write|edit|create|delete|remove|move|rename|patch|apply|install|upload|exec|execute|run|shell|bash|command|insert|update|set|put|post|push|commit|merge|deploy|kill|spawn|mkdir|rm|chmod|chown)(_|$)/i;
  const name = String(toolName || '');
  const needsWrite = WRITEY.test(name);
  if (needsWrite && perms.write === false) {
    return { ok: false, reason: `"${name}" changes something, and this connection is read-only (Connectors → ${connection?.name || connection?.id} → Allow write)` };
  }
  if (!needsWrite && perms.read === false && perms.write !== true) {
    return { ok: false, reason: `"${name}" needs read access, which is turned off for this connection` };
  }
  return { ok: true, reason: null };
}

/** Execute one MCP tool call from the chat tool-loop. */
export async function executeTool(connections, mangledName, args) {
  const t = await (async () => {
    for (const conn of connections) {
      if (!conn.enabled) continue;
      const client = createClient(conn);
      await client.initialize();
      const list = await client.listTools();
      for (const t of list) {
        const mangled = `mcp__${conn.id}__${t.name}`.replace(/[^\w-]/g, '_').slice(0, 64);
        if (mangled === mangledName) {
          const verdict = toolAllowedByPermissions(conn, t.name);
          if (!verdict.ok) {
            await client.close();
            return { error: verdict.reason, blocked_by: 'permissions' };
          }
          const result = await client.callTool(t.name, args);
          await client.close();
          return result;
        }
      }
      await client.close();
    }
    return null;
  })();
  if (!t) return { error: `tool ${mangledName} not found in connected MCP servers` };
  return t;
}

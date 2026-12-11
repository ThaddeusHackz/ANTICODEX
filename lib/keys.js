// ANTICODEX - key & runtime configuration.
// Resolution order per key: (1) request/desktop keychain, (2) process.env,
// (3) admin-managed runtime config (data/config.json), (4) hardcoded slots below.
// All secret slots stay empty in public source per AGENTS.md; production secrets
// live in encrypted host env vars and desktop keys live in the shared OS keychain.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DATA_DIR = process.env.ANTICODEX_DATA || path.resolve(__dirname, '../data');
const CONFIG_FILE = path.join(DATA_DIR, 'config.json');

export const HARDCODED = {
  // Composio Connect (configured via COMPOSIO_API_KEY env or Admin -> Keys)
  COMPOSIO_API_KEY: '',
  // search
  TAVILY_API_KEY: '',
  EXA_API_KEY: '',
  // media & storage
  CF_ACCOUNT_ID: '',
  CF_API_TOKEN: '',
  CLOUDFLARE_API_TOKEN: '',
  CF_R2_ACCESS_KEY_ID: '',
  CF_R2_SECRET_ACCESS_KEY: '',
  CF_R2_ENDPOINT: '',
  MINIMAX_API_KEY: '',
  MINIMAX_GROUP_ID: '',
  // voice / images / real-world intelligence & data services
  ELEVENLABS_API_KEY: '',
  UNSPLASH_ACCESS_KEY: '',
  OPENWEATHER_API_KEY: '',
  WINDY_API_KEY: '',
  YOUTUBE_API_KEY: '',
  YOUTUBE_CACHE_SECONDS: '10800',
  OPENSKY_CLIENT_ID: '',
  OPENSKY_CLIENT_SECRET: '',
  OPENSKY_BBOX: '-10,-30,70,60',
  AISSTREAM_API_KEY: '',
  ACLED_EMAIL: '',
  ACLED_PASSWORD: '',
  EIA_API_KEY: '',
  FINNHUB_API_KEY: '',
  FRED_API_KEY: '',
  NASA_FIRMS_API_KEY: '',
  FIRMS_AREA: 'world',
  FIRMS_CACHE_SECONDS: '3600',
  FIRMS_SOURCES: 'VIIRS_SNPP_NRT,MODIS_NRT',
  NEWS_API_KEY: '',
  ENABLE_VOICE: 'true',
  ENABLE_AGENT_MODE: 'true',
  TRUST_PROXY: '1',
  SITE_URL: 'https://anticodex.vercel.app',
  // persistent serverless stores
  SUPABASE_URL: '',
  SUPABASE_ANON_KEY: '',
  SUPABASE_SERVICE_ROLE_KEY: '',
  UPSTASH_REDIS_REST_URL: '',
  UPSTASH_REDIS_REST_TOKEN: '',
  // providers (see lib/catalog.js for the full directory)
  NVIDIA_API_KEY: '',
  OPENAI_API_KEY: '',
  OPENAI_API_KEY_FALLBACK: '',
  ANTHROPIC_API_KEY: '',
  GEMINI_API_KEY: '',
  XAI_API_KEY: '',
  MISTRAL_API_KEY: '',
  DEEPSEEK_API_KEY: '',
  NUMES_API_KEY: '',
  MOONSHOT_API_KEY: '',
  ZAI_API_KEY: '',
  DASHSCOPE_API_KEY: '',
  ARK_API_KEY: '',
  MINIMAX_CHAT_API_KEY: '',
  HUNYUAN_API_KEY: '',
  META_API_KEY: '',
  OPENROUTER_API_KEY: '',
  GROQ_API_KEY: '',
  GROQ_API_KEY_FALLBACK: '',
  INFRON_API_KEY: '',
  TOGETHER_API_KEY: '',
  FIREWORKS_API_KEY: '',
  CEREBRAS_API_KEY: '',
  COHERE_API_KEY: '',
  PERPLEXITY_API_KEY: '',
  THINKING_MACHINES_API_KEY: '',
  ATRIA_API_KEY: '',
  EXPLABS_API_KEY: '',
  AZURE_OPENAI_API_KEY: '',
  // auth
  GITHUB_CLIENT_ID: '',
  GITHUB_CLIENT_SECRET: '',
  AUTH_REDIRECT: '',
  AUTH_STATE_SECRET: '',
  JWT_SECRET: '',
  REQUIRE_EMAIL_VERIFICATION: '',
  EXPOSE_RESET_CODES: '',
  // owner bootstrap account
  OWNER_EMAIL: '',
  OWNER_PASSWORD: '',
  OWNER_NAME: 'Thaddeus',
  OWNER_ROLE: 'admin',
  // admin console
  ADMIN_USERNAME: '',
  ADMIN_PASSWORD: '',
  ADMIN_SESSION_SECRET: ''
};

let runtimeConfig = null;
function loadRuntime() {
  if (runtimeConfig) return runtimeConfig;
  try {
    runtimeConfig = JSON.parse(fs.readFileSync(CONFIG_FILE, 'utf8'));
  } catch {
    runtimeConfig = {};
  }
  return runtimeConfig;
}

export function saveRuntime(patch) {
  const cur = loadRuntime();
  runtimeConfig = { ...cur, ...patch };
  fs.mkdirSync(DATA_DIR, { recursive: true });
  fs.writeFileSync(CONFIG_FILE, JSON.stringify(runtimeConfig, null, 2));
  return runtimeConfig;
}

function readSingle(name) {
  return process.env[name] || loadRuntime()[name] || HARDCODED[name] || '';
}

const KEY_ALIASES = {
  OPENAI_API_KEY: ['OPENAI_API_KEY_FALLBACK', 'AI_API_KEY'],
  GROQ_API_KEY: ['GROQ_API_KEY_FALLBACK'],
  CF_API_TOKEN: ['CLOUDFLARE_API_TOKEN'],
  CLOUDFLARE_API_TOKEN: ['CF_API_TOKEN']
};

export function getKey(name) {
  const direct = readSingle(name);
  if (direct) return direct;
  const aliases = KEY_ALIASES[name] || [];
  for (const alt of aliases) {
    const v = readSingle(alt);
    if (v) return v;
  }
  return '';
}

export function getKeyCandidates(name, override = {}) {
  const names = [name, `${name}_FALLBACK`, ...(KEY_ALIASES[name] || [])];
  const seen = new Set();
  const out = [];
  for (const n of names) {
    if (seen.has(n)) continue;
    seen.add(n);
    const v = String((override && override[n]) || readSingle(n) || '').trim();
    if (v && !out.includes(v)) out.push(v);
  }
  return out;
}

export function parseEnvBlock(raw) {
  const out = {};
  const ENV_RE = /^[A-Z][A-Z0-9_]{1,60}$/;
  const lines = String(raw || '').split(/\r?\n/);
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eq = trimmed.indexOf('=');
    if (eq <= 0) continue;
    const key = trimmed.slice(0, eq).replace(/^export\s+/i, '').trim();
    if (!ENV_RE.test(key)) continue;
    let val = trimmed.slice(eq + 1).trim();
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
      val = val.slice(1, -1);
    }
    if (!val) continue;
    if (out[key] && (key === 'OPENAI_API_KEY' || key === 'GROQ_API_KEY') && !out[`${key}_FALLBACK`]) {
      out[`${key}_FALLBACK`] = val;
    } else {
      out[key] = val;
    }
  }
  return out;
}

export function getKeyStatusMap(override = {}) {
  const status = {};
  for (const k of Object.keys(HARDCODED)) {
    status[k] = getKeyCandidates(k, override).length > 0;
  }
  return status;
}

export const DATA_PATH = DATA_DIR;

export const VERSION = '3.2.1';

export const CATALOG = {
  nvidia_endpoint: 'https://integrate.api.nvidia.com/v1',
  infron_endpoint: 'https://api.infron.ai/v1',
  search: { tavily: 'https://api.tavily.com/search', exa: 'https://api.exa.ai/search' },
  flux: 'https://api.cloudflare.com/client/v4/accounts/{account}/ai/run/@cf/black-forest-labs/flux-1-schnell',
  flux_pro: 'https://api.cloudflare.com/client/v4/accounts/{account}/ai/run/@cf/black-forest-labs/flux-1-dev',
  elevenlabs: 'https://api.elevenlabs.io/v1',
  unsplash: 'https://api.unsplash.com',
  minimax: {
    video: 'https://api.minimax.io/v1/video_generation',
    query: 'https://api.minimax.io/v1/query/video_generation',
    models: ['MiniMax-Hailuo-2.3', 'MiniMax-Hailuo-02', 'minimax-h3']
  }
};

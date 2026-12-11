// ANTICODEX Universal Tools Hub
// Exposes 20 real-world APIs (search, media, voice/TTS, STT, cloud storage,
// finance, macroeconomics, energy, global news, weather, aviation, maritime,
// satellite fire telemetry, conflict events, Infron inference, and video search)
// as callable tools for ANY AI model across Web, Harness, V3Code IDE, and GROK BOT.

import { getKey, getKeyCandidates, CATALOG } from './keys.js';
import { webSearch } from './search.js';
import { generateImage } from './flux.js';

const TIMEOUT_MS = 12000;

function pickKey(name, keys = {}) {
  const cands = getKeyCandidates(name, keys);
  return cands[0] || '';
}

async function fetchJson(url, opts = {}) {
  const res = await fetch(url, { ...opts, signal: AbortSignal.timeout(opts.timeout || TIMEOUT_MS) });
  const text = await res.text();
  let data = null;
  try { data = JSON.parse(text); } catch { data = { raw: text.slice(0, 1200) }; }
  return { ok: res.ok, status: res.status, data, text };
}

export const UNIVERSAL_TOOLS = [
  { name: 'web_search_tavily', label: 'Tavily Web Search', domain: 'research', category: 'Autonomous Agents & Workflow Automation', required_keys: ['TAVILY_API_KEY'], read_only: true, description: 'Search the live web with Tavily and return grounded snippets, URLs, and a direct answer.', parameters: { type: 'object', properties: { query: { type: 'string' }, max_results: { type: 'number' } }, required: ['query'] } },
  { name: 'stock_images_unsplash', label: 'Unsplash Visual Search', domain: 'visual', category: 'Visual & Design Generation', required_keys: ['UNSPLASH_ACCESS_KEY'], read_only: true, description: 'Search high-resolution photography on Unsplash with attribution and direct image URLs.', parameters: { type: 'object', properties: { query: { type: 'string' }, per_page: { type: 'number' }, orientation: { type: 'string', enum: ['landscape', 'portrait', 'squarish'] } }, required: ['query'] } },
  { name: 'image_generate_flux', label: 'Cloudflare Flux Image Generation', domain: 'visual', category: 'Visual & Design Generation', required_keys: ['CF_ACCOUNT_ID', 'CF_API_TOKEN'], read_only: false, description: 'Generate original images using Cloudflare Workers AI Flux Schnell or Flux Dev.', parameters: { type: 'object', properties: { prompt: { type: 'string' }, pro: { type: 'boolean' } }, required: ['prompt'] } },
  { name: 'voice_tts_elevenlabs', label: 'ElevenLabs Text-to-Speech', domain: 'audio', category: 'Audio, Voice & Music', required_keys: ['ELEVENLABS_API_KEY'], read_only: true, description: 'Synthesize expressive speech audio from text via ElevenLabs TTS.', parameters: { type: 'object', properties: { text: { type: 'string' }, voice_id: { type: 'string' }, model_id: { type: 'string' } }, required: ['text'] } },
  { name: 'voice_list_elevenlabs', label: 'ElevenLabs Voices Directory', domain: 'audio', category: 'Audio, Voice & Music', required_keys: ['ELEVENLABS_API_KEY'], read_only: true, description: 'List available voices on the configured ElevenLabs account.', parameters: { type: 'object', properties: {} } },
  { name: 'audio_transcribe_whisper', label: 'OpenAI Whisper Transcription', domain: 'audio', category: 'Audio, Voice & Music', required_keys: ['OPENAI_API_KEY'], read_only: true, description: 'Transcribe base64 audio using OpenAI Whisper STT with automatic fallback key rotation.', parameters: { type: 'object', properties: { audio_base64: { type: 'string' }, filename: { type: 'string' }, language: { type: 'string' } }, required: ['audio_base64'] } },
  { name: 'cloud_r2_status', label: 'Cloudflare R2 Object Storage', domain: 'infra', category: 'Developer Infrastructure & Model Hubs', required_keys: ['CF_R2_ACCESS_KEY_ID', 'CF_R2_SECRET_ACCESS_KEY', 'CF_R2_ENDPOINT'], read_only: true, description: 'Inspect configured Cloudflare R2 S3-compatible storage endpoint and token status.', parameters: { type: 'object', properties: {} } },
  { name: 'finance_quote_finnhub', label: 'Finnhub Market Quote', domain: 'finance', category: 'Specialized Industry & Scientific AI', required_keys: ['FINNHUB_API_KEY'], read_only: true, description: 'Fetch real-time stock, ETF, or index quote via Finnhub.', parameters: { type: 'object', properties: { symbol: { type: 'string' } }, required: ['symbol'] } },
  { name: 'finance_news_finnhub', label: 'Finnhub Financial News', domain: 'finance', category: 'Specialized Industry & Scientific AI', required_keys: ['FINNHUB_API_KEY'], read_only: true, description: 'Fetch latest market or company news from Finnhub.', parameters: { type: 'object', properties: { category: { type: 'string' }, symbol: { type: 'string' } } } },
  { name: 'macro_series_fred', label: 'FRED Macroeconomic Data', domain: 'data', category: 'Data, Analytics & Business Intelligence', required_keys: ['FRED_API_KEY'], read_only: true, description: 'Query Federal Reserve Economic Data (FRED) observations (GDP, CPIAUCSL, UNRATE, FEDFUNDS).', parameters: { type: 'object', properties: { series_id: { type: 'string' }, limit: { type: 'number' } }, required: ['series_id'] } },
  { name: 'energy_data_eia', label: 'EIA Energy Telemetry', domain: 'science', category: 'Specialized Industry & Scientific AI', required_keys: ['EIA_API_KEY'], read_only: true, description: 'Query U.S. Energy Information Administration v2 datasets.', parameters: { type: 'object', properties: { route: { type: 'string' }, length: { type: 'number' } } } },
  { name: 'news_search_global', label: 'NewsAPI Global Headlines', domain: 'research', category: 'Text & Writing Generation', required_keys: ['NEWS_API_KEY'], read_only: true, description: 'Search global news articles or top headlines via NewsAPI.', parameters: { type: 'object', properties: { query: { type: 'string' }, category: { type: 'string' }, page_size: { type: 'number' } } } },
  { name: 'weather_current_openweather', label: 'OpenWeather Live Conditions', domain: 'science', category: 'Specialized Industry & Scientific AI', required_keys: ['OPENWEATHER_API_KEY'], read_only: true, description: 'Get live weather conditions for any city or lat/lon.', parameters: { type: 'object', properties: { city: { type: 'string' }, lat: { type: 'number' }, lon: { type: 'number' }, units: { type: 'string', enum: ['metric', 'imperial'] } } } },
  { name: 'weather_point_windy', label: 'Windy Atmospheric Forecast', domain: 'science', category: 'Specialized Industry & Scientific AI', required_keys: ['WINDY_API_KEY'], read_only: true, description: 'Fetch atmospheric point forecast from Windy API.', parameters: { type: 'object', properties: { lat: { type: 'number' }, lon: { type: 'number' }, model: { type: 'string' } }, required: ['lat', 'lon'] } },
  { name: 'flights_live_opensky', label: 'OpenSky Live Aviation Radar', domain: 'science', category: 'Specialized Industry & Scientific AI', required_keys: ['OPENSKY_CLIENT_ID', 'OPENSKY_CLIENT_SECRET'], read_only: true, description: 'Query live ADS-B aircraft state vectors within a geographic bounding box.', parameters: { type: 'object', properties: { lamin: { type: 'number' }, lomin: { type: 'number' }, lamax: { type: 'number' }, lomax: { type: 'number' }, limit: { type: 'number' } } } },
  { name: 'fires_satellite_nasa_firms', label: 'NASA FIRMS Active Fire Satellite Data', domain: 'science', category: 'Specialized Industry & Scientific AI', required_keys: ['NASA_FIRMS_API_KEY'], read_only: true, description: 'Fetch active wildfire and thermal anomaly detections from NASA FIRMS VIIRS/MODIS satellites.', parameters: { type: 'object', properties: { source: { type: 'string' }, area: { type: 'string' }, day_range: { type: 'number' }, limit: { type: 'number' } } } },
  { name: 'maritime_vessels_aisstream', label: 'AISStream Maritime Intelligence', domain: 'science', category: 'Specialized Industry & Scientific AI', required_keys: ['AISSTREAM_API_KEY'], read_only: true, description: 'Prepare an AISStream WebSocket vessel-tracking subscription descriptor.', parameters: { type: 'object', properties: { bbox: { type: 'string' } } } },
  { name: 'conflict_events_acled', label: 'ACLED Geopolitical & Conflict Events', domain: 'research', category: 'Specialized Industry & Scientific AI', required_keys: ['ACLED_EMAIL', 'ACLED_PASSWORD'], read_only: true, description: 'Query ACLED geopolitical, protest, and security event telemetry.', parameters: { type: 'object', properties: { country: { type: 'string' }, limit: { type: 'number' } } } },
  { name: 'infron_inference', label: 'Infron Multi-Model Router', domain: 'infra', category: 'Developer Infrastructure & Model Hubs', required_keys: ['INFRON_API_KEY'], read_only: true, description: 'Route a completion request through the Infron AI multi-model gateway.', parameters: { type: 'object', properties: { prompt: { type: 'string' }, model: { type: 'string' }, system: { type: 'string' } }, required: ['prompt'] } },
  { name: 'video_search_youtube', label: 'YouTube Data & Video Search', domain: 'video', category: 'Video & Animation', required_keys: ['YOUTUBE_API_KEY'], read_only: true, description: 'Search YouTube videos, channels, and livestreams with thumbnails and publish dates.', parameters: { type: 'object', properties: { query: { type: 'string' }, max_results: { type: 'number' }, order: { type: 'string', enum: ['relevance', 'date', 'viewCount', 'rating'] } }, required: ['query'] } }
];

const TOOL_MAP = new Map(UNIVERSAL_TOOLS.map((t) => [t.name, t]));

export function isUniversalTool(name) {
  return TOOL_MAP.has(String(name || ''));
}

export function serviceHubStatus(keys = {}) {
  return UNIVERSAL_TOOLS.map((t) => {
    const missing = t.required_keys.filter((k) => !pickKey(k, keys));
    return {
      name: t.name, label: t.label, domain: t.domain, category: t.category,
      required_keys: t.required_keys, configured: missing.length === 0,
      missing_keys: missing, read_only: t.read_only, description: t.description
    };
  });
}

export function universalToolDefs(keys = {}, { configuredOnly = false } = {}) {
  return UNIVERSAL_TOOLS
    .filter((t) => !configuredOnly || t.required_keys.every((k) => Boolean(pickKey(k, keys))))
    .map((t) => ({
      type: 'function',
      function: { name: t.name, description: `[${t.label}] ${t.description}`, parameters: t.parameters }
    }));
}

export async function runUniversalTool(name, args = {}, keys = {}) {
  const def = TOOL_MAP.get(String(name || ''));
  if (!def) return { ok: false, error: `Unknown universal tool: ${name}` };
  const missing = def.required_keys.filter((k) => !pickKey(k, keys));
  if (missing.length) {
    return {
      ok: false, tool: def.name,
      error: `${def.label} is missing required key(s): ${missing.join(', ')}`,
      fix: `Add ${missing.join(', ')} in Settings -> Providers, Vercel env vars, or Desktop Keychain.`
    };
  }
  try {
    switch (def.name) {
      case 'web_search_tavily': {
        const q = String(args.query || '').trim();
        if (!q) return { ok: false, error: 'query is required' };
        return { ok: true, tool: def.name, provider: 'tavily', data: await webSearch({ query: q, provider: 'tavily', max: Number(args.max_results) || 5, keys }) };
      }
      case 'stock_images_unsplash': {
        const q = String(args.query || '').trim();
        if (!q) return { ok: false, error: 'query is required' };
        const key = pickKey('UNSPLASH_ACCESS_KEY', keys);
        const u = new URL(`${CATALOG.unsplash}/search/photos`);
        u.searchParams.set('query', q);
        u.searchParams.set('per_page', String(Math.max(1, Math.min(Number(args.per_page) || 6, 12))));
        if (args.orientation) u.searchParams.set('orientation', String(args.orientation));
        const r = await fetchJson(u.toString(), { headers: { Authorization: `Client-ID ${key}`, 'Accept-Version': 'v1' } });
        if (!r.ok) return { ok: false, tool: def.name, error: `Unsplash HTTP ${r.status}`, details: r.data };
        const photos = (r.data?.results || []).map((p) => ({
          id: p.id, alt: p.alt_description || p.description || q,
          url: p.urls?.regular || p.urls?.small, thumb: p.urls?.thumb,
          author: p.user?.name, author_url: p.user?.links?.html, link: p.links?.html
        }));
        return { ok: true, tool: def.name, provider: 'unsplash', total: r.data?.total || photos.length, photos };
      }
      case 'image_generate_flux': {
        const prompt = String(args.prompt || '').trim();
        if (!prompt) return { ok: false, error: 'prompt is required' };
        return { ok: true, tool: def.name, provider: 'cloudflare-flux', ...(await generateImage({ prompt, pro: Boolean(args.pro), keys })) };
      }
      case 'voice_tts_elevenlabs': {
        const text = String(args.text || '').trim().slice(0, 1500);
        if (!text) return { ok: false, error: 'text is required' };
        const key = pickKey('ELEVENLABS_API_KEY', keys);
        const voiceId = String(args.voice_id || '21m00Tcm4TlvDq8ikWAM').replace(/[^A-Za-z0-9_-]/g, '');
        const modelId = String(args.model_id || 'eleven_multilingual_v2');
        const res = await fetch(`${CATALOG.elevenlabs}/text-to-speech/${voiceId}`, {
          method: 'POST',
          headers: { 'xi-api-key': key, 'Content-Type': 'application/json', Accept: 'audio/mpeg' },
          body: JSON.stringify({ text, model_id: modelId, voice_settings: { stability: 0.5, similarity_boost: 0.75 } }),
          signal: AbortSignal.timeout(20000)
        });
        if (!res.ok) return { ok: false, tool: def.name, error: `ElevenLabs HTTP ${res.status}: ${(await res.text().catch(() => '')).slice(0, 200)}` };
        const buf = Buffer.from(await res.arrayBuffer());
        return { ok: true, tool: def.name, provider: 'elevenlabs', voice_id: voiceId, model_id: modelId, bytes: buf.length, mime: 'audio/mpeg', audio_url: `data:audio/mpeg;base64,${buf.toString('base64')}` };
      }
      case 'voice_list_elevenlabs': {
        const r = await fetchJson(`${CATALOG.elevenlabs}/voices`, { headers: { 'xi-api-key': pickKey('ELEVENLABS_API_KEY', keys) } });
        if (!r.ok) return { ok: false, tool: def.name, error: `ElevenLabs HTTP ${r.status}` };
        const voices = (r.data?.voices || []).slice(0, 30).map((v) => ({ voice_id: v.voice_id, name: v.name, category: v.category, preview_url: v.preview_url }));
        return { ok: true, tool: def.name, provider: 'elevenlabs', count: voices.length, voices };
      }
      case 'audio_transcribe_whisper': {
        const rawB64 = String(args.audio_base64 || '').replace(/^data:[^;]+;base64,/, '');
        if (!rawB64) return { ok: false, error: 'audio_base64 is required' };
        const bytes = Buffer.from(rawB64, 'base64');
        const filename = String(args.filename || 'audio.webm').replace(/[^A-Za-z0-9._-]/g, '_');
        let lastErr = 'OpenAI Whisper failed';
        for (const apiKey of getKeyCandidates('OPENAI_API_KEY', keys)) {
          const form = new FormData();
          form.append('file', new Blob([bytes]), filename);
          form.append('model', 'whisper-1');
          if (args.language) form.append('language', String(args.language));
          const res = await fetch('https://api.openai.com/v1/audio/transcriptions', { method: 'POST', headers: { Authorization: `Bearer ${apiKey}` }, body: form, signal: AbortSignal.timeout(25000) });
          const data = await res.json().catch(() => ({}));
          if (res.ok) return { ok: true, tool: def.name, provider: 'openai-whisper', text: data.text || '' };
          lastErr = `Whisper HTTP ${res.status}: ${data?.error?.message || 'error'}`;
          if (![401, 402, 429].includes(res.status)) break;
        }
        return { ok: false, tool: def.name, error: lastErr };
      }
      case 'cloud_r2_status': {
        const endpoint = pickKey('CF_R2_ENDPOINT', keys);
        const accountId = pickKey('CF_ACCOUNT_ID', keys);
        const token = pickKey('CF_API_TOKEN', keys);
        let tokenValid = null;
        if (accountId && token) {
          const v = await fetchJson(`https://api.cloudflare.com/client/v4/accounts/${accountId}/tokens/verify`, { headers: { Authorization: `Bearer ${token}` } }).catch(() => null);
          tokenValid = Boolean(v?.ok && v?.data?.success);
        }
        return { ok: true, tool: def.name, provider: 'cloudflare-r2', endpoint, account_id_set: Boolean(accountId), s3_credentials_set: Boolean(pickKey('CF_R2_ACCESS_KEY_ID', keys) && pickKey('CF_R2_SECRET_ACCESS_KEY', keys)), token_verified: tokenValid };
      }
      case 'finance_quote_finnhub': {
        const symbol = String(args.symbol || '').trim().toUpperCase();
        if (!symbol) return { ok: false, error: 'symbol is required' };
        const r = await fetchJson(`https://finnhub.io/api/v1/quote?symbol=${encodeURIComponent(symbol)}&token=${encodeURIComponent(pickKey('FINNHUB_API_KEY', keys))}`);
        if (!r.ok) return { ok: false, tool: def.name, error: `Finnhub HTTP ${r.status}` };
        return { ok: true, tool: def.name, provider: 'finnhub', symbol, quote: r.data };
      }
      case 'finance_news_finnhub': {
        const key = pickKey('FINNHUB_API_KEY', keys);
        const symbol = String(args.symbol || '').trim().toUpperCase();
        const url = symbol
          ? `https://finnhub.io/api/v1/company-news?symbol=${encodeURIComponent(symbol)}&from=${new Date(Date.now() - 7 * 86400000).toISOString().slice(0, 10)}&to=${new Date().toISOString().slice(0, 10)}&token=${encodeURIComponent(key)}`
          : `https://finnhub.io/api/v1/news?category=${encodeURIComponent(String(args.category || 'general'))}&token=${encodeURIComponent(key)}`;
        const r = await fetchJson(url);
        if (!r.ok) return { ok: false, tool: def.name, error: `Finnhub HTTP ${r.status}` };
        const articles = (Array.isArray(r.data) ? r.data : []).slice(0, 10).map((n) => ({ headline: n.headline, source: n.source, url: n.url, datetime: n.datetime, summary: String(n.summary || '').slice(0, 260) }));
        return { ok: true, tool: def.name, provider: 'finnhub', count: articles.length, articles };
      }
      case 'macro_series_fred': {
        const seriesId = String(args.series_id || '').trim().toUpperCase();
        if (!seriesId) return { ok: false, error: 'series_id is required' };
        const limit = Math.max(1, Math.min(Number(args.limit) || 12, 50));
        const r = await fetchJson(`https://api.stlouisfed.org/fred/series/observations?series_id=${encodeURIComponent(seriesId)}&api_key=${encodeURIComponent(pickKey('FRED_API_KEY', keys))}&file_type=json&sort_order=desc&limit=${limit}`);
        if (!r.ok) return { ok: false, tool: def.name, error: `FRED HTTP ${r.status}`, details: r.data };
        return { ok: true, tool: def.name, provider: 'fred', series_id: seriesId, observations: (r.data?.observations || []).map((o) => ({ date: o.date, value: o.value })) };
      }
      case 'energy_data_eia': {
        const route = String(args.route || 'petroleum/pri/spt/data').replace(/^\/+|[^A-Za-z0-9/_-]/g, '');
        const length = Math.max(1, Math.min(Number(args.length) || 10, 25));
        const r = await fetchJson(`https://api.eia.gov/v2/${route}/?api_key=${encodeURIComponent(pickKey('EIA_API_KEY', keys))}&length=${length}&sort[0][column]=period&sort[0][direction]=desc`);
        if (!r.ok) return { ok: false, tool: def.name, error: `EIA HTTP ${r.status}`, details: r.data };
        return { ok: true, tool: def.name, provider: 'eia', route, rows: (r.data?.response?.data || []).slice(0, length) };
      }
      case 'news_search_global': {
        const key = pickKey('NEWS_API_KEY', keys);
        const pageSize = Math.max(1, Math.min(Number(args.page_size) || 6, 15));
        const q = String(args.query || '').trim();
        const url = q
          ? `https://newsapi.org/v2/everything?q=${encodeURIComponent(q)}&sortBy=publishedAt&pageSize=${pageSize}`
          : `https://newsapi.org/v2/top-headlines?language=en&category=${encodeURIComponent(String(args.category || 'technology'))}&pageSize=${pageSize}`;
        const r = await fetchJson(url, { headers: { 'X-Api-Key': key } });
        if (!r.ok) return { ok: false, tool: def.name, error: `NewsAPI HTTP ${r.status}`, details: r.data };
        const articles = (r.data?.articles || []).map((a) => ({ title: a.title, source: a.source?.name, url: a.url, publishedAt: a.publishedAt, description: a.description }));
        return { ok: true, tool: def.name, provider: 'newsapi', count: articles.length, articles };
      }
      case 'weather_current_openweather': {
        const units = args.units === 'imperial' ? 'imperial' : 'metric';
        const u = new URL('https://api.openweathermap.org/data/2.5/weather');
        if (args.city) u.searchParams.set('q', String(args.city));
        else if (args.lat != null && args.lon != null) { u.searchParams.set('lat', String(args.lat)); u.searchParams.set('lon', String(args.lon)); }
        else return { ok: false, error: 'Provide city or lat/lon' };
        u.searchParams.set('units', units);
        u.searchParams.set('appid', pickKey('OPENWEATHER_API_KEY', keys));
        const r = await fetchJson(u.toString());
        if (!r.ok) return { ok: false, tool: def.name, error: `OpenWeather HTTP ${r.status}`, details: r.data };
        return { ok: true, tool: def.name, provider: 'openweather', location: r.data?.name, country: r.data?.sys?.country, units, temp: r.data?.main?.temp, feels_like: r.data?.main?.feels_like, humidity: r.data?.main?.humidity, wind_speed: r.data?.wind?.speed, condition: r.data?.weather?.[0]?.description || '' };
      }
      case 'weather_point_windy': {
        const lat = Number(args.lat), lon = Number(args.lon);
        if (Number.isNaN(lat) || Number.isNaN(lon)) return { ok: false, error: 'lat and lon are required numbers' };
        const r = await fetchJson('https://api.windy.com/api/point-forecast/v2', {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ lat, lon, model: String(args.model || 'gfs'), parameters: ['temp', 'wind', 'precip', 'pressure'], levels: ['surface'], key: pickKey('WINDY_API_KEY', keys) })
        });
        if (!r.ok) return { ok: false, tool: def.name, error: `Windy HTTP ${r.status}`, details: r.data };
        return { ok: true, tool: def.name, provider: 'windy', lat, lon, forecast: r.data };
      }
      case 'flights_live_opensky': {
        const bboxParts = String(getKey('OPENSKY_BBOX') || '-10,-30,70,60').split(',').map(Number);
        const lamin = args.lamin ?? bboxParts[0] ?? -10, lomin = args.lomin ?? bboxParts[1] ?? -30, lamax = args.lamax ?? bboxParts[2] ?? 70, lomax = args.lomax ?? bboxParts[3] ?? 60;
        const limit = Math.max(1, Math.min(Number(args.limit) || 15, 40));
        let authHeader = {};
        const tok = await fetch('https://auth.opensky-network.org/auth/realms/opensky-network/protocol/openid-connect/token', {
          method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
          body: new URLSearchParams({ grant_type: 'client_credentials', client_id: pickKey('OPENSKY_CLIENT_ID', keys), client_secret: pickKey('OPENSKY_CLIENT_SECRET', keys) }),
          signal: AbortSignal.timeout(8000)
        }).then((r) => r.ok ? r.json() : null).catch(() => null);
        if (tok?.access_token) authHeader = { Authorization: `Bearer ${tok.access_token}` };
        const r = await fetchJson(`https://opensky-network.org/api/states/all?lamin=${lamin}&lomin=${lomin}&lamax=${lamax}&lomax=${lomax}`, { headers: authHeader });
        if (!r.ok) return { ok: false, tool: def.name, error: `OpenSky HTTP ${r.status}` };
        const flights = (r.data?.states || []).slice(0, limit).map((s) => ({ icao24: s[0], callsign: String(s[1] || '').trim(), origin_country: s[2], lon: s[5], lat: s[6], altitude_m: s[7], velocity_ms: s[9], heading: s[10] }));
        return { ok: true, tool: def.name, provider: 'opensky', total_in_bbox: (r.data?.states || []).length, flights };
      }
      case 'fires_satellite_nasa_firms': {
        const source = String(args.source || 'VIIRS_SNPP_NRT').replace(/[^A-Za-z0-9_-]/g, '');
        const area = String(args.area || getKey('FIRMS_AREA') || 'world').replace(/[^0-9.,a-z-]/gi, '');
        const dayRange = Math.max(1, Math.min(Number(args.day_range) || 1, 5));
        const limit = Math.max(1, Math.min(Number(args.limit) || 25, 100));
        const r = await fetchJson(`https://firms.modaps.eosdis.nasa.gov/api/area/csv/${encodeURIComponent(pickKey('NASA_FIRMS_API_KEY', keys))}/${source}/${area}/${dayRange}`);
        if (!r.ok) return { ok: false, tool: def.name, error: `NASA FIRMS HTTP ${r.status}` };
        const lines = String(r.text || '').trim().split(/\r?\n/);
        const header = (lines[0] || '').split(',');
        const detections = lines.slice(1, 1 + limit).map((line) => Object.fromEntries(header.map((h, i) => [h, line.split(',')[i]])));
        return { ok: true, tool: def.name, provider: 'nasa-firms', source, area, total_rows: Math.max(0, lines.length - 1), detections };
      }
      case 'maritime_vessels_aisstream': {
        const bboxRaw = String(args.bbox || '4.0,-4.0,7.0,2.0').split(',').map(Number);
        const box = bboxRaw.length === 4 && bboxRaw.every((n) => !Number.isNaN(n)) ? [[bboxRaw[0], bboxRaw[1]], [bboxRaw[2], bboxRaw[3]]] : [[4.0, -4.0], [7.0, 2.0]];
        return { ok: true, tool: def.name, provider: 'aisstream', ws_endpoint: 'wss://stream.aisstream.io/v0/stream', configured: true, bounding_boxes: [box] };
      }
      case 'conflict_events_acled': {
        const limit = Math.max(1, Math.min(Number(args.limit) || 10, 25));
        const tokRes = await fetch('https://acleddata.com/oauth/token', {
          method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
          body: new URLSearchParams({ username: pickKey('ACLED_EMAIL', keys), password: pickKey('ACLED_PASSWORD', keys), grant_type: 'password', client_id: 'acled' }),
          signal: AbortSignal.timeout(10000)
        }).then((r) => r.json().catch(() => null)).catch(() => null);
        if (!tokRes?.access_token) return { ok: false, tool: def.name, error: 'ACLED OAuth token request failed.' };
        const u = new URL('https://acleddata.com/api/acled/read');
        u.searchParams.set('limit', String(limit));
        if (args.country) u.searchParams.set('country', String(args.country));
        const r = await fetchJson(u.toString(), { headers: { Authorization: `Bearer ${tokRes.access_token}` } });
        if (!r.ok) return { ok: false, tool: def.name, error: `ACLED HTTP ${r.status}` };
        return { ok: true, tool: def.name, provider: 'acled', count: (r.data?.data || []).length, events: (r.data?.data || []).slice(0, limit) };
      }
      case 'infron_inference': {
        const prompt = String(args.prompt || '').trim();
        if (!prompt) return { ok: false, error: 'prompt is required' };
        const model = String(args.model || 'gpt-4o');
        const messages = args.system ? [{ role: 'system', content: String(args.system) }, { role: 'user', content: prompt }] : [{ role: 'user', content: prompt }];
        const r = await fetchJson(`${CATALOG.infron_endpoint}/chat/completions`, {
          method: 'POST', headers: { Authorization: `Bearer ${pickKey('INFRON_API_KEY', keys)}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({ model, messages, max_tokens: 1024 }), timeout: 25000
        });
        if (!r.ok) return { ok: false, tool: def.name, error: `Infron HTTP ${r.status}`, details: r.data };
        return { ok: true, tool: def.name, provider: 'infron', model: r.data?.model || model, content: r.data?.choices?.[0]?.message?.content || '' };
      }
      case 'video_search_youtube': {
        const q = String(args.query || '').trim();
        if (!q) return { ok: false, error: 'query is required' };
        const max = Math.max(1, Math.min(Number(args.max_results) || 6, 12));
        const order = encodeURIComponent(String(args.order || 'relevance'));
        const r = await fetchJson(`https://www.googleapis.com/youtube/v3/search?part=snippet&type=video&maxResults=${max}&order=${order}&q=${encodeURIComponent(q)}&key=${encodeURIComponent(pickKey('YOUTUBE_API_KEY', keys))}`);
        if (!r.ok) return { ok: false, tool: def.name, error: `YouTube HTTP ${r.status}`, details: r.data };
        const videos = (r.data?.items || []).map((v) => ({ video_id: v.id?.videoId, url: v.id?.videoId ? `https://www.youtube.com/watch?v=${v.id.videoId}` : null, title: v.snippet?.title, channel: v.snippet?.channelTitle, published_at: v.snippet?.publishedAt, thumbnail: v.snippet?.thumbnails?.medium?.url }));
        return { ok: true, tool: def.name, provider: 'youtube', count: videos.length, videos };
      }
      default:
        return { ok: false, error: `Unhandled universal tool: ${def.name}` };
    }
  } catch (e) {
    return { ok: false, tool: def.name, error: String(e?.message || e) };
  }
}

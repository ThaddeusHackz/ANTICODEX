import React, { useEffect, useState } from 'react';
import { v4 } from '../lib/v4-api.js';

const QUICK_TOOLS = [
  { id: 'web_search_tavily', label: 'Tavily Web', placeholder: 'Search the live web…', buildArgs: (q) => ({ query: q, max_results: 5 }) },
  { id: 'stock_images_unsplash', label: 'Unsplash', placeholder: 'Search photography…', buildArgs: (q) => ({ query: q, per_page: 6 }) },
  { id: 'voice_tts_elevenlabs', label: 'ElevenLabs Voice', placeholder: 'Text to synthesize into speech…', buildArgs: (q) => ({ text: q }) },
  { id: 'finance_quote_finnhub', label: 'Markets', placeholder: 'Ticker symbol (e.g. NVDA, AAPL)…', buildArgs: (q) => ({ symbol: q.trim().toUpperCase() || 'NVDA' }) },
  { id: 'news_search_global', label: 'Global News', placeholder: 'News topic…', buildArgs: (q) => ({ query: q, page_size: 5 }) },
  { id: 'weather_current_openweather', label: 'Weather', placeholder: 'City name (e.g. Accra, London)…', buildArgs: (q) => ({ city: q || 'Accra', units: 'metric' }) },
  { id: 'macro_series_fred', label: 'FRED Macro', placeholder: 'Series ID (CPIAUCSL, GDP, UNRATE)…', buildArgs: (q) => ({ series_id: q.trim().toUpperCase() || 'CPIAUCSL', limit: 6 }) },
  { id: 'fires_satellite_nasa_firms', label: 'NASA FIRMS', placeholder: 'Area (world or west,south,east,north)…', buildArgs: (q) => ({ area: q.trim() || 'world', day_range: 1, limit: 8 }) },
  { id: 'video_search_youtube', label: 'YouTube', placeholder: 'Search videos…', buildArgs: (q) => ({ query: q, max_results: 5 }) }
];

export default function ChatToolBelt({ onInjectContext }) {
  const [statusMap, setStatusMap] = useState({});
  const [openTool, setOpenTool] = useState(null);
  const [query, setQuery] = useState('');
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState(null);

  useEffect(() => {
    let alive = true;
    v4.tools.status().then((r) => {
      if (!alive || !r?.ok || !Array.isArray(r.services)) return;
      const m = {};
      for (const s of r.services) m[s.name] = s.configured;
      setStatusMap(m);
    }).catch(() => {});
    return () => { alive = false; };
  }, []);

  const spec = QUICK_TOOLS.find((t) => t.id === openTool);

  async function run(e) {
    e?.preventDefault();
    if (!spec || busy) return;
    setBusy(true); setResult(null);
    try { setResult(await v4.tools.run(spec.id, spec.buildArgs(query))); }
    catch (err) { setResult({ ok: false, error: String(err?.message || err) }); }
    finally { setBusy(false); }
  }

  function attachResult() {
    if (!result || !onInjectContext) return;
    const compact = { ...result };
    if (compact.audio_url) compact.audio_url = '[ElevenLabs audio synthesized]';
    onInjectContext(`\n[Live ${spec?.label || openTool} context]\n${JSON.stringify(compact, null, 2).slice(0, 2200)}\n`);
  }

  return (
    <div className="toolbelt" aria-label="Universal AI tool belt">
      <div className="toolbelt-bar">
        <span className="tiny" style={{ opacity: 0.72, marginRight: 4, fontFamily: 'var(--mono)' }}>TOOLS</span>
        {QUICK_TOOLS.map((t) => (
          <button key={t.id} type="button" className={`toolbelt-chip${openTool === t.id ? ' open' : ''}`}
            onClick={() => { setOpenTool((cur) => (cur === t.id ? null : t.id)); setResult(null); }}>
            <span className={`toolbelt-dot${statusMap[t.id] === false ? ' off' : ''}`} />
            {t.label}
          </button>
        ))}
      </div>
      {spec && (
        <div className="toolbelt-drawer">
          <form className="toolbelt-input-row" onSubmit={run}>
            <input className="toolbelt-input" value={query} onChange={(e) => setQuery(e.target.value)} placeholder={spec.placeholder} />
            <button type="submit" className="btn tiny primary" disabled={busy}>{busy ? 'Running…' : 'Run'}</button>
            {result?.ok && onInjectContext && <button type="button" className="btn tiny ghost" onClick={attachResult}>Attach to prompt</button>}
          </form>
          {result?.audio_url && <audio controls src={result.audio_url} style={{ width: '100%' }} />}
          {Array.isArray(result?.photos) && result.photos.length > 0 && (
            <div className="toolbelt-photos">
              {result.photos.map((p) => <a key={p.id} href={p.link} target="_blank" rel="noreferrer" title={p.author || p.alt}><img src={p.thumb || p.url} alt={p.alt} /></a>)}
            </div>
          )}
          {result && !result.audio_url && <pre className="toolbelt-result">{JSON.stringify(result, null, 2).slice(0, 2400)}</pre>}
        </div>
      )}
    </div>
  );
}

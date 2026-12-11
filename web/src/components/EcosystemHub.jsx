import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AI_ECOSYSTEM_DOMAINS } from '../lib/ai-ecosystem.js';
import { v4 } from '../lib/v4-api.js';

const DEFAULT_TOOL_ARGS = {
  web_search_tavily: { query: 'AI agent frameworks 2026', max_results: 4 },
  stock_images_unsplash: { query: 'minimalist architecture glass', per_page: 4 },
  image_generate_flux: { prompt: 'Minimalist obsidian glass desk studio, natural window light' },
  voice_tts_elevenlabs: { text: 'Welcome to ANTICODEX. Every model and tool in one calm workspace.' },
  voice_list_elevenlabs: {},
  cloud_r2_status: {},
  finance_quote_finnhub: { symbol: 'NVDA' },
  finance_news_finnhub: { category: 'general' },
  macro_series_fred: { series_id: 'CPIAUCSL', limit: 6 },
  energy_data_eia: { route: 'petroleum/pri/spt/data', length: 5 },
  news_search_global: { query: 'artificial intelligence', page_size: 5 },
  weather_current_openweather: { city: 'Accra', units: 'metric' },
  weather_point_windy: { lat: 5.6037, lon: -0.187 },
  flights_live_opensky: { limit: 8 },
  fires_satellite_nasa_firms: { source: 'VIIRS_SNPP_NRT', area: 'world', day_range: 1, limit: 8 },
  maritime_vessels_aisstream: { bbox: '4.0,-4.0,7.0,2.0' },
  conflict_events_acled: { limit: 5 },
  infron_inference: { prompt: 'Give a one-sentence architectural principle for fast AI workspaces.' },
  video_search_youtube: { query: 'Apple Liquid Glass UI design', max_results: 4 }
};

export default function EcosystemHub({ mode = 'studio', onRunPreset }) {
  const nav = useNavigate();
  const [selected, setSelected] = useState('all');
  const [serviceMap, setServiceMap] = useState({});
  const [activeTool, setActiveTool] = useState(null);
  const [argText, setArgText] = useState('');
  const [toolOut, setToolOut] = useState(null);
  const [running, setRunning] = useState(false);

  useEffect(() => {
    if (mode !== 'studio') return;
    let alive = true;
    v4.tools.status().then((r) => {
      if (!alive || !r?.ok || !Array.isArray(r.services)) return;
      const map = {};
      for (const s of r.services) map[s.name] = s;
      setServiceMap(map);
    }).catch(() => {});
    return () => { alive = false; };
  }, [mode]);

  const domains = selected === 'all' ? AI_ECOSYSTEM_DOMAINS : AI_ECOSYSTEM_DOMAINS.filter((d) => d.id === selected);

  function openTool(toolName) {
    setActiveTool(toolName);
    setArgText(JSON.stringify(DEFAULT_TOOL_ARGS[toolName] || {}, null, 2));
    setToolOut(null);
  }

  async function executeTool() {
    if (!activeTool || running) return;
    setRunning(true); setToolOut(null);
    try {
      const parsed = argText.trim() ? JSON.parse(argText) : {};
      setToolOut(await v4.tools.run(activeTool, parsed));
    } catch (e) { setToolOut({ ok: false, error: String(e?.message || e) }); }
    finally { setRunning(false); }
  }

  const configuredTotal = Object.values(serviceMap).filter((s) => s.configured).length;

  return (
    <div className="eco-hub" data-testid="ecosystem-hub">
      <div className="eco-head">
        <div>
          <div className="eco-card-num">BEYOND CODE GENERATION · 9 AI CAPABILITY DOMAINS</div>
          <h3 style={{ margin: '4px 0 0', fontSize: mode === 'landing' ? 24 : 18, letterSpacing: '-0.02em' }}>
            Full-Spectrum AI Capabilities Studio
          </h3>
        </div>
        {mode === 'studio' && Object.keys(serviceMap).length > 0 && (
          <span className="lg-pill"><span className="toolbelt-dot" />{configuredTotal}/{Object.keys(serviceMap).length} live API tools ready</span>
        )}
      </div>

      <div className="eco-tabs" role="tablist" aria-label="AI capability domains">
        <button type="button" className={`eco-tab${selected === 'all' ? ' active' : ''}`} onClick={() => setSelected('all')}>All 9 domains</button>
        {AI_ECOSYSTEM_DOMAINS.map((d) => (
          <button key={d.id} type="button" className={`eco-tab${selected === d.id ? ' active' : ''}`} onClick={() => setSelected(d.id)}>
            {d.number} · {d.title.split('&')[0].trim()}
          </button>
        ))}
      </div>

      <div className="eco-grid">
        {domains.map((d) => (
          <article key={d.id} className="eco-card">
            <div><div className="eco-card-num">DOMAIN {d.number}</div><h4>{d.title}</h4></div>
            <ul className="eco-caps">
              {d.capabilities.map((c) => <li key={c.name}><strong>{c.name}:</strong> {c.detail}</li>)}
            </ul>
            <div className="eco-tags">{d.mcps.map((m) => <span key={m} className="eco-tag">MCP · {m}</span>)}</div>
            <div className="eco-actions">
              {mode === 'studio' && onRunPreset && (
                <button type="button" className="btn tiny primary" onClick={() => onRunPreset(d.presetPrompt)}>Load workflow</button>
              )}
              {mode === 'studio' && d.tools.slice(0, 3).map((t) => {
                const st = serviceMap[t];
                return (
                  <button key={t} type="button" className="btn tiny ghost" onClick={() => openTool(t)} title={st?.description || t}>
                    <span className={`toolbelt-dot${st && !st.configured ? ' off' : ''}`} style={{ marginRight: 4 }} />
                    {t.replace(/_/g, ' ')}
                  </button>
                );
              })}
              {mode === 'landing' && <button type="button" className="eco-tab" onClick={() => nav(d.route)}>Open in workspace →</button>}
            </div>
          </article>
        ))}
      </div>

      {mode === 'studio' && activeTool && (
        <div className="lg-panel" style={{ padding: 14 }}>
          <div className="row" style={{ alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
            <div className="row" style={{ gap: 8, alignItems: 'center' }}>
              <b style={{ fontFamily: 'var(--mono)', fontSize: 13 }}>{activeTool}</b>
              <span className="tiny">{serviceMap[activeTool]?.label || 'Universal API Tool'}</span>
            </div>
            <div className="row" style={{ gap: 6 }}>
              <button type="button" className="btn tiny primary" disabled={running} onClick={executeTool}>{running ? 'Running…' : 'Run live tool'}</button>
              <button type="button" className="btn tiny ghost" onClick={() => { setActiveTool(null); setToolOut(null); }}>Close</button>
            </div>
          </div>
          <textarea className="toolbelt-input" rows={3} style={{ width: '100%', fontFamily: 'var(--mono)' }} value={argText} onChange={(e) => setArgText(e.target.value)} />
          {toolOut && (
            <div style={{ marginTop: 8 }}>
              {toolOut.audio_url && <audio controls src={toolOut.audio_url} style={{ width: '100%', marginBottom: 8 }} />}
              {Array.isArray(toolOut.photos) && toolOut.photos.length > 0 && (
                <div className="toolbelt-photos" style={{ marginBottom: 8 }}>
                  {toolOut.photos.map((p) => <a key={p.id} href={p.link} target="_blank" rel="noreferrer"><img src={p.thumb || p.url} alt={p.alt} /></a>)}
                </div>
              )}
              <pre className="toolbelt-result">{JSON.stringify(toolOut, null, 2).slice(0, 4000)}</pre>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

import React, { useEffect, useState } from 'react';
import { v4 } from '../lib/v4-api.js';

export default function V3CodePanel({ activeFile = '' }) {
  const [viewMode, setViewMode] = useState('v3');
  const [agentMode, setAgentMode] = useState('build');
  const [tab, setTab] = useState('bridge');
  const [query, setQuery] = useState('');
  const [bridge, setBridge] = useState(null);
  const [searchOut, setSearchOut] = useState(null);
  const [design, setDesign] = useState(null);
  const [locks, setLocks] = useState({});
  const [busy, setBusy] = useState(false);

  useEffect(() => { v4.v3code.contextBridge(activeFile).then(setBridge).catch(() => {}); }, [activeFile]);

  async function runSearch(e) {
    e?.preventDefault();
    if (!query.trim()) return;
    setBusy(true);
    try { setSearchOut(await v4.v3code.semanticSearch(query)); }
    finally { setBusy(false); }
  }

  async function loadDesign() {
    setTab('design');
    if (!design) { const d = await v4.v3code.designAudit().catch(() => null); if (d) setDesign(d); }
  }

  return (
    <section className="lg-panel" style={{ padding: 14, marginBottom: 12 }} aria-label="ANTICODEX V3Code Intelligence">
      <div className="row wrap" style={{ gap: 8, alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 }}>
        <div className="row" style={{ gap: 6, alignItems: 'center' }}>
          <div className="chips" role="group" aria-label="V3 or IDE mode">
            <button type="button" className={`chip ${viewMode === 'v3' ? 'active' : ''}`} onClick={() => setViewMode('v3')}>V3</button>
            <button type="button" className={`chip ${viewMode === 'ide' ? 'active' : ''}`} onClick={() => setViewMode('ide')}>IDE</button>
          </div>
          <b style={{ fontSize: 13.5, letterSpacing: '-0.01em' }}>V3Code Context Bridge</b>
          {bridge?.indexed_files != null && <span className="pill tiny">{bridge.indexed_files} indexed files</span>}
        </div>
        <div className="chips" role="group" aria-label="V3Code mode">
          {['chat', 'read', 'build', 'design'].map((m) => (
            <button key={m} type="button" className={`chip ${agentMode === m ? 'active' : ''}`}
              onClick={() => { setAgentMode(m); if (m === 'design') loadDesign(); }}>{m[0].toUpperCase() + m.slice(1)}</button>
          ))}
        </div>
      </div>
      <div className="eco-tabs" style={{ marginBottom: 10 }}>
        <button type="button" className={`eco-tab${tab === 'bridge' ? ' active' : ''}`} onClick={() => setTab('bridge')}>Context Bridge</button>
        <button type="button" className={`eco-tab${tab === 'index' ? ' active' : ''}`} onClick={() => setTab('index')}>Semantic Index</button>
        <button type="button" className={`eco-tab${tab === 'design' ? ' active' : ''}`} onClick={loadDesign}>Design Mode</button>
      </div>
      {tab === 'bridge' && (
        <div className="eco-grid" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))' }}>
          <div className="card" style={{ padding: 10 }}>
            <div className="eco-card-num">DEFINITIONS ({bridge?.definitions?.length || 0})</div>
            {(bridge?.definitions || []).slice(0, 8).map((d) => <div key={`${d.name}-${d.line}`} className="tiny" style={{ fontFamily: 'var(--mono)', padding: '2px 0' }}>{d.exported ? 'export ' : ''}{d.kind} <b>{d.name}</b> :{d.line}</div>)}
            {!(bridge?.definitions?.length) && <div className="tiny">Select a code file to inspect AST symbols & callers.</div>}
          </div>
          <div className="card" style={{ padding: 10 }}>
            <div className="eco-card-num">CALLERS & REFERENCES ({bridge?.callers?.length || 0})</div>
            {(bridge?.callers || []).slice(0, 8).map((c, i) => <div key={i} className="tiny" style={{ fontFamily: 'var(--mono)', padding: '2px 0' }}>{c.symbol} → {c.file}</div>)}
            {!(bridge?.callers?.length) && <div className="tiny">Cross-file caller graph loads automatically on exported symbols.</div>}
          </div>
          <div className="card" style={{ padding: 10 }}>
            <div className="eco-card-num">PROJECT MEMORY & LAYERS</div>
            {(bridge?.memory_files || []).map((f) => <div key={f.file} className="tiny" style={{ fontFamily: 'var(--mono)' }}>✓ {f.file} ({f.bytes} B)</div>)}
            <div className="tiny" style={{ marginTop: 6, opacity: 0.78 }}>Tab: ghost edit · V Go: next edit jump · Turbo Draft: multi-file</div>
          </div>
        </div>
      )}
      {tab === 'index' && (
        <div>
          <form className="toolbelt-input-row" onSubmit={runSearch} style={{ marginBottom: 8 }}>
            <input className="toolbelt-input" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search codebase by concept, symbol, or behavior…" />
            <button type="submit" className="btn tiny primary" disabled={busy}>{busy ? 'Searching…' : 'Search'}</button>
          </form>
          {(searchOut?.matches || []).map((m) => (
            <div key={m.file} className="card" style={{ padding: '7px 10px', marginBottom: 6 }}>
              <div className="row" style={{ justifyContent: 'space-between' }}><b style={{ fontFamily: 'var(--mono)', fontSize: 12 }}>{m.file}</b><span className="pill tiny">score {m.score}</span></div>
              {m.symbols?.length > 0 && <div className="tiny" style={{ opacity: 0.8 }}>Symbols: {m.symbols.join(', ')}</div>}
              {m.preview && <div className="tiny" style={{ fontFamily: 'var(--mono)', opacity: 0.75 }}>L{m.preview.line}: {m.preview.text}</div>}
            </div>
          ))}
        </div>
      )}
      {tab === 'design' && (
        <div className="eco-grid" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))' }}>
          <div className="card" style={{ padding: 10 }}>
            <div className="eco-card-num">CRAFT LAW VERIFICATION</div>
            {(design?.craft_checks || []).map((c) => (
              <div key={c.id} className="row" style={{ justifyContent: 'space-between', padding: '4px 0', fontSize: 12 }}>
                <span>{c.ok ? '✓' : '✗'} {c.detail}</span>
                <div className="row" style={{ gap: 4 }}>
                  {['Love', 'No', 'Note'].map((v) => <button key={v} type="button" className={`btn tiny ${locks[c.id] === v ? 'primary' : 'ghost'}`} onClick={() => setLocks((l) => ({ ...l, [c.id]: v }))}>{v}</button>)}
                </div>
              </div>
            ))}
          </div>
          <div className="card" style={{ padding: 10 }}>
            <div className="eco-card-num">LIVE DESIGN TOKENS ({design?.token_count || 0})</div>
            <div className="eco-tags">{(design?.tokens || []).slice(0, 14).map((t) => <span key={`${t.file}-${t.name}`} className="eco-tag" title={`${t.file}: ${t.value}`}>{t.name}</span>)}</div>
          </div>
        </div>
      )}
    </section>
  );
}

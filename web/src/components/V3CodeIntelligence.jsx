import React, { useEffect, useState } from 'react';
import { v4 } from '../lib/v4-api.js';

const CRAFT_SECTIONS = [
  { id: 'hero', label: 'Hero & Hierarchy', rule: 'Primary content dominates; controls float as quiet Liquid Glass.' },
  { id: 'nav', label: 'Navigation & Rail', rule: 'Crisp hairline boundaries, 1.5px stroke icons, zero visual clutter.' },
  { id: 'editor', label: 'Editor & Diff Surface', rule: 'High-contrast monospace legibility, instant structural symbol jump.' },
  { id: 'motion', label: 'Motion & Micro-Physics', rule: 'Spring curves (220ms), reduced-motion fallback, content visible before JS.' }
];

export default function V3CodeIntelligence({ activeFile = 'lib/keys.js', onOpenFile }) {
  const [surface, setSurface] = useState('v3');
  const [mode, setMode] = useState('build');
  const [query, setQuery] = useState('');
  const [searchOut, setSearchOut] = useState(null);
  const [structure, setStructure] = useState(null);
  const [refs, setRefs] = useState(null);
  const [votes, setVotes] = useState({});
  const [noteKey, setNoteKey] = useState('architecture');
  const [noteText, setNoteText] = useState('');
  const [notes, setNotes] = useState([]);
  const [busy, setBusy] = useState(false);

  useEffect(() => { v4.v3code.status().then((r) => { if (r?.ok) setNotes(r.notes || []); }).catch(() => {}); }, []);
  useEffect(() => { if (activeFile) v4.v3code.structure(activeFile).then((r) => { if (r?.ok) setStructure(r); }).catch(() => {}); }, [activeFile]);

  async function runSearch(e) {
    e?.preventDefault();
    if (!query.trim() || busy) return;
    setBusy(true);
    try { setSearchOut(await v4.v3code.search(query.trim())); } finally { setBusy(false); }
  }

  async function inspectSymbol(sym) { setRefs(await v4.v3code.references(sym).catch(() => null)); }

  async function saveNote(e) {
    e?.preventDefault();
    if (!noteKey.trim() || !noteText.trim()) return;
    const r = await v4.v3code.saveNote(noteKey.trim(), noteText.trim()).catch(() => null);
    if (r?.ok) { setNotes(r.all || []); setNoteText(''); }
  }

  return (
    <section className="lg-panel" style={{ padding: 14, marginBottom: 14 }} aria-label="ANTICODEX V3Code IDE Intelligence">
      <div className="row wrap between" style={{ gap: 10, marginBottom: 10 }}>
        <div className="row wrap" style={{ gap: 8, alignItems: 'center' }}>
          <div className="eco-tabs" role="group" aria-label="V3 or IDE surface">
            <button type="button" className={`eco-tab${surface === 'v3' ? ' active' : ''}`} onClick={() => setSurface('v3')}>V3</button>
            <button type="button" className={`eco-tab${surface === 'ide' ? ' active' : ''}`} onClick={() => setSurface('ide')}>IDE</button>
          </div>
          <div>
            <div className="eco-card-num">ANTICODEX V3CODE · CONTEXT BRIDGE &amp; SEMANTIC INDEX</div>
            <div style={{ fontSize: 13.5, fontWeight: 650 }}>Local structural intelligence, 4 built-in modes, and Design Craft Review</div>
          </div>
        </div>
        <div className="eco-tabs">
          {['chat', 'read', 'build', 'design'].map((m) => (
            <button key={m} type="button" className={`eco-tab${mode === m ? ' active' : ''}`} onClick={() => setMode(m)}>{m.charAt(0).toUpperCase() + m.slice(1)}</button>
          ))}
        </div>
      </div>

      <div className="row wrap" style={{ gap: 6, marginBottom: 10 }}>
        <span className="lg-pill">Tab · V3Code Tab</span>
        <span className="lg-pill">Pause+Tab · V Go</span>
        <span className="lg-pill">Cmd/Ctrl+Shift+Enter · Turbo Draft</span>
        <span className="lg-pill">Surface: {surface.toUpperCase()}</span>
      </div>

      {mode === 'design' ? (
        <div className="eco-grid">
          {CRAFT_SECTIONS.map((s) => (
            <div key={s.id} className="eco-card" style={{ padding: 12 }}>
              <div className="eco-card-num">DESIGN MODE · CRAFT LAW</div>
              <h4 style={{ margin: 0 }}>{s.label}</h4>
              <p className="tiny" style={{ margin: 0 }}>{s.rule}</p>
              <div className="row" style={{ gap: 6, marginTop: 'auto' }}>
                {['Love', 'No', 'Note'].map((v) => (
                  <button key={v} type="button" className={`eco-tab${votes[s.id] === v ? ' active' : ''}`} onClick={() => setVotes((cur) => ({ ...cur, [s.id]: v }))}>{v}</button>
                ))}
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div className="section split" style={{ gridTemplateColumns: 'minmax(0, 1.2fr) minmax(0, 1fr)', gap: 12 }}>
          <div className="card" style={{ padding: 12 }}>
            <div className="eco-card-num" style={{ marginBottom: 6 }}>LOCAL SEMANTIC INDEX</div>
            <form className="toolbelt-input-row" onSubmit={runSearch} style={{ marginBottom: 8 }}>
              <input className="toolbelt-input" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search codebase by concept, symbol, or intent…" />
              <button type="submit" className="btn tiny primary" disabled={busy}>{busy ? 'Indexing…' : 'Search'}</button>
            </form>
            {searchOut?.results?.length > 0 && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 5, maxHeight: 200, overflow: 'auto' }}>
                {searchOut.results.map((r) => (
                  <button key={`${r.file}:${r.line}`} type="button" className="eco-tab" style={{ textAlign: 'left', borderRadius: 10 }} onClick={() => onOpenFile?.(r.file)}>
                    <div style={{ fontFamily: 'var(--mono)', fontSize: 12, fontWeight: 600 }}>{r.file}:{r.line}</div>
                    <div className="tiny" style={{ opacity: 0.72 }}>{r.excerpt}</div>
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="card" style={{ padding: 12 }}>
            <div className="eco-card-num" style={{ marginBottom: 6 }}>CONTEXT BRIDGE · {structure?.file || activeFile}</div>
            <div className="row wrap" style={{ gap: 5, marginBottom: 8 }}>
              {(structure?.symbols || []).slice(0, 14).map((s) => (
                <button key={`${s.name}:${s.line}`} type="button" className="toolbelt-chip" onClick={() => inspectSymbol(s.name)}>
                  {s.kind === 'class' ? 'C' : s.kind === 'function' ? 'ƒ' : '◆'} {s.name}
                </button>
              ))}
            </div>
            {refs?.references && (
              <div className="toolbelt-result" style={{ maxHeight: 110, marginBottom: 8 }}>
                {refs.symbol} ({refs.count} refs):{'\n'}
                {refs.references.slice(0, 8).map((x) => `${x.file}:${x.line}  ${x.preview}`).join('\n')}
              </div>
            )}
            <form className="toolbelt-input-row" onSubmit={saveNote}>
              <input className="toolbelt-input" style={{ maxWidth: 110 }} value={noteKey} onChange={(e) => setNoteKey(e.target.value)} placeholder="Note key" />
              <input className="toolbelt-input" value={noteText} onChange={(e) => setNoteText(e.target.value)} placeholder="Remember architectural note…" />
              <button type="submit" className="btn tiny ghost">Save</button>
            </form>
            {notes.length > 0 && <div className="tiny" style={{ marginTop: 6, opacity: 0.8 }}>Notes: {notes.map((n) => `${n.key}: ${n.text}`).join(' · ')}</div>}
          </div>
        </div>
      )}
    </section>
  );
}

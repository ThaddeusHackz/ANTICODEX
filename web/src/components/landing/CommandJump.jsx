import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';

const SECTIONS = [
  { label: 'Hero · Every model. One workspace.', target: '#top', hint: 'Section' },
  { label: 'Command loop · See an agent run', target: '#command-loop', hint: 'Interactive' },
  { label: 'Architecture · One bridge. Every surface.', target: '#architecture', hint: 'Section' },
  { label: 'Provider router · 28 endpoints', target: '#providers', hint: 'Interactive' },
  { label: 'Feature bento · What is inside', target: '#features', hint: 'Section' },
  { label: '9 AI Domains · Ecosystem', target: '#ecosystem', hint: 'Section' },
  { label: 'Ways to run · Web, Desktop, CLI, SDK', target: '#ways', hint: 'Section' },
  { label: 'Security & control', target: '#security', hint: 'Section' },
  { label: 'Download the tools', target: '#download', hint: 'Section' },
  { label: 'Pricing · Free & open source', target: '#pricing', hint: 'Section' },
  { label: 'Frequently asked questions', target: '#faq', hint: 'Section' },
  { label: 'Open the web workspace', target: '/signup', hint: 'Route' },
  { label: 'Sign in', target: '/login', hint: 'Route' },
  { label: 'Install options', target: '/install', hint: 'Route' },
  { label: 'V3Code IDE', target: '/codex', hint: 'Route' },
  { label: 'Agent Studio', target: '/agent', hint: 'Route' }
];

export default function CommandJump({ open, onClose }) {
  const [query, setQuery] = useState('');
  const [cursor, setCursor] = useState(0);
  const inputRef = useRef(null);
  const nav = useNavigate();

  const results = useMemo(() => {
    const q = query.trim().toLowerCase();
    return (q ? SECTIONS.filter((s) => `${s.label} ${s.hint}`.toLowerCase().includes(q)) : SECTIONS).slice(0, 9);
  }, [query]);

  useEffect(() => {
    if (!open) return undefined;
    setQuery(''); setCursor(0);
    const t = setTimeout(() => inputRef.current?.focus(), 30);
    // Escape works wherever focus sits, and the page behind the dialog is held still.
    const onEscape = (e) => { if (e.key === 'Escape') onClose(); };
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    window.addEventListener('keydown', onEscape);
    return () => {
      clearTimeout(t);
      window.removeEventListener('keydown', onEscape);
      document.body.style.overflow = prevOverflow;
    };
  }, [open, onClose]);

  const go = (target) => {
    onClose();
    if (target.startsWith('#')) {
      const el = document.getElementById(target.slice(1));
      if (el && typeof el.scrollIntoView === 'function') el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    } else nav(target);
  };

  const onKey = (e) => {
    if (e.key === 'Escape') { onClose(); return; }
    if (e.key === 'ArrowDown') { e.preventDefault(); setCursor((c) => Math.min(results.length - 1, c + 1)); }
    if (e.key === 'ArrowUp') { e.preventDefault(); setCursor((c) => Math.max(0, c - 1)); }
    if (e.key === 'Enter' && results[cursor]) { e.preventDefault(); go(results[cursor].target); }
  };

  if (!open) return null;
  return (
    <div className="lx-cmd-backdrop">
      <button type="button" className="lx-cmd-scrim" onClick={onClose} aria-label="Close quick jump" />
      <div className="lx-cmd" role="dialog" aria-modal="true" aria-label="Quick jump" onKeyDown={onKey}>
        <div className="lx-cmd-input">
          <span>⌘</span>
          <input ref={inputRef} value={query} onChange={(e) => { setQuery(e.target.value); setCursor(0); }} placeholder="Jump to a section or workspace…" aria-label="Search sections" />
          <kbd>ESC</kbd>
        </div>
        <div className="lx-cmd-list">
          {results.length ? results.map((r, i) => (
            <button key={r.target} type="button" className={`lx-cmd-item${i === cursor ? ' lx-active' : ''}`}
              onMouseEnter={() => setCursor(i)} onClick={() => go(r.target)}>
              <span>{r.label}</span><em>{r.hint}</em>
            </button>
          )) : <div className="lx-cmd-empty">No matches</div>}
        </div>
      </div>
    </div>
  );
}

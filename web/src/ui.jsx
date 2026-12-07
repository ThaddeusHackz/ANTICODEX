import React, { useState } from 'react';

// ---------------------------------------------------------------------------
// The ANTICODEX mark (v4.0): interlocking split-spine rounded "a·c" monogram
// built from two symmetric concentric R=14 / r=7 rings with uniform 1.8px
// negative-space channels on a deep midnight-indigo squircle tile.
// Matches web/public/favicon.svg, web/public/brand/*, and desktop/icons/*
// pixel-for-pixel. Motion states live in ./logo-motion.css and all honor
// prefers-reduced-motion.
// ---------------------------------------------------------------------------

const TILE_OUTER = "M60.00 32.00L59.98 37.37L59.93 39.84L59.83 41.78L59.70 43.44L59.54 44.90L59.33 46.22L59.09 47.43L58.81 48.54L58.49 49.58L58.14 50.54L57.74 51.45L57.31 52.29L56.83 53.08L56.32 53.82L55.76 54.51L55.16 55.16L54.51 55.76L53.82 56.32L53.08 56.83L52.29 57.31L51.45 57.74L50.54 58.14L49.58 58.49L48.54 58.81L47.43 59.09L46.22 59.33L44.90 59.54L43.44 59.70L41.78 59.83L39.84 59.93L37.37 59.98L32.00 60.00L26.63 59.98L24.16 59.93L22.22 59.83L20.56 59.70L19.10 59.54L17.78 59.33L16.57 59.09L15.46 58.81L14.42 58.49L13.46 58.14L12.55 57.74L11.71 57.31L10.92 56.83L10.18 56.32L9.49 55.76L8.84 55.16L8.24 54.51L7.68 53.82L7.17 53.08L6.69 52.29L6.26 51.45L5.86 50.54L5.51 49.58L5.19 48.54L4.91 47.43L4.67 46.22L4.46 44.90L4.30 43.44L4.17 41.78L4.07 39.84L4.02 37.37L4.00 32.00L4.02 26.63L4.07 24.16L4.17 22.22L4.30 20.56L4.46 19.10L4.67 17.78L4.91 16.57L5.19 15.46L5.51 14.42L5.86 13.46L6.26 12.55L6.69 11.71L7.17 10.92L7.68 10.18L8.24 9.49L8.84 8.84L9.49 8.24L10.18 7.68L10.92 7.17L11.71 6.69L12.55 6.26L13.46 5.86L14.42 5.51L15.46 5.19L16.57 4.91L17.78 4.67L19.10 4.46L20.56 4.30L22.22 4.17L24.16 4.07L26.63 4.02L32.00 4.00L37.37 4.02L39.84 4.07L41.78 4.17L43.44 4.30L44.90 4.46L46.22 4.67L47.43 4.91L48.54 5.19L49.58 5.51L50.54 5.86L51.45 6.26L52.29 6.69L53.08 7.17L53.82 7.68L54.51 8.24L55.16 8.84L55.76 9.49L56.32 10.18L56.83 10.92L57.31 11.71L57.74 12.55L58.14 13.46L58.49 14.42L58.81 15.46L59.09 16.57L59.33 17.78L59.54 19.10L59.70 20.56L59.83 22.22L59.93 24.16L59.98 26.63Z";
const TILE_BORDER = "M59.00 32.00L58.98 37.18L58.93 39.56L58.84 41.43L58.71 43.03L58.55 44.44L58.36 45.71L58.12 46.87L57.85 47.95L57.55 48.95L57.20 49.88L56.82 50.75L56.40 51.57L55.94 52.33L55.45 53.04L54.91 53.71L54.33 54.33L53.71 54.91L53.04 55.45L52.33 55.94L51.57 56.40L50.75 56.82L49.88 57.20L48.95 57.55L47.95 57.85L46.87 58.12L45.71 58.36L44.44 58.55L43.03 58.71L41.43 58.84L39.56 58.93L37.18 58.98L32.00 59.00L26.82 58.98L24.44 58.93L22.57 58.84L20.97 58.71L19.56 58.55L18.29 58.36L17.13 58.12L16.05 57.85L15.05 57.55L14.12 57.20L13.25 56.82L12.43 56.40L11.67 55.94L10.96 55.45L10.29 54.91L9.67 54.33L9.09 53.71L8.55 53.04L8.06 52.33L7.60 51.57L7.18 50.75L6.80 49.88L6.45 48.95L6.15 47.95L5.88 46.87L5.64 45.71L5.45 44.44L5.29 43.03L5.16 41.43L5.07 39.56L5.02 37.18L5.00 32.00L5.02 26.82L5.07 24.44L5.16 22.57L5.29 20.97L5.45 19.56L5.64 18.29L5.88 17.13L6.15 16.05L6.45 15.05L6.80 14.12L7.18 13.25L7.60 12.43L8.06 11.67L8.55 10.96L9.09 10.29L9.67 9.67L10.29 9.09L10.96 8.55L11.67 8.06L12.43 7.60L13.25 7.18L14.12 6.80L15.05 6.45L16.05 6.15L17.13 5.88L18.29 5.64L19.56 5.45L20.97 5.29L22.57 5.16L24.44 5.07L26.82 5.02L32.00 5.00L37.18 5.02L39.56 5.07L41.43 5.16L43.03 5.29L44.44 5.45L45.71 5.64L46.87 5.88L47.95 6.15L48.95 6.45L49.88 6.80L50.75 7.18L51.57 7.60L52.33 8.06L53.04 8.55L53.71 9.09L54.33 9.67L54.91 10.29L55.45 10.96L55.94 11.67L56.40 12.43L56.82 13.25L57.20 14.12L57.55 15.05L57.85 16.05L58.12 17.13L58.36 18.29L58.55 19.56L58.71 20.97L58.84 22.57L58.93 24.44L58.98 26.82Z";
const TILE_MONO = "M58.20 32.00L58.18 37.02L58.13 39.34L58.04 41.15L57.92 42.70L57.77 44.07L57.58 45.30L57.35 46.43L57.09 47.48L56.79 48.45L56.46 49.35L56.09 50.20L55.68 50.99L55.24 51.73L54.75 52.42L54.23 53.06L53.67 53.67L53.06 54.23L52.42 54.75L51.73 55.24L50.99 55.68L50.20 56.09L49.35 56.46L48.45 56.79L47.48 57.09L46.43 57.35L45.30 57.58L44.07 57.77L42.70 57.92L41.15 58.04L39.34 58.13L37.02 58.18L32.00 58.20L26.98 58.18L24.66 58.13L22.85 58.04L21.30 57.92L19.93 57.77L18.70 57.58L17.57 57.35L16.52 57.09L15.55 56.79L14.65 56.46L13.80 56.09L13.01 55.68L12.27 55.24L11.58 54.75L10.94 54.23L10.33 53.67L9.77 53.06L9.25 52.42L8.76 51.73L8.32 50.99L7.91 50.20L7.54 49.35L7.21 48.45L6.91 47.48L6.65 46.43L6.42 45.30L6.23 44.07L6.08 42.70L5.96 41.15L5.87 39.34L5.82 37.02L5.80 32.00L5.82 26.98L5.87 24.66L5.96 22.85L6.08 21.30L6.23 19.93L6.42 18.70L6.65 17.57L6.91 16.52L7.21 15.55L7.54 14.65L7.91 13.80L8.32 13.01L8.76 12.27L9.25 11.58L9.77 10.94L10.33 10.33L10.94 9.77L11.58 9.25L12.27 8.76L13.01 8.32L13.80 7.91L14.65 7.54L15.55 7.21L16.52 6.91L17.57 6.65L18.70 6.42L19.93 6.23L21.30 6.08L22.85 5.96L24.66 5.87L26.98 5.82L32.00 5.80L37.02 5.82L39.34 5.87L41.15 5.96L42.70 6.08L44.07 6.23L45.30 6.42L46.43 6.65L47.48 6.91L48.45 7.21L49.35 7.54L50.20 7.91L50.99 8.32L51.73 8.76L52.42 9.25L53.06 9.77L53.67 10.33L54.23 10.94L54.75 11.58L55.24 12.27L55.68 13.01L56.09 13.80L56.46 14.65L56.79 15.55L57.09 16.52L57.35 17.57L57.58 18.70L57.77 19.93L57.92 21.30L58.04 22.85L58.13 24.66L58.18 26.98Z";
const BOWL_D = "M34.90 18.00 L22.80 18.00 A14.00 14.00 0 1 0 22.80 46.00 L34.90 46.00 L34.90 44.17 A13.70 13.70 0 0 1 28.19 36.30 A6.90 6.90 0 1 1 28.19 27.70 A13.70 13.70 0 0 1 34.90 19.83 Z";
const FROST_D = "M35.6 18.88 L25.0 18.88 A13.12 13.12 0 1 0 25.0 45.12 L35.6 45.12 Z";
const CRES_D = "M34.90 21.90 A11.90 11.90 0 0 0 34.90 42.10 Z";
const RIGH_D = "M36.70 18.00 L41.20 18.00 A14.00 14.00 0 0 1 54.66 28.15 L47.28 28.15 A7.20 7.20 0 0 0 36.70 26.38 Z M36.70 37.62 A7.20 7.20 0 0 0 47.28 35.85 L54.66 35.85 A14.00 14.00 0 0 1 41.20 46.00 L36.70 46.00 Z";

// `animate`: 'idle' (static) | 'hover' (default, subtle spine-unlock + glint)
//            | 'reveal' (splash / hero entrance) | 'thinking' (AI streaming loop)
export function Logo({ size = 32, mono = false, animate = 'hover', className = '' }) {
  const rawId = React.useId();
  const id = rawId.replace(/[^a-zA-Z0-9_-]/g, '');
  const animClass = animate && animate !== 'idle' ? `acx-logo--${animate}` : '';

  if (mono) {
    return (
      <svg
        width={size}
        height={size}
        viewBox="0 0 64 64"
        className={`logo acx-logo ${animClass} ${className}`.trim()}
        role="img"
        aria-label="ANTICODEX"
      >
        <path d={TILE_MONO} fill="none" stroke="currentColor" strokeWidth="2.8" />
        <path className="acx-bowl" d={BOWL_D} fill="currentColor" />
        <path className="acx-cres" d={CRES_D} fill="currentColor" opacity="0.72" />
        <path className="acx-right" d={RIGH_D} fill="currentColor" />
      </svg>
    );
  }

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      className={`logo acx-logo ${animClass} ${className}`.trim()}
      role="img"
      aria-label="ANTICODEX"
    >
      <defs>
        <linearGradient id={`tile-${id}`} x1="0.08" y1="0" x2="0.92" y2="1">
          <stop offset="0%" stopColor="#17123a" />
          <stop offset="52%" stopColor="#0e092b" />
          <stop offset="100%" stopColor="#0b0722" />
        </linearGradient>
        <linearGradient id={`rim-${id}`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#7c98ff" />
          <stop offset="50%" stopColor="#a1a0fb" />
          <stop offset="100%" stopColor="#bcaffd" />
        </linearGradient>
        <linearGradient id={`cyan-${id}`} x1="0" y1="0" x2="0.85" y2="1">
          <stop offset="0%" stopColor="#22d3ee" />
          <stop offset="50%" stopColor="#2fdbf3" />
          <stop offset="100%" stopColor="#22d3ee" />
        </linearGradient>
        <linearGradient id={`frost-${id}`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#d6faff" />
          <stop offset="48%" stopColor="#effeff" />
          <stop offset="100%" stopColor="#f6fbff" />
        </linearGradient>
        <linearGradient id={`over-${id}`} x1="0.2" y1="0" x2="0.8" y2="1">
          <stop offset="0%" stopColor="#80a8ff" />
          <stop offset="52%" stopColor="#99a3fc" />
          <stop offset="100%" stopColor="#b4adfc" />
        </linearGradient>
        <linearGradient id={`cres-${id}`} x1="0" y1="0" x2="0.9" y2="1">
          <stop offset="0%" stopColor="#8599fc" />
          <stop offset="100%" stopColor="#a2a0fb" />
        </linearGradient>
        <linearGradient id={`right-${id}`} x1="0" y1="0" x2="0.85" y2="1">
          <stop offset="0%" stopColor="#758bfc" />
          <stop offset="50%" stopColor="#8c97fb" />
          <stop offset="100%" stopColor="#a99ffb" />
        </linearGradient>
        <linearGradient id={`sheen-${id}`} x1="0" y1="0" x2="1" y2="0">
          <stop offset="0%" stopColor="#ffffff" stopOpacity="0" />
          <stop offset="50%" stopColor="#e8fdff" stopOpacity="0.85" />
          <stop offset="100%" stopColor="#ffffff" stopOpacity="0" />
        </linearGradient>
        <clipPath id={`tclip-${id}`}>
          <path d={TILE_OUTER} />
        </clipPath>
        <clipPath id={`bclip-${id}`}>
          <path d={BOWL_D} />
        </clipPath>
      </defs>
      <g className="acx-tile-group">
        <path d={TILE_OUTER} fill={`url(#tile-${id})`} />
        <g clipPath={`url(#tclip-${id})`}>
          <g className="acx-bowl">
            <g clipPath={`url(#bclip-${id})`}>
              <path d={BOWL_D} fill={`url(#cyan-${id})`} />
              <path d={FROST_D} fill={`url(#frost-${id})`} />
              <circle cx="41.20" cy="32.00" r="17.75" fill={`url(#over-${id})`} />
            </g>
          </g>
          <path className="acx-cres" d={CRES_D} fill={`url(#cres-${id})`} />
          <path className="acx-right" d={RIGH_D} fill={`url(#right-${id})`} />
          <rect className="acx-sheen" x="-26" y="-8" width="16" height="80" fill={`url(#sheen-${id})`} />
        </g>
        <path className="acx-rim" d={TILE_BORDER} fill="none" stroke={`url(#rim-${id})`} strokeWidth="2.05" />
      </g>
    </svg>
  );
}

export function Brand({ small = false, thinking = false }) {
  return (
    <span className="brand acx-brand" style={{ padding: 0 }}>
      <Logo size={small ? 24 : 28} animate={thinking ? 'thinking' : 'hover'} />
      <b>ANTI<span>CODEX</span></b>
    </span>
  );
}

export function Modal({ title, onClose, children, width }) {
  const titleId = React.useId();
  const boxRef = React.useRef(null);
  // Without role="dialog" this is just a div: a screen reader reads straight past
  // it into the page behind. Escape had no handler either, so the only way out was
  // the ✕ — and the ✕ had no accessible name.
  React.useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape') onClose?.(); };
    document.addEventListener('keydown', onKey);
    const prev = document.activeElement;
    boxRef.current?.focus();
    return () => {
      document.removeEventListener('keydown', onKey);
      if (prev && typeof prev.focus === 'function') prev.focus();
    };
  }, [onClose]);
  return (
    <div className="modal-back" onClick={(e) => e.target === e.currentTarget && onClose?.()} role="presentation">
      <div
        className="modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        ref={boxRef}
        tabIndex={-1}
        style={width ? { width } : undefined}
      >
        <div className="row between" style={{ marginBottom: 10 }}>
          <h3 id={titleId} style={{ margin: 0 }}>{title}</h3>
          <button className="icon-btn" onClick={onClose} aria-label="Close dialog">✕</button>
        </div>
        {children}
      </div>
    </div>
  );
}

export function Switch({ on, onChange, label, ...rest }) {
  // A switch announced without a name is useless ("switch, off" — of what?). Every
  // call site now either passes a label or gets a prefixed one from the caller.
  return (
    <button
      type="button"
      className={`switch ${on ? 'on' : ''}`}
      onClick={() => onChange(!on)}
      role="switch"
      aria-checked={Boolean(on)}
      aria-label={label}
      {...rest}
    />
  );
}

export function Field({ label, hint, children }) {
  // The bug this fixes: `<label>` with no `htmlFor` and a child input with no `id`
  // looks labelled and is not. Clicking the label did not focus the field, and a
  // screen reader announced "edit text" — on 19 inputs across 19 pages, because
  // every one of them went through this component. Wiring the id here fixes the
  // whole app at once and cannot be forgotten by the next page.
  const raw = React.useId();
  const id = `f-${raw.replace(/[^a-zA-Z0-9_-]/g, '')}`;
  const hintId = hint ? `${id}-hint` : undefined;
  const control = React.isValidElement(children) && !children.props.id
    ? React.cloneElement(children, { id, 'aria-describedby': hintId })
    : children;
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      {control}
      {hint && <div className="tiny" id={hintId} style={{ marginTop: 5 }}>{hint}</div>}
    </div>
  );
}

export function Pill({ kind = '', children }) {
  return <span className={`pill ${kind}`}>{children}</span>;
}

export function Toast({ toast }) {
  if (!toast) return null;
  // role="status" + aria-live: a toast that appears for three seconds and is never
  // announced does not exist for a screen-reader user.
  return <div className="toast spark" role="status" aria-live="polite">{toast.message}</div>;
}

export function CopyBtn({ text, label = 'Copy' }) {
  const [done, setDone] = useState(false);
  return (
    <>
      <button className="btn small ghost" onClick={async () => {
        try { await navigator.clipboard?.writeText(text); setDone(true); setTimeout(() => setDone(false), 1500); }
        catch { setDone(false); }
      }} aria-live="polite">{done ? '✓ Copied' : label}</button>
    </>
  );
}

export function Empty({ icon = '◇', title, children }) {
  return (
    <div className="card" style={{ textAlign: 'center', padding: 42 }}>
      <div style={{ fontSize: 34, marginBottom: 8 }} aria-hidden="true">{icon}</div>
      <h3>{title}</h3>
      <p className="muted" style={{ maxWidth: 460, margin: '6px auto 0' }}>{children}</p>
    </div>
  );
}


// ---------------------------------------------------------------------------
// Command palette — ⌘K. The rail is 20 destinations; a palette is how you reach
// the 21st without adding a 21st row. It also searches skills, because "find the
// skill that does X" is the action people actually want most often.
// ---------------------------------------------------------------------------
const PALETTE_DESTINATIONS = [
  { label: 'New chat', hint: 'start a fresh thread', to: '/', icon: '＋', keys: 'new chat thread' },
  { label: 'Chat', hint: 'multi-model chat', to: '/', icon: '⌗', keys: 'chat talk model' },
  { label: 'Codex', hint: 'files, diffs, approvals, terminal', to: '/codex', icon: '⌘', keys: 'code workspace editor files' },
  { label: 'Agent Studio', hint: 'plans, memory, tool log', to: '/studio', icon: '✳', keys: 'agent plan memory studio claude' },
  { label: 'Sandbox', hint: 'run code here or on Daytona', to: '/sandbox', icon: '⌥', keys: 'sandbox run code python node daytona ssh' },
  { label: 'Images', hint: 'Flux generation', to: '/images', icon: '▦', keys: 'image flux picture generate' },
  { label: 'Video', hint: 'Hailuo text-to-video', to: '/video', icon: '▶', keys: 'video hailuo minimax motion' },
  { label: 'Library', hint: 'everything this workspace made', to: '/library', icon: '▤', keys: 'library artifacts files gallery output' },
  { label: 'Connectors', hint: 'MCP servers and tools', to: '/mcp', icon: '⇄', keys: 'mcp connectors tools server supabase context7 playwright' },
  { label: 'Computer Use', hint: 'screen and input control', to: '/computer', icon: '▣', keys: 'computer use screen mouse keyboard desktop' },
  { label: 'Skills', hint: 'Indexed skill atlas', to: '/skills', icon: '✦', keys: 'skills skill skilui vibesec rea' },
  { label: 'Public APIs', hint: '2,335 free endpoints the agent can call', to: '/apis', icon: '⛁', keys: 'apis api public free endpoints data catalogue' },
  { label: 'REA', hint: 'reverse engineer anything', to: '/rea', icon: '⟲', keys: 'rea reverse engineer mcp morluto' },
  { label: 'Qoder', hint: 'field guide: cloud agents, ACP, CLI', to: '/qoder', icon: '◈', keys: 'qoder acp qodercli cloud agents field guide' },
  { label: 'Codex parity', hint: 'crate by crate, implemented or not', to: '/parity', icon: '◎', keys: 'parity codex crates map implemented gap' },
  { label: 'Evidence', hint: 'the reverse-engineering record', to: '/evidence', icon: '⌸', keys: 'evidence forensic reverse engineering proof' },
  { label: 'Bring your setup', hint: 'import Codex / Claude config', to: '/setup', icon: '⇪', keys: 'import setup config migrate toml codex claude' },
  { label: 'Settings', hint: 'providers, keys, data', to: '/settings', icon: '⚙', keys: 'settings keys providers api personalization' },
  { label: 'Install', hint: 'macOS app, iPhone app, home-screen', to: '/install', icon: '⤓', keys: 'install download macos ios iphone ipa dmg dmg desktop app pwa add to home screen' },
  { label: 'Model health', hint: 'which ids actually answer', to: '/model-health', icon: '♥', keys: 'model health latency rejected hide' },
  { label: 'Admin', hint: 'platform console', to: '/admin', icon: '◈', keys: 'admin users system keys' }
];

export function CommandPalette({ onClose, onNavigate }) {
  const [q, setQ] = useState('');
  const [skills, setSkills] = useState([]);
  const [sel, setSel] = useState(0);
  const inputRef = React.useRef(null);

  React.useEffect(() => { inputRef.current?.focus(); }, []);
  React.useEffect(() => {
    const term = q.trim();
    if (term.length < 2) { setSkills([]); return; }
    let alive = true;
    const t = setTimeout(() => {
      import('./lib/api.js').then((m) => m.skillkit.resolve(term, { limit: 6 }))
        .then((r) => { if (alive) setSkills((r.matched || []).map((s) => ({ ...s, isSkill: true }))); })
        .catch(() => {});
    }, 140);
    return () => { alive = false; clearTimeout(t); };
  }, [q]);

  const dests = React.useMemo(() => {
    const term = q.trim().toLowerCase();
    if (!term) return PALETTE_DESTINATIONS.slice(0, 10);
    return PALETTE_DESTINATIONS
      .map((d) => {
        const hay = `${d.label} ${d.hint} ${d.keys}`.toLowerCase();
        let score = 0;
        if (d.label.toLowerCase().startsWith(term)) score += 10;
        if (d.label.toLowerCase().includes(term)) score += 5;
        if (d.keys.includes(term)) score += 3;
        for (const part of term.split(/\s+/)) if (hay.includes(part)) score += 1;
        return { d, score };
      })
      .filter((x) => x.score > 0)
      .sort((a, b) => b.score - a.score)
      .slice(0, 8)
      .map((x) => x.d);
  }, [q]);

  const rows = React.useMemo(() => [
    ...dests.map((d) => ({ kind: 'dest', key: 'd:' + d.to + d.label, ...d })),
    ...skills.map((s) => ({ kind: 'skill', key: 's:' + s.slug, label: s.slug, hint: s.description?.slice(0, 90), to: `/skills?slug=${encodeURIComponent(s.slug)}`, icon: '✦' }))
  ], [dests, skills]);

  React.useEffect(() => { setSel(0); }, [q]);

  const choose = (row) => {
    if (!row) return;
    onNavigate(row.to);
    if (row.kind === 'skill') onClose?.();
  };

  return (
    <div className="modal-back" role="presentation" onClick={(e) => e.target === e.currentTarget && onClose?.()} style={{ alignItems: 'flex-start', paddingTop: '12vh' }}>
      <div className="modal" style={{ width: 'min(640px, 100%)', maxHeight: '70vh' }} role="dialog" aria-label="Command palette">
        <div style={{ padding: '12px 14px', borderBottom: '1px solid var(--border)' }}>
          <input
            ref={inputRef}
            value={q}
            onChange={(e) => setQ(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'ArrowDown') { e.preventDefault(); setSel((s2) => Math.min(s2 + 1, rows.length - 1)); }
              if (e.key === 'ArrowUp') { e.preventDefault(); setSel((s2) => Math.max(s2 - 1, 0)); }
              if (e.key === 'Enter') { e.preventDefault(); choose(rows[sel]); }
              if (e.key === 'Escape') onClose?.();
            }}
            placeholder="Jump to a page, or type what you need a skill for…"
            style={{ width: '100%', background: 'transparent', border: 0, color: 'var(--text)', fontSize: 15, outline: 'none' }}
          />
        </div>
        <div style={{ overflowY: 'auto', padding: 6 }}>
          {rows.length === 0 && <div className="empty">Nothing matches “{q}”.</div>}
          {rows.map((row, i) => (
            <button
              key={row.key}
              onMouseEnter={() => setSel(i)}
              onClick={() => choose(row)}
              style={{
                display: 'flex', alignItems: 'center', gap: 10, width: '100%', textAlign: 'left',
                padding: '8px 10px', borderRadius: 9, border: 0, cursor: 'pointer',
                background: i === sel ? 'var(--bg-elev-2)' : 'transparent', color: 'var(--text)'
              }}
            >
              <span style={{ width: 20, textAlign: 'center', opacity: .85 }}>{row.icon}</span>
              <span style={{ minWidth: 0, flex: 1 }}>
                <span style={{ display: 'block', fontSize: 13.5, fontWeight: 550 }}>{row.label}{row.kind === 'skill' && <span className="pill" style={{ marginLeft: 8 }}>skill</span>}</span>
                <span style={{ display: 'block', fontSize: 11.5, color: 'var(--muted)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{row.hint}</span>
              </span>
              {i === sel && <span className="kbd">↵</span>}
            </button>
          ))}
        </div>
        <div style={{ borderTop: '1px solid var(--border)', padding: '7px 12px', display: 'flex', gap: 12, fontSize: 11.5, color: 'var(--muted)' }}>
          <span><span className="kbd">↑↓</span> move</span>
          <span><span className="kbd">↵</span> open</span>
          <span><span className="kbd">esc</span> close</span>
          <span style={{ marginLeft: 'auto' }}>Skills search runs against the pinned atlas</span>
        </div>
      </div>
    </div>
  );
}

/** A row of key/value facts — the shape every evidence and status page uses. */
export function Facts({ items, cols }) {
  return (
    <div className="stat-row" style={cols ? { gridTemplateColumns: `repeat(${cols}, minmax(0,1fr))` } : undefined}>
      {items.filter(Boolean).map((it) => (
        <div className="stat" key={it.k}>
          <div className="k">{it.k}</div>
          <div className="v" style={it.small ? { fontSize: 15, fontWeight: 600 } : undefined}>{it.v}</div>
          {it.d && <div className="d">{it.d}</div>}
        </div>
      ))}
    </div>
  );
}

/** Copy-to-clipboard line that looks like a field. */
export function CopyField({ value, label, mono = true }) {
  const [done, setDone] = useState(false);
  return (
    <div className="col" style={{ gap: 4 }}>
      {label && <span className="tiny" style={{ color: 'var(--muted)' }}>{label}</span>}
      <div className="row" style={{ gap: 6 }}>
        <code className={mono ? 'code-inline' : ''} style={{ flex: 1, overflowX: 'auto', whiteSpace: 'nowrap', padding: '6px 8px', background: 'var(--bg-input)', borderRadius: 8 }}>{value}</code>
        <button className="btn small" onClick={() => {
          try { navigator.clipboard?.writeText(String(value)); setDone(true); setTimeout(() => setDone(false), 1400); } catch { /* no clipboard */ }
        }}>{done ? '✓' : 'Copy'}</button>
      </div>
    </div>
  );
}

export function StatusPill({ status }) {
  const map = {
    parity: ['ok', 'implemented'], partial: ['warn', 'partial'], missing: ['err', 'missing'],
    live: ['ok', 'live'], 'needs-cli': ['warn', 'needs CLI'], external: ['info', 'external'],
    unrunnable: ['err', 'cannot run here'], pass: ['ok', 'pass'], review: ['warn', 'review'], block: ['err', 'block']
  };
  const [kind, label] = map[status] || ['', status || 'unknown'];
  return <span className={`pill ${kind}`}>{label}</span>;
}

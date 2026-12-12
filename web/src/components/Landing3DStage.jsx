import React, { useState } from 'react';

const SURFACES = [
  { id: 'codex', num: '01', label: 'V3Code IDE', title: 'anticodex · v3code ide · context bridge', img: '/landing/app-codex.png', alt: 'ANTICODEX V3Code IDE: file tree, Monaco editor, diffs and coding agent panel' },
  { id: 'chat', num: '02', label: 'Chat', title: 'anticodex · multi-model chat · 20 live tools', img: '/landing/app-chat.png', alt: 'ANTICODEX Chat workspace: model picker, streaming and universal tool belt' },
  { id: 'agent', num: '03', label: 'Agent Studio', title: 'anticodex · 9-domain agent studio', img: '/landing/app-agent.png', alt: 'ANTICODEX Agent Studio: plans, 45,762 skills and live execution log' },
  { id: 'grokbot', num: '04', label: 'GROK BOT', title: 'anticodex · grok bot companion', img: '/landing/app-grokbot.png', alt: 'ANTICODEX GROK BOT: reactive cursor-tracking companion with ElevenLabs voice' },
  { id: 'harness', num: '05', label: 'Harness ADE', title: 'anticodex · zcode/qwenwork harness ade', img: '/landing/app-landing.png', alt: 'ANTICODEX Harness desktop and web launch showcase' }
];

export default function Landing3DStage() {
  const [activeId, setActiveId] = useState('codex');
  const [tilt, setTilt] = useState({ rx: 3, ry: -5, gx: 50, gy: 30, hovering: false });
  const surface = SURFACES.find((s) => s.id === activeId) || SURFACES[0];

  function onPointerMove(e) {
    if (typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const px = (e.clientX - rect.left) / Math.max(rect.width, 1);
    const py = (e.clientY - rect.top) / Math.max(rect.height, 1);
    setTilt({ rx: (0.5 - py) * 9, ry: (px - 0.5) * 12, gx: Math.round(px * 100), gy: Math.round(py * 100), hovering: true });
  }

  function onPointerLeave() {
    setTilt({ rx: 3, ry: -5, gx: 50, gy: 30, hovering: false });
  }

  return (
    <div className="lp-hero-stage" onPointerMove={onPointerMove} onPointerLeave={onPointerLeave}>
      <div className="lp-stage-tabs" role="tablist" aria-label="ANTICODEX product surfaces">
        {SURFACES.map((s) => (
          <button key={s.id} type="button" role="tab" aria-selected={activeId === s.id}
            className={`lp-stage-tab${activeId === s.id ? ' active' : ''}`} onClick={() => setActiveId(s.id)}>
            <span>{s.num}</span> {s.label}
          </button>
        ))}
      </div>
      <figure className="lp-3d-card" style={{ margin: 0, transform: `rotateX(${tilt.rx.toFixed(2)}deg) rotateY(${tilt.ry.toFixed(2)}deg) translateZ(0)` }}>
        <div className="lp-3d-sheen" aria-hidden="true" style={{ opacity: tilt.hovering ? 1 : 0.45, background: `radial-gradient(460px circle at ${tilt.gx}% ${tilt.gy}%, rgba(255,255,255,0.16), transparent 60%)` }} />
        <div className="lp-3d-bar">
          <div className="lp-3d-dots"><i /><i /><i /></div>
          <span>{surface.title}</span>
          <span style={{ opacity: 0.55 }}>2x LIVE</span>
        </div>
        <div className="lp-3d-viewport">
          <img src={surface.img} alt={surface.alt} width="1440" height="900" />
        </div>
      </figure>
      <div className="lp-3d-float-row" aria-label="Live platform telemetry">
        <span className="lp-glass-chip"><span className="dot" /> 28 model endpoints</span>
        <span className="lp-glass-chip"><span className="dot" /> 20 live API tools</span>
        <span className="lp-glass-chip"><span className="dot" /> Account-scoped sync</span>
        <span className="lp-glass-chip"><span className="dot" /> 0 secrets in source</span>
      </div>
    </div>
  );
}

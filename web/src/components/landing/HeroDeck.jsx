import React, { useEffect, useRef, useState } from 'react';
import { useLandingMotion } from '../../landing-motion.jsx';

const SURFACES = [
  { id: 'codex', num: '01', label: 'V3Code IDE', title: 'anticodex · v3code ide · context bridge', img: '/landing/app-codex.png', alt: 'ANTICODEX V3Code IDE: file tree, Monaco editor, diffs and coding agent panel' },
  { id: 'chat', num: '02', label: 'Chat', title: 'anticodex · multi-model chat · 20 live tools', img: '/landing/app-chat.png', alt: 'ANTICODEX Chat workspace: model picker, streaming and universal tool belt' },
  { id: 'agent', num: '03', label: 'Agent Studio', title: 'anticodex · 9-domain agent studio', img: '/landing/app-agent.png', alt: 'ANTICODEX Agent Studio: plans, 45,762 skills and live execution log' },
  { id: 'grokbot', num: '04', label: 'GROK BOT', title: 'anticodex · grok bot companion', img: '/landing/app-grokbot.png', alt: 'ANTICODEX GROK BOT: reactive cursor-tracking companion with ElevenLabs voice' },
  { id: 'harness', num: '05', label: 'Harness ADE', title: 'anticodex · harness ade · web & desktop', img: '/landing/app-landing.png', alt: 'ANTICODEX Harness desktop and web launch showcase' }
];

export default function HeroDeck() {
  const [activeId, setActiveId] = useState('codex');
  const [paused, setPaused] = useState(false);
  const [tilt, setTilt] = useState({ rx: 3, ry: -5, mx: 50, my: 30, hovering: false });
  const { enabled } = useLandingMotion();
  const rootRef = useRef(null);
  const index = SURFACES.findIndex((s) => s.id === activeId);
  const surface = SURFACES[index] || SURFACES[0];

  // Auto-cycle through real product surfaces until the visitor interacts.
  useEffect(() => {
    if (!enabled || paused) return undefined;
    const id = setInterval(() => {
      setActiveId((cur) => {
        const i = SURFACES.findIndex((s) => s.id === cur);
        return SURFACES[(i + 1) % SURFACES.length].id;
      });
    }, 5200);
    return () => clearInterval(id);
  }, [enabled, paused]);

  const onMove = (e) => {
    if (!enabled || !rootRef.current) return;
    const r = rootRef.current.getBoundingClientRect();
    if (!r.width || !r.height) return;
    const px = (e.clientX - r.left) / r.width;
    const py = (e.clientY - r.top) / r.height;
    setTilt({ rx: (0.5 - py) * 10, ry: (px - 0.5) * 14, mx: Math.round(px * 100), my: Math.round(py * 100), hovering: true });
  };
  const onLeave = () => setTilt({ rx: 3, ry: -5, mx: 50, my: 30, hovering: false });

  const pick = (id) => { setActiveId(id); setPaused(true); };

  return (
    <div className="lx-deck" ref={rootRef} onPointerMove={onMove} onPointerLeave={onLeave}
      onMouseEnter={() => setPaused(true)} onMouseLeave={() => setPaused(false)}>
      <div className="lx-deck-head">
        <div className="lx-deck-tabs" role="tablist" aria-label="ANTICODEX product surfaces">
          {SURFACES.map((s) => (
            <button key={s.id} type="button" role="tab" aria-selected={activeId === s.id}
              className={`lx-deck-tab${activeId === s.id ? ' lx-active' : ''}`} onClick={() => pick(s.id)}>
              <span>{s.num}</span> {s.label}
            </button>
          ))}
        </div>
        <span className="lx-deck-live"><i /> REAL SCREENSHOTS</span>
      </div>

      <div className="lx-deck-scene">
        <div className="lx-deck-ghost lx-ghost-2" aria-hidden="true" />
        <div className="lx-deck-ghost lx-ghost-1" aria-hidden="true" />
        <figure className="lx-deck-card"
          style={{ '--rx': `${tilt.rx.toFixed(2)}deg`, '--ry': `${tilt.ry.toFixed(2)}deg`, '--mx': `${tilt.mx}%`, '--my': `${tilt.my}%` }}>
          <div className="lx-deck-sheen" aria-hidden="true" style={{ opacity: tilt.hovering ? 0.95 : 0.4 }} />
          <div className="lx-deck-bar">
            <div className="lx-deck-dots"><i /><i /><i /></div>
            <span className="lx-deck-title">{surface.title}</span>
            <span className="lx-deck-index lx-tabular">{surface.num} / 05</span>
          </div>
          <div className="lx-deck-viewport" key={surface.id}>
            <img src={surface.img} alt={surface.alt} width="1440" height="900" />
          </div>
          <div className="lx-deck-progress" aria-hidden="true">
            <span key={`${surface.id}-${paused}`} className={paused ? 'lx-paused' : ''} />
          </div>
        </figure>
        <span className="lx-orbit lx-orbit-a">28 endpoints</span>
        <span className="lx-orbit lx-orbit-b">BYOK · 0 markup</span>
      </div>

      <div className="lx-deck-chips" aria-label="Platform facts">
        <span><i /> 28 model endpoints</span>
        <span><i /> 20 live API tools</span>
        <span><i /> Account-scoped sync</span>
        <span><i /> 0 secrets in source</span>
      </div>
    </div>
  );
}

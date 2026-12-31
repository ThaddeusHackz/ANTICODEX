import React from 'react';
import { useLandingMotion } from '../../landing-motion.jsx';

const INPUTS = ['Web app', 'Desktop · Electron', 'CLI · npx github:ThaddeusHackz/ANTICODEX', 'SDK · typed'];
const OUTPUTS = ['28 provider endpoints', 'MCP servers · Composio 1,500+', 'Local tools · registry-only'];

export default function FluxDiagram() {
  const { enabled } = useLandingMotion();
  return (
    <div className={`lx-flux${enabled ? ' lx-flux-live' : ''}`} aria-label="One bridge architecture">
      <svg className="lx-flux-wires" viewBox="0 0 1000 360" preserveAspectRatio="none" aria-hidden="true">
        {[58, 136, 214, 292].map((y, i) => (
          <path key={`in-${i}`} d={`M 250 ${y} C 360 ${y}, 350 180, 430 180`} className="lx-wire" />
        ))}
        {[72, 180, 288].map((y, i) => (
          <path key={`out-${i}`} d={`M 570 180 C 650 180, 640 ${y}, 750 ${y}`} className="lx-wire" />
        ))}
        {[58, 136, 214, 292].map((y, i) => (
          <circle key={`dot-in-${i}`} r="4" className="lx-pulse-dot">
            <animateMotion dur={`${2.4 + i * 0.35}s`} repeatCount="indefinite" begin={`${i * 0.4}s`}
              path={`M 250 ${y} C 360 ${y}, 350 180, 430 180`} />
          </circle>
        ))}
        {[72, 180, 288].map((y, i) => (
          <circle key={`dot-out-${i}`} r="4" className="lx-pulse-dot lx-pulse-out">
            <animateMotion dur={`${2.2 + i * 0.4}s`} repeatCount="indefinite" begin={`${i * 0.55}s`}
              path={`M 570 180 C 650 180, 640 ${y}, 750 ${y}`} />
          </circle>
        ))}
      </svg>

      <div className="lx-flux-col lx-flux-left">
        {INPUTS.map((t) => <div className="lx-flux-node" key={t}>{t}</div>)}
      </div>

      <div className="lx-flux-core-wrap">
        <div className="lx-flux-core">
          <div className="lx-flux-core-in">
            <span className="lx-flux-core-kicker">ONE CONTRACT</span>
            <b>api/bridge.js</b>
            <small>+ api/v4.js</small>
            <em>one action router · zero deps</em>
          </div>
        </div>
      </div>

      <div className="lx-flux-col lx-flux-right">
        {OUTPUTS.map((t) => <div className="lx-flux-node lx-flux-out" key={t}>{t}</div>)}
      </div>
    </div>
  );
}

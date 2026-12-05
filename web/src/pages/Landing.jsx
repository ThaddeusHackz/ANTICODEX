import React from 'react';
import { Link } from 'react-router-dom';
import { Brand } from '../ui.jsx';
import '../landing.css';

// The public landing page. Pure presentation: no bridge calls, no account state,
// so it renders identically on the website, in the packaged app and offline.
// Claims here mirror README.md — keep them honest when the product moves.

const PROVIDERS = [
  'NVIDIA NIM', 'Numes AI', 'DeepSeek', 'OpenAI', 'Anthropic',
  'Gemini', 'Grok', 'Kimi', 'Qwen', 'Any compatible gateway'
];

const FEATURES = [
  { glyph: '⌗', title: 'Multi-model chat', body: 'One calm thread across 28 provider endpoints. Bring your own keys; switch models mid-conversation, retry any answer, search every chat.' },
  { glyph: '⌘', title: 'Codex workspace', body: 'A code agent on a real folder: apply_patch envelopes, plans, cumulative diffs, JSONL rollouts and `anticodex resume` — with per-action approvals.' },
  { glyph: '✳', title: 'Agent Studio', body: 'Plans, memory, skills and a tool log in one surface. Compose agents from the same provider layer the chat uses.' },
  { glyph: '▦', title: 'Images · Flux', body: 'Text-to-image through Flux endpoints, kept beside the conversation that prompted them.' },
  { glyph: '▶', title: 'Video · Hailuo', body: 'Text-to-video generation without leaving the workspace.' },
  { glyph: '⇄', title: 'Connectors · MCP', body: 'MCP servers plus Composio Connect (1,500+ apps). Local stdio spawning stays registry-only and policy-gated.' },
  { glyph: '▣', title: 'Computer Use', body: 'Screen and input control from the desktop app, under the same approval policy as every other tool.' },
  { glyph: '✦', title: 'Skills & REA', body: 'An indexed skill atlas and Reverse Engineer Anything — evidence-backed teardowns, not guesses.' }
];

const RAIL = [
  { glyph: '⌗', label: 'Chat', tag: '28 endpoints', hot: true },
  { glyph: '⌘', label: 'Codex', tag: 'real files' },
  { glyph: '✳', label: 'Agent Studio', tag: 'plans · memory' },
  { glyph: '▦', label: 'Images', tag: 'Flux' },
  { glyph: '▶', label: 'Video', tag: 'Hailuo' },
  { glyph: '⇄', label: 'Connectors', tag: 'MCP' },
  { glyph: '▣', label: 'Computer Use', tag: 'desktop' }
];

export default function LandingPage() {
  return (
    <div className="lp">
      <div className="lp-wrap">
        <header className="lp-bar">
          <Link to="/" aria-label="ANTICODEX home"><Brand /></Link>
          <nav className="lp-nav" aria-label="Landing sections">
            <a href="#features">Features</a>
            <a href="#bridge">One bridge</a>
            <Link to="/install">Install</Link>
            <a href="https://github.com/ThaddeusHackz/ANTICODEX" rel="noreferrer">GitHub</a>
          </nav>
          <div className="lp-bar-cta">
            <Link className="lp-btn ghost small" to="/login">Sign in</Link>
            <Link className="lp-btn small" to="/signup">Get started</Link>
          </div>
        </header>

        <section className="lp-hero" aria-label="Introduction">
          <div>
            <div className="lp-kicker lp-reveal">The universal AI workspace</div>
            <h1 className="lp-reveal lp-d1">Every model.<br /><em>One workspace.</em></h1>
            <p className="lp-reveal lp-d2">
              Chat-class conversation, Codex-class code agents, an agent studio, Flux images,
              Hailuo video, MCP connectors and computer use — powered by your own model keys
              across 28 provider endpoints. Local-first, BYOK, Apache-2.0.
            </p>
            <div className="lp-cta lp-reveal lp-d3">
              <Link className="lp-btn" to="/signup">Create free account</Link>
              <Link className="lp-btn ghost" to="/login">Sign in</Link>
              <Link className="lp-btn ghost" to="/install">Install the app</Link>
            </div>
            <div className="lp-trust lp-reveal lp-d3">Your keys · your files · open source</div>
          </div>
          <aside className="lp-specimen lp-reveal lp-d2" aria-label="Workspace rail preview">
            <div className="lp-specimen-head"><span>The rail</span><span>web · desktop</span></div>
            {RAIL.map((r) => (
              <div key={r.label} className={`lp-specimen-row ${r.hot ? 'hot' : ''}`}>
                <span className="glyph" aria-hidden="true">{r.glyph}</span>
                <span>{r.label}</span>
                <span className="tag">{r.tag}</span>
              </div>
            ))}
          </aside>
        </section>
      </div>

      <div className="lp-ticker" aria-label="Supported providers">
        <div className="lp-ticker-track">
          {[0, 1].map((half) => (
            <div className="lp-ticker-half" key={half} aria-hidden={half === 1 ? 'true' : undefined}>
              {PROVIDERS.map((p) => <span key={p}>{p}</span>)}
            </div>
          ))}
        </div>
      </div>

      <div className="lp-wrap">
        <section className="lp-section" id="features" aria-label="Features">
          <div className="lp-section-head">
            <div>
              <div className="lp-kicker">What is inside</div>
              <h2>Eight surfaces, one ledger.</h2>
            </div>
            <p className="note">Every feature goes through the same bridge and the same approval policy. Nothing here is a mock.</p>
          </div>
          <div className="lp-ledger">
            {FEATURES.map((f, i) => (
              <div className="lp-row" key={f.title}>
                <span className="num">{String(i + 1).padStart(2, '0')}</span>
                <span className="glyph" aria-hidden="true">{f.glyph}</span>
                <h3>{f.title}</h3>
                <p>{f.body}</p>
              </div>
            ))}
          </div>
        </section>

        <section className="lp-section" id="bridge" aria-label="One bridge">
          <div className="lp-bridge">
            <div>
              <div className="lp-kicker">Architecture</div>
              <h2>One bridge, four front doors.</h2>
              <p>
                The website, the packaged desktop app, the terminal CLI and the SDK preview all
                speak to the same <code>api/bridge.js</code>. A fix that lands in one lands in all —
                your keys resolve from the desktop keychain, your account, or the environment,
                and never from source.
              </p>
              <div className="lp-clients">
                <span>Web · PWA</span><span>Desktop · Electron</span><span>CLI · npx anticodex</span><span>SDK · preview</span>
              </div>
            </div>
            <div className="lp-term" aria-label="Terminal example">
              <div className="lp-term-head"><i /><i /><i /> terminal</div>
              <pre>
                <i># the same workspace, in your shell</i>{'\n'}
                <b>$</b> npx anticodex <u>"explain this repo"</u>{'\n'}
                <b>$</b> anticodex exec <u>"add a test"</u> --json{'\n'}
                <b>$</b> anticodex resume{'\n'}
                <b>$</b> anticodex doctor{'\n'}
                <i>Bridge reachable: ANTICODEX</i>
              </pre>
            </div>
          </div>
        </section>

        <section className="lp-section" aria-label="Install">
          <div className="lp-install">
            <div>
              <div className="lp-kicker">Get it</div>
              <h2>Run it anywhere you work.</h2>
              <p>Desktop app with auto-update and pairing, an installable PWA, or your own
                <code> npm start</code> against a local bridge. Open source under Apache-2.0.</p>
            </div>
            <div className="lp-cta">
              <Link className="lp-btn" to="/install">Install options</Link>
              <a className="lp-btn ghost" href="https://github.com/ThaddeusHackz/ANTICODEX" rel="noreferrer">View source</a>
            </div>
          </div>
        </section>

        <footer className="lp-foot">
          <div>
            <div className="word">ANTICODEX</div>
            <div>The universal AI workspace · Apache-2.0</div>
          </div>
          <div>
            <Link to="/login">Sign in</Link> · <Link to="/signup">Create account</Link> · <Link to="/install">Install</Link><br />
            <a href="https://github.com/ThaddeusHackz/ANTICODEX" rel="noreferrer">GitHub</a> · <a href="https://github.com/ThaddeusHackz/ANTICODEX/releases" rel="noreferrer">Releases</a>
          </div>
        </footer>
      </div>
    </div>
  );
}
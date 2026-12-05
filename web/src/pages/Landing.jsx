import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { Brand } from '../ui.jsx';
import '../landing.css';

// The public landing page. Pure presentation: no bridge calls, no account state.
// Design language studied from qoder.com: light hero, bold sans headline, pill
// buttons, a vivid showcase band with the real product floating over it.
// Product images are real screenshots of this app (web/public/landing).
// Claims mirror README.md. Keep them honest when the product moves.

const PROVIDERS = [
  'NVIDIA NIM', 'Numes AI', 'DeepSeek', 'OpenAI', 'Anthropic',
  'Gemini', 'Grok', 'Kimi', 'Qwen', 'Any compatible gateway'
];

const FEATURES = [
  { glyph: '⌗', title: 'Multi-model chat', body: 'One calm thread across 28 provider endpoints. Bring your own keys; switch models mid-conversation, retry any answer, search every chat.' },
  { glyph: '⌘', title: 'Codex workspace', body: 'A code agent working on a real folder you pick. Patch envelopes, plans, cumulative diffs and session rollouts you can resume from the CLI. Every write asks first.' },
  { glyph: '✳', title: 'Agent Studio', body: 'Plans, memory, skills and a tool log in one surface. Compose agents from the same provider layer the chat uses.' },
  { glyph: '▦', title: 'Images · Flux', body: 'Text-to-image through Flux endpoints, kept beside the conversation that prompted them.' },
  { glyph: '▶', title: 'Video · Hailuo', body: 'Text-to-video generation without leaving the workspace.' },
  { glyph: '⇄', title: 'Connectors · MCP', body: 'MCP servers plus Composio Connect (1,500+ apps). Local stdio spawning stays registry-only and policy-gated.' },
  { glyph: '▣', title: 'Computer Use', body: 'Screen and input control from the desktop app, under the same approval policy as every other tool.' },
  { glyph: '✦', title: 'Skills & REA', body: 'An indexed skill atlas plus Reverse Engineer Anything: teardowns backed by evidence you can check.' }
];

const WAYS = [
  {
    id: 'web', label: 'Web app', kicker: 'In the browser', title: 'The whole workspace, one tab.',
    body: 'Chat, Codex, Agent Studio, images, video and connectors in a fast React app you can install as a PWA. Threads sync to your account, and local copies keep working offline.',
    cta: { to: '/signup', text: 'Open the web app' }, visual: 'chat'
  },
  {
    id: 'desktop', label: 'Desktop', kicker: 'On your machine', title: 'Native files, native keys.',
    body: 'An Electron app that edits a real folder you pick, keeps provider keys in the OS keychain, pairs with your account, and updates itself. Computer use lives here, under the same approvals.',
    cta: { to: '/install', text: 'Download the app' }, visual: 'codex'
  },
  {
    id: 'cli', label: 'CLI', kicker: 'In your shell', title: 'The same agent, in your terminal.',
    body: 'npx anticodex runs tasks with per-tool approvals; exec --json streams Codex-shaped events for scripts; resume picks up JSONL rollouts; doctor checks the bridge. New: the Grok bot, on your xAI key or any provider.',
    cta: { href: 'https://github.com/ThaddeusHackz/ANTICODEX/releases/download/v3.2.0/anticodex-3.2.0.tgz', text: 'Download the CLI' }, visual: 'cli'
  },
  {
    id: 'sdk', label: 'SDK', kicker: 'In your code', title: 'A typed client for the bridge.',
    body: 'A dependency-free ES module with TypeScript declarations: health, models, me and text chat. Bounded timeouts, cancellation and structured errors, with no hidden retries. This is a preview; download it from the release page.',
    cta: { href: 'https://github.com/ThaddeusHackz/ANTICODEX/releases/download/v3.2.0/anticodex-sdk-3.2.0.tgz', text: 'Download the SDK' }, visual: 'sdk'
  }
];

const FAQ = [
  { q: 'How do I get started?', a: 'Create a free account and open the web app, or run your own bridge with npm start and point the CLI at it. The desktop app and PWA are on the Install page. You do not need a model key to look around; a local demo provider answers without one.' },
  { q: 'Which AI models power it?', a: 'Yours. ANTICODEX routes to 28 provider endpoints: NVIDIA NIM and Numes AI first, plus DeepSeek, OpenAI, Anthropic, Gemini, Grok, Kimi, Qwen and any OpenAI- or Anthropic-compatible gateway. Bring your own keys and switch models mid-conversation.' },
  { q: 'Is it open source? What does it cost?', a: 'The code is Apache-2.0. You pay your providers directly for what you use. There is no markup layer and no bundled subscription. Keys resolve from the desktop keychain, your account or the environment, never from source.' },
  { q: 'Where does my data live?', a: 'Local-first: JSON storage on the machine running the bridge, with optional Supabase sync for accounts. Workspaces, chats and keys are scoped per account, and the agent asks before it writes, deletes or runs.' },
  { q: 'Which platforms are supported?', a: 'The web app and PWA run anywhere modern; desktop builds ship for Windows and macOS; the CLI and SDK run on Node 20.3+. See the Install page for the current artifacts.' }
];

const STATS = [
  { value: '28', label: 'provider endpoints' },
  { value: '45,762', label: 'skills indexed' },
  { value: '2,335', label: 'free public APIs' },
  { value: '1,500+', label: 'connector apps' }
];

const USE_CASES = [
  { glyph: '⌘', title: 'Ship a feature', body: 'Point Codex at a real folder, describe the change, review the plan and the diff, approve each write. Resume the session from the CLI later.', to: '/codex', cta: 'Open Codex' },
  { glyph: '✳', title: 'Research with agents', body: 'Agent Studio plans, remembers and logs every tool call. Web search and 2,335 free APIs are grounded into the turn, with sources you can check.', to: '/studio', cta: 'Open Agent Studio' },
  { glyph: '▦', title: 'Make images and video', body: 'Flux text-to-image and Hailuo text-to-video beside the conversation that prompted them. Your keys, your endpoints.', to: '/images', cta: 'Open Images' },
  { glyph: '⟲', title: 'Reverse engineer anything', body: 'Clone a repo and let REA tear it down with evidence: file citations, honest limits, no invented findings.', to: '/rea', cta: 'Open REA' }
];

const CONTROLS = [
  'Provider keys live in the OS keychain on desktop, your account, or the environment. Never in source.',
  'The agent asks before it writes, deletes or runs. Approvals are per action, not a blanket switch.',
  'Workspaces, chats and connectors are scoped per account. Switching accounts never leaks files.',
  'Local-first JSON storage; optional Supabase sync. Your bridge can run entirely on your machine.',
  'Apache-2.0 source. Every claim on this page is checkable in the repo.'
];

function Window({ title, img, alt, className }) {
  return (
    <figure className={`lp-window ${className || ''}`}>
      <div className="lp-window-bar"><i /><i /><i /><span>{title}</span></div>
      <img src={img} alt={alt} loading="lazy" width="1440" height="900" />
    </figure>
  );
}

function WayVisual({ id }) {
  if (id === 'cli') {
    return (
      <div className="lp-term" aria-label="Terminal example">
        <div className="lp-term-head"><i /><i /><i /> terminal</div>
        <pre>
          <i># the same workspace, in your shell</i>{'\n'}
          <b>$</b> npx anticodex <u>"explain this repo"</u>{'\n'}
          <b>$</b> anticodex exec <u>"add a test"</u> --json{'\n'}
          <b>$</b> anticodex grok <u>"what is a rollout?"</u>{'\n'}
          <b>$</b> anticodex resume{'\n'}
          <b>$</b> anticodex doctor{'\n'}
          <i>Bridge reachable: ANTICODEX</i>
        </pre>
      </div>
    );
  }
  if (id === 'sdk') {
    return (
      <div className="lp-term" aria-label="SDK example">
        <div className="lp-term-head"><i /><i /><i /> client.mjs</div>
        <pre>
          <b>import</b> {'{'} createClient {'}'} <b>from</b> <u>'@anticodex/sdk'</u>{'\n'}
          {'\n'}
          <b>const</b> acx = createClient({'{'} baseUrl {'}'}){'\n'}
          <b>await</b> acx.health(){'\n'}
          <b>const</b> {'{'} text {'}'} = <b>await</b> acx.chat({'{'}{'\n'}
          {'  '}messages: [{'{'} role: <u>'user'</u>, content: <u>'Hello'</u> {'}'}]{'\n'}
          {'}'})
        </pre>
      </div>
    );
  }
  if (id === 'codex') {
    return <Window title="ANTICODEX · desktop" img="/landing/app-codex.png" alt="The ANTICODEX desktop workspace: file tree, Monaco editor and the Codex agent panel" />;
  }
  return <Window title="ANTICODEX · chat" img="/landing/app-chat.png" alt="The ANTICODEX chat home: navigation rail, model picker and the Ask anything composer" />;
}

export default function LandingPage() {
  const [way, setWay] = useState('web');
  const active = WAYS.find((w) => w.id === way) || WAYS[0];
  return (
    <div className="lp">
      <div className="lp-wrap">
        <header className="lp-bar">
          <Link to="/" aria-label="ANTICODEX home" className="lp-logo"><Brand /></Link>
          <nav className="lp-nav" aria-label="Landing sections">
            <a href="#features">Features</a>
            <a href="#bridge">Build your way</a>
            <a href="#download">Download</a>
            <a href="#pricing">Pricing</a>
            <a href="#faq">FAQ</a>
            <a href="https://github.com/ThaddeusHackz/ANTICODEX" rel="noreferrer">GitHub</a>
          </nav>
          <div className="lp-bar-cta">
            <Link className="lp-link" to="/login">Sign in</Link>
            <Link className="lp-btn" to="/signup">Get started</Link>
          </div>
        </header>

        <section className="lp-hero" aria-label="Introduction">
          <a className="lp-promo lp-reveal" href="https://github.com/ThaddeusHackz/ANTICODEX/releases/tag/v3.2.0" rel="noreferrer">
            <span className="lp-promo-dot" /> v3.2.0 is out: the GROK BOT app, a new mark, and an account-free IDE <span aria-hidden="true">→</span>
          </a>
          <div className="lp-hero-grid">
            <h1 className="lp-reveal lp-d1">Every model.<br />One workspace.</h1>
            <div className="lp-hero-side lp-reveal lp-d2">
              <p>
                Chat, code agents, an agent studio, Flux images, Hailuo video, MCP connectors
                and computer use, powered by your own model keys across 28 provider endpoints.
                Local-first, BYOK, Apache-2.0.
              </p>
              <div className="lp-cta">
                <Link className="lp-btn" to="/signup">Create free account</Link>
                <a className="lp-btn ghost" href="#download">Download <span aria-hidden="true">↓</span></a>
              </div>
            </div>
          </div>
        </section>
      </div>

      <section className="lp-showcase" aria-label="Product preview">
        <svg className="lp-curves" viewBox="0 0 1440 620" preserveAspectRatio="none" aria-hidden="true">
          <path d="M-60 470 C 260 300, 520 640, 860 430 S 1360 260, 1520 420" fill="none" stroke="rgba(255,255,255,.28)" strokeWidth="2" />
          <path d="M-60 540 C 300 380, 560 700, 900 500 S 1400 330, 1520 500" fill="none" stroke="rgba(9,50,110,.35)" strokeWidth="2" />
          <circle cx="1180" cy="130" r="180" fill="rgba(255,255,255,.07)" />
          <circle cx="220" cy="520" r="120" fill="rgba(9,50,110,.18)" />
        </svg>
        <div className="lp-wrap lp-showcase-inner">
          <Window className="lp-window-main lp-reveal lp-d2" title="ANTICODEX · Codex" img="/landing/app-codex.png" alt="The real Codex workspace: file tree, Monaco editor with line numbers and syntax highlighting, and the agent panel" />
          <Window className="lp-window-side lp-reveal lp-d3" title="ANTICODEX · chat" img="/landing/app-chat.png" alt="The real ANTICODEX chat home: navigation rail, model picker and the Ask anything composer" />
          <p className="lp-showcase-caption lp-reveal lp-d3">Real screenshots. The Codex editor with Monaco and per-action approvals, and the chat home behind it. Your keys, your files.</p>
        </div>
      </section>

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
        <section className="lp-stats" aria-label="ANTICODEX in numbers">
          {STATS.map((s) => (
            <div className="lp-stat" key={s.label}>
              <b>{s.value}</b>
              <span>{s.label}</span>
            </div>
          ))}
        </section>

        <section className="lp-section" id="features" aria-label="Features">
          <div className="lp-section-head">
            <div>
              <div className="lp-kicker">What is inside</div>
              <h2>Everything in one place.</h2>
            </div>
            <p className="note">Every feature runs through the same bridge and the same approval policy.</p>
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

        <section className="lp-section" id="cases" aria-label="Use cases">
          <div className="lp-section-head">
            <div>
              <div className="lp-kicker">What you can do with it</div>
              <h2>Put it to work.</h2>
            </div>
            <p className="note">Four workflows the app ships today, not roadmap promises.</p>
          </div>
          <div className="lp-cases">
            {USE_CASES.map((c) => (
              <div className="lp-case" key={c.title}>
                <span className="lp-case-glyph" aria-hidden="true">{c.glyph}</span>
                <h3>{c.title}</h3>
                <p>{c.body}</p>
                <Link className="lp-case-link" to={c.to}>{c.cta} <span aria-hidden="true">→</span></Link>
              </div>
            ))}
          </div>
        </section>

        <section className="lp-section" id="bridge" aria-label="Build your way">
          <div className="lp-section-head">
            <div>
              <div className="lp-kicker">One bridge, four front doors</div>
              <h2>Build your way.</h2>
            </div>
            <p className="note">Web, desktop, CLI and SDK all speak to the same api/bridge.js, so a fix that lands in one lands in all.</p>
          </div>
          <div className="lp-ways" role="tablist" aria-label="Ways to run ANTICODEX">
            {WAYS.map((w) => (
              <button key={w.id} role="tab" id={`lp-tab-${w.id}`} aria-selected={way === w.id} aria-controls={`lp-panel-${w.id}`} className={`lp-way ${way === w.id ? 'active' : ''}`} onClick={() => setWay(w.id)}>{w.label}</button>
            ))}
          </div>
          <div className="lp-way-panel" role="tabpanel" id={`lp-panel-${active.id}`} aria-labelledby={`lp-tab-${active.id}`}>
            <div className="lp-way-copy">
              <div className="lp-kicker">{active.kicker}</div>
              <h3>{active.title}</h3>
              <p>{active.body}</p>
              {active.cta.to
                ? <Link className="lp-btn ghost" to={active.cta.to}>{active.cta.text}</Link>
                : <a className="lp-btn ghost" href={active.cta.href} rel="noreferrer">{active.cta.text}</a>}
            </div>
            <WayVisual id={active.visual} />
          </div>
        </section>

        <section className="lp-control" id="control" aria-label="Security and control">
          <div className="lp-control-grid">
            <div>
              <div className="lp-kicker">Security and control</div>
              <h2>Control stays with you.</h2>
              <p>No hosted key broker, no silent writes, no shared accounts. The workspace is built so you can verify every claim in the source.</p>
              <a className="lp-btn ghost" href="https://github.com/ThaddeusHackz/ANTICODEX" rel="noreferrer">Read the source</a>
            </div>
            <ul className="lp-control-list">
              {CONTROLS.map((c) => <li key={c}><span aria-hidden="true">✓</span>{c}</li>)}
            </ul>
          </div>
        </section>

        <section className="lp-section" id="download" aria-label="Download">
          <div className="lp-section-head">
            <div>
              <div className="lp-kicker">v3.2.0</div>
              <h2>Download the tools.</h2>
            </div>
            <p className="note">Packages are attached to the GitHub release. Desktop installers are listed on the Install page.</p>
          </div>
          <div className="lp-downloads">
            <div className="lp-dl">
              <h3>CLI</h3>
              <p>The terminal agent plus the Grok bot: tasks, exec --json, resume, doctor. Node 20.3 or newer.</p>
              <code>npm install -g ./anticodex-3.2.0.tgz</code>
              <a className="lp-btn small" href="https://github.com/ThaddeusHackz/ANTICODEX/releases/download/v3.2.0/anticodex-3.2.0.tgz">Download CLI</a>
            </div>
            <div className="lp-dl">
              <h3>SDK</h3>
              <p>Typed JavaScript client for the bridge: health, models, me and chat. No runtime dependencies.</p>
              <code>npm install ./anticodex-sdk-3.2.0.tgz</code>
              <a className="lp-btn small" href="https://github.com/ThaddeusHackz/ANTICODEX/releases/download/v3.2.0/anticodex-sdk-3.2.0.tgz">Download SDK</a>
            </div>
            <div className="lp-dl">
              <h3>IDE app</h3>
              <p>ANTICODEX IDE: the code workspace as its own app. Monaco editor, agent with approvals, terminal runner. Windows, macOS and Linux.</p>
              <code>ANTICODEX-IDE-3.2.0-*.zip</code>
              <a className="lp-btn small" href="https://github.com/ThaddeusHackz/ANTICODEX/releases/tag/v3.2.0">Download IDE</a>
            </div>
            <div className="lp-dl">
              <h3>Desktop app</h3>
              <p>Portable builds for Windows x64, macOS arm64/x64 and Linux x64/arm64, plus the installable PWA. Unsigned: your OS may ask you to confirm the first launch.</p>
              <code>Windows · macOS · Linux · PWA</code>
              <a className="lp-btn small" href="https://github.com/ThaddeusHackz/ANTICODEX/releases/tag/v3.2.0">Download desktop</a>
            </div>
            <div className="lp-dl">
              <h3>GROK BOT app</h3>
              <p>Your own team of AI bots in a messenger. Each bot is a real model on your key, with its own memory and an animated mascot. Local-first, no account. Windows, macOS and Linux.</p>
              <code>ANTICODEX-GROKBOT-3.2.0-*.zip</code>
              <a className="lp-btn small" href="https://github.com/ThaddeusHackz/ANTICODEX/releases/tag/v3.2.0">Download GROK BOT</a>
            </div>
          </div>
          <p className="lp-dl-note">All release artifacts: <a href="https://github.com/ThaddeusHackz/ANTICODEX/releases/tag/v3.2.0" rel="noreferrer">github.com/ThaddeusHackz/ANTICODEX/releases/tag/v3.2.0</a></p>
        </section>

        <section className="lp-pricing" id="pricing" aria-label="Pricing">
          <div className="lp-kicker">Pricing</div>
          <h2>Free. Open source. You pay your providers directly.</h2>
          <p>No subscription, no markup on tokens, no bundled credits. Bring your own keys and the workspace is yours. Apache-2.0.</p>
          <Link className="lp-btn" to="/signup">Create free account</Link>
        </section>

        <section className="lp-section" id="faq" aria-label="Frequently asked questions">
          <div className="lp-section-head">
            <div>
              <div className="lp-kicker">Questions</div>
              <h2>Frequently asked questions</h2>
            </div>
          </div>
          <div className="lp-faq">
            {FAQ.map((f) => (
              <details key={f.q}>
                <summary>{f.q}</summary>
                <p>{f.a}</p>
              </details>
            ))}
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
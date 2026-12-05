import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { Brand } from '../ui.jsx';
import '../landing.css';

// The public landing page. Pure presentation: no bridge calls, no account state,
// so it renders identically on the website, in the packaged app and offline.
// Claims here mirror README.md. Keep them honest when the product moves.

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

const RAIL = [
  { glyph: '＋', label: 'New chat', kbd: '⌘N' },
  { glyph: '⌕', label: 'Search chats', kbd: '⌘K' },
  { glyph: '⌗', label: 'Chat', kbd: '', hot: true },
  { glyph: '⌘', label: 'Codex', kbd: '' },
  { glyph: '✳', label: 'Agent Studio', kbd: '' },
  { glyph: '◌', label: 'Agent Teams', kbd: '' },
  { glyph: '⇄', label: 'Connectors', kbd: '' }
];

// Decorative product specimen, drawn in CSS. The surfaces it shows are real
// (rail order mirrors App.jsx; the dirty tab and approval pill mirror Codex).
function AppMockup() {
  return (
    <div className="lp-app" role="img" aria-label="Preview of the ANTICODEX workspace: navigation rail, open files with an unsaved tab, and an agent approval prompt">
      <div className="lp-app-bar"><i /><i /><i /><span>ANTICODEX · workspace</span><em>⌘K</em></div>
      <div className="lp-app-body">
        <div className="lp-app-rail">
          {RAIL.map((r) => (
            <div key={r.label} className={`lp-app-item ${r.hot ? 'hot' : ''}`}>
              <span aria-hidden="true">{r.glyph}</span> {r.label}
              {r.kbd && <kbd>{r.kbd}</kbd>}
            </div>
          ))}
        </div>
        <div className="lp-app-main">
          <div className="lp-app-tabs">
            <span className="dirty">App.jsx •</span><span>index.js</span><span className="save">⌘S save</span>
          </div>
          <pre className="lp-app-code">
            <i>1</i>  <b>export default function</b> App() {'{'}{'\n'}
            <i>2</i>    <u>return</u> &lt;Workspace model={'{model}'} /&gt;{'\n'}
            <i>3</i>  {'}'}
          </pre>
          <div className="lp-app-ask">
            <span className="dot" /> Agent wants to write <b>src/App.jsx</b>
            <span className="ok">Allow</span><span className="no">Deny</span>
          </div>
          <div className="lp-app-team">
            <div><b>Explore agent</b><span>Done · mapped 14 files</span></div>
            <div><b>Build agent</b><span>Running · apply_patch</span></div>
          </div>
        </div>
      </div>
    </div>
  );
}

const WAYS = [
  {
    id: 'web', label: 'Web app', kicker: 'In the browser', title: 'The whole workspace, one tab.',
    body: 'Chat, Codex, Agent Studio, images, video and connectors in a fast React app you can install as a PWA. Threads sync to your account, and local copies keep working offline.',
    cta: { to: '/signup', text: 'Open the web app' }
  },
  {
    id: 'desktop', label: 'Desktop', kicker: 'On your machine', title: 'Native files, native keys.',
    body: 'An Electron app that edits a real folder you pick, keeps provider keys in the OS keychain, pairs with your account, and updates itself. Computer use lives here, under the same approvals.',
    cta: { to: '/install', text: 'Download the app' }
  },
  {
    id: 'cli', label: 'CLI', kicker: 'In your shell', title: 'The same agent, in your terminal.',
    body: 'npx anticodex runs tasks with per-tool approvals; exec --json streams Codex-shaped events for scripts; resume picks up JSONL rollouts; doctor checks the bridge.',
    cta: { href: 'https://github.com/ThaddeusHackz/ANTICODEX/releases/download/v3.1.1/anticodex-3.1.1.tgz', text: 'Download the CLI' }
  },
  {
    id: 'sdk', label: 'SDK', kicker: 'In your code', title: 'A typed client for the bridge.',
    body: 'A dependency-free ES module with TypeScript declarations: health, models, me and text chat. Bounded timeouts, cancellation and structured errors, with no hidden retries. This is a preview; download it from the release page.',
    cta: { href: 'https://github.com/ThaddeusHackz/ANTICODEX/releases/download/v3.1.1/anticodex-sdk-3.1.1.tgz', text: 'Download the SDK' }
  }
];

// Per-tab specimen for the "Build your way" section.
function WayVisual({ id }) {
  if (id === 'cli') {
    return (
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
  if (id === 'desktop') {
    return (
      <div className="lp-app lp-app-mini" role="img" aria-label="Preview of desktop pairing and key storage">
        <div className="lp-app-bar"><i /><i /><i /><span>ANTICODEX · desktop</span></div>
        <div className="lp-desk-rows">
          <div><span className="dot ok" /> Paired with your account <em>device + website stay separate</em></div>
          <div><span className="dot ok" /> Provider keys in the OS keychain <em>never in source</em></div>
          <div><span className="dot ok" /> Editing a folder you picked <em>approvals on every write</em></div>
          <div><span className="dot" /> Auto-update <em>keeps the app current</em></div>
        </div>
      </div>
    );
  }
  return (
    <div className="lp-app lp-app-mini" role="img" aria-label="Preview of a chat conversation">
      <div className="lp-app-bar"><i /><i /><i /><span>ANTICODEX · chat</span><em>model: your choice</em></div>
      <div className="lp-chat">
        <div className="lp-chat-user">Refactor the auth flow and add tests.</div>
        <div className="lp-chat-ai"><b>ANTICODEX</b> Plan ready: 3 files, 2 new tests. Approve the first patch?</div>
        <div className="lp-chat-input">Ask anything… <span>↵</span></div>
      </div>
    </div>
  );
}

const FAQ = [
  { q: 'How do I get started?', a: 'Create a free account and open the web app, or run your own bridge with npm start and point the CLI at it. The desktop app and PWA are on the Install page. You do not need a model key to look around; a local demo provider answers without one.' },
  { q: 'Which AI models power it?', a: 'Yours. ANTICODEX routes to 28 provider endpoints: NVIDIA NIM and Numes AI first, plus DeepSeek, OpenAI, Anthropic, Gemini, Grok, Kimi, Qwen and any OpenAI- or Anthropic-compatible gateway. Bring your own keys and switch models mid-conversation.' },
  { q: 'Is it open source? What does it cost?', a: 'The code is Apache-2.0. You pay your providers directly for what you use. There is no markup layer and no bundled subscription. Keys resolve from the desktop keychain, your account or the environment, never from source.' },
  { q: 'Where does my data live?', a: 'Local-first: JSON storage on the machine running the bridge, with optional Supabase sync for accounts. Workspaces, chats and keys are scoped per account, and the agent asks before it writes, deletes or runs.' },
  { q: 'Which platforms are supported?', a: 'The web app and PWA run anywhere modern; desktop builds ship for Windows and macOS; the CLI and SDK run on Node 20.3+. See the Install page for the current artifacts.' }
];

export default function LandingPage() {
  const [way, setWay] = useState('web');
  const active = WAYS.find((w) => w.id === way) || WAYS[0];
  return (
    <div className="lp">
      <div className="lp-wrap">
        <header className="lp-bar">
          <Link to="/" aria-label="ANTICODEX home"><Brand /></Link>
          <nav className="lp-nav" aria-label="Landing sections">
            <a href="#features">Features</a>
            <a href="#bridge">Build your way</a>
            <a href="#faq">FAQ</a>
            <a href="#download">Download</a>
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
              Hailuo video, MCP connectors and computer use, powered by your own model keys
              across 28 provider endpoints. Local-first, BYOK, Apache-2.0.
            </p>
            <div className="lp-cta lp-reveal lp-d3">
              <Link className="lp-btn" to="/signup">Create free account</Link>
              <Link className="lp-btn ghost" to="/login">Sign in</Link>
              <Link className="lp-btn ghost" to="/install">Install the app</Link>
            </div>
            <div className="lp-trust lp-reveal lp-d3">Your keys · your files · open source</div>
          </div>
          <div className="lp-hero-visual lp-reveal lp-d2"><AppMockup /></div>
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
            <WayVisual id={active.id} />
          </div>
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

        <section className="lp-section" id="download" aria-label="Download">
          <div className="lp-section-head">
            <div>
              <div className="lp-kicker">v3.1.1</div>
              <h2>Download the tools.</h2>
            </div>
            <p className="note">Packages are attached to the GitHub release. Desktop installers are listed on the Install page.</p>
          </div>
          <div className="lp-downloads">
            <div className="lp-dl">
              <h3>CLI</h3>
              <p>The terminal agent: tasks, exec --json, resume and doctor. Node 20.3 or newer.</p>
              <code>npm install -g ./anticodex-3.1.1.tgz</code>
              <a className="lp-btn small" href="https://github.com/ThaddeusHackz/ANTICODEX/releases/download/v3.1.1/anticodex-3.1.1.tgz">Download CLI</a>
            </div>
            <div className="lp-dl">
              <h3>SDK</h3>
              <p>Typed JavaScript client for the bridge: health, models, me and chat. No runtime dependencies.</p>
              <code>npm install ./anticodex-sdk-3.1.1.tgz</code>
              <a className="lp-btn small" href="https://github.com/ThaddeusHackz/ANTICODEX/releases/download/v3.1.1/anticodex-sdk-3.1.1.tgz">Download SDK</a>
            </div>
            <div className="lp-dl">
              <h3>IDE app</h3>
              <p>ANTICODEX IDE: the code workspace as its own app. Monaco editor, agent with approvals, terminal runner. Windows, macOS and Linux.</p>
              <code>ANTICODEX-IDE-3.1.1-*.zip</code>
              <a className="lp-btn small" href="https://github.com/ThaddeusHackz/ANTICODEX/releases/tag/v3.1.1">Download IDE</a>
            </div>
            <div className="lp-dl">
              <h3>Desktop app</h3>
              <p>Portable builds for Windows x64, macOS arm64/x64 and Linux x64/arm64, plus the installable PWA. Unsigned: your OS may ask you to confirm the first launch.</p>
              <code>Windows · macOS · Linux · PWA</code>
              <a className="lp-btn small" href="https://github.com/ThaddeusHackz/ANTICODEX/releases/tag/v3.1.1">Download desktop</a>
            </div>
          </div>
          <p className="lp-dl-note">All release artifacts: <a href="https://github.com/ThaddeusHackz/ANTICODEX/releases/tag/v3.1.1" rel="noreferrer">github.com/ThaddeusHackz/ANTICODEX/releases/tag/v3.1.1</a></p>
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
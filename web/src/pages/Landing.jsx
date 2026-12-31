import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { Logo } from '../ui.jsx';
import '../landing.css';
import '../landing-3d.css';
import '../landing-x.css';
import {
  MotionProvider, useLandingMotion, useReveal, useScrollEngine, ChromeFX,
  CopyBtn, CountUp, Magnetic, SpotlightCard
} from '../landing-motion.jsx';
import HeroDeck from '../components/landing/HeroDeck.jsx';
import AgentLoop from '../components/landing/AgentLoop.jsx';
import ProviderRouter from '../components/landing/ProviderRouter.jsx';
import FluxDiagram from '../components/landing/FluxDiagram.jsx';
import CommandJump from '../components/landing/CommandJump.jsx';
import ProviderAndOrgShowcase from '../components/ProviderAndOrgShowcase.jsx';
import EcosystemHub from '../components/EcosystemHub.jsx';

const GITHUB = 'https://github.com/ThaddeusHackz/ANTICODEX';
const RELEASES = `${GITHUB}/releases`;

const NAV_LINKS = [
  ['Command loop', 'command-loop'],
  ['Architecture', 'architecture'],
  ['Features', 'features'],
  ['Domains', 'ecosystem'],
  ['Ways to run', 'ways'],
  ['Download', 'download']
];

const CHAPTERS = [
  ['top', 'Launch'],
  ['command-loop', 'Command loop'],
  ['architecture', 'Architecture'],
  ['providers', '28 Endpoints'],
  ['features', 'Features'],
  ['ecosystem', '9 Domains'],
  ['ways', 'Ways to run'],
  ['security', 'Control'],
  ['download', 'Download'],
  ['pricing', 'Pricing'],
  ['faq', 'FAQ']
];

const STREAM_LOGOS = [
  ['NVIDIA NIM', '/logos/nvidia.svg'], ['OpenAI', '/logos/openai.svg'], ['Anthropic', '/logos/anthropic.svg'],
  ['Gemini', '/logos/googlegemini.svg'], ['Grok', '/orgs/xai-grok.svg'], ['DeepSeek', '/logos/deepseek.svg'],
  ['Kimi', '/logos/moonshotai.svg'], ['Qwen', '/logos/qwen.svg'], ['Groq', '/orgs/groq.svg'],
  ['Mistral', '/logos/mistralai.svg'], ['Meta', '/logos/meta.svg'], ['OpenRouter', '/logos/openrouter.svg'],
  ['Perplexity', '/logos/perplexity.svg'], ['Numes AI', '/orgs/numes.svg'], ['MiniMax', '/logos/minimax.svg']
];

function useLatestRelease() {
  const [rel, setRel] = useState(null);
  React.useEffect(() => {
    let live = true;
    (async () => {
      try {
        if (typeof fetch !== 'function') return;
        const res = await fetch(`${GITHUB}/releases/latest`, { headers: { Accept: 'application/vnd.github+json' } });
        if (!res || !res.ok) return;
        const data = await res.json();
        if (!live || !data || typeof data.tag_name !== 'string') return;
        const assets = Array.isArray(data.assets) ? data.assets : [];
        const pick = (re) => {
          const a = assets.find((x) => re.test(x && x.name) && x.browser_download_url);
          return a ? a.browser_download_url : null;
        };
        setRel({
          tag: data.tag_name,
          url: data.html_url || RELEASES,
          cliUrl: pick(/^anticodex-\d[^/]*\.tgz$/),
          sdkUrl: pick(/^anticodex-sdk-\d[^/]*\.tgz$/)
        });
      } catch { /* offline fallback */ }
    })();
    return () => { live = false; };
  }, []);
  return rel;
}

function Window({ title, img, alt, className }) {
  return (
    <figure className={`lx-frame ${className || ''}`}>
      <div className="lx-frame-bar"><i /><i /><i /><span>{title}</span></div>
      <img src={img} alt={alt} loading="lazy" width="1440" height="900" />
    </figure>
  );
}

function WayVisual({ id }) {
  if (id === 'cli') {
    return (
      <div className="lx-term" aria-label="Terminal example">
        <div className="lx-term-head"><i /><i /><i /> terminal</div>
        <pre>
          <i># install once, then talk to your workspace</i>{'\n'}
          <b>$</b> npx anticodex <u>"explain this repo"</u>{'\n'}
          <b>$</b> npm i -g github:ThaddeusHackz/ANTICODEX{'\n'}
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
      <div className="lx-term" aria-label="SDK example">
        <div className="lx-term-head"><i /><i /><i /> client.mjs</div>
        <pre>
          <b>import</b> {'{'} createClient {'}'} <b>from</b> <u>'@anticodex/sdk'</u>{'\n\n'}
          <b>const</b> acx = createClient({'{'} baseUrl {'}'}){'\n'}
          <b>await</b> acx.health(){'\n'}
          <b>const</b> {'{'} text {'}'} = <b>await</b> acx.chat({'{'}{'\n'}
          {'  '}messages: [{'{'} role: <u>'user'</u>, content: <u>'Hello'</u> {'}'}]{'\n'}
          {'}'})
        </pre>
      </div>
    );
  }
  if (id === 'desktop') return <Window title="ANTICODEX · desktop" img="/landing/app-codex.png" alt="ANTICODEX desktop workspace" />;
  return <Window title="ANTICODEX · chat" img="/landing/app-chat.png" alt="ANTICODEX chat workspace" />;
}

function LandingInner() {
  const [way, setWay] = useState('web');
  const [scrolled, setScrolled] = useState(false);
  const [cmdOpen, setCmdOpen] = useState(false);
  const rootRef = React.useRef(null);
  const closeCmd = React.useCallback(() => setCmdOpen(false), []);
  const rel = useLatestRelease();
  const { enabled, mode, toggleMode } = useLandingMotion();
  const active = WAYS.find((w) => w.id === way) || WAYS[0];
  const releaseUrl = rel ? rel.url : RELEASES;

  useScrollEngine();
  useReveal(rootRef);

  React.useEffect(() => {
    const reduced = typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const links = Array.from(document.querySelectorAll('.lx-nav-links a[href^="#"]'));
    const onAnchor = (e) => {
      const id = (e.currentTarget.getAttribute('href') || '').slice(1);
      const el = id && document.getElementById(id);
      if (!el) return;
      e.preventDefault();
      if (typeof el.scrollIntoView === 'function') el.scrollIntoView({ behavior: reduced || !enabled ? 'auto' : 'smooth', block: 'start' });
    };
    links.forEach((l) => l.addEventListener('click', onAnchor));
    const onScroll = () => setScrolled(window.scrollY > 12);
    const onKey = (e) => {
      if ((e.metaKey || e.ctrlKey) && (e.key || '').toLowerCase() === 'k') { e.preventDefault(); setCmdOpen((v) => !v); }
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('keydown', onKey);
    return () => {
      links.forEach((l) => l.removeEventListener('click', onAnchor));
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('keydown', onKey);
    };
  }, [enabled]);

  // Display type is progressive enhancement: the stack in landing-x.css falls
  // back to ui-sans-serif / ui-monospace if the CDN is slow, blocked or offline,
  // so the page never waits on a font to paint.
  React.useEffect(() => {
    const made = [];
    const add = (rel, href, extra) => {
      const el = document.createElement('link');
      el.rel = rel;
      el.href = href;
      if (extra) Object.assign(el, extra);
      document.head.appendChild(el);
      made.push(el);
    };
    add('preconnect', 'https://fonts.googleapis.com');
    add('preconnect', 'https://fonts.gstatic.com', { crossOrigin: 'anonymous' });
    add('stylesheet', 'https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800&family=JetBrains+Mono:wght@400;500;600;700;800&family=Space+Grotesk:wght@500;600;700&display=swap');
    return () => { made.forEach((el) => { if (el.parentNode) el.parentNode.removeChild(el); }); };
  }, []);

  return (
    <div className={`lx${enabled ? ' lx-cinematic' : ' lx-calm'}`} ref={rootRef}>
      <ChromeFX chapters={CHAPTERS} />
      <CommandJump open={cmdOpen} onClose={closeCmd} />

      <div className="lx-ambient" aria-hidden="true">
        <div className="lx-ambient-grid" />
        <div className="lx-aurora lx-aurora-a" />
        <div className="lx-aurora lx-aurora-b" />
        <div className="lx-aurora lx-aurora-c" />
        <div className="lx-grain" />
      </div>

      <header className={`lx-nav${scrolled ? ' lx-scrolled' : ''}`} id="top" data-chapter="top">
        <div className="lx-wrap lx-nav-in">
          <Link className="lx-logo" to="/" aria-label="ANTICODEX home">
            <Logo size={30} />
            <span className="lx-word">ANTI<span className="lx-grad">CODEX</span></span>
          </Link>
          <nav className="lx-nav-links" aria-label="Page sections">
            {NAV_LINKS.map(([label, id]) => <a key={id} href={`#${id}`}>{label}</a>)}
          </nav>
          <div className="lx-nav-cta">
            <button type="button" className="lx-cmd-trigger" onClick={() => setCmdOpen(true)} aria-label="Quick jump">
              <span>Jump</span><kbd>⌘K</kbd>
            </button>
            <button type="button" className="lx-motion-toggle" onClick={toggleMode} title="Toggle cinematic or calm motion"
              aria-label={`Motion: ${mode}. Switch to ${mode === 'cinematic' ? 'calm' : 'cinematic'}`}>
              <i /><span>{mode === 'cinematic' ? 'Motion: Cinematic' : 'Motion: Calm'}</span>
            </button>
            <a className="lx-gh" href={GITHUB} rel="noreferrer" target="_blank">
              <svg width="15" height="15" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true"><path d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27s1.36.09 2 .27c1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.01 8.01 0 0 0 16 8c0-4.42-3.58-8-8-8Z" /></svg>
              Source
            </a>
            <Link className="lx-signin" to="/login">Sign in</Link>
            <Magnetic as={Link} className="lx-btn lx-btn-primary" to="/signup">Get started <span className="lx-arr">↗</span></Magnetic>
          </div>
        </div>
      </header>

      <main>
        {/* ── HERO ────────────────────────────────────────────────────── */}
        <section className="lx-hero lx-wrap">
          <div className="lx-hero-copy">
            <a className="lx-promo" href={releaseUrl} rel="noreferrer" target="_blank">
              <span className="lx-promo-pulse" />
              <span className="lx-promo-text">{rel ? `${rel.tag} is out · V3Code Context Bridge, Harness ADE & GROK BOT` : 'Open source release · notes and downloads'}</span>
              <span className="lx-arr">→</span>
            </a>
            <h1 className="lx-title">
              <span className="lx-line" style={{ '--i': 0 }}>Every model.</span>
              <span className="lx-line" style={{ '--i': 1 }}>One <span className="lx-grad">workspace.</span></span>
              <span className="lx-line lx-line-third" style={{ '--i': 2 }}>Your keys. <em>Your rules.</em></span>
            </h1>
            <p className="lx-sub">
              Chat, code agents, a 9-domain agent studio, Flux images, Hailuo video, ElevenLabs voice, MCP connectors and
              computer use — routed through your own keys across <b>28 provider endpoints</b>. Local-first, BYOK, Apache-2.0.
            </p>
            <div className="lx-hero-cta">
              <Magnetic as="a" className="lx-btn lx-btn-primary lx-btn-lg" href={releaseUrl} rel="noreferrer" target="_blank">
                Download {rel ? rel.tag : 'the latest'} <span className="lx-arr">↓</span>
              </Magnetic>
              <Magnetic as={Link} className="lx-btn lx-btn-outline lx-btn-lg" to="/signup">Open web workspace <span className="lx-arr">↗</span></Magnetic>
            </div>
            <div className="lx-install" role="group" aria-label="Quick install command">
              <span className="lx-ps">$</span><code>npx github:ThaddeusHackz/ANTICODEX</code>
              <CopyBtn text="npx github:ThaddeusHackz/ANTICODEX" />
            </div>
            <ul className="lx-badges" aria-label="Engineering facts">
              <li><i /> Apache-2.0</li>
              <li><i /> 0 runtime dependencies</li>
              <li><i /> 43+ test suites</li>
              <li><i /> local-first</li>
            </ul>
          </div>
          <div className="lx-hero-visual" data-reveal>
            <HeroDeck />
          </div>
        </section>

        {/* ── PROVIDER STREAM ─────────────────────────────────────────── */}
        <div className="lx-stream" aria-label="Supported AI provider logos">
          <div className="lx-stream-label">EVERY MODEL · ONE KEYCHAIN · YOUR PROVIDERS</div>
          <div className="lx-stream-row">
            <div className="lx-stream-track lx-track-left">
              {[...STREAM_LOGOS, ...STREAM_LOGOS].map(([name, src], i) => (
                <span className="lx-stream-item" key={`${name}-${i}`}><img src={src} alt="" width="20" height="20" loading="lazy" />{name}</span>
              ))}
            </div>
          </div>
        </div>

        {/* ── METRICS ─────────────────────────────────────────────────── */}
        <section className="lx-wrap lx-metrics" aria-label="ANTICODEX in numbers" data-reveal>
          <div className="lx-metric"><CountUp target={28} /><span>provider endpoints</span><i>01</i></div>
          <div className="lx-metric"><CountUp target={45762} format="comma" /><span>skills indexed</span><i>02</i></div>
          <div className="lx-metric"><CountUp target={2335} format="comma" /><span>free public APIs</span><i>03</i></div>
          <div className="lx-metric"><CountUp target={1500} format="comma" suffix="+" /><span>connector apps</span><i>04</i></div>
        </section>

        {/* ── COMMAND LOOP (INTERACTIVE) ──────────────────────────────── */}
        <section className="lx-wrap lx-section" id="command-loop" data-chapter="command-loop">
          <div className="lx-section-head" data-reveal>
            <div>
              <p className="lx-kicker"><span>01</span> / THE COMMAND LOOP</p>
              <h2>Nothing happens<br />without your say-so.</h2>
            </div>
            <p className="lx-note">Pick a task, watch the plan and tool calls, then make the call at the approval gate. This is an interactive walkthrough of the real bridge contract — not a live agent run.</p>
          </div>
          <div data-reveal><AgentLoop /></div>
        </section>

        {/* ── ARCHITECTURE ────────────────────────────────────────────── */}
        <section className="lx-wrap lx-section" id="architecture" data-chapter="architecture">
          <div className="lx-section-head" data-reveal>
            <div>
              <p className="lx-kicker"><span>02</span> / ARCHITECTURE</p>
              <h2>One bridge. Every surface.</h2>
            </div>
            <p className="lx-note">Web, desktop, CLI and SDK speak the same action contract, so a fix that lands in one lands in all.</p>
          </div>
          <div data-reveal><FluxDiagram /></div>
        </section>

        {/* ── PROVIDER ROUTER (INTERACTIVE) ───────────────────────────── */}
        <section className="lx-wrap lx-section" id="providers" data-chapter="providers">
          <div className="lx-section-head" data-reveal>
            <div>
              <p className="lx-kicker"><span>03</span> / LIVE CATALOG</p>
              <h2>28 endpoints.<br />Zero lock-in.</h2>
            </div>
            <p className="lx-note">Pulled straight from <code>lib/catalog.js</code>. Filter the real provider directory, inspect each protocol and key slot, and see where your prompt routes.</p>
          </div>
          <div data-reveal><ProviderRouter /></div>
        </section>

        {/* ── FEATURE BENTO ───────────────────────────────────────────── */}
        <section className="lx-wrap lx-section" id="features" data-chapter="features">
          <div className="lx-section-head" data-reveal>
            <div>
              <p className="lx-kicker"><span>04</span> / WHAT IS INSIDE</p>
              <h2>Everything in one place.</h2>
            </div>
            <p className="lx-note">Every feature runs through the same bridge and the same approval policy.</p>
          </div>
          <div className="lx-bento">
            <SpotlightCard className="lx-cell lx-reveal" data-reveal>
              <div className="lx-mini lx-chat-mini" aria-hidden="true">
                <div className="lx-bub a">Summarize the failing test</div>
                <div className="lx-bub b">3 tests fail on <b>egress</b>: the proxy drops CONNECT after redirect…</div>
                <div className="lx-typing"><i /><i /><i /></div>
              </div>
              <h3>Multi-model chat</h3>
              <p>One calm thread across 28 provider endpoints. Bring your own keys, switch models mid-conversation, invoke 20 live APIs, and search every chat.</p>
            </SpotlightCard>
            <SpotlightCard className="lx-cell lx-reveal" data-reveal>
              <div className="lx-mini lx-diff-mini" aria-hidden="true">
                <div className="lx-dline add">+ guard against symlink escape</div>
                <div className="lx-dline del">- naive path join</div>
                <div className="lx-approve">write · approved ✓</div>
              </div>
              <h3>Codex workspace</h3>
              <p>V3Code Context Bridge, Semantic Index, patch envelopes, plans and rollouts you can resume from the CLI. Every write asks first.</p>
            </SpotlightCard>
            <SpotlightCard className="lx-cell lx-reveal" data-reveal>
              <div className="lx-mini lx-plan-mini" aria-hidden="true">
                <div className="lx-step ok">Locate failing suite</div>
                <div className="lx-step ok">Patch egress proxy</div>
                <div className="lx-step now">Run 43+ test suites</div>
              </div>
              <h3>Agent Studio</h3>
              <p>Plans, memory, 9 AI capability domains, skills and a live tool log in one surface.</p>
            </SpotlightCard>
            <SpotlightCard className="lx-cell lx-reveal" data-reveal>
              <div className="lx-mini lx-media-mini">
                <div className="lx-mtile img" aria-hidden="true"><span>Flux</span></div>
                <div className="lx-mtile vid" aria-hidden="true"><span>▶ Hailuo</span></div>
              </div>
              <h3>Images &amp; video</h3>
              <p>Flux text-to-image, Unsplash visual search, ElevenLabs voice and Hailuo text-to-video beside your thread.</p>
            </SpotlightCard>
            <SpotlightCard className="lx-cell lx-reveal" data-reveal>
              <div className="lx-mini lx-chips-mini" aria-hidden="true">
                <span className="lx-chip">GitHub</span><span className="lx-chip">Slack</span><span className="lx-chip">Notion</span><span className="lx-chip">Postgres</span><span className="lx-chip more">+1,496</span>
              </div>
              <h3>Connectors · MCP</h3>
              <p>MCP servers plus Composio Connect. Local stdio spawning stays registry-only and policy-gated, never from raw user input.</p>
            </SpotlightCard>
            <SpotlightCard className="lx-cell lx-reveal" data-reveal>
              <div className="lx-mini lx-num-mini" aria-hidden="true"><b>45,762</b><span>skills indexed</span></div>
              <h3>Skills &amp; REA</h3>
              <p>An indexed skill atlas plus Reverse Engineer Anything: teardowns backed by evidence you can check, not invented findings.</p>
            </SpotlightCard>
            <SpotlightCard className="lx-cell lx-c-computer lx-reveal" data-reveal>
              <div className="lx-mini lx-toggle-mini" aria-hidden="true">
                <div className="lx-trow"><span>shell exec</span><em className="on">ask first</em></div>
                <div className="lx-trow"><span>file write</span><em className="on">ask first</em></div>
                <div className="lx-trow"><span>screen control</span><em className="on">ask first</em></div>
              </div>
              <div className="lx-cell-text">
                <h3>Computer use</h3>
                <p>Screen and input control from the desktop app, under the same per-action approval policy as every other tool.</p>
              </div>
            </SpotlightCard>
          </div>
        </section>

        {/* ── ECOSYSTEM & INSTITUTIONAL NETWORK ───────────────────────── */}
        <section className="lx-wrap lx-section lx-eco-wrap" id="ecosystem" data-chapter="ecosystem">
          <div className="lx-section-head" data-reveal>
            <div>
              <p className="lx-kicker"><span>05</span> / INSTITUTIONAL NETWORK</p>
              <h2>Built in Ghana.<br />Made for everywhere.</h2>
            </div>
            <p className="lx-note">Created by Thaddeus Tagoe (TTECHNOLOGIES) across academic and enterprise touchpoints in Ghana and the UK.</p>
          </div>
          <ProviderAndOrgShowcase />
          <div className="lx-eco-hub" data-reveal><EcosystemHub mode="landing" /></div>
        </section>

        {/* ── USE CASES ───────────────────────────────────────────────── */}
        <section className="lx-wrap lx-section" id="cases">
          <div className="lx-section-head" data-reveal>
            <div>
              <p className="lx-kicker"><span>06</span> / IN PRACTICE</p>
              <h2>Put it to work.</h2>
            </div>
            <p className="lx-note">Four workflows the app ships today, not roadmap promises.</p>
          </div>
          <div className="lx-cases">
            {[
              { n: '01', title: 'Ship a feature', body: 'Point Codex at a real folder, inspect callers with V3Code Context Bridge, review the plan and diff, approve each write.', to: '/codex', cta: 'Open Codex' },
              { n: '02', title: 'Research with agents', body: 'Agent Studio plans, remembers and logs every tool call. Web search, live markets, weather, satellite data and 2,335 free APIs grounded into every turn.', to: '/agent', cta: 'Open Agent Studio' },
              { n: '03', title: 'Make images and video', body: 'Flux text-to-image, Unsplash photography, ElevenLabs voice and Hailuo text-to-video beside the conversation that prompted them.', to: '/images', cta: 'Open Images' },
              { n: '04', title: 'Reverse engineer anything', body: 'Clone a repo and let REA tear it down with evidence: file citations, honest limits, no invented findings.', to: '/rea', cta: 'Open REA' }
            ].map((c) => (
              <SpotlightCard as="article" className="lx-case lx-reveal" key={c.title} data-reveal>
                <span className="lx-case-num">{c.n}</span>
                <h3>{c.title}</h3>
                <p>{c.body}</p>
                <Link className="lx-case-link" to={c.to}>{c.cta} <span className="lx-arr">→</span></Link>
              </SpotlightCard>
            ))}
          </div>
        </section>

        {/* ── WAYS TO RUN ─────────────────────────────────────────────── */}
        <section className="lx-wrap lx-section" id="ways" data-chapter="ways">
          <div className="lx-section-head" data-reveal>
            <div>
              <p className="lx-kicker"><span>07</span> / WAYS TO RUN</p>
              <h2>Four front doors.</h2>
            </div>
            <p className="lx-note">Same bridge, same keys, same approvals. Pick the surface that fits the moment.</p>
          </div>

          <div className="lx-ways lx-reveal" data-reveal role="tablist" aria-label="Ways to run ANTICODEX">
            {WAYS.map((w) => (
              <button key={w.id} type="button" role="tab" id={`lp-tab-${w.id}`} aria-selected={way === w.id}
                aria-controls={`lp-panel-${w.id}`} className={`lx-way${way === w.id ? ' lx-active' : ''}`} onClick={() => setWay(w.id)}>{w.label}</button>
            ))}
          </div>

          <div className="lx-way-panel lx-reveal" data-reveal role="tabpanel" id={`lp-panel-${active.id}`} aria-labelledby={`lp-tab-${active.id}`} key={active.id}>
            <div className="lx-way-copy">
              <p className="lx-kicker">{active.kicker}</p>
              <h3>{active.title}</h3>
              <p>{active.body}</p>
              {active.to
                ? <Link className="lx-btn lx-btn-outline" to={active.to}>{active.cta} <span className="lx-arr">→</span></Link>
                : <a className="lx-btn lx-btn-outline" href={active.href} rel="noreferrer" target="_blank">{active.cta} <span className="lx-arr">→</span></a>}
            </div>
            <WayVisual id={active.visual} />
          </div>
        </section>

        {/* ── SECURITY ────────────────────────────────────────────────── */}
        <section className="lx-dark" id="security" data-chapter="security">
          <div className="lx-dark-scan" aria-hidden="true" />
          <div className="lx-wrap lx-dark-grid">
            <div className="lx-reveal" data-reveal>
              <p className="lx-kicker"><span>08</span> / SECURITY &amp; CONTROL</p>
              <h2>Control stays with you.</h2>
              <p className="lx-dark-sub">No hosted key broker, no silent writes, no shared accounts. The workspace is built so you can verify every claim in the source.</p>
              <Magnetic as="a" className="lx-btn lx-btn-light" href={GITHUB} rel="noreferrer" target="_blank">Read the source <span className="lx-arr">→</span></Magnetic>
            </div>
            <ul className="lx-controls lx-reveal" data-reveal>
              <li><span className="lx-check">✓</span><div><b>Keys never touch source.</b><small>Shared OS keychain on desktop, encrypted host env vars, resolved at runtime.</small></div></li>
              <li><span className="lx-check">✓</span><div><b>The agent asks first.</b><small>Writes, deletes and runs are per-action approvals, not a blanket switch.</small></div></li>
              <li><span className="lx-check">✓</span><div><b>Scoped per account.</b><small>Workspaces, chats and history are strictly isolated to the signed-in account.</small></div></li>
              <li><span className="lx-check">✓</span><div><b>Local-first + serverless sync.</b><small>JSON locally on desktop with persistent Upstash Redis / Supabase cloud sync.</small></div></li>
              <li><span className="lx-check">✓</span><div><b>Network egress is a policy.</b><small>Allowlisting proxy, DNS-aware SSRF checks, redirect re-validation.</small></div></li>
            </ul>
          </div>
        </section>

        {/* ── DOWNLOADS ───────────────────────────────────────────────── */}
        <section className="lx-wrap lx-section" id="download" data-chapter="download">
          <div className="lx-section-head" data-reveal>
            <div>
              <p className="lx-kicker"><span>09</span> / {rel ? rel.tag : 'LATEST RELEASE'}</p>
              <h2>Download the tools.</h2>
            </div>
            <p className="lx-note">Packages are attached to the GitHub release. Every artifact is checkable against the source.</p>
          </div>
          <div className="lx-downloads">
            <SpotlightCard as="article" className="lx-dl lx-reveal" data-reveal>
              <span className="lx-dl-idx">01</span><h3>CLI</h3>
              <p>The terminal agent plus the Grok bot: tasks, exec --json, resume, doctor. Node 20.3 or newer.</p>
              <div className="lx-cmdline"><code>npm i -g github:ThaddeusHackz/ANTICODEX</code><CopyBtn text="npm i -g github:ThaddeusHackz/ANTICODEX" /></div>
              <a className="lx-btn lx-btn-outline lx-small" href={rel && rel.cliUrl ? rel.cliUrl : releaseUrl} rel="noreferrer" target="_blank">Get the CLI <span className="lx-arr">↓</span></a>
            </SpotlightCard>
            <SpotlightCard as="article" className="lx-dl lx-reveal" data-reveal>
              <span className="lx-dl-idx">02</span><h3>SDK</h3>
              <p>Typed JS client: health, models, me, chat. No runtime dependencies.</p>
              <div className="lx-cmdline"><code>npm i ./anticodex-sdk-*.tgz</code><CopyBtn text="npm i ./anticodex-sdk-*.tgz" /></div>
              <a className="lx-btn lx-btn-outline lx-small" href={rel && rel.sdkUrl ? rel.sdkUrl : releaseUrl} rel="noreferrer" target="_blank">Get the SDK <span className="lx-arr">↓</span></a>
            </SpotlightCard>
            <SpotlightCard as="article" className="lx-dl lx-reveal" data-reveal>
              <span className="lx-dl-idx">03</span><h3>Desktop Harness</h3>
              <p>Windows x64, macOS arm64/x64, Linux x64/arm64, plus the installable PWA. Shared encrypted OS keychain.</p>
              <div className="lx-cmdline"><code>Windows · macOS · Linux · PWA</code></div>
              <a className="lx-btn lx-btn-outline lx-small" href={releaseUrl} rel="noreferrer" target="_blank">Get the desktop <span className="lx-arr">↓</span></a>
            </SpotlightCard>
            <SpotlightCard as="article" className="lx-dl lx-reveal" data-reveal>
              <span className="lx-dl-idx">04</span><h3>V3Code IDE app</h3>
              <p>Standalone Monaco IDE with Context Bridge, Semantic Index, Design Mode, and terminal runner. Account-free.</p>
              <div className="lx-cmdline"><code>ANTICODEX-V3CODE-*.zip</code></div>
              <a className="lx-btn lx-btn-outline lx-small" href={releaseUrl} rel="noreferrer" target="_blank">Get the IDE <span className="lx-arr">↓</span></a>
            </SpotlightCard>
            <SpotlightCard as="article" className="lx-dl lx-reveal" data-reveal>
              <span className="lx-dl-idx">05</span><h3>GROK BOT app</h3>
              <p>Reactive cursor-tracking AI companion with ElevenLabs voice mode, Peek mode, and live API tools. Local-first.</p>
              <div className="lx-cmdline"><code>ANTICODEX-GROKBOT-*.zip</code></div>
              <a className="lx-btn lx-btn-outline lx-small" href={releaseUrl} rel="noreferrer" target="_blank">Get GROK BOT <span className="lx-arr">↓</span></a>
            </SpotlightCard>
          </div>
          <p className="lx-dl-note">All release artifacts: <a href={RELEASES} rel="noreferrer" target="_blank">github.com/ThaddeusHackz/ANTICODEX/releases</a></p>
        </section>

        {/* ── PRICING ─────────────────────────────────────────────────── */}
        <section className="lx-wrap" id="pricing" data-chapter="pricing">
          <div className="lx-pricing lx-reveal" data-reveal>
            <div className="lx-pricing-orbit" aria-hidden="true" />
            <p className="lx-kicker">OPEN SOURCE · APACHE-2.0</p>
            <h2>Free. Open source. You pay your providers directly.</h2>
            <p>No subscription, no markup on tokens, no bundled credits. Bring your own keys and the workspace is yours.</p>
            <Magnetic as={Link} className="lx-btn lx-btn-primary lx-btn-lg" to="/signup">Create free account <span className="lx-arr">↗</span></Magnetic>
          </div>
        </section>

        {/* ── FAQ ─────────────────────────────────────────────────────── */}
        <section className="lx-wrap lx-section" id="faq" data-chapter="faq">
          <div className="lx-section-head" data-reveal>
            <div>
              <p className="lx-kicker"><span>10</span> / QUESTIONS</p>
              <h2>Frequently asked.</h2>
            </div>
          </div>
          <div className="lp-faq lx-faq lx-reveal" data-reveal>
            <details open>
              <summary>How do I get started?</summary>
              <p>Create a free account and open the web app, or run your own bridge with <code>npm start</code> and point the CLI at it. You do not need a model key to look around: a local demo provider answers without one.</p>
            </details>
            <details>
              <summary>Which AI models power it?</summary>
              <p>Yours. ANTICODEX routes to 28 provider endpoints: NVIDIA NIM and Numes AI first, plus DeepSeek, OpenAI, Anthropic, Gemini, Grok, Kimi, Qwen, Groq, Infron and any OpenAI- or Anthropic-compatible gateway.</p>
            </details>
            <details>
              <summary>Is it open source? What does it cost?</summary>
              <p>The code is Apache-2.0. You pay your providers directly for what you use: no markup layer, no bundled subscription.</p>
            </details>
            <details>
              <summary>Where does my data live?</summary>
              <p>Local-first on desktop with encrypted OS keychain sync, plus private account-scoped cloud persistence so your chats and history are retrievable whenever you sign in.</p>
            </details>
            <details>
              <summary>Which platforms are supported?</summary>
              <p>The web app and PWA run anywhere modern. Desktop Harness, V3Code IDE and GROK BOT builds ship for Windows, macOS and Linux. The CLI and SDK run on Node 20.3+.</p>
            </details>
          </div>
        </section>

        {/* ── FINAL CTA ───────────────────────────────────────────────── */}
        <section className="lx-wrap lx-section">
          <div className="lx-cta lx-reveal" data-reveal>
            <div className="lx-cta-beam" aria-hidden="true" />
            <p className="lx-kicker">FREE · OPEN SOURCE · APACHE-2.0</p>
            <h2>Run it anywhere you work.</h2>
            <p className="lx-cta-sub">No subscription. No markup on tokens. Bring your own keys and the workspace is yours.</p>
            <div className="lx-cta-btns">
              <Magnetic as={Link} className="lx-btn lx-btn-primary lx-btn-lg" to="/install">Install options <span className="lx-arr">↗</span></Magnetic>
              <Magnetic as="a" className="lx-btn lx-btn-outline lx-btn-lg" href={GITHUB} rel="noreferrer" target="_blank">View source <span className="lx-arr">↗</span></Magnetic>
            </div>
          </div>
        </section>
      </main>

      <footer className="lx-foot">
        <div className="lx-wrap lx-foot-in">
          <div>
            <div className="lx-foot-word">ANTI<span className="lx-grad">CODEX</span></div>
            <p>The universal AI workspace · Created by Thaddeus Tagoe (TTECHNOLOGIES) · Apache-2.0</p>
          </div>
          <nav aria-label="Footer links">
            <Link to="/login">Sign in</Link>
            <Link to="/signup">Create account</Link>
            <Link to="/install">Install</Link>
            <a href={GITHUB} rel="noreferrer" target="_blank">GitHub</a>
            <a href={RELEASES} rel="noreferrer" target="_blank">Releases</a>
            <a href={`${GITHUB}/blob/main/LICENSE`} rel="noreferrer" target="_blank">License</a>
            <a href="#top">Back to top ↑</a>
          </nav>
        </div>
      </footer>
    </div>
  );
}

export default function LandingPage() {
  return <MotionProvider><LandingInner /></MotionProvider>;
}

const WAYS = [
  { id: 'web', label: 'Web app', kicker: 'In the browser', title: 'The whole workspace, one tab.', body: 'Chat, Codex, 9-Domain Agent Studio, images, video and connectors in a fast React app you can install as a PWA. Threads sync privately to your signed-in account.', to: '/signup', cta: 'Open the web app', visual: 'web' },
  { id: 'desktop', label: 'Desktop', kicker: 'On your machine', title: 'Native files, native keys.', body: 'An Electron app that edits a real folder you pick, keeps provider keys in a shared encrypted OS keychain, pairs with your account and updates itself.', to: '/install', cta: 'Download the app', visual: 'desktop' },
  { id: 'cli', label: 'CLI', kicker: 'In your shell', title: 'The same agent, in your terminal.', body: 'Install once with npm i -g github:ThaddeusHackz/ANTICODEX, then run tasks with per-tool approvals, exec --json, resume, and doctor.', href: RELEASES, cta: 'Download the CLI', visual: 'cli' },
  { id: 'sdk', label: 'SDK', kicker: 'In your code', title: 'A typed client for the bridge.', body: 'A dependency-free ES module with TypeScript declarations: health, models, me and text chat. Bounded timeouts and structured errors.', href: RELEASES, cta: 'Download the SDK', visual: 'sdk' }
];

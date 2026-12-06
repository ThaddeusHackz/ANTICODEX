import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { Logo } from '../ui.jsx';
import '../landing.css';

// The public landing page (light editorial redesign, scoped under .lp so the
// dark app chrome is untouched). Pure presentation: no bridge calls, no account
// state. Product images are real screenshots (web/public/landing). Release
// tags, release links and CLI/SDK tarball URLs are fetched live from the GitHub
// API, so nothing here hardcodes a version number; without network the page
// falls back to neutral labels and the releases list.
// Copy contract: tests/test-web-mount.mjs pins several exact strings
// (headlines, tab labels, stats, FAQ). Keep them when editing copy.

const GITHUB = 'https://github.com/ThaddeusHackz/ANTICODEX';
const RELEASES = `${GITHUB}/releases`;

const PROVIDERS = [
  'NVIDIA NIM', 'Numes AI', 'DeepSeek', 'OpenAI', 'Anthropic',
  'Gemini', 'Grok', 'Kimi', 'Qwen', 'Any compatible gateway'
];

const NAV_LINKS = [
  ['Features', 'features'],
  ['Architecture', 'architecture'],
  ['Ways to run', 'ways'],
  ['Security', 'security'],
  ['Download', 'download'],
  ['FAQ', 'faq']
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
      } catch { /* offline or rate limited: neutral fallbacks stay */ }
    })();
    return () => { live = false; };
  }, []);
  return rel;
}

function CopyBtn({ text, label = 'copy' }) {
  const [done, setDone] = useState(false);
  const copy = async () => {
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) await navigator.clipboard.writeText(text);
      else throw new Error('no clipboard');
    } catch {
      try {
        const ta = document.createElement('textarea');
        ta.value = text;
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        ta.remove();
      } catch { /* selection only */ }
    }
    setDone(true);
    setTimeout(() => setDone(false), 1400);
  };
  return (
    <button type="button" className={`lp-copy${done ? ' done' : ''}`} onClick={copy} aria-label={`Copy ${text}`}>
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
        <rect x="9" y="9" width="13" height="13" rx="2" /><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
      </svg>
      <em>{done ? 'copied' : label}</em>
    </button>
  );
}

function Stat({ target, format, suffix = '', label }) {
  const ref = React.useRef(null);
  React.useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const reduced = typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduced || typeof window.IntersectionObserver !== 'function' || typeof requestAnimationFrame !== 'function') return;
    const fmt = (n) => (format === 'comma' ? `${n.toLocaleString('en-US')}${suffix}` : `${n}${suffix}`);
    const io = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        if (!entry.isIntersecting) return;
        io.disconnect();
        const t0 = performance.now();
        const dur = 1100;
        const tick = (t) => {
          const p = Math.min(1, (t - t0) / dur);
          const eased = 1 - Math.pow(1 - p, 3);
          el.textContent = fmt(Math.round(target * eased));
          if (p < 1) requestAnimationFrame(tick);
        };
        requestAnimationFrame(tick);
      });
    }, { threshold: 0.6 });
    io.observe(el);
    return () => io.disconnect();
  }, [target, format, suffix]);
  const initial = format === 'comma' ? `${target.toLocaleString('en-US')}${suffix}` : `${target}${suffix}`;
  return (
    <div className="lp-stat">
      <b ref={ref}>{initial}</b>
      <span>{label}</span>
    </div>
  );
}

function Window({ title, img, alt, className }) {
  return (
    <figure className={`lp-frame ${className || ''}`}>
      <div className="lp-frame-bar"><i /><i /><i /><span>{title}</span></div>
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
          <i># install once, then talk to your workspace</i>{'\n'}
          <b>$</b> npm i -g github:ThaddeusHackz/ANTICODEX{'\n'}
          <b>$</b> anticodex <u>"explain this repo"</u>{'\n'}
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
          <b>import</b> {'{'} createClient {'}'} <b>from</b> <u>'./sdk/index.js'</u>{'\n'}
          {'\n'}
          <b>const</b> acx = createClient({'{'} baseUrl {'}'}){'\n'}
          <b>await</b> acx.health(){'\n'}
          <b>const</b> {'{'} text {'}'} = <b>await</b> acx.chat({'{'}{'\n'}
          {'  '}messages: [{'{'} role: <u>'user'</u>, content: <u>'Hello'</u> {'}'}]{"\n"}
          {'}'})
        </pre>
      </div>
    );
  }
  if (id === 'desktop') {
    return <Window title="ANTICODEX · desktop" img="/landing/app-codex.png" alt="The ANTICODEX desktop workspace: file tree, Monaco editor and the Codex agent panel" />;
  }
  return <Window title="ANTICODEX · chat" img="/landing/app-chat.png" alt="The ANTICODEX chat home: navigation rail, model picker and the Ask anything composer" />;
}

export default function LandingPage() {
  const [way, setWay] = useState('web');
  const [scrolled, setScrolled] = useState(false);
  const rootRef = React.useRef(null);
  const rel = useLatestRelease();
  const active = WAYS.find((w) => w.id === way) || WAYS[0];
  const releaseUrl = rel ? rel.url : RELEASES;

  React.useEffect(() => {
    if (typeof window.matchMedia !== 'function') return;
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const links = Array.from(document.querySelectorAll('.lp-nav-links a[href^="#"]'));
    const onAnchor = (e) => {
      const id = (e.currentTarget.getAttribute('href') || '').slice(1);
      const el = id && document.getElementById(id);
      if (!el) return;
      e.preventDefault();
      if (typeof el.scrollIntoView === 'function') el.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth', block: 'start' });
    };
    links.forEach((l) => l.addEventListener('click', onAnchor));
    const onScroll = () => setScrolled(window.scrollY > 8);
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      links.forEach((l) => l.removeEventListener('click', onAnchor));
      window.removeEventListener('scroll', onScroll);
    };
  }, []);

  React.useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    const els = Array.from(root.querySelectorAll('.lp-reveal'));
    if (!els.length) return;
    const reduced = typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduced || typeof window.IntersectionObserver !== 'function') {
      els.forEach((el) => el.classList.add('in'));
      return;
    }
    const io = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) {
          entry.target.classList.add('in');
          io.unobserve(entry.target);
        }
      });
    }, { threshold: 0.12, rootMargin: '0px 0px -6% 0px' });
    els.forEach((el) => io.observe(el));
    return () => io.disconnect();
  }, []);

  React.useEffect(() => {
    const link = document.createElement('link');
    link.rel = 'stylesheet';
    link.href = 'https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800&family=JetBrains+Mono:wght@400;500;600;700;800&display=swap';
    document.head.appendChild(link);
    return () => { if (link.parentNode) link.parentNode.removeChild(link); };
  }, []);

  return (
    <div className="lp" ref={rootRef}>
      <div className="lp-bg" aria-hidden="true">
        <div className="lp-bg-grid" />
        <div className="lp-blob lp-blob-a" />
        <div className="lp-blob lp-blob-b" />
        <div className="lp-blob lp-blob-c" />
      </div>

      <header className={`lp-nav${scrolled ? ' scrolled' : ''}`} id="top">
        <div className="lp-wrap lp-nav-in">
          <Link className="lp-logo" to="/" aria-label="ANTICODEX home">
            <Logo size={28} />
            <span className="lp-word">ANTI<span className="lp-grad">CODEX</span></span>
          </Link>
          <nav className="lp-nav-links" aria-label="Page sections">
            {NAV_LINKS.map(([label, id]) => <a key={id} href={`#${id}`}>{label}</a>)}
          </nav>
          <div className="lp-nav-cta">
            <a className="lp-gh" href={GITHUB} rel="noreferrer" target="_blank">
              <svg width="16" height="16" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true"><path d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27s1.36.09 2 .27c1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.01 8.01 0 0 0 16 8c0-4.42-3.58-8-8-8Z" /></svg>
              Source
            </a>
            <Link className="lp-signin" to="/login">Sign in</Link>
            <Link className="lp-btn lp-btn-dark" to="/signup">Get started</Link>
          </div>
        </div>
      </header>

      <main>
        <section className="lp-hero lp-wrap">
          <div className="lp-hero-copy lp-reveal">
            <a className="lp-promo" href={releaseUrl} rel="noreferrer" target="_blank">
              <span className="lp-dot" />
              {rel ? `${rel.tag} is out: GROK BOT app, a refined mark, an account-free IDE` : 'Open source release: notes and downloads'}
              <span className="lp-arr" aria-hidden="true">&#8594;</span>
            </a>
            <h1>Every model.<br /><span className="lp-grad">One workspace.</span></h1>
            <p className="lp-sub">
              Chat, code agents, an agent studio, Flux images, Hailuo video, MCP connectors and
              computer use, routed through your own keys across <b>28 provider endpoints</b>.
              Local-first, BYOK, Apache-2.0.
            </p>
            <div className="lp-hero-cta">
              <a className="lp-btn lp-btn-dark" href={releaseUrl} rel="noreferrer" target="_blank">Download {rel ? rel.tag : 'the latest'} <span className="lp-arr" aria-hidden="true">&#8595;</span></a>
              <div className="lp-install" role="group" aria-label="Quick install command">
                <span className="lp-ps">$</span><code>npx github:ThaddeusHackz/ANTICODEX</code>
                <CopyBtn text="npx github:ThaddeusHackz/ANTICODEX" />
              </div>
            </div>
            <ul className="lp-badges" aria-label="Engineering facts">
              <li>Apache-2.0</li>
              <li>0 runtime dependencies</li>
              <li>43 test suites</li>
              <li>local-first</li>
            </ul>
          </div>

          <div className="lp-hero-visual lp-reveal lp-d2">
            <figure className="lp-frame">
              <div className="lp-frame-bar"><i /><i /><i /><span>anticodex · codex</span></div>
              <img src="/landing/app-codex.png" alt="The ANTICODEX Codex workspace: file tree, Monaco editor and the agent approval panel" width="1440" height="900" />
            </figure>
            <figure className="lp-frame lp-chat-frame">
              <div className="lp-frame-bar"><i /><i /><i /><span>anticodex · chat</span></div>
              <img src="/landing/app-chat.png" alt="The ANTICODEX chat home with model picker and composer" width="1600" height="1000" loading="lazy" />
            </figure>
            <div className="lp-glow" aria-hidden="true" />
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

        <section className="lp-wrap lp-stats" aria-label="ANTICODEX in numbers">
          <Stat target={28} label="provider endpoints" />
          <Stat target={45762} format="comma" label="skills indexed" />
          <Stat target={2335} format="comma" label="free public APIs" />
          <Stat target={1500} format="comma" suffix="+" label="connector apps" />
        </section>

        <section className="lp-wrap lp-section" id="architecture">
          <div className="lp-section-head lp-reveal">
            <div>
              <p className="lp-kicker">Architecture</p>
              <h2>One bridge. Every surface.</h2>
            </div>
            <p className="lp-note">Web, desktop, CLI and SDK speak the same action contract, so a fix that lands in one lands in all.</p>
          </div>
          <div className="lp-arch lp-reveal lp-d1">
            <div className="lp-arch-col">
              <div className="lp-arch-node">Web app</div>
              <div className="lp-arch-node">Desktop · Electron</div>
              <div className="lp-arch-node">CLI · <code>npx github:ThaddeusHackz/ANTICODEX</code></div>
              <div className="lp-arch-node">SDK · typed</div>
            </div>
            <div className="lp-arch-link" aria-hidden="true" />
            <div className="lp-arch-core">
              <div className="lp-arch-node core">
                <span className="lp-mono">api/bridge.js</span>
                <small>one action router · zero deps</small>
              </div>
            </div>
            <div className="lp-arch-link" aria-hidden="true" />
            <div className="lp-arch-col">
              <div className="lp-arch-node"><b>28</b> provider endpoints</div>
              <div className="lp-arch-node">MCP servers · Composio <b>1,500+</b></div>
              <div className="lp-arch-node">Local tools · registry-only</div>
            </div>
          </div>
        </section>

        <section className="lp-wrap lp-section" id="features">
          <div className="lp-section-head lp-reveal">
            <div>
              <p className="lp-kicker">What is inside</p>
              <h2>Everything in one place.</h2>
            </div>
            <p className="lp-note">Every feature runs through the same bridge and the same approval policy.</p>
          </div>
          <div className="lp-bento">
            <article className="lp-cell lp-reveal">
              <div className="lp-mini lp-chat-mini" aria-hidden="true">
                <div className="lp-bub a">Summarize the failing test</div>
                <div className="lp-bub b">3 tests fail on <b>egress</b>: the proxy drops CONNECT after redirect…</div>
              </div>
              <h3>Multi-model chat</h3>
              <p>One calm thread across 28 provider endpoints. Bring your own keys, switch models mid-conversation, retry any answer, search every chat.</p>
            </article>
            <article className="lp-cell lp-reveal lp-d1">
              <div className="lp-mini lp-diff-mini" aria-hidden="true">
                <div className="lp-dline add">+ guard against symlink escape</div>
                <div className="lp-dline del">- naive path join</div>
                <div className="lp-approve">write · approved ✓</div>
              </div>
              <h3>Codex workspace</h3>
              <p>A code agent on a real folder you pick: patch envelopes, plans and rollouts you can resume from the CLI. Every write asks first.</p>
            </article>
            <article className="lp-cell lp-reveal lp-d2">
              <div className="lp-mini lp-plan-mini" aria-hidden="true">
                <div className="lp-step ok">Locate failing suite</div>
                <div className="lp-step ok">Patch egress proxy</div>
                <div className="lp-step now">Run 43 test suites</div>
              </div>
              <h3>Agent Studio</h3>
              <p>Plans, memory, skills and a tool log in one surface. Composed from the same provider layer the chat uses.</p>
            </article>
            <article className="lp-cell lp-reveal">
              <div className="lp-mini lp-media-mini">
                <div className="lp-mtile img" aria-hidden="true"><span>Flux</span></div>
                <div className="lp-mtile vid" aria-hidden="true"><span>▶ Hailuo</span></div>
              </div>
              <h3>Images &amp; video</h3>
              <p>Flux text-to-image and Hailuo text-to-video, kept beside the conversation that prompted them. Your keys, your endpoints.</p>
            </article>
            <article className="lp-cell lp-reveal lp-d1">
              <div className="lp-mini lp-chips-mini" aria-hidden="true">
                <span className="lp-chip">GitHub</span><span className="lp-chip">Slack</span><span className="lp-chip">Notion</span><span className="lp-chip">Postgres</span><span className="lp-chip more">+1,496</span>
              </div>
              <h3>Connectors · MCP</h3>
              <p>MCP servers plus Composio Connect. Local stdio spawning stays registry-only and policy-gated, never from raw user input.</p>
            </article>
            <article className="lp-cell lp-reveal lp-d2">
              <div className="lp-mini lp-num-mini" aria-hidden="true"><b>45,762</b><span>skills indexed</span></div>
              <h3>Skills &amp; REA</h3>
              <p>An indexed skill atlas plus Reverse Engineer Anything: teardowns backed by evidence you can check, not invented findings.</p>
            </article>
            <article className="lp-cell lp-c-computer lp-reveal lp-d3">
              <div className="lp-mini lp-toggle-mini" aria-hidden="true">
                <div className="lp-trow"><span>shell exec</span><em className="on">ask first</em></div>
                <div className="lp-trow"><span>file write</span><em className="on">ask first</em></div>
                <div className="lp-trow"><span>screen control</span><em className="on">ask first</em></div>
              </div>
              <div className="lp-cell-text">
                <h3>Computer use</h3>
                <p>Screen and input control from the desktop app, under the same per-action approval policy as every other tool.</p>
              </div>
            </article>
          </div>
        </section>

        <section className="lp-wrap lp-section" id="cases">
          <div className="lp-section-head lp-reveal">
            <div>
              <p className="lp-kicker">What you can do with it</p>
              <h2>Put it to work.</h2>
            </div>
            <p className="lp-note">Four workflows the app ships today, not roadmap promises.</p>
          </div>
          <div className="lp-cases">
            {[
              { title: 'Ship a feature', body: 'Point Codex at a real folder, describe the change, review the plan and the diff, approve each write. Resume the session from the CLI later.', to: '/codex', cta: 'Open Codex' },
              { title: 'Research with agents', body: 'Agent Studio plans, remembers and logs every tool call. Web search and 2,335 free APIs are grounded into the turn, with sources you can check.', to: '/studio', cta: 'Open Agent Studio' },
              { title: 'Make images and video', body: 'Flux text-to-image and Hailuo text-to-video beside the conversation that prompted them. Your keys, your endpoints.', to: '/images', cta: 'Open Images' },
              { title: 'Reverse engineer anything', body: 'Clone a repo and let REA tear it down with evidence: file citations, honest limits, no invented findings.', to: '/rea', cta: 'Open REA' }
            ].map((c) => (
              <div className="lp-case lp-reveal" key={c.title}>
                <h3>{c.title}</h3>
                <p>{c.body}</p>
                <Link className="lp-case-link" to={c.to}>{c.cta} <span className="lp-arr" aria-hidden="true">&#8594;</span></Link>
              </div>
            ))}
          </div>
        </section>

        <section className="lp-wrap lp-section" id="ways">
          <div className="lp-section-head lp-reveal">
            <div>
              <p className="lp-kicker">Ways to run</p>
              <h2>Four front doors.</h2>
            </div>
            <p className="lp-note">Same bridge, same keys, same approvals. Pick the surface that fits the moment.</p>
          </div>

          <div className="lp-ways lp-reveal lp-d1" role="tablist" aria-label="Ways to run ANTICODEX">
            {WAYS.map((w) => (
              <button key={w.id} type="button" role="tab" id={`lp-tab-${w.id}`} aria-selected={way === w.id} aria-controls={`lp-panel-${w.id}`} className={`lp-way${way === w.id ? ' active' : ''}`} onClick={() => setWay(w.id)}>{w.label}</button>
            ))}
          </div>

          <div className="lp-way-panel lp-reveal lp-d2" role="tabpanel" id={`lp-panel-${active.id}`} aria-labelledby={`lp-tab-${active.id}`}>
            <div className="lp-way-copy">
              <p className="lp-kicker">{active.kicker}</p>
              <h3>{active.title}</h3>
              <p>{active.body}</p>
              {active.to
                ? <Link className="lp-btn lp-btn-ghost" to={active.to}>{active.cta}</Link>
                : <a className="lp-btn lp-btn-ghost" href={active.href} rel="noreferrer" target="_blank">{active.cta}</a>}
            </div>
            <WayVisual id={active.visual} />
          </div>
        </section>

        <section className="lp-dark" id="security">
          <div className="lp-wrap lp-dark-grid">
            <div className="lp-reveal">
              <p className="lp-kicker">Security &amp; control</p>
              <h2>Control stays with you.</h2>
              <p className="lp-dark-sub">No hosted key broker, no silent writes, no shared accounts. The workspace is built so you can verify every claim in the source.</p>
              <a className="lp-btn lp-btn-light" href={GITHUB} rel="noreferrer" target="_blank">Read the source <span className="lp-arr" aria-hidden="true">&#8594;</span></a>
            </div>
            <ul className="lp-controls lp-reveal lp-d1">
              <li><span className="lp-check">✓</span><div><b>Keys never touch source.</b><small>OS keychain on desktop, your account, or the environment, resolved at runtime.</small></div></li>
              <li><span className="lp-check">✓</span><div><b>The agent asks first.</b><small>Writes, deletes and runs are per-action approvals, not a blanket switch.</small></div></li>
              <li><span className="lp-check">✓</span><div><b>Scoped per account.</b><small>Workspaces, chats and connectors are isolated; switching accounts never leaks files.</small></div></li>
              <li><span className="lp-check">✓</span><div><b>Local-first storage.</b><small>JSON on the machine running the bridge; optional Supabase sync for accounts.</small></div></li>
              <li><span className="lp-check">✓</span><div><b>Network egress is a policy.</b><small>Allowlisting proxy, DNS-aware SSRF checks, redirect re-validation.</small></div></li>
            </ul>
          </div>
        </section>

        <section className="lp-wrap lp-section" id="download">
          <div className="lp-section-head lp-reveal">
            <div>
              <p className="lp-kicker">{rel ? rel.tag : 'Latest release'}</p>
              <h2>Download the tools.</h2>
            </div>
            <p className="lp-note">Packages are attached to the GitHub release. Every artifact is checkable against the source.</p>
          </div>
          <div className="lp-downloads">
            <article className="lp-dl lp-reveal">
              <h3>CLI</h3>
              <p>The terminal agent plus the Grok bot: tasks, exec --json, resume, doctor. Node 20.3 or newer.</p>
              <div className="lp-cmd"><code>npm i -g github:ThaddeusHackz/ANTICODEX</code><CopyBtn text="npm i -g github:ThaddeusHackz/ANTICODEX" label="" /></div>
              <a className="lp-btn lp-btn-ghost lp-small" href={rel && rel.cliUrl ? rel.cliUrl : releaseUrl} rel="noreferrer" target="_blank">Get the CLI</a>
            </article>
            <article className="lp-dl lp-reveal lp-d1">
              <h3>SDK</h3>
              <p>Typed JS client: health, models, me, chat. No runtime dependencies. Download the tarball from the release, then install it.</p>
              <div className="lp-cmd"><code>npm i ./anticodex-sdk-*.tgz</code><CopyBtn text="npm i ./anticodex-sdk-*.tgz" label="" /></div>
              <a className="lp-btn lp-btn-ghost lp-small" href={rel && rel.sdkUrl ? rel.sdkUrl : releaseUrl} rel="noreferrer" target="_blank">Get the SDK</a>
            </article>
            <article className="lp-dl lp-reveal lp-d2">
              <h3>Desktop app</h3>
              <p>Windows x64, macOS arm64/x64, Linux x64/arm64, plus the installable PWA. Auto-updating, keys in the OS keychain.</p>
              <div className="lp-cmd"><code>Windows · macOS · Linux · PWA</code></div>
              <a className="lp-btn lp-btn-ghost lp-small" href={releaseUrl} rel="noreferrer" target="_blank">Get the desktop</a>
            </article>
            <article className="lp-dl lp-reveal lp-d3">
              <h3>IDE app</h3>
              <p>The code workspace as its own app: Monaco, agent with approvals, terminal runner. Account-free.</p>
              <div className="lp-cmd"><code>ANTICODEX-IDE-*.zip</code></div>
              <a className="lp-btn lp-btn-ghost lp-small" href={releaseUrl} rel="noreferrer" target="_blank">Get the IDE</a>
            </article>
            <article className="lp-dl lp-reveal lp-d4">
              <h3>GROK BOT app</h3>
              <p>A team of AI bots in a messenger: real models on your key, each with its own memory and mascot. Local-first, no account.</p>
              <div className="lp-cmd"><code>ANTICODEX-GROKBOT-*.zip</code></div>
              <a className="lp-btn lp-btn-ghost lp-small" href={releaseUrl} rel="noreferrer" target="_blank">Get GROK BOT</a>
            </article>
          </div>
          <p className="lp-dl-note">All release artifacts: <a href={RELEASES} rel="noreferrer" target="_blank">github.com/ThaddeusHackz/ANTICODEX/releases</a></p>
        </section>

        <section className="lp-wrap">
          <div className="lp-pricing lp-reveal" id="pricing">
            <p className="lp-kicker">Pricing</p>
            <h2>Free. Open source. You pay your providers directly.</h2>
            <p>No subscription, no markup on tokens, no bundled credits. Bring your own keys and the workspace is yours. Apache-2.0.</p>
            <Link className="lp-btn lp-btn-dark" to="/signup">Create free account</Link>
          </div>
        </section>

        <section className="lp-wrap lp-section" id="faq">
          <div className="lp-section-head lp-reveal">
            <div>
              <p className="lp-kicker">Questions</p>
              <h2>Frequently asked.</h2>
            </div>
          </div>
          <div className="lp-faq lp-reveal lp-d1">
            <details open>
              <summary>How do I get started?</summary>
              <p>Create a free account and open the web app, or run your own bridge with <code>npm start</code> and point the CLI at it. You do not need a model key to look around: a local demo provider answers without one.</p>
            </details>
            <details>
              <summary>Which AI models power it?</summary>
              <p>Yours. ANTICODEX routes to 28 provider endpoints: NVIDIA NIM and Numes AI first, plus DeepSeek, OpenAI, Anthropic, Gemini, Grok, Kimi, Qwen and any OpenAI- or Anthropic-compatible gateway. Bring your own keys and switch mid-conversation.</p>
            </details>
            <details>
              <summary>Is it open source? What does it cost?</summary>
              <p>The code is Apache-2.0. You pay your providers directly for what you use: no markup layer, no bundled subscription. Keys resolve from the desktop keychain, your account or the environment, never from source.</p>
            </details>
            <details>
              <summary>Where does my data live?</summary>
              <p>Local-first: JSON storage on the machine running the bridge, with optional Supabase sync for accounts. Workspaces, chats and keys are scoped per account, and the agent asks before it writes, deletes or runs.</p>
            </details>
            <details>
              <summary>Which platforms are supported?</summary>
              <p>The web app and PWA run anywhere modern. Desktop, IDE and GROK BOT builds ship for Windows, macOS and Linux. The CLI and SDK run on Node 20.3+. Current artifacts are on the GitHub releases page.</p>
            </details>
          </div>
        </section>

        <section className="lp-wrap lp-section">
          <div className="lp-cta lp-reveal">
            <p className="lp-kicker">Free · open source · Apache-2.0</p>
            <h2>Run it anywhere you work.</h2>
            <p className="lp-cta-sub">No subscription. No markup on tokens. Bring your own keys and the workspace is yours.</p>
            <div className="lp-cta-btns">
              <Link className="lp-btn lp-btn-dark" to="/install">Install options</Link>
              <a className="lp-btn lp-btn-ghost" href={GITHUB} rel="noreferrer" target="_blank">View source</a>
            </div>
          </div>
        </section>
      </main>

      <footer className="lp-foot">
        <div className="lp-wrap lp-foot-in">
          <div>
            <div className="lp-foot-word">ANTI<span className="lp-grad">CODEX</span></div>
            <p>The universal AI workspace · Apache-2.0</p>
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

const WAYS = [
  {
    id: 'web', label: 'Web app', kicker: 'In the browser', title: 'The whole workspace, one tab.',
    body: 'Chat, Codex, Agent Studio, images, video and connectors in a fast React app you can install as a PWA. Threads sync to your account, and local copies keep working offline.',
    to: '/signup', cta: 'Open the web app', visual: 'web'
  },
  {
    id: 'desktop', label: 'Desktop', kicker: 'On your machine', title: 'Native files, native keys.',
    body: 'An Electron app that edits a real folder you pick, keeps provider keys in the OS keychain, pairs with your account and updates itself. Computer use lives here, under the same approvals.',
    to: '/install', cta: 'Download the app', visual: 'desktop'
  },
  {
    id: 'cli', label: 'CLI', kicker: 'In your shell', title: 'The same agent, in your terminal.',
    body: 'Install once with npm i -g github:ThaddeusHackz/ANTICODEX, then run tasks with per-tool approvals. exec --json streams Codex-shaped events for scripts, resume picks up JSONL rollouts, doctor checks the bridge.',
    href: RELEASES, cta: 'Download the CLI', visual: 'cli'
  },
  {
    id: 'sdk', label: 'SDK', kicker: 'In your code', title: 'A typed client for the bridge.',
    body: 'A dependency-free ES module with TypeScript declarations: health, models, me and text chat. Bounded timeouts, cancellation, structured errors, no hidden retries.',
    href: RELEASES, cta: 'Download the SDK', visual: 'sdk'
  }
];

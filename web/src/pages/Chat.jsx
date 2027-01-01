import React, { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useLocation } from 'react-router-dom';
import { useApp, saveThreadLocal, threadsChanged, loadThreads } from '../lib/state.jsx';
import { modelLabel, rememberLabel } from '../ModelPicker.jsx';
import * as api from '../lib/api.js';
import { renderMarkdown } from '../lib/markdown.js'
import { RichContent, PinButton, DotsPanel } from '../UICore.jsx';;
import { Logo, Modal } from '../ui.jsx';

const SUGGESTIONS = [
  { icon: '⌘', title: 'Write code with Codex', text: 'Build me a REST API scaffold with auth and tests', to: '/codex' },
  { icon: '✦', title: 'Search the web', text: 'Search: what changed in AI this week?' , tool: 'search' },
  { icon: '▦', title: 'Generate an image', text: 'Imagine a clean geometric logo in cyan and violet', to: '/images' },
  { icon: '▶', title: 'Generate a video', text: 'A short product teaser video with smooth camera motion', to: '/video' }
];

function ToolChips({ active, setActive }) {
  const chips = [
    { id: 'search', label: '⌕ Search' },
    { id: 'imagine', label: '✦ Imagine' },
    { id: 'video', label: '▶ Video' },
    { id: 'research', label: '∞ Deep research' },
    { id: 'mcp', label: '⇄ MCP tools' },
    { id: 'skills', label: '✦ Skills' }
  ];
  return (
    <>
      {chips.map((c) => (
        <button
          key={c.id}
          type="button"
          className={`chip-toggle ${active[c.id] ? 'on' : ''}`}
          onClick={() => setActive((a) => ({ ...a, [c.id]: !a[c.id] }))}
        >
          {c.label}
        </button>
      ))}
    </>
  );
}

// One sentence per phase, in the order the bridge emits them.
const LIVE_PHASES = {
  contacting: 'Contacting the provider…',
  connected: 'Connected - waiting for tokens',
  thinking: 'Thinking…',
  streaming: 'Streaming',
  tools: 'Running a tool',
  'tools-warming': 'Reading MCP tools (background)',
  demo: 'Demo Core (offline)',
  'non-streaming': 'Answering in one piece'
};

// What the model thought before it answered. Collapsed by default (the answer is
// the thing you asked for), but it is right there, streamed as it happened and
// kept with the message - "it took 20 seconds" reads very differently when you can
// see four of them were spent deciding.
function ThinkingBlock({ text, ms }) {
  const [open, setOpen] = useState(false);
  if (!text) return null;
  return (
    <div className="think">
      <button type="button" className="think-head" onClick={() => setOpen((v) => !v)} aria-expanded={open}>
        <span>{open ? '▾' : '▸'} {ms ? `Thought for ${formatElapsed(ms)}` : 'Reasoning'}</span>
        <span className="think-count">{text.length} chars</span>
      </button>
      {open ? <pre className="think-body">{text}</pre> : null}
    </div>
  );
}

const formatElapsed = (ms) => {
  const s = Math.round((ms || 0) / 1000);
  return s < 60 ? `${s}s` : `${Math.floor(s / 60)}m ${String(s % 60).padStart(2, '0')}s`;
};

function MessageActions({ text, onRegen }) {
  const { notify } = useApp();
  const [speaking, setSpeaking] = useState(false);
  async function speak() {
    setSpeaking(true);
    try {
      const r = await api.extras({ op: 'tts', text: (text || '').slice(0, 2000) });
      if (r.ok === false) { notify(r.error); return; }
      const audio = new Audio('data:' + r.mime + ';base64,' + r.audio_base64);
      await audio.play();
    } catch (e) { notify('Speech failed: ' + e.message); }
    finally { setSpeaking(false); }
  }
  return (
    <div className="msg-actions">
      <button className="icon-btn" title="Copy" onClick={() => {
        navigator.clipboard?.writeText(text || '');
        notify('Copied to clipboard');
      }}>⧉</button>
      <button className="icon-btn" title="Read aloud" onClick={speak}>{speaking ? '⏸' : '🔊'}</button>
      <button className="icon-btn" title="Good response">👍</button>
      <button className="icon-btn" title="Bad response">👎</button>
      {onRegen && <button className="icon-btn" title="Regenerate" onClick={onRegen}>↻</button>}
    </div>
  );
}

export default function ChatPage() {
  const { model, setModel, user, notify, cfg, effort } = useApp();
  const navigate = useNavigate();
  const [messages, setMessages] = useState([]);
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  // The live turn: what the model is doing right now. This is the answer to "I
  // don't even know if they will respond" - a phase, a clock, and the tokens as
  // they arrive, plus a cancel button that actually aborts the request.
  const [live, setLive] = useState(null);
  const abortRef = useRef(null);
  // The style picker: a document/deck/sheet template chosen for this turn. The
  // grid mirrors the ChatGPT app's artifact template picker, including the part
  // that matters - nothing is shown that failed validation on disk.
  const [template, setTemplate] = useState(null);
  const [picker, setPicker] = useState(null);
  const [active, setActive] = useState({ search: false, imagine: false, video: false, research: false, mcp: true, skills: true });
  // Skills that shaped this answer, announced by the bridge on the `skills` frame.
  // The trail is per-message so an old answer keeps its provenance.
  const [skillTrail, setSkillTrail] = useState([]);
  const [pickedSkills, setPickedSkills] = useState([]);
  const [skillPicker, setSkillPicker] = useState(null);
  // The numbers on the empty state are read, not written into the copy: if a
  // runtime is missing or the atlas failed to build, the tile says so.
  const [stats, setStats] = useState(null);
  const [threadId, setThreadId] = useState(() => new URLSearchParams(window.location.search).get('thread') || `th_${Date.now()}`);
  const scrollRef = useRef(null);
  const taRef = useRef(null);

  // "+ New chat" from the rail lands here with ?new=<timestamp>. It has to clear
  // the thread, not just navigate to "/": the rail renders the same route, so
  // without this the previous conversation stayed on screen and the button looked
  // broken. A fresh id means the next message starts a new thread on save.
  const route = useLocation();
  const newToken = new URLSearchParams(route.search).get('new');
  useEffect(() => {
    if (!newToken) return;
    setMessages([]);
    setLive(null);
    setThreadId(`th_${Date.now()}`);
    setTemplate(null);
    setSkillTrail([]);
  }, [newToken]);

  // Opening a chat from the rail (?thread=…) must work offline too: read the
  // local copy immediately, then let the server copy win if it is newer.
  const openThreadId = new URLSearchParams(route.search).get('thread');
  useEffect(() => {
    const t = openThreadId;
    if (!t) return;
    const local = loadThreads().find((x) => x && x.id === t);
    if (local?.messages?.length) { setMessages(local.messages); setThreadId(local.id); }
    api.threads.list().then((r) => {
      const th = (r.threads || []).find((x) => x.id === t);
      if (th?.messages?.length) { setMessages(th.messages); setThreadId(th.id); saveThreadLocal(th); threadsChanged(); }
    }).catch(() => {});
  }, [openThreadId, user?.id]);

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: 'smooth' });
  }, [messages, busy]);

  const persist = async (next) => {
    const thread = {
      id: threadId,
      title: (next.find((m) => m.role === 'user')?.content || 'New chat').slice(0, 60),
      messages: next, model
    };
    // Local first: the rail and an offline desktop app must show the chat even
    // if the network call below never lands. Then tell the rail to re-read.
    saveThreadLocal(thread);
    threadsChanged();
    try {
      await api.threads.save(thread);
      threadsChanged();
    } catch { /* offline ok */ }
  };

  const TEMPLATE_KINDS = [
    { id: 'document', label: 'Document' },
    { id: 'presentation', label: 'Deck' },
    { id: 'spreadsheet', label: 'Sheet' }
  ];

  async function openTemplates(kind = 'document') {
    setPicker({ kind, loading: true, cards: [], note: null });
    try {
      const r = await api.artifacts.list(kind);
      setPicker({ kind, loading: false, cards: r.cards || [], note: r.note || (r.count === 0 && r.local ? 'No templates are installed in your ChatGPT home yet.' : null) });
    } catch (e) {
      setPicker({ kind, loading: false, cards: [], note: e.message || 'Could not read templates.' });
    }
  }

  async function chooseTemplate(card) {
    try {
      const r = await api.artifacts.choose(picker.kind, card.id);
      setTemplate({ ...r, preview: card.preview, title: r.title || card.title });
      setPicker(null);
      notify(`${card.title} template selected - the assistant will follow it.`);
    } catch (e) {
      setPicker((p) => ({ ...p, note: e.message || 'That template is no longer available.' }));
    }
  }

  /** Send with search forced on, even though `setActive` has not committed yet -
   *  React state updates are asynchronous, so `send()` would read the old value. */
  function sendSearch(text) {
    const q = String(text || '').replace(/^search:\s*/i, '').trim();
    setActive((a) => ({ ...a, search: true }));
    // One tick later the state is committed; the chip visibly turns on first, which
    // is the honest order (you see the mode you asked for).
    setTimeout(() => send(q), 0);
  }

  async function send(text) {
    const content = (text ?? input).trim();
    if (!content || busy) return;
    setInput('');
    if (taRef.current) taRef.current.style.height = 'auto';

    // Mode shortcuts - chips route into dedicated generators like ChatGPT's
    // tool menu does for canvas/images.
    if (active.imagine && text === undefined) {
      window.location.href = `/images?q=${encodeURIComponent(content)}`;
      return;
    }
    if (active.video && text === undefined) {
      window.location.href = `/video?q=${encodeURIComponent(content)}`;
      return;
    }

    const next = [...messages, { role: 'user', content }];
    setMessages(next);
    setBusy(true);
    const started = Date.now();

    // ⌕ Search means: search, then answer. Before this, the chip only added a line
    // to the system prompt ("use search results when available") and hoped a tool
    // would fire - with no key, or no MCP search server, nothing was ever searched
    // and the model just answered from memory while the chip looked active.
    let searchContext = null;
    let searchNote = null;
    if (active.search && text === undefined) {
      setLive((l) => (l ? { ...l, phase: 'searching' } : l));
      try {
        const r = await api.search({ query: content, max_results: 6 });
        if (r?.results?.length) {
          searchContext = r.results;
          searchNote = `${r.results.length} source${r.results.length === 1 ? '' : 's'}${r.answer ? ' · summarised' : ''}`;
        } else {
          searchNote = r?.error || 'no results';
        }
      } catch (e) {
        searchNote = e.message || 'search failed';
      }
    }
    setLive({ phase: 'contacting', elapsed: 0, text: '', thinking: '', firstToken: null, chars: 0, tools: [] });
    setSkillTrail([]);
    const controller = new AbortController();
    abortRef.current = controller;
    // A clock that ticks even when nothing else does: silence for 20 seconds is
    // information, and hiding it is what made a slow model look broken.
    const tick = setInterval(() => {
      setLive((l) => (l ? { ...l, elapsed: Date.now() - started } : l));
    }, 250);
    try {
      let system = active.research
        ? 'You are ANTICODEX in Deep Research mode. Plan, use the search tool when available, and produce a structured, cited report.'
        : undefined;
      if (active.search) {
        system = (system ? system + '\n\n' : '') + (searchContext
          ? `Web search results for the user's question are below. Answer from them, cite each claim as [n] matching the number, and say plainly if they do not answer the question.\n\n${
            searchContext.map((r, i) => `[${i + 1}] ${r.title}\n${r.url}\n${r.snippet || ''}`).join('\n\n')
          }`
          : `Search returned nothing usable (${searchNote || 'unavailable'}). Say so instead of answering from memory.`);
      }
      const out = await api.chatStream({
        messages: next.map((m) => ({ role: m.role, content: m.content })),
        model: model.includes('::') ? model.split('::').slice(1).join('::') : model,
        provider: model.includes('::') ? model.split('::')[0] : undefined,
        system,
        effort,
        template: template || undefined,
        use_mcp: active.mcp !== false,
        use_skills: active.skills !== false,
        skills: pickedSkills.length ? pickedSkills : undefined,
        skills_mode: pickedSkills.length ? 'manual' : (active.skills === false ? 'off' : 'auto')
      }, {
        signal: controller.signal,
        onEvent: (evt) => {
          if (evt.type === 'phase') setLive((l) => (l ? { ...l, phase: evt.phase, detail: evt.detail || null, firstToken: evt.first_token_ms ?? l.firstToken } : l));
          if (evt.type === 'heartbeat') setLive((l) => (l ? { ...l, elapsed: evt.elapsed_ms, waiting_on: evt.waiting_on } : l));
          if (evt.type === 'thinking') setLive((l) => (l ? { ...l, phase: l.phase === 'streaming' ? 'streaming' : 'thinking', thinking: ((l.thinking || '') + evt.text).slice(-40000) } : l));
          if (evt.type === 'delta') setLive((l) => (l ? { ...l, phase: 'streaming', text: (l.text + evt.text).slice(-20000), chars: (l.chars || 0) + evt.text.length } : l));
          if (evt.type === 'tool') setLive((l) => (l ? { ...l, phase: 'tools', tools: [...(l.tools || []), { name: evt.name, status: evt.status }] } : l));
          if (evt.type === 'skills') setSkillTrail(evt.injected || []);
        }
      });
      // A provider failure comes back as { ok:false, error, settings_link } on a
      // 200 - it used to render as a bare "(no response)" with no explanation,
      // which is what "I added my NVIDIA key and nothing happens" looked like.
      const problem = out.ok === false || (out.error && !out.text);
      const reply = {
        role: 'assistant',
        content: out.aborted
          ? `${out.text || ''}${out.text ? '\n\n' : ''}_(stopped - you cancelled this answer)_`
          : problem ? `⚠ ${out.error}` : (out.text || out.content || '(no response)'),
        tool_calls: out.tool_calls,
        model: out.model,
        // What it thought before answering, and how long that took - the reason a
        // "slow" reply is legible instead of just slow.
        reasoning: out.reasoning || undefined,
        thinking_ms: out.thinking_ms ?? null,
        effort,
        error: problem || undefined,
        // The actionable part is UI, not prose: a real button to the key you are
        // missing, or the model menu that has the one that works.
        fix: problem ? out.fix : undefined,
        state: problem ? out.state : undefined,
        verdict: problem ? out.verdict : undefined,
        provider: out.provider || undefined,
        settings_link: problem ? out.settings_link : undefined,
        model_picker: problem ? out.model_picker : undefined,
        // ids this endpoint says it really serves → one click to switch
        fallback: problem ? out.fallback : undefined,
        note: out.note || undefined,
        // So a thread remembers how slow this answer was.
        first_token_ms: out.first_token_ms ?? null,
        elapsed_ms: out.elapsed_ms ?? (Date.now() - started),
        // Which skills shaped this answer - kept with the message, so the trail
        // survives a reload. One of the few things people ask about a good reply.
        skills: skillTrail.length ? skillTrail : undefined
      };
      const merged = [...next, reply];
      setMessages(merged);
      persist(merged);
      // A hidden model is a model the picker should stop offering: when the
      // provider says "no such model", forget the cached index so the next open
      // re-reads it with that id filtered out.
      if (problem && (out.verdict === 'model' || out.fix === 'model')) {
        try { localStorage.removeItem('acx_model_index'); } catch { /* private mode */ }
      }
    } catch (e) {
      if (e?.name === 'AbortError' || controller.signal.aborted) {
        const merged = [...next, { role: 'assistant', content: '_(stopped - you cancelled this answer)_', aborted: true }];
        setMessages(merged);
      } else {
        const merged = [...next, { role: 'assistant', content: `⚠ ${e.message || e}` }];
        setMessages(merged);
      }
    } finally {
      clearInterval(tick);
      abortRef.current = null;
      setBusy(false);
      setLive(null);
    }
  }

  useEffect(() => {
    let alive = true;
    Promise.all([
      api.skillkit.stats().catch(() => null),
      api.sandbox.status().catch(() => null),
      api.daytona.status().catch(() => null),
      api.mcp.list().catch(() => null),
      api.codexMap.map().catch(() => null)
    ]).then(([sk, sb, dt, mc, cm]) => {
      if (!alive) return;
      const runtimes = (sb?.languages || []).filter((l) => l.available).length;
      const parity = cm?.rows?.length ? Math.round(((cm.tally?.parity || 0) / cm.rows.length) * 100) : 0;
      setStats({
        count: sk?.count || 0,
        sandbox: runtimes,
        daytona: dt?.configured ? 'Daytona' : 'Daytona off',
        connectors: (mc?.connections || []).length,
        parity
      });
    });
    return () => { alive = false; };
  }, []);

  const empty = messages.length === 0;

  return (
    <div className="chat-wrap" ref={scrollRef} style={{ display: 'flex', flexDirection: 'column' }}>
      <div className={empty ? 'composer-wrap floating' : 'chat-col'} style={empty ? { width: 'min(100%, 52rem)', minWidth: 0, boxSizing: 'border-box', marginInline: 'auto' } : {}}>
        {empty && (
          <div className="hero nx-hero" style={{ width: '100%', maxWidth: 'none', boxSizing: 'border-box', paddingInline: 0, textAlign: 'start' }}>
            <div className="nx-hero-copy">
            <span className="nx-hero-badge"><span className="nx-dot" aria-hidden="true" /> workspace ready</span>
            <h1>What can I do for <em>you</em>?</h1>
            <div className="sub">
              Chat, code, agents and media, powered by the models you connect.
            </div>
            <div className="hero-stats">
              {[
                { label: 'Skills', value: stats ? stats.count.toLocaleString() : '…', to: '/skills', hint: 'retrievable, and grounded into every turn' },
                { label: 'Sandbox', value: stats ? `${stats.sandbox} local · ${stats.daytona}` : '…', to: '/sandbox', hint: 'this machine, or Daytona over SSH' },
                { label: 'Connectors', value: stats ? stats.connectors : '…', to: '/mcp', hint: 'MCP servers, including stdio' },
                { label: 'Codex parity', value: stats ? `${stats.parity}%` : '…', to: '/parity', hint: 'traced to upstream crates' }
              ].map((tile) => (
                <button
                  key={tile.label}
                  className="pill hero-stat"
                  title={tile.hint}
                  onClick={() => navigate(tile.to)}
                  style={{ cursor: 'pointer' }}
                >
                  {tile.label} <b>{tile.value}</b>
                </button>
              ))}
            </div>
            </div>
            <div className="nx-orbit" aria-hidden="true">
              <span className="nx-ring" />
              <span className="nx-ring nx-ring-2" />
              <span className="nx-orbit-core"><span>ACX</span></span>
              <span className="nx-chip">⌕ Search</span>
              <span className="nx-chip">✦ Imagine</span>
              <span className="nx-chip">▶ Video</span>
              <span className="nx-chip">∞ Research</span>
              <span className="nx-chip">⇄ MCP</span>
              <span className="nx-chip">✦ Skills</span>
            </div>
          </div>
        )}
        {!empty && (
          <>
            <DotsPanel />
            {messages.map((m, i) => (
              <div key={i} className={`msg-row ${m.role}`}>
                {m.role === 'assistant' && <div className="msg-name">ANTICODEX <PinButton text={m.content} /></div>}
                {m.role === 'user' ? (
                  <div className="msg-user-pill">{m.content}</div>
                ) : (
                  <>
                    {m.reasoning ? <ThinkingBlock text={m.reasoning} ms={m.thinking_ms} /> : null}
                    <RichContent text={m.content} onAction={(t)=>sendSearch(t)} />
                    {m.note && !m.error ? <div className="tiny msg-note">{m.note}</div> : null}
                    {m.elapsed_ms && !m.error ? (
                      <div className="tiny msg-timing">
                        {m.thinking_ms ? `thought ${formatElapsed(m.thinking_ms)} · ` : ''}
                        {m.first_token_ms != null ? `first token ${formatElapsed(m.first_token_ms)} · ` : ''}
                        answered in {formatElapsed(m.elapsed_ms)}{m.model ? ` · ${m.model}` : ''}{m.effort ? ` · ${m.effort}` : ''}
                      </div>
                    ) : null}
                    {m.error ? (
                      <div className="msg-fix">
                        <button className="btn small" onClick={() => { const u = messages.slice(0, i).reverse().find((x) => x.role === 'user'); if (u) send(u.content); }}>↻ Retry</button>
                        {m.settings_link
                          ? <Link className="btn small" to={m.settings_link}>Add or replace the key →</Link>
                          : null}
                        {m.model_picker
                          ? <span className="tiny">Open the model menu above and pick one this endpoint serves.</span>
                          : null}
                        {m.fix === 'quota' ? <span className="tiny">Out of quota on that key - a different model usually answers.</span> : null}
                        {(m.fallback || []).length ? (
                          <span className="row" style={{ gap: 5, flexWrap: 'wrap' }}>
                            <span className="tiny">This endpoint does serve:</span>
                            {m.fallback.slice(0, 4).map((f) => (
                              <button
                                key={f.id} type="button" className="pill msg-fix-option"
                                title={`Use ${f.id}`}
                                onClick={() => {
                                  const pid = m.provider || String(model || '').split('::')[0];
                                  const ref = `${pid}::${f.id}`;
                                  setModel(ref);
                                  // The reply just told us this id's real name;
                                  // keep it even if the index cache is dropped.
                                  rememberLabel(ref, f.label);
                                  notify(`Now using ${f.label || f.id} - send it again and it will answer.`);
                                }}
                              >{f.label || f.id}</button>
                            ))}
                          </span>
                        ) : null}
                        {/* A local agent answers with a sentence, not a token - show it as the instruction it is. */}
                        {typeof m.fix === 'string' && !['quota', 'retry', 'endpoint', 'model'].includes(m.fix)
                          ? <span className="tiny">Fix: <code>{m.fix}</code></span>
                          : null}
                        {m.fix === 'retry' ? <button className="btn small ghost" onClick={() => send()}>Try again</button> : null}
                        {m.fix === 'endpoint' ? <span className="tiny">Base URL + key live in Settings → Providers. A key you saved is never blamed for a server that simply cannot reach out.</span> : null}
                      </div>
                    ) : null}
                    {m.tool_calls?.map((tc, j) => (
                      <div key={j} className="tool-card">
                        <div className="tool-name">⇄ {tc.function?.name || 'tool'}</div>
                        <div className="tiny">{(tc.function?.arguments || '').slice(0, 240)}</div>
                      </div>
                    ))}
                    {m.skills?.length ? (
                      <div className="skill-trail" title="Skills injected into this turn">
                        <span className="tiny" style={{ opacity: .7 }}>skills</span>
                        {m.skills.map((k) => (
                          <span key={k.slug} className={`pill ${k.flags?.length ? 'warn' : ''}`} title={k.why || ''}>{k.slug}</span>
                        ))}
                      </div>
                    ) : null}
                    <MessageActions text={m.content} onRegen={() => { const u = messages.slice(0, i).reverse().find((x) => x.role === 'user'); if (u) send(u.content); }} />
                  </>
                )}
              </div>
            ))}
            {busy && (
              <div className="typing" role="status" aria-label="ANTICODEX is thinking">
                <Logo size={20} animate="thinking" />
              </div>
            )}
          </>
        )}

        {live && (
          <div className="msg-row assistant">
            <div className="msg-name">ANTICODEX <span className="live-dot" /></div>
            <div className="live-turn">
              <div className="live-head">
                <span className="live-phase">{LIVE_PHASES[live.phase] || live.phase}</span>
                <span className="tiny">{formatElapsed(live.elapsed)}</span>
                {live.firstToken != null && <span className="tiny">first token {formatElapsed(live.firstToken)}</span>}
                {live.chars > 0 && <span className="tiny">{Math.round(live.chars / Math.max(0.001, live.elapsed / 1000))} chars/s</span>}
                <div style={{ flex: 1 }} />
                <button className="btn small ghost" onClick={() => abortRef.current?.abort()}>■ Stop</button>
              </div>
              {live.phase === 'contacting' || live.phase === 'waiting' ? (
                <div className="tiny live-wait">
                  {live.elapsed > 12000
                    ? 'Still nothing back. Long prompts on a reasoning model can take a minute - Stop is there if you would rather not wait, and Settings → Model health can test this one in eight tokens.'
                    : 'Sent. Waiting for the first byte…'}
                </div>
              ) : null}
              {(live.tools || []).length > 0 && (
                <div className="tiny live-tools">
                  {live.tools.map((t, i) => <span key={i} className="live-tool">{t.status === 'running' ? '⏳' : t.status === 'ok' ? '✓' : '✗'} {t.name}</span>)}
                </div>
              )}
              {live.thinking ? <div className="live-think">{live.thinking}</div> : null}
              {live.text ? <RichContent text={live.text} onAction={(t)=>sendSearch(t)} /> : null}
            </div>
          </div>
        )}

        <div className="composer" style={empty ? { marginTop: 18, width: '100%', maxWidth: 'none', boxSizing: 'border-box', alignSelf: 'stretch' } : {}}>
          {template && (
            <div className="row between" style={{ padding: '8px 10px 0' }}>
              <span className="pill" title={template.skill_path || ''}>
                ▤ {template.title} · {template.artifact_kind}
              </span>
              <button className="icon-btn" title="Remove template" onClick={() => setTemplate(null)}>×</button>
            </div>
          )}
          <textarea
            aria-label="Message"
            style={{ display: 'block', width: '100%', boxSizing: 'border-box' }}
            ref={taRef}
            rows={1}
            value={input}
            placeholder={active.imagine ? 'Describe the image to generate…' : active.video ? 'Describe the video to generate…' : 'Ask anything'}
            onChange={(e) => {
              setInput(e.target.value);
              e.target.style.height = 'auto';
              e.target.style.height = Math.min(240, e.target.scrollHeight) + 'px';
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(); }
            }}
          />
          <div className="composer-bar">
            <button className="icon-btn" title="Add files" onClick={() => notify('Attach from the Codex workspace - drag & drop lands in v0.2')}>＋</button>
            <label className="icon-btn" title="Voice input (Whisper)" style={{ cursor: 'pointer' }}>
              🎤
              <input type="file" accept="audio/*" style={{ display: 'none' }} onChange={async (e) => {
                const f = e.target.files?.[0];
                if (!f) return;
                const b64 = await new Promise((res) => { const r = new FileReader(); r.onload = () => res(r.result); r.readAsDataURL(f); });
                notify('Transcribing…');
                try {
                  const r = await api.extras({ op: 'stt', audio_base64: b64, mime: f.type || 'audio/webm' });
                  if (r.ok === false) { notify(r.error); return; }
                  setInput((t) => (t ? t + ' ' : '') + (r.text || ''));
                } catch (err) { notify('Transcription failed: ' + err.message); }
              }} />
            </label>
            <button className="icon-btn" title="Choose a document, deck or sheet template" onClick={() => openTemplates(template?.artifact_kind?.replace('google-', '') || 'document')}>▤</button>
            <ToolChips active={active} setActive={setActive} />
            <button
              className={`send-btn ${busy ? 'stop' : ''}`}
              title={busy ? 'Stop this answer' : 'Send'}
              disabled={busy ? false : !input.trim()}
              onClick={() => { if (busy) abortRef.current?.abort(); else send(); }}
            >
              {busy ? '■' : '↑'}
            </button>
          </div>
        </div>

        {picker && (
          <Modal
            title={`What style should this ${TEMPLATE_KINDS.find((k) => k.id === picker.kind)?.label.toLowerCase() || 'document'} use?`}
            onClose={() => setPicker(null)}
            width={720}
          >
            <div>
              <div className="row" style={{ padding: '0 22px', gap: 6 }}>
                {TEMPLATE_KINDS.map((k) => (
                  <button key={k.id} className={`chip-toggle ${picker.kind === k.id ? 'on' : ''}`} onClick={() => openTemplates(k.id)}>{k.label}</button>
                ))}
              </div>
              <div className="modal-body">
                {picker.loading && <div className="tiny">Reading templates…</div>}
                {!picker.loading && picker.note && <div className="tiny" style={{ opacity: 0.8 }}>{picker.note}</div>}
                {!picker.loading && picker.cards.length > 0 && (
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(150px, 1fr))', gap: 12 }}>
                    {picker.cards.map((card) => (
                      <button key={card.id} className="suggest-card" style={{ padding: 8 }} onClick={() => chooseTemplate(card)}>
                        {card.preview
                          ? <img src={card.preview} alt="" width={card.width} height={card.height} style={{ width: '100%', height: 90, objectFit: 'cover', borderRadius: 8 }} />
                          : <div style={{ height: 90, borderRadius: 8, background: 'var(--bg-soft)' }} />}
                        <div style={{ marginTop: 8, fontSize: 12.5, fontWeight: 600 }}>{card.title}</div>
                        <div className="tiny" style={{ opacity: 0.75, lineHeight: 1.35 }}>{card.description}</div>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </Modal>
        )}

        {empty && (
          <>
            <div className="suggest-grid">
              {SUGGESTIONS.map((s) => (
                <button key={s.title} className="suggest-card" onClick={() => {
                  if (s.to) { window.location.href = s.to + (s.text ? `?q=${encodeURIComponent(s.text)}` : ''); return; }
                  if (s.tool) {
                    // Turn the mode on *and* send in one gesture: the card's promise
                    // is "this will search", so the send must carry the search.
                    setActive((a) => ({ ...a, [s.tool]: true }));
                    sendSearch(s.text);
                    return;
                  }
                  send(s.text);
                }}>
                  <strong>{s.icon} {s.title}</strong>
                  <div className="tiny" style={{ marginTop: 4 }}>{s.text}</div>
                </button>
              ))}
            </div>
            <div className="disclaimer">
              ANTICODEX can make mistakes. {cfg?.provider_count || 27} provider endpoints · Model: {modelLabel(model, cfg?.picker)}
            </div>
          </>
        )}
        {!empty && (
          <div className="disclaimer">
            {user?.name ? `Chatting as ${user.name} · ` : ''}ANTICODEX can make mistakes. Check important info.
          </div>
        )}
      </div>
    </div>
  );
}

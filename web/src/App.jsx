import './v3.css';
import React, { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { Routes, Route, Navigate } from 'react-router-dom';
import { useApp, loadThreads, mergeThreads } from './lib/state.jsx';
import * as api from './lib/api.js';
import { Brand, Toast, CommandPalette } from './ui.jsx';
import Icon, { ICON_NAMES } from './Icon.jsx';
import ModelPicker, { modelLabel } from './ModelPicker.jsx';
import { AppAmbient, RouteStage, MotionToggle, StatusChip, PaletteTrigger, RouteSkeleton, useAppMotion } from './app-motion.jsx';
import EffortPicker from './EffortPicker.jsx';
import ChatPage from './pages/Chat.jsx';
// Route-level code splitting: every page except Chat (the landing route) and
// Auth (needed instantly at sign-in) loads on demand. One 595 KB bundle made
// the phone build pay for the admin console, the parity table and the video
// studio before the first chat could render.
const CodexPage = lazy(() => import('./pages/Codex.jsx'));
const ClaudePage = lazy(() => import('./pages/Claude.jsx'));
const ImagesPage = lazy(() => import('./pages/Images.jsx'));
const VideoPage = lazy(() => import('./pages/Video.jsx'));
const McpPage = lazy(() => import('./pages/Mcp.jsx'));
const SkillsPage = lazy(() => import('./pages/Skills.jsx'));
const ReaPage = lazy(() => import('./pages/Rea.jsx'));
const QoderPage = lazy(() => import('./pages/Qoder.jsx'));
const SandboxPage = lazy(() => import('./pages/Sandbox.jsx'));
const ComputerPage = lazy(() => import('./pages/Computer.jsx'));
const SettingsPage = lazy(() => import('./pages/Settings.jsx'));
const AdminPage = lazy(() => import('./pages/Admin.jsx'));
const SetupPage = lazy(() => import('./pages/Setup.jsx'));
const LibraryPage = lazy(() => import('./pages/Library.jsx'));
const AgentPage = lazy(() => import('./pages/Agent.jsx'));
const TeamsPage = lazy(() => import('./pages/Teams.jsx'));
const SitesPage = lazy(() => import('./pages/Sites.jsx'));
const ApisPage = lazy(() => import('./pages/Apis.jsx'));
const ParityPage = lazy(() => import('./pages/Parity.jsx'));
const EvidencePage = lazy(() => import('./pages/Evidence.jsx'));
const InstallPage = lazy(() => import('./pages/Install.jsx'));
const LandingPage = lazy(() => import('./pages/Landing.jsx'));
const ModelHealthPanel = lazy(() => import('./pages/ModelHealth.jsx'));
import { LoginPage, SignupPage, ForgotPage, ResetPage, VerifyPage, CallbackPage, EmailLinkHandler, DesktopLinkHandler, DesktopDeepLinkHandler } from './pages/Auth.jsx';

// ---------------------------------------------------------------------------
// The rail. Order is the spec the product is judged against (see
// lib/qoder-fieldkit.js → NAV_SPEC, which is what this list mirrors): the things
// you do every day at the top, the workspace tools in the middle, the settings and
// evidence at the bottom. Icons come from Icon.jsx: one 24x24 stroked SVG set,
// 1.5px stroke, monochrome, so every icon sits on the same baseline at every
// size and renders identically on macOS, Windows and Linux.
// ---------------------------------------------------------------------------
// The rail, in the order it was specified:
//
//   New chat / Search chats / Library
//   Chat / Codex / Agent Studio
//   Workspace: Sandbox, Images, Video, Connectors, Computer Use,
//              Skills, REA, Qoder, Bring your setup
//   Chats
//
// `tests/test-web-mount.mjs` asserts that order and that no destination appears
// twice - Library used to be in both the top actions and the Workspace group, which
// reads as two different pages.
const NAV_TOP = [
  { to: '/', icon: 'chat', label: 'Chat', end: true, title: 'Multi-model chat' },
  { to: '/codex', icon: 'codex', label: 'Codex', title: 'Code workspace' },
  { to: '/studio', icon: 'spark', label: 'Agent Studio', title: 'Plans, memory, skills, tool log' }
];

const NAV_WORKSPACE = [
  { to: '/teams', icon: 'users', label: 'Agent Teams', title: 'Independent perspectives and a lead synthesis' },
  { to: '/sites', icon: 'globe', label: 'Sites', title: 'Generate, privately preview and export static sites' },
  { to: '/sandbox', icon: 'sandbox', label: 'Sandbox', title: 'Run code locally or on Daytona' },
  { to: '/images', icon: 'images', label: 'Images', title: 'Flux image generation' },
  { to: '/video', icon: 'video', label: 'Video', title: 'Hailuo text-to-video' },
  { to: '/mcp', icon: 'connectors', label: 'Connectors', title: 'MCP servers' },
  { to: '/computer', icon: 'computer', label: 'Computer Use', title: 'Screen + input control' },
  { to: '/skills', icon: 'skills', label: 'Skills', title: 'Indexed skill atlas' },
  { to: '/rea', icon: 'rea', label: 'REA', title: 'Reverse Engineer Anything' },
  { to: '/qoder', icon: 'qoder', label: 'Qoder', title: 'Qoder field guide' },
  { to: '/setup', icon: 'setup', label: 'Bring your setup', title: 'Import Codex/Claude config' }
];

// Beyond the specified rail: the everyday surfaces that are not daily workspace
// tools. Internal diagnostics (Codex parity, Evidence, Model health) are NOT
// rail clutter - they live behind Settings → Diagnostics and stay reachable from
// the command palette (⌘K). The routes themselves are unchanged.
const NAV_INTEL = [
  { to: '/agent', icon: 'terminal', label: 'Agent', title: 'OpenCode-style agent: read, write, edit, bash on Daytona' },
  { to: '/apis', icon: 'grid', label: 'Public APIs', title: '2,335 free endpoints the agent can call' },
  { to: '/install', icon: 'download', label: 'Install', title: 'macOS app, iPhone app, PWA' }
];

// Diagnostic surfaces, demoted from the rail to Settings → Diagnostics. Kept as
// data so the Settings panel, the footer shortcut and the breadcrumb agree.
const NAV_DIAGNOSTICS = [
  { to: '/parity', icon: 'compass', label: 'Codex parity', title: 'Every crate, and where we implement it' },
  { to: '/evidence', icon: 'file', label: 'Evidence', title: 'The reverse-engineering record' },
  { to: '/model-health', icon: 'heart', label: 'Model health', title: 'Which model ids actually answer' }
];

function groupThreads(list) {
  const now = Date.now();
  const day = 86400000;
  const groups = { Today: [], Yesterday: [], 'Previous 7 days': [], Older: [] };
  for (const t of list) {
    const at = new Date(t.updated_at || t.created_at || 0).getTime();
    const diff = now - at;
    if (diff < day) groups.Today.push(t);
    else if (diff < 2 * day) groups.Yesterday.push(t);
    else if (diff < 8 * day) groups['Previous 7 days'].push(t);
    else groups.Older.push(t);
  }
  return groups;
}

function NavButton({ item, active, railed, count, onClick }) {
  return (
    <button
      className={`nav-item ${active ? 'active' : ''}`}
      onClick={onClick}
      aria-label={item.label}
      title={railed ? item.title || item.label : item.title || undefined}
    >
      <span className="ico" aria-hidden="true"><Icon name={item.icon} size={17} strokeWidth={1.5} /></span>
      <span className="label">{item.label}</span>
      {count != null && <span className="nav-count">{count}</span>}
    </button>
  );
}

const newChatCounter = { current: 0 };

function Sidebar({ threads, onOpenPalette, onSearch, searching, setSearching, searchQuery, setSearchQuery, searchHits, searchGroups }) {
  const { user, signOut, sidebarOpen, setSidebarOpen, cfg, railed, setRailed } = useApp();
  const nav = useNavigate();
  const loc = useLocation();
  // The thread list lives in Shell so the rail and chat search cannot disagree
  // about what exists. It used to be two copies - the rail's (server + local) and
  // Shell's (local only) - so searching found only chats written on this device.
  const [menuOpen, setMenuOpen] = useState(false);
  const groups = useMemo(() => groupThreads(threads || []), [threads]);
  const isActive = (item) => (item.end ? loc.pathname === item.to : loc.pathname === item.to || loc.pathname.startsWith(item.to + '/'));
  const wide = sidebarOpen && !railed;

  return (
    <aside className={`sidebar ${sidebarOpen ? '' : 'closed'} ${railed ? 'rail' : ''}`}>
      <div className="sidebar-head">
        <button className="brand" onClick={() => nav('/')} title="ANTICODEX">
          <Brand />
        </button>
        <div className="between" />
        {wide && (
          <button className="icon-btn" aria-label="Command palette" title="Command palette (⌘K)" onClick={onOpenPalette}><Icon name="search" size={16} strokeWidth={1.5} /></button>
        )}
        {wide ? (
          <button className="icon-btn" aria-label="Collapse sidebar" title="Collapse to icons" onClick={() => setRailed(true)}><Icon name="panelCollapse" size={16} strokeWidth={1.5} /></button>
        ) : (
          <button className="icon-btn" aria-label="Expand sidebar" title="Expand" onClick={() => { setRailed(false); setSidebarOpen(true); }}><Icon name="panelExpand" size={16} strokeWidth={1.5} /></button>
        )}
      </div>

      <div className="sidebar-scroll">
        {/* New chat / search / library - the three actions above the sections */}
        {/* A monotonically increasing counter, not a timestamp: two taps in the
            same millisecond must still be two distinct navigations. */}
        <NavButton item={{ icon: 'plus', label: 'New chat' }} railed={railed} onClick={() => nav(`/?new=${++newChatCounter.current}`)} />
        <NavButton item={{ icon: 'search', label: 'Search chats' }} railed={railed} onClick={onSearch} active={searching} />
        <NavButton item={{ icon: 'library', label: 'Library' }} railed={railed} active={loc.pathname === '/library'} onClick={() => nav('/library')} />

        <div style={{ height: 6 }} />
        {NAV_TOP.map((item) => (
          <NavButton key={item.to} item={item} railed={railed} active={isActive(item)} onClick={() => nav(item.to)} />
        ))}

        <div className="nav-label">Workspace</div>
        {NAV_WORKSPACE.map((item) => (
          <NavButton key={item.to} item={item} railed={railed} active={isActive(item)} onClick={() => nav(item.to)} />
        ))}

        <div className="nav-label">Intelligence</div>
        {NAV_INTEL.map((item) => (
          <NavButton key={item.to} item={item} railed={railed} active={isActive(item)} onClick={() => nav(item.to)} />
        ))}

        {searching && wide && (
          <div className="thread-group" style={{ padding: '4px 2px' }}>
            <div className="nav-label" style={{ padding: '10px 8px 4px' }}>Chat search</div>
            <input
              autoFocus
              type="search"
              placeholder="Search titles and messages…"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              style={{
                width: '100%', background: 'var(--bg-input)', border: '1px solid var(--border)',
                color: 'var(--text)', borderRadius: 9, padding: '7px 9px', fontSize: 12.5, outline: 'none'
              }}
            />
            {searchQuery.trim() ? (
              (searchGroups?.total || searchHits.length) ? (
                <>
                  {(searchGroups?.groups || []).map((g) => (
                    <div key={g.id} className="thread-group">
                      <div className="tiny thread-group-label"><Icon name={ICON_NAMES.includes(g.icon) ? g.icon : 'file'} size={12} strokeWidth={1.5} /> {g.label} · {g.items.length}</div>
                      {g.items.map((it) => (
                        <button
                          key={`${g.id}-${it.id}`}
                          className="thread-item search-hit"
                          onClick={() => { nav(it.to); setSearching(false); }}
                          title={it.title}
                        >
                          <span className="search-hit-title">{it.title}</span>
                          {(it.subtitle || it.snippet) && (
                            <span className="search-hit-sub">{it.subtitle || it.snippet}</span>
                          )}
                        </button>
                      ))}
                    </div>
                  ))}
                  {searchHits.length > 0 && (
                    <div className="thread-group">
                      <div className="tiny thread-group-label"><Icon name="chat" size={12} strokeWidth={1.5} /> Chat snippets</div>
                      {searchHits.slice(0, 6).map((t) => (
                        <button key={t.id} className="thread-item" onClick={() => { nav(`/?thread=${encodeURIComponent(t.id)}`); setSearching(false); }}>
                          <span className="search-hit-title">{t.title || 'Untitled chat'}</span>
                          {t.snippet && <span className="search-hit-sub">{t.snippet}</span>}
                        </button>
                      ))}
                    </div>
                  )}
                </>
              ) : <div className="tiny" style={{ padding: '6px 8px' }}>Nothing matches “{searchQuery}” in chats, APIs, skills or connectors.</div>
            ) : (
              <div className="tiny" style={{ padding: '6px 8px' }}>
                Searches {threads.length} chat{threads.length === 1 ? '' : 's'}, the API catalogue, the skill atlas and your connectors.
              </div>
            )}
          </div>
        )}

        {!searching && user && threads.length > 0 && <div className="nav-label">Chats</div>}
        {!searching && Object.entries(groups).map(([label, items]) => items.length ? (
          <div className="thread-group" key={label}>
            {wide && <div className="tiny" style={{ padding: '6px 9px 2px', opacity: .75 }}>{label}</div>}
            {items.slice(0, wide ? 20 : 0).map((t) => (
              <button
                key={t.id}
                className={`thread-item ${loc.search.includes(t.id) ? 'active' : ''}`}
                title={t.title || 'Untitled chat'}
                onClick={() => nav(`/?thread=${encodeURIComponent(t.id)}`)}
              >
                {t.title || 'Untitled chat'}
              </button>
            ))}
          </div>
        ) : null)}
      </div>

      <div className="sidebar-foot" style={{ position: 'relative' }}>
        {wide && (
          <div className="sidebar-hint"><kbd>⌘K</kbd> jump <span className="hint-sep">·</span> <kbd>⌘\</kbd> rail</div>
        )}
        {menuOpen && wide && (
          <div className="model-menu" style={{ bottom: 62, top: 'auto', left: 8, width: 250 }}>
            <button className="m-item" onClick={() => { setMenuOpen(false); nav('/settings'); }}>
              <span className="m-row"><span className="m-ico"><Icon name="settings" size={14} strokeWidth={1.5} /></span>Settings</span><span className="desc">Providers, keys, personalization, data</span>
            </button>
            <button className="m-item" onClick={() => { setMenuOpen(false); nav('/settings?tab=diagnostics'); }}>
              <span className="m-row"><span className="m-ico"><Icon name="compass" size={14} strokeWidth={1.5} /></span>Diagnostics</span><span className="desc">Parity, evidence, model health</span>
            </button>
            {user?.role === 'admin' && (
              <button className="m-item" onClick={() => { setMenuOpen(false); nav('/admin'); }}>
                <span className="m-row"><span className="m-ico"><Icon name="qoder" size={14} strokeWidth={1.5} /></span>Admin</span><span className="desc">Platform console</span>
              </button>
            )}
            {user ? (
              <button className="m-item" onClick={() => { setMenuOpen(false); signOut(); nav('/login'); }}>
                <span className="m-row"><span className="m-ico"><Icon name="arrow" size={14} strokeWidth={1.5} /></span>Log out</span>
              </button>
            ) : (
              <button className="m-item" onClick={() => { setMenuOpen(false); nav('/login'); }}>
                <span className="m-row"><span className="m-ico"><Icon name="arrow" size={14} strokeWidth={1.5} /></span>Sign in</span><span className="desc">Optional - sync chats across devices</span>
              </button>
            )}
          </div>
        )}
        {isIde() ? (
          // The IDE is account-free by design: no sign-in, no sign-out, no pill menu.
          <div className="user-pill" role="note" aria-label="Local workspace">
            <div className="avatar">A</div>
            <div className="who">
              <b>Local workspace</b>
              <span>{cfg?.name || 'ANTICODEX IDE'}</span>
            </div>
          </div>
        ) : (
          <button className="user-pill" onClick={() => setMenuOpen((v) => !v)}>
            <div className="avatar">{(user?.name || user?.email || '?').slice(0, 1).toUpperCase()}</div>
            <div className="who">
              <b>{user ? user.name || user.email : 'Sign in'}</b>
              <span>{user ? (cfg?.name || 'ANTICODEX') : 'Sync your chats'}</span>
            </div>
          </button>
        )}
      </div>
    </aside>
  );
}

/** A tap-anywhere-to-close backdrop, only while the drawer is open on a phone. */
function MobileScrim() {
  const { sidebarOpen, setSidebarOpen, railed } = useApp();
  const [narrow, setNarrow] = useState(() => typeof window !== 'undefined' && window.innerWidth <= 900);
  useEffect(() => {
    const onResize = () => setNarrow(window.innerWidth <= 900);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);
  if (!narrow || !sidebarOpen || railed) return null;
  return <div className="scrim" onClick={() => setSidebarOpen(false)} aria-hidden="true" role="presentation" />;
}

function Topbar({ onOpenPalette }) {
  const { sidebarOpen, setSidebarOpen, railed, cfg, model } = useApp();
  const loc = useLocation();
  const nav = useNavigate();
  const title = useMemo(() => {
    const all = [...NAV_TOP, ...NAV_WORKSPACE, ...NAV_INTEL, ...NAV_DIAGNOSTICS,
      { to: '/settings', label: 'Settings' }, { to: '/admin', label: 'Admin' }];
    const hit = all.find((n) => (n.end ? loc.pathname === n.to : loc.pathname === n.to || loc.pathname.startsWith(n.to + '/')));
    return hit?.label || 'ANTICODEX';
  }, [loc.pathname]);

  return (
    <div className="topbar">
      {(!sidebarOpen || railed) && (
        <button className="icon-btn" title="Open the rail" onClick={() => setSidebarOpen(true)}>☰</button>
      )}
      <div className="crumb"><b>{title}</b></div>
      <ModelPicker />
      <EffortPicker />
      <div className="spacer" />
      <PaletteTrigger onClick={onOpenPalette} />
      <StatusChip cfg={cfg} model={modelLabel(model, cfg?.picker)} />
      <MotionToggle />
      <button className="icon-btn" aria-label="Connectors" title="Connectors" onClick={() => nav('/mcp')}><Icon name="connectors" size={16} strokeWidth={1.5} /></button>
      <button className="icon-btn" aria-label="Settings" title="Settings" onClick={() => nav('/settings')}><Icon name="settings" size={16} strokeWidth={1.5} /></button>
    </div>
  );
}

function Shell({ children }) {
  const { setSidebarOpen, railed, setRailed } = useApp();
  const { enabled } = useAppMotion();
  const loc = useLocation();
  const [searching, setSearching] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [paletteOpen, setPaletteOpen] = useState(false);
  const { user } = useApp();
  // Local first (instant, works offline), then the account copy, merged by id.
  const [threads, setThreads] = useState(() => loadThreads());
  const nav = useNavigate();

  // A drawer that stays open after you tap a destination covers the page you
  // just asked for. Close it on every navigation below the 900px breakpoint.
  useEffect(() => {
    if (typeof window !== 'undefined' && window.innerWidth <= 900) setSidebarOpen(false);
  }, [loc.pathname, loc.search, setSidebarOpen]);

  useEffect(() => {
    const onKey = (e) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); setPaletteOpen((v) => !v); }
      // ⌘\\ / Ctrl-\\ gives the canvas back without hunting for the chevron.
      if ((e.metaKey || e.ctrlKey) && e.key === '\\') {
        e.preventDefault();
        setRailed(!railed);
        setSidebarOpen(true);
      }
      if (e.key === 'Escape') setPaletteOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [railed, setRailed, setSidebarOpen]);

  useEffect(() => {
    setThreads(loadThreads());
    if (!user?.id) return undefined;
    let alive = true;
    const pull = () => api.threads.list()
      .then((r) => { if (alive) setThreads(mergeThreads(loadThreads(), (r && r.threads) || [])); })
      .catch(() => {});
    pull();
    window.addEventListener('acx:threads', pull);
    return () => { alive = false; window.removeEventListener('acx:threads', pull); };
  }, [user?.id, loc.pathname]);

  const searchHits = useMemo(() => api.searchThreads(threads, searchQuery), [threads, searchQuery]);
  // The local hits appear on the first keystroke; the cross-corpus groups arrive a
  // moment later from the bridge. Debounced because the API catalogue is 2,335
  // entries and typing "weather" should not run five full scans.
  const [searchGroups, setSearchGroups] = useState(null);
  useEffect(() => {
    const q = searchQuery.trim();
    if (!q) { setSearchGroups(null); return; }
    const t = setTimeout(() => {
      api.searchAll(q).then(setSearchGroups).catch(() => setSearchGroups(null));
    }, 140);
    return () => clearTimeout(t);
  }, [searchQuery]);

  return (
    <div className={`app${enabled ? '' : ' app-calm'}`}>
      <AppAmbient />
      <Sidebar
        threads={threads}
        onOpenPalette={() => setPaletteOpen(true)}
        onSearch={() => setSearching((v) => !v)}
        searching={searching}
        setSearching={setSearching}
        searchQuery={searchQuery}
        setSearchQuery={setSearchQuery}
        searchHits={searchHits}
        searchGroups={searchGroups}
      />
      <MobileScrim />
      <main className="main">
        <Topbar onOpenPalette={() => setPaletteOpen(true)} />
        <RouteStage key={loc.pathname}>{children}</RouteStage>
      </main>
      {paletteOpen && <CommandPalette onClose={() => setPaletteOpen(false)} onNavigate={(to) => { setPaletteOpen(false); nav(to); }} />}
    </div>
  );
}

// The packaged desktop app and the IDE are local products: they open straight
// into the workspace with no sign-in wall. Signing in stays optional (rail →
// Sign in) for account sync. The website keeps its accounts gate.
const isLocalApp = () => typeof window !== 'undefined' && Boolean(window.anticodexDesktop || window.anticodexLocal);
// The IDE goes further than the desktop app: accounts are removed entirely, not
// just optional. No sign-in pill, no auth routes, no sign-out button.
const isIde = () => typeof window !== 'undefined' && Boolean(window.anticodexLocal) && !window.anticodexDesktop;

// Auth routes exist for the website and (optionally) the desktop app. In the IDE
// they bounce straight back into the workspace.
function AuthRoute({ children }) {
  if (isIde()) return <Navigate to="/codex" replace />;
  return children;
}

function ModelHealthPage() {
  const { notify } = useApp();
  return <div className="page"><ModelHealthPanel notify={notify} /></div>;
}

function Guarded({ children }) {
  const { user } = useApp();
  if (!user && !isLocalApp()) return <Navigate to="/login" replace />;
  return children;
}

// Signed-out visitors get the public landing page at `/` instead of a bare
// redirect to the login form; signed-in behavior is unchanged (Shell + Chat).
// `/welcome` is the same page as an explicit, shareable URL. Local apps skip
// the landing and open the chat directly.
function HomeRoute() {
  const { user } = useApp();
  if (!user && !isLocalApp()) return <LandingPage />;
  return <Shell><ChatPage /></Shell>;
}

export default function App() {
  const { toast } = useApp();
  // The boot splash in index.html fades on this event once the React shell is
  // mounted; the splash also self-dismisses after 4 s, so a failed bundle can
  // never leave a permanent cover over the app.
  useEffect(() => { window.dispatchEvent(new Event('acx:ready')); }, []);
  return (
    <>
      <EmailLinkHandler />
      <DesktopLinkHandler />
      <DesktopDeepLinkHandler />
      <Suspense fallback={<RouteSkeleton />}>
      <Routes>
        <Route path="/login" element={<AuthRoute><LoginPage /></AuthRoute>} />
        <Route path="/signup" element={<AuthRoute><SignupPage /></AuthRoute>} />
        <Route path="/forgot" element={<AuthRoute><ForgotPage /></AuthRoute>} />
        <Route path="/reset" element={<AuthRoute><ResetPage /></AuthRoute>} />
        <Route path="/verify" element={<AuthRoute><VerifyPage /></AuthRoute>} />
        <Route path="/auth/callback" element={<AuthRoute><CallbackPage /></AuthRoute>} />
        <Route path="/" element={<HomeRoute />} />
        <Route path="/welcome" element={<LandingPage />} />
        <Route path="/codex" element={<Shell><Guarded><CodexPage /></Guarded></Shell>} />
        <Route path="/studio" element={<Shell><Guarded><ClaudePage /></Guarded></Shell>} />
        <Route path="/claude" element={<Navigate to="/studio" replace />} />
        <Route path="/workspace" element={<Navigate to="/codex" replace />} />
        <Route path="/sandbox" element={<Shell><Guarded><SandboxPage /></Guarded></Shell>} />
        <Route path="/images" element={<Shell><Guarded><ImagesPage /></Guarded></Shell>} />
        <Route path="/video" element={<Shell><Guarded><VideoPage /></Guarded></Shell>} />
        <Route path="/library" element={<Shell><Guarded><LibraryPage /></Guarded></Shell>} />
        <Route path="/agent" element={<Shell><Guarded><AgentPage /></Guarded></Shell>} />
        <Route path="/teams" element={<Shell><Guarded><TeamsPage /></Guarded></Shell>} />
        <Route path="/sites" element={<Shell><Guarded><SitesPage /></Guarded></Shell>} />
        <Route path="/apis" element={<Shell><Guarded><ApisPage /></Guarded></Shell>} />
        <Route path="/skills" element={<Shell><Guarded><SkillsPage /></Guarded></Shell>} />
        <Route path="/rea" element={<Shell><Guarded><ReaPage /></Guarded></Shell>} />
        <Route path="/qoder" element={<Shell><Guarded><QoderPage /></Guarded></Shell>} />
        <Route path="/parity" element={<Shell><Guarded><ParityPage /></Guarded></Shell>} />
        <Route path="/evidence" element={<Shell><Guarded><EvidencePage /></Guarded></Shell>} />
        <Route path="/install" element={<Shell><InstallPage /></Shell>} />
        <Route path="/mcp" element={<Shell><Guarded><McpPage /></Guarded></Shell>} />
        <Route path="/mcp/callback" element={<Shell><Guarded><McpPage /></Guarded></Shell>} />
        <Route path="/computer" element={<Shell><Guarded><ComputerPage /></Guarded></Shell>} />
        <Route path="/setup" element={<Shell><Guarded><SetupPage /></Guarded></Shell>} />
        <Route path="/settings" element={<Shell><Guarded><SettingsPage /></Guarded></Shell>} />
        <Route path="/model-health" element={<Shell><Guarded><ModelHealthPage /></Guarded></Shell>} />
        <Route path="/admin" element={<Shell><AdminPage /></Shell>} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
      </Suspense>
      {toast && <Toast toast={toast} />}
    </>
  );
}

import React, { useState, useEffect } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useApp } from '../lib/state.jsx';
import * as api from '../lib/api.js';
import { Logo } from '../ui.jsx';

function pwStrength(pw) {
  const s = String(pw || '');
  if (!s) return { pct: 0, label: '', color: 'transparent' };
  let score = 0;
  if (s.length >= 8) score += 1;
  if (s.length >= 12) score += 1;
  if (/[A-Z]/.test(s) && /[a-z]/.test(s)) score += 1;
  if (/\d/.test(s) && /[^A-Za-z0-9]/.test(s)) score += 1;
  if (score <= 1) return { pct: 28, label: 'Weak', color: '#f87171' };
  if (score === 2) return { pct: 55, label: 'Fair', color: '#fbbf24' };
  if (score === 3) return { pct: 80, label: 'Strong', color: '#38bdf8' };
  return { pct: 100, label: 'Excellent', color: '#34d399' };
}

function PasswordInput({ value, onChange, placeholder, autoComplete, minLength, required = true }) {
  const [show, setShow] = useState(false);
  return (
    <div className="auth-pw-wrap">
      <input
        className="auth-input"
        type={show ? 'text' : 'password'}
        autoComplete={autoComplete}
        value={value}
        onChange={onChange}
        placeholder={placeholder}
        minLength={minLength}
        required={required}
      />
      <button type="button" className="auth-pw-toggle" onClick={() => setShow((v) => !v)} aria-label={show ? 'Hide password' : 'Show password'}>
        {show ? 'Hide' : 'Show'}
      </button>
    </div>
  );
}

function Shell({ children, foot, activeTab }) {
  const nav = useNavigate();
  return (
    <div className="auth-shell">
      <div className="auth-col">
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', marginBottom: 14 }}>
          <Logo size={48} />
          <div className="auth-sync-badge" style={{ marginTop: 10, marginBottom: 0 }}>
            <span className="toolbelt-dot" />
            Private account-synced workspace
          </div>
        </div>
        {activeTab && (
          <div className="auth-seg" role="tablist" aria-label="Authentication mode">
            <button type="button" role="tab" aria-selected={activeTab === 'login'} className={activeTab === 'login' ? 'active' : ''} onClick={() => nav('/login')}>Sign in</button>
            <button type="button" role="tab" aria-selected={activeTab === 'signup'} className={activeTab === 'signup' ? 'active' : ''} onClick={() => nav('/signup')}>Create account</button>
          </div>
        )}
        {children}
        {foot && <div className="auth-foot">{foot}</div>}
      </div>
    </div>
  );
}

function WebsiteAccount({ intent }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  if (!window.anticodexDesktop?.websiteAccount) return null;
  return (
    <section aria-label="Online account">
      <button type="button" className="auth-btn" disabled={busy} onClick={async () => {
        setBusy(true); setError('');
        try { const r = await window.anticodexDesktop.websiteAccount(intent); if (!r?.ok) setError(r?.error || 'Could not open the online account.'); }
        catch { setError('Could not open the online account. Retry when online.'); }
        finally { setBusy(false); }
      }}>{busy ? 'Opening…' : intent === 'signup' ? 'Create an online account with email' : 'Sign in to your online account with email'}</button>
      <p className="auth-sub">Continue in a separate online workspace in this app. GitHub is not required.</p>
      <Err error={error} />
    </section>
  );
}

function AccountMode() {
  const has = typeof window !== 'undefined' && window.anticodexDesktop?.account;
  const [mode, setMode] = useState(() => sessionStorage.getItem('acx_account_mode') || 'online');
  if (!has) return null;
  const pick = (m) => { sessionStorage.setItem('acx_account_mode', m); setMode(m); };
  return (
    <div className="auth-mode">
      <div className="auth-mode-switch" role="group" aria-label="Account type">
        <button type="button" aria-pressed={mode === 'online'} onClick={() => pick('online')}>Online account</button>
        <button type="button" aria-pressed={mode === 'device'} onClick={() => pick('device')}>Use only on this device</button>
      </div>
      <p className="auth-sub">{mode === 'online' ? 'Syncs chats and keys privately to your ANTICODEX account.' : 'Stays on this computer only.'}</p>
    </div>
  );
}

function Err({ error }) {
  return error ? <div className="auth-err" role="alert">{error}</div> : null;
}

function SetupSteps({ setup }) {
  const [copied, setCopied] = useState(false);
  if (!setup) return null;
  return (
    <div className="auth-note">
      <div style={{ fontWeight: 700, marginBottom: 6 }}>Finish GitHub setup</div>
      <ol className="setup-steps">{(setup.steps || []).map((line, i) => <li key={i}>{line}</li>)}</ol>
      {setup.callback_url && (
        <button className="oauth-btn light" style={{ marginTop: 8 }} onClick={async () => {
          try { await navigator.clipboard.writeText(setup.callback_url); setCopied(true); setTimeout(() => setCopied(false), 1800); } catch {}
        }}>{copied ? 'Copied ✓' : `Copy callback URL (${setup.callback_url})`}</button>
      )}
    </div>
  );
}

export function DesktopLinkHandler() {
  const { notify } = useApp();
  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    const code = q.get('desktop');
    if (!code || code === 'local') return;
    const token = localStorage.getItem('acx_token');
    if (!token) return;
    let user = null;
    try { user = JSON.parse(localStorage.getItem('acx_user') || 'null'); } catch {}
    let alive = true;
    (async () => {
      try {
        const out = await api.pairing.claim(code, user?.id, token, user);
        if (!alive) return;
        q.delete('desktop');
        const rest = q.toString();
        window.history.replaceState({}, '', window.location.pathname + (rest ? `?${rest}` : ''));
        if (out?.ok !== false) notify(`Linking ANTICODEX on your PC as ${user?.email || user?.name || 'you'}`);
      } catch {}
    })();
    return () => { alive = false; };
  }, []);
  return null;
}

export function DesktopDeepLinkHandler() {
  const { signIn, notify } = useApp();
  useEffect(() => {
    const desk = typeof window !== 'undefined' ? window.anticodexDesktop : null;
    if (!desk?.onDeepLink) return;
    let alive = true;
    desk.onDeepLink(async (url) => {
      let code = null;
      try {
        const u = new URL(url);
        if (u.protocol !== 'anticodex:') return;
        if (u.hostname !== 'pair' && u.pathname.replace(/\//g, '') !== 'pair') return;
        code = u.searchParams.get('code');
      } catch { return; }
      if (!code || !alive) return;
      try {
        const r = await desk.pairWait(code);
        if (!alive) return;
        if (r?.ok) { signIn(r.token, r.user || {}); notify(`Linked to ${r.user?.email || r.user?.name || 'your account'}`); }
        else notify(r?.error || 'That link expired - try again', 'warn');
      } catch { notify('Could not finish linking - try again', 'warn'); }
    });
    return () => { alive = false; };
  }, []);
  return null;
}

export function EmailLinkHandler() {
  const { signIn, notify } = useApp();
  const nav = useNavigate();
  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    const tokenHash = q.get('token_hash') || q.get('token');
    const code = q.get('code');
    const type = q.get('type') || q.get('token_type');
    const pair = q.get('desktop');
    if (pair) sessionStorage.setItem('acx_pair_code', pair);
    if (!tokenHash && !(code && (type === 'signup' || type === 'recovery' || type === 'magiclink'))) return;
    const clean = () => window.history.replaceState({}, '', window.location.pathname);
    (async () => {
      try {
        if (type === 'recovery' || (type === 'magiclink' && !tokenHash)) {
          sessionStorage.setItem('acx_reset_token', tokenHash || code);
          clean(); nav('/reset', { replace: true }); notify('Link opened - choose your new password');
          return;
        }
        const r = await api.auth.verifyCode({ email: sessionStorage.getItem('acx_pending_email') || '', token_hash: tokenHash || undefined, code: tokenHash ? undefined : code, purpose: 'signup' });
        clean();
        if (r.ok === false) { notify(r.message || 'That link expired - enter the 6-digit code', 'warn'); nav('/verify', { replace: true }); return; }
        if (r.token) {
          signIn(r.token, r.user || {});
          const pairCode = sessionStorage.getItem('acx_pair_code');
          if (pairCode) { try { await api.pairing.claim(pairCode, r.user?.id, r.token, r.user); sessionStorage.removeItem('acx_pair_code'); } catch {} }
          notify('Email verified - welcome to ANTICODEX');
          nav('/', { replace: true });
        } else { notify('Email verified - sign in to continue'); nav('/login', { replace: true }); }
      } catch { nav('/verify', { replace: true }); }
    })();
  }, []);
  return null;
}

async function claimDesktopPair(user, token, explicitCode) {
  const code = explicitCode || sessionStorage.getItem('acx_pair_code') || new URLSearchParams(window.location.search).get('desktop');
  if (!code) return null;
  try {
    const out = await api.pairing.claim(code, user?.id, token, user);
    sessionStorage.removeItem('acx_pair_code');
    return { ok: out?.ok !== false, code };
  } catch {
    try { const st = await api.pairing.status(code); if (st?.claimed) { sessionStorage.removeItem('acx_pair_code'); return { ok: true, code, already: true }; } } catch {}
  }
  return null;
}

function GitHubButton({ notify, signIn, nav, onSetup }) {
  const [busy, setBusy] = useState(false);
  const [setup, setSetup] = useState(null);
  const [error, setError] = useState('');

  async function start() {
    if (busy) return;
    setBusy(true); setError(''); setSetup(null);
    try {
      if (window.anticodexDesktop?.githubLogin) {
        const r = await window.anticodexDesktop.githubLogin();
        if (r?.ok === false) { setError(r.error || 'GitHub sign-in could not start'); setBusy(false); return; }
        notify(r?.notice || 'Browser opened - finish GitHub sign-in there');
        if (r?.code && window.anticodexDesktop?.pairWait) {
          const done = await window.anticodexDesktop.pairWait(r.code);
          if (done?.token) { signIn(done.token, done.user || {}); nav('/'); }
          else if (done?.error) setError(done.error);
        }
        setBusy(false);
        return;
      }
      const q = new URLSearchParams(window.location.search);
      const r = await api.auth.github({ redirect_to: window.location.origin + '/', pair_code: q.get('desktop') || sessionStorage.getItem('acx_pair_code') || undefined });
      if (r?.url) { window.location.assign(r.url); return; }
      if (r?.needs_setup || r?.setup) { setSetup(r?.setup || null); setError(r?.error || 'GitHub sign-in is not configured yet.'); onSetup?.(r); }
      else setError(r?.error || 'GitHub sign-in is unavailable right now.');
    } catch (e) { setError(e?.data?.error || e?.message || 'GitHub sign-in is unavailable right now.'); }
    finally { setBusy(false); }
  }

  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    if (q.get('provider') === 'github' && q.get('desktop')) start();
  }, []);

  return (
    <>
      <button type="button" className="oauth-btn light" disabled={busy} onClick={() => start()}>
        <svg width="18" height="18" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true"><path d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27s1.36.09 2 .27c.84-.24 1.24-.24 2.2-.82 1.53 1.04 2.2.82 2.2.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.01 8.01 0 0 0 16 8c0-4.42-3.58-8-8-8z" /></svg>
        {busy ? 'Opening GitHub…' : 'Continue with GitHub'}
      </button>
      {error && <div className="auth-err">{error}</div>}
      <SetupSteps setup={setup} />
    </>
  );
}

export function LoginPage() {
  const { signIn, notify, signOut } = useApp();
  const nav = useNavigate();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [showRecovery, setShowRecovery] = useState(false);
  const [busy, setBusy] = useState(false);
  const [q] = useSearchParams();
  useEffect(() => {
    if (q.get('desktop')) sessionStorage.setItem('acx_pair_code', q.get('desktop'));
    if (q.get('error')) setError(q.get('error'));
  }, []);

  async function submit(e) {
    e.preventDefault();
    setBusy(true); setError(''); setShowRecovery(false);
    try {
      const r = await api.auth.login({ email: email.trim(), password });
      if (r.ok === false) {
        setError(r.error || 'Sign-in failed');
        if (r.signup || r.forgot || /wrong email/i.test(r.error || '')) setShowRecovery(true);
        return;
      }
      if (!r.token || !r.user) { setError('No session was returned. Please retry.'); return; }
      signIn(r.token, r.user);
      await claimDesktopPair(r.user, r.token);
      notify(`Welcome back, ${r.user?.name || r.user?.email}`);
      nav('/');
    } catch (e2) { setError(e2.data?.error || e2.message || 'Sign-in failed - the server did not answer'); }
    finally { setBusy(false); }
  }

  return (
    <Shell activeTab="login" foot={<>New to ANTICODEX? <a onClick={() => nav('/signup')}>Create an account</a></>}>
      <h1 className="auth-title">Welcome back</h1>
      <AccountMode />
      <p className="auth-sub">Sign in to access your saved chats, threads, and workspace keys.</p>
      <GitHubButton notify={notify} signIn={signIn} nav={nav} />
      <div className="auth-divider"><span>or continue with email</span></div>
      <form onSubmit={submit}>
        <label className="auth-label">Email address</label>
        <input className="auth-input" type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com" required />
        <label className="auth-label">Password</label>
        <PasswordInput value={password} onChange={(e) => setPassword(e.target.value)} placeholder="Your password" autoComplete="current-password" />
        <Err error={error} />
        {showRecovery && (
          <div className="auth-note">
            Need a fresh start? <a className="auth-link" onClick={() => nav('/signup')}>Create a new account</a> or <a className="auth-link" onClick={() => nav('/forgot')}>reset your password</a>.
          </div>
        )}
        <button className="auth-btn" disabled={busy}>{busy ? 'Signing in…' : 'Continue'}</button>
      </form>
      <div style={{ textAlign: 'right', marginTop: 10 }}>
        <a className="auth-link" onClick={() => { signOut?.(); nav('/forgot'); }}>Forgot your password?</a>
      </div>
      <WebsiteAccount intent="login" />
    </Shell>
  );
}

export function SignupPage() {
  const { signIn, notify } = useApp();
  const nav = useNavigate();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [hint, setHint] = useState('');
  const [busy, setBusy] = useState(false);
  const [q] = useSearchParams();
  useEffect(() => { if (q.get('desktop')) sessionStorage.setItem('acx_pair_code', q.get('desktop')); }, []);
  const strength = pwStrength(password);

  async function submit(e) {
    e.preventDefault();
    setBusy(true); setError(''); setHint('');
    try {
      const r = await api.auth.register({ name: name.trim(), email: email.trim(), password });
      if (r.ok === false) {
        setError(r.error || 'Could not create the account');
        if (r.sign_in === '/login') setHint('Already have an account? Switch to Sign in above.');
        return;
      }
      sessionStorage.setItem('acx_pending_email', email.trim());
      if (r.dev_code) sessionStorage.setItem('acx_dev_code', r.dev_code);
      if (r.token) {
        signIn(r.token, r.user || {});
        await claimDesktopPair(r.user, r.token);
        notify(r.message || 'Account ready - welcome to ANTICODEX');
        nav('/', { replace: true });
        return;
      }
      notify(r.message || 'Check your email to finish');
      nav('/verify');
    } catch (e2) { setError(e2.data?.error || e2.message || 'Could not create the account - the server did not answer'); }
    finally { setBusy(false); }
  }

  return (
    <Shell activeTab="signup" foot={<>Already have an account? <a onClick={() => nav('/login')}>Log in</a></>}>
      <h1 className="auth-title">Create your account</h1>
      <AccountMode />
      <p className="auth-sub">Every chat and workspace session syncs privately to your account.</p>
      <GitHubButton notify={notify} signIn={signIn} nav={nav} />
      <div className="auth-divider"><span>or sign up with email</span></div>
      <form onSubmit={submit}>
        <label className="auth-label" htmlFor="signup-name">Display name (optional)</label>
        <input id="signup-name" className="auth-input" autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} placeholder="Your name" />
        <label className="auth-label">Email address</label>
        <input className="auth-input" type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com" required />
        <label className="auth-label">Password</label>
        <PasswordInput value={password} onChange={(e) => setPassword(e.target.value)} placeholder="At least 8 characters" autoComplete="new-password" minLength={8} />
        {password && (
          <div className="auth-strength" aria-live="polite">
            <div className="auth-strength-track"><div className="auth-strength-fill" style={{ width: `${strength.pct}%`, background: strength.color }} /></div>
            <span style={{ fontSize: 11, color: strength.color, fontWeight: 600 }}>{strength.label}</span>
          </div>
        )}
        <Err error={error} />
        {hint && <div className="auth-note">{hint}</div>}
        <button className="auth-btn" disabled={busy}>{busy ? 'Creating account…' : 'Create account'}</button>
      </form>
      <WebsiteAccount intent="signup" />
    </Shell>
  );
}

export function VerifyPage() {
  const nav = useNavigate();
  const { signIn, notify } = useApp();
  const [code, setCode] = useState(() => sessionStorage.getItem('acx_dev_code') || '');
  const [error, setError] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const devCode = sessionStorage.getItem('acx_dev_code');
  const email = sessionStorage.getItem('acx_pending_email') || '';

  async function resend() {
    setBusy(true); setError('');
    try {
      const r = await api.auth.resend({ email, purpose: 'signup' });
      if (r.ok === false) { setError(r.error || 'Could not send a new code'); return; }
      if (r.dev_code) { sessionStorage.setItem('acx_dev_code', r.dev_code); setCode(r.dev_code); }
      setNote(r.message || 'A new code is on its way.');
    } catch (e) { setError(e.data?.error || e.message || 'Could not send a new code'); }
    finally { setBusy(false); }
  }

  return (
    <Shell>
      <h1 className="auth-title">Check your email</h1>
      <p className="auth-sub">Enter the 6-digit code sent to <strong>{email || 'your inbox'}</strong>.</p>
      <label className="auth-label">Verification code</label>
      <input className="auth-input" value={code} onChange={(e) => setCode(e.target.value.trim().slice(0, 12))} placeholder="6-digit code" style={{ textAlign: 'center', letterSpacing: 6, fontSize: 18 }} />
      {devCode && <div className="auth-note">Your code is <strong>{devCode}</strong>.</div>}
      {note && <div className="auth-note">{note}</div>}
      <Err error={error} />
      <button className="auth-btn" disabled={busy || !code} onClick={async () => {
        setBusy(true); setError('');
        const r = await api.auth.verifyCode({ email, code, purpose: 'signup' }).catch((e) => ({ ok: false, error: e.data?.error || e.message }));
        setBusy(false);
        if (r.ok === false) { setError(r.error || 'Invalid code'); return; }
        if (r.token) { signIn(r.token, r.user || {}); await claimDesktopPair(r.user, r.token); sessionStorage.removeItem('acx_dev_code'); notify('Email verified - welcome to ANTICODEX'); nav('/', { replace: true }); }
        else { notify('Email verified - sign in'); nav('/login', { replace: true }); }
      }}>{busy ? 'Verifying…' : 'Verify email'}</button>
      <button type="button" className="oauth-btn light" style={{ marginTop: 8 }} disabled={busy} onClick={resend}>Send me a new code</button>
      <div className="auth-foot"><a onClick={() => nav('/login')}>Sign in instead</a> · <a onClick={() => nav('/signup')}>Start over</a></div>
    </Shell>
  );
}

export function ForgotPage() {
  const nav = useNavigate();
  const [email, setEmail] = useState('');
  const [sent, setSent] = useState(false);
  const [devCode, setDevCode] = useState('');
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit() {
    setBusy(true); setError('');
    try {
      const r = await api.auth.forgot({ email: email.trim() }).catch((e) => ({ ok: false, error: e.data?.error || e.message }));
      if (r.ok === false) { setError(r.error || 'Could not start a reset'); return; }
      if (r.dev_code) { setDevCode(r.dev_code); sessionStorage.setItem('acx_dev_code', r.dev_code); }
      sessionStorage.setItem('acx_pending_email', email.trim());
      setMessage(r.message || 'If that account exists, a reset code is on its way.');
      setSent(true);
    } finally { setBusy(false); }
  }

  return (
    <Shell foot={<a onClick={() => nav('/login')}>Back to sign in</a>}>
      <h1 className="auth-title">Reset your password</h1>
      <p className="auth-sub">Enter your email to receive a reset code.</p>
      {!sent ? (
        <>
          <label className="auth-label">Email address</label>
          <input className="auth-input" type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com" required />
          <Err error={error} />
          <button className="auth-btn" disabled={busy || !email} onClick={submit}>{busy ? 'Sending…' : 'Send reset code'}</button>
        </>
      ) : (
        <>
          <div className="auth-note">{message}</div>
          {devCode && <div className="auth-note">Your one-time code is <strong>{devCode}</strong>.</div>}
          <Err error={error} />
          <button className="auth-btn" onClick={() => nav('/reset')}>I have the code / link</button>
          <button type="button" className="oauth-btn light" style={{ marginTop: 8 }} disabled={busy} onClick={submit}>Send another code</button>
        </>
      )}
    </Shell>
  );
}

export function ResetPage() {
  const nav = useNavigate();
  const { notify, signOut } = useApp();
  const [email, setEmail] = useState(() => sessionStorage.getItem('acx_pending_email') || '');
  const [code, setCode] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const linkToken = sessionStorage.getItem('acx_reset_token');
  const devCode = sessionStorage.getItem('acx_dev_code');
  const strength = pwStrength(password);

  return (
    <Shell>
      <h1 className="auth-title">Choose a new password</h1>
      <p className="auth-sub">{linkToken ? 'Pick a new password for your account' : 'Enter the code from your email and your new password'}</p>
      {!linkToken && <>
        <label className="auth-label">Email address</label>
        <input className="auth-input" type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com" />
        <label className="auth-label">Reset code</label>
        <input className="auth-input" value={code} onChange={(e) => setCode(e.target.value.trim().slice(0, 12))} placeholder="6-digit code" style={{ textAlign: 'center', letterSpacing: 5 }} />
        {devCode && <div className="auth-note">Your code is <strong>{devCode}</strong>. <a className="auth-link" onClick={() => setCode(devCode)}>Use it</a></div>}
      </>}
      <label className="auth-label">New password</label>
      <PasswordInput value={password} onChange={(e) => setPassword(e.target.value)} placeholder="At least 8 characters" autoComplete="new-password" minLength={8} />
      {password && (
        <div className="auth-strength">
          <div className="auth-strength-track"><div className="auth-strength-fill" style={{ width: `${strength.pct}%`, background: strength.color }} /></div>
          <span style={{ fontSize: 11, color: strength.color, fontWeight: 600 }}>{strength.label}</span>
        </div>
      )}
      <Err error={error} />
      <button className="auth-btn" disabled={busy || (!linkToken && !code)} onClick={async () => {
        setBusy(true); setError('');
        const r = await api.auth.reset({ email: email.trim(), code: linkToken ? undefined : code, token_hash: linkToken || undefined, new_password: password }).catch((e) => ({ ok: false, error: e.data?.error || e.message }));
        setBusy(false);
        if (r.ok === false) { setError(r.error || 'Could not update the password'); return; }
        sessionStorage.removeItem('acx_reset_token'); sessionStorage.removeItem('acx_dev_code');
        signOut?.(); notify('Password updated - sign in'); nav('/login', { replace: true });
      }}>{busy ? 'Updating…' : 'Update password'}</button>
      <div className="auth-foot"><a onClick={() => nav('/forgot')}>Need another code?</a></div>
    </Shell>
  );
}

export function CallbackPage() {
  const nav = useNavigate();
  const { signIn, notify } = useApp();
  const [error, setError] = useState('');
  const [setup, setSetup] = useState(null);
  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    if (q.get('desktop')) sessionStorage.setItem('acx_pair_code', q.get('desktop'));
    const denied = q.get('error');
    if (denied) { setError(q.get('error_description') || 'GitHub authorization was cancelled'); return; }
    const code = q.get('code'); const state = q.get('state');
    if (!code) { setError('No authorization code in the callback URL - start Continue with GitHub again.'); return; }
    api.auth.oauthCallback({ code, state }).then(async (r) => {
      if (r.ok === false) { setError(r.error || 'GitHub sign-in failed'); setSetup(r.setup || null); return; }
      signIn(r.token, r.user);
      const linked = await claimDesktopPair(r.user, r.token, r.pair_code);
      sessionStorage.removeItem('acx_pair_code');
      notify(linked ? `Signed in as ${r.user?.name || r.user?.email} - handing this session to ANTICODEX on your PC` : `Signed in as ${r.user?.name || r.user?.email}`);
      window.history.replaceState({}, '', '/');
      nav('/', { replace: true });
    }).catch((e) => setError(e?.data?.error || e.message || 'GitHub sign-in failed'));
  }, []);
  return (
    <Shell>
      <h1 className="auth-title">{error ? 'GitHub sign-in did not finish' : 'Signing you in…'}</h1>
      <p className="auth-sub">{error ? 'Try again or use your email address' : 'Completing GitHub authorization'}</p>
      {error ? (<><div className="auth-err">{error}</div><SetupSteps setup={setup} /><button type="button" className="oauth-btn light" onClick={() => nav('/login')}>Back to sign in</button></>)
        : <div className="typing" style={{ display: 'flex', justifyContent: 'center' }}><i /><i /><i /></div>}
    </Shell>
  );
}

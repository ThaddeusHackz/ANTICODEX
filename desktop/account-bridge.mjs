// The desktop account authority. One attempt goes to exactly one ledger:
// the ANTICODEX website (online account, the default) or this machine's local
// bridge (device-only, an explicit choice). A network failure never silently
// creates a device account, and credentials are never replayed to the other
// origin. Only allowlisted auth fields cross this boundary: no provider keys,
// no client-supplied roles.
//
// Pure and injectable so tests drive it with fixture transports; desktop/main.mjs
// wires it to ipcMain('acx:account') with the real fetch, SITE and local bridge.

const ALLOWED = new Set(['login', 'register', 'verify_code', 'resend_code', 'forgot', 'reset', 'logout']);
const FIELDS = ['email', 'password', 'name', 'code', 'purpose', 'token'];

export function createAccountBridge({ site, localBase, fetchImpl = globalThis.fetch, onSession, onLogout, timeoutMs = 15000 }) {
  return async (action, payload = {}) => {
    if (!ALLOWED.has(action)) return { ok: false, error: 'Unsupported account action' };
    const mode = payload.mode === 'device' ? 'device' : 'online';
    const base = mode === 'device' ? localBase() : site;
    const body = { action };
    for (const f of FIELDS) if (payload[f] !== undefined) body[f] = payload[f];

    let data;
    try {
      const res = await fetchImpl(`${base}/api/bridge`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(timeoutMs)
      });
      const text = await res.text();
      try { data = JSON.parse(text); }
      catch { return { ok: false, authority: mode, error: `The account server answered HTTP ${res.status}. Try again in a moment.` }; }
    } catch {
      // Distinguish "cannot reach" from "wrong password": this is a transport
      // failure, so no ledger was touched and nothing may fall back.
      return {
        ok: false, offline: true, authority: mode,
        error: mode === 'online'
          ? 'Could not reach the ANTICODEX website. Check your connection, or switch to "Use only on this device".'
          : 'The local account store did not answer. Restart the app and try again.'
      };
    }

    if (action === 'logout') { onLogout?.(); return { ...data, authority: mode }; }
    // A session is adopted only when the authority actually issued one.
    if (data && data.token && data.user) onSession?.({ token: data.token, user: data.user, mode });
    return { ...data, authority: mode };
  };
}
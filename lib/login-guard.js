// Brute-force lockout for password sign-in (ported from security draft #11).
//
// main had timing-safe admin credentials and MCP tenant isolation, but no
// throttle on repeated wrong-password attempts - an attacker could grind
// passwords unlimited. This adds a per-key (email + client IP) failure counter
// with a cooldown lockout, reset on success.
//
// Honest scope: the counter is per-process (in-memory). On a multi-instance
// serverless host each instance keeps its own ledger, so this raises the cost
// of a grind substantially but is not a distributed rate limiter. It never
// invents a "blocked" state it cannot prove, and it does not lock out an
// account globally (which would let an attacker deny service to a victim) -
// the key includes the caller's IP.

const WINDOW_MS = 15 * 60 * 1000;   // failures older than this decay
const MAX_FAILS = 8;                // consecutive wrong passwords before lock
const LOCK_MS = 15 * 60 * 1000;     // cooldown once tripped
const MAX_KEYS = 10000;             // bound memory; prune oldest beyond this

const attempts = new Map();         // key -> { fails, first, lockedUntil }

export function loginKey(email, ip) {
  return `${String(email || '').trim().toLowerCase()}|${String(ip || 'local')}`;
}

/** Is this key allowed to attempt a sign-in right now? */
export function checkLogin(key, now = Date.now()) {
  const a = attempts.get(key);
  if (a && a.lockedUntil > now) return { allowed: false, retryAfterMs: a.lockedUntil - now };
  return { allowed: true };
}

/** Record a wrong-password attempt; returns the resulting state. */
export function noteFailure(key, now = Date.now()) {
  let a = attempts.get(key);
  if (!a || now - a.first > WINDOW_MS) a = { fails: 0, first: now, lockedUntil: 0 };
  a.fails += 1;
  if (a.fails >= MAX_FAILS) a.lockedUntil = now + LOCK_MS;
  attempts.set(key, a);
  if (attempts.size > MAX_KEYS) {
    // Drop the oldest entries first (Map preserves insertion order).
    for (const k of attempts.keys()) {
      if (attempts.size <= MAX_KEYS) break;
      attempts.delete(k);
    }
  }
  return { fails: a.fails, lockedUntil: a.lockedUntil };
}

/** A successful sign-in clears the key's history. */
export function noteSuccess(key) {
  attempts.delete(key);
}

/** Test/admin hook: forget everything. */
export function resetLoginGuard() {
  attempts.clear();
}

export const LOGIN_GUARD_LIMITS = { WINDOW_MS, MAX_FAILS, LOCK_MS };

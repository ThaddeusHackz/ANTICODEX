// GET /api/health — the same bridge handler; it derives the action from the
// last path segment, so this re-export makes the health probe a real route on
// Vercel exactly as it already is on the local/desktop server. Without this
// file the SPA rewrite excludes /api/* and the probe 404s on the hosted site.
export { default } from './bridge.js';

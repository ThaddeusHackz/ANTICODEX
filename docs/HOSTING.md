# Hosting the website (Vercel)

The canonical URL is **https://anticodex.vercel.app**. This document states the
current hosting state, what the repository guarantees, and the exact steps to
restore the deployment. Evidence classes per AGENTS.md: **seen** = command
output or file:line; **inferred** = reasoned; **unknown** = not verified.

## Current state (seen 2026-12-07)

`https://anticodex.vercel.app/` and `/api/health` answer Vercel's
`404 DEPLOYMENT_NOT_FOUND` page. That error is served by the Vercel platform
itself and means **no active deployment exists on the project the domain points
at** — it is not an HTTP route, a build failure, or a code path in this repo.
Which Vercel account or project owned the previous deployment is **unknown**
from inside the repository; restoring it needs the Vercel dashboard.

## What the repository guarantees (seen)

- `vercel.json` pins the deploy shape: build `cd web && npm install && npm run
  build`, output `web/dist`, SPA rewrites for every non-`api` path.
  `tests/test-smoke.mjs` asserts this shape on every commit.
- `/api/health` is a real serverless route (`api/health.js` re-exports
  `api/bridge.js`), so a deployment can be verified with one probe.
- The bridge Lambda carries **no** `skills-atlas` includeFiles (removed
  2026-12-07; pinned by `tests/test-smoke.mjs`). The 60 MB corpus
  (`web/public/skills-atlas/`, 2,208 pinned skills) ships as **static files**
  at `/skills-atlas/…`, and the desktop / IDE / GROK BOT packagers still embed
  it where their bridges read it from disk. A hosted `skillkit` op answers
  `available:false, count:0` rather than a fake green — missing-atlas
  degradation is asserted behaviour, not a crash.
- `scripts/smoke-routes.mjs` probes `/`, `/welcome` and `/api/health` against
  the real local server, so "every key route answers 200" is checked before
  every push.

## Restoring the deployment (needs the Vercel dashboard)

1. Import `ThaddeusHackz/ANTICODEX` into a Vercel project (or recreate the
   project it used to live in). No framework preset — `vercel.json` carries
   the build command and the output directory.
2. Deploy the `main` branch. No environment variables are required for the app
   to boot; the build ships `web/dist` plus the static atlas.
3. Verify: `curl -s https://<deployment-url>/api/health` returns
   `{"ok":true,…}` and `/` serves the landing page.
4. Attach (or reassign) the `anticodex.vercel.app` domain to the new project so
   the canonical URL — and the `ANTICODEX_SITE` default in
   [DESKTOP-SIGNIN.md](DESKTOP-SIGNIN.md) — resolve again.

**Inferred:** the old deployment was removed from its project (manually, or by
the project itself being deleted), because `DEPLOYMENT_NOT_FOUND` persists
across repo pushes only when no deployment is assigned to the domain.

## Known trade-off

`lib/skillkit.js` reads the corpus from disk, so a freshly imported hosted site
reports an empty retrieval corpus until the corpus ships with the deploy (the
same honest state a local build without `npm run atlas` has). A follow-up can
serve retrieval from the browser by fetching the static
`/skills-atlas/index.json` client-side — the Qoder catalog already lazy-loads
bodies remotely — but that is deliberately not built in the slice that slimmed
the function.

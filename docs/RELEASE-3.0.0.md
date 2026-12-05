# ANTICODEX 3.0.0

Status: published 2026-12-05 (GitHub release v3.0.0). The original draft scope from PR #28 is below, followed by the release addendum.

## Implemented scope

- **Agent Teams**: two independent Explore workers (Architect and Reviewer), then a lead synthesis. Per-worker progress, failures, findings and partial outcomes are visible. Fresh sessions, no grants, no MCP/public-API tools, no shell or write permissions, no nested delegation. Three tool rounds per agent; a 90-second run deadline. This is **read-only collaboration**, not autonomous write-enabled team parity.
- **Sites**: generate validated plain-text content using the selected model, choose Editorial/Product/Studio, edit essential copy, switch desktop/mobile preview, save up to eight drafts **on this device**, and export HTML. Model-authored HTML and scripts are never rendered. Escaping, a restrictive CSP and an opaque-origin iframe with an empty sandbox protect the preview. No remote assets, scripts, trackers, hosting, deployment, cloud sync or interactive application generation is claimed.
- **UI**: original editorial workspace design, responsive split layouts, theme-token colors, accessible labels/focus states, visible loading/error/stop/retry states, reduced-motion support, and shared navigation. The same React routes and bridge serve web and Electron. Native IPC keeps keychain credentials out of the renderer.
- **MCP boundary**: request-scoped account ownership in the datastore covers chat, agents, REA, imports and connector CRUD. Anonymous and legacy ownerless MCP rows are hidden. New IDs are account-namespaced. Credentials and headers are redacted from connector responses; redacted edits preserve server-side secrets. The app session token is not used as a remote MCP bearer credential. OAuth states are owner-bound, expire after ten minutes and are claimed before code exchange. Remote claims use a conditional database PATCH and fail closed.

## Deployment/review gates

1. Review and separately apply `supabase/migrations/20261123_v3_mcp_ownership.sql` if Supabase is configured. **No live migration was executed.** Reconnect legacy ownerless connectors. No automatic credential reassignment.
2. Run build and the complete regression suite. The UI harness uses jsdom on Node 22, consistent with the existing mount harness; backend tests run on Node 20 and 22.
3. Review existing security-hardening drafts #7/#11 separately. This work is not a complete audit or a claim that all their outstanding desktop/SSRF/security issues are resolved. Local JSON OAuth claims are single-process; multi-process deployments must use the conditional database path.
4. Perform real-provider, live OAuth, Vercel and native desktop acceptance checks before production. Injected-model tests are not evidence of live-provider or native-runtime verification.
5. Merge/tag/publish only after separate approval. No v3 release or production deployment is implied by a version bump or this draft PR.

## Evidence

`tests/test-v3.mjs` exercises validation/escaping, request isolation, real JSON-store CRUD, OAuth single-use claims, bounded team coordination, failure/cancellation behavior, and browser/native transport contracts. `tests/test-v3-ui.mjs` mounts both new pages and exercises preview, style/device switching, save/export, errors and account changes. The existing CI matrix includes both suites.

## Release addendum (2026-12-05)

What shipped on top of the draft scope, with evidence:

- **Desktop accounts** (PR #30): online email login/signup opens the HTTPS website in a sandboxed Electron window (own persistent partition, no preload, no Node integration). Display name is optional; Unicode names and plus-addresses are accepted. Logout captures the token before clearing storage. Seen: `tests/test-transform-starter.mjs` 10/10, mounted UI harness PASS. Unknown: behavior on installed Windows/macOS/Linux binaries; no native session handoff yet.
- **Codex editor** (PR #30 + this release): multi-file buffers with dirty-tab protection, Ctrl/Cmd+S, read-only partial previews. This release adds Monaco (the editor engine VS Code uses) vendored locally at `/monaco/vs`, loaded at runtime with the plain textarea as the fallback whenever layout or the loader is unavailable (jsdom, offline-first paint). Seen: build output, mount harness, `tests/test-transform-ui.mjs`. Not claimed: parity with or superiority over VS Code; no LSP/DAP/extension host.
- **CLI**: `doctor`, `--version`, JSON-mode exit-code correctness, `text` provider responses. Seen: `tests/test-cli.mjs` 9/9 and the starter harness. The v3.0.0 GitHub release attaches `anticodex-3.0.0.tgz` (npm pack of this repo; install with `npm install -g ./anticodex-3.0.0.tgz`). Not published to the npm registry.
- **SDK**: `sdk/` ES module + TypeScript declarations (health, models, me, text chat), no runtime dependencies. The release attaches `anticodex-sdk-3.0.0.tgz`. Preview quality; no stable-API guarantee; not published to the npm registry.
- **Landing page** (PRs #31, #32 + this release): public `/` and `/welcome`, product specimen hero, Build-your-way tabs, FAQ, and a Download section pointing at the v3.0.0 release artifacts. Copy rewritten in plain language without em-dashes.
- **Chat home polish**: larger serif hero with tighter tracking, quieter stat strip, roomier composer bar, receding suggestion cards. Seen: `tests/test-ui27.mjs`, `tests/test-web.mjs`, mount harness.
- **Composio Connect**: the owner-approved shared key slot was updated by the owner on 2026-12-05; `COMPOSIO_API_KEY` env or Admin → Keys overrides it. Live OAuth per app still requires each user's own approval in the browser.
- **Numes AI**: already pinned in `lib/catalog.js` with `models_dynamic: true`; Sync models replaces the pinned ids with whatever the key can reach. No change needed.

Release gates still open (owner tasks, not verified here):

1. Desktop artifacts for v3.0.0 were cross-built on Linux with electron-packager and are attached to the release: win32-x64, darwin-arm64, darwin-x64, linux-x64, linux-arm64 (portable zips, unsigned). Seen: zip structure checks (PE32+ exe, ELF binaries, .app symlinks preserved). Unknown: first-launch behavior, account lifecycle and auto-update on real machines; the owner verifies. macOS signing/notarization and a DMG still require a macOS host with a Developer ID.
2. Apply the Supabase migration if Supabase is configured (still not executed).
3. npm registry publication of CLI/SDK, if desired, under the owner's npm account.

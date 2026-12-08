# ANTICODEX 3.2.0

Released 2026-12-06. The GROK BOT app, a new mark, an account-free IDE, and a release pipeline that builds what it promises.

## What changed

- **ANTICODEX GROK BOT (`grokbot/`)** - a standalone Electron messenger where every chat is a real AI bot on your own key. Three places only (sidebar of bots / chat / bot panel), persistent sessions shared with the CLI's `anticodex grok` store, a model picker, write-only key setup, and an original animated SVG mascot ("Grokkit") with role-aware states, gaze tracking and blinking. No account, no sign-in. Local-first: the shell serves a static UI and the same `api/bridge.js` on loopback.
  - Backend: a new `grokbot` bridge action (`state`, `load`, `chat`, `rename`, `clear`, `delete`, `key`), loopback-gated like every other local op. Sessions live in `lib/grok.js` (the CLI reads and writes the same files); `deleteSession` and session `name`/`preview` were added there.
  - Design language after the open-source `milind-soni/openmausbot` project (Apache-2.0). No source is redistributed; the mascot, name and UI are original. SupaMaus is a trademark of Supamaus Software Pvt Ltd and is not used. See `NOTICE`.
- **A new mark** - the logo is now a terminal caret "A" with a cursor-block crossbar on a deep-space tile. Regenerated across `web/public` (favicon, PWA icons, apple-touch), `desktop/icons` (png, icns, and a new dependency-free `make-ico.mjs` → `icon.ico`), the in-app `Logo` SVG, and the iOS launch screens. Windows packagers now stamp the `.ico` (when wine is present), so the apps no longer ship the default Electron atom icon.
- **Account-free IDE** - sign-in is removed from the IDE entirely: the rail shows a static "Local workspace" pill (no menu), auth routes redirect to `/codex`, and Settings hides the sign-out button. The shell (`ide/main.mjs`) gains a single-instance lock, remembered window bounds + zoom, File → Open Folder (native dialog → `/codex?root=…`), crash recovery, and the real icon.
- **Honest release pipeline** - `release.yml` now builds the IDE and GROK BOT apps for all five targets and packs the CLI/SDK tarballs (`npm pack`), attaching them to the release. The broken `ui-navigation.yml` (it called a nonexistent `test:navigation` script and installed an absent dependency) now runs the real mount suite.

## Fixes

- `Toast` had an unreachable second `return`; the `aria-live="polite"` version is now the one that renders.
- The command palette offered `/model-health`, which had no route; it is now a real page (the Settings panel, routed).
- `desktop/package-mac.mjs` pinned Electron to the devDependency floor (31.3.1) while the lockfile resolves 31.7.x; it now reads the locked version so macOS matches the other platforms.
- Theme-color drift: `web/index.html` and the PWA manifest now use the current `--bg` token (`#0e0f12`) instead of the retired `#0285ff`/`#212121`.
- `AGENTS.md` said "26 endpoints"; the catalog has 28. Corrected.

## Evidence

- Seen: `tests/test-grokbot.mjs` (47 assertions) exercises the bridge action against the real server on loopback - demo routing, session persistence/resume, rename/clear/delete, validation, and the non-loopback refusal - plus static checks on the app files. Full `npm test` green.
- Seen: the GROK BOT UI was served and driven in a real browser (playwright): the demo core answered, the mascot rendered, zero console errors.
- Inferred: cross-packaged unsigned darwin/win artifacts from the Linux CI runner are runnable (electron-packager downloads official payloads); the owner verifies first launch on real machines.
- Unknown: live-provider answers (no real keys in fixtures); mail delivery; signed/notarized macOS builds (not configured).

## Compatibility

No existing bridge action changed shape. Web/PWA and desktop behavior is unchanged except the new logo and the routed model-health page. The IDE removes sign-in surfaces by design. The CLI/SDK are unchanged beyond the version bump.

# ANTICODEX 3.1.0

Released 2026-12-06. Additive release on top of 3.0.0: a standalone IDE app, the Grok bot in the CLI, and downloads for everything.

## New surfaces

- **ANTICODEX IDE** (`ide/`): the Codex workspace as its own Electron app. It serves the same web bundle and the same `api/bridge.js`, opens straight into `/codex` (Monaco editor, file tree, agent approvals, terminal runner) and adds a native menu: reload, devtools, zoom, a second window for chat, links to releases. Deliberately slim next to the desktop app: no computer-use, no updater, no pairing. Keys resolve from the environment or your account; nothing is hardcoded. Packaged for win32-x64, darwin-arm64, darwin-x64, linux-x64, linux-arm64 as portable zips (`ANTICODEX-IDE-3.1.0-<target>.zip`).
- **Grok bot** (`anticodex grok`): a terminal companion. Target resolution is explicit and honest: `--model provider::id` first, then xAI Grok when `XAI_API_KEY` resolves, then the first provider whose key you have configured, then the local demo core so it answers with no keys at all. One-shot (`anticodex grok "question"`), `--json` event stream (`start`/`done`/`error`), interactive REPL with `/exit /clear /model /help`, and persistent sessions you can continue with `--resume <id>` or list with `--list`. Inspired by OpenManus (observable event loop) and V3Code (persistent memory); it is a conversation bot, not a file-editing agent: `anticodex "task"` remains the agent.
- **Downloads**: the v3.1.0 GitHub release carries the CLI tarball, the SDK tarball, the five IDE zips and the five desktop zips. The landing page Download section links all of them.

## Evidence

- Seen: `tests/test-grok.mjs` 6/6 (target resolution order, session persistence and resume, failure codes, JSON events, REPL with a failed turn surviving, installed-style CLI on the demo core with no keys). Added to `npm test` and the CI matrix.
- Seen: full regression suite green on Node 22 locally; CI matrix on Node 20/22.
- Seen: IDE and desktop packaging scripts produce structurally valid artifacts (PE32+ exe, ELF binaries, .app symlinks preserved).
- Unknown: first-launch behavior of the IDE and desktop builds on real Windows/macOS/Linux machines; the owner verifies. Builds are unsigned; macOS Gatekeeper and Windows SmartScreen will ask for confirmation. A signed/notarized DMG still requires a macOS host with a Developer ID.
- Unknown: live xAI/provider answers from the Grok bot. The tests use fixtures and the demo core; no paid model was called to produce this release.

## Compatibility

No bridge action was renamed or removed. The web app, PWA, desktop app, CLI and SDK keep their contracts; `grok` is a new CLI command and `ide/` is a new directory. Version stamps moved to 3.1.0 in root, web, desktop, sdk and `lib/keys.js` together.
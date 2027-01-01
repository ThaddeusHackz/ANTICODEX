# Changelog

All notable changes to ANTICODEX. Newest first. Each entry links to the full,
honest release note (with **seen / inferred / unknown** evidence) preserved in
[`docs/archive/releases/`](docs/archive/releases/). Format follows
[Keep a Changelog](https://keepachangelog.com/); versions follow semver.

The contract for every change is [`AGENTS.md`](AGENTS.md): one bridge, no
invented values, keys never committed, registry-only local spawning, and
`npm run build && npm test` green before merge.

## Unreleased

### Added
- **Rust desktop foundation.** `rust/` is a Cargo workspace with four crates that the
  native apps will sit on: `acx-motion` (spring physics, reduced motion, frame-budget
  guard), `acx-secrets` (OS keychain / Argon2id + XChaCha20-Poly1305 file / memory, with an
  honest `StoreMode`), `acx-oauth` (OpenRouter PKCE, loopback callback with our own `state`,
  code exchange, key metadata) and `acx-providers` (eight providers, three wire protocols,
  an SSE decoder that survives arbitrary chunk splits). `apps/harness-cli` builds the `acx`
  binary: `acx providers`, `acx spring`, `acx connect openrouter`, `acx key-info`,
  `acx disconnect`. It builds and passes 53 tests on Ubuntu, macOS and Windows (rust workflow
  run 53161769784), under `clippy -D warnings`, with the same suites re-run without the
  optional `http`/`keychain` features, `cargo deny` for licences and `cargo fmt --check`.
  The OS keychain and the real HTTP transport are compiled, not exercised: a CI runner has no
  login keychain and no OpenRouter key. See `rust/FEATURES.md` for the row-by-row truth.

### Removed
- **The three Electron apps.** `desktop/` (productName "ANTICODEX Harness"), `grokbot/`
  ("ANTICODEX GROK BOT") and `ide/` ("ANTICODEX V3Code IDE") are gone, archived intact at
  git tag `archive/electron-desktop-3.2.1`. Five `release.yml` jobs went with them, and the
  release pipeline now publishes the CLI and SDK tarballs only. Their suites
  (`test-desktop`, `test-desktop-accounts`, `test-grokbot`) were archived with them, and the
  assertions that only pinned Electron internals were dropped from `test-api`, `test-atlas`,
  `test-agent`, `test-releases`, `test-smoke`, `test-transform-starter`,
  `test-universal-tools` and `test-web`. `docs/desktop-archive.md` lists every file and the
  coverage that went with it.

- **v4 brand & motion kit.** The terminal-caret mark (`^_`, v3.2) is replaced by
  the interlocking split-spine **a·c** monogram - two symmetric R=14/r=7 rings
  with uniform negative-space channels on a midnight-indigo squircle. Shipped
  everywhere, with motion: adaptive dark/light README header (`<picture>`);
  React `Logo`/`Brand` with hover-unlock, reveal and thinking states
  (`web/src/logo-motion.css`, honors `prefers-reduced-motion`); a boot splash in
  the web app (`#boot` in `index.html`, dismissed on `acx:ready` or after 4 s);
  animated launch splashes in the desktop app, IDE and GROK BOT (frameless
  window, closed on `ready-to-show` / `did-fail-load` / 10 s failsafe); the v4
  mark as the GROK BOT sidebar brand; and a braille rendering of the real icon
  as the CLI opening banner (TTY + bare `anticodex` / `anticodex grok` REPL
  only). New assets: 17 brand SVGs, favicon/PWA icons, 1024px master PNG, and
  `desktop/icons/icon.ico` (16→256) / `.icns`; `animations/` carries the 60 fps
  reveal and seamless icon loop as MP4 + GIF, dark and light.

### Fixed
- **Product-matched releases.** The auto-updater and Install page now match the
  product prefix (Desktop / IDE / GROK BOT) before platform/arch, so a Desktop
  install can never download another product's zip. One shared matcher:
  `lib/release-assets.js`. (#42)
- **Atomic release publish.** Nine concurrent release-attach steps (the race that
  lost v3.1.2's macOS assets) replaced by build-jobs-upload-artifacts + a single
  `publish-release` job that verifies all 17 assets, checks six package versions,
  writes `SHA256SUMS.txt`, and attaches once. Packagers exit non-zero on zip
  failure. (#42)
- **Hosted routes.** `/api/health` is a real Vercel route; wildcard CORS blanket
  removed; manifest served with the correct MIME; `scripts/smoke-routes.mjs`
  probes every key route. (#42)

### Security
- **DNS-aware SSRF boundary** for outbound MCP HTTP (`lib/net-guard.js`): private
  /loopback/link-local refusal, DNS-rebinding checks, redirect re-validation.
  Hosted requests cannot relay into a LAN or cloud metadata; the local machine
  keeps its LAN. (#42)
- **Login brute-force lockout** (`lib/login-guard.js`): per-(email + IP) failure
  counter with cooldown, reset on success, for both user and admin sign-in. (#43)

## [3.2.0] - 2026-12-06
GROK BOT standalone messenger, a new terminal-caret mark, an account-free IDE,
and a release pipeline that builds all five products. → [full note](docs/archive/releases/RELEASE-3.2.0.md)

## [3.1.2] - 2026-12-06
Removed the sign-in wall from the desktop app and IDE; local products open
straight into the workspace. → [full note](docs/archive/releases/RELEASE-3.1.2.md)

## [3.1.1] - 2026-12-06
Fixed desktop email accounts: one account authority per attempt (online default,
explicit device-only choice), no silent ledger fallback. → [full note](docs/archive/releases/RELEASE-3.1.1.md)

## [3.1.0] - 2026-12-06
Standalone ANTICODEX IDE app, the `anticodex grok` terminal companion, and
downloads for every product. → [full note](docs/archive/releases/RELEASE-3.1.0.md)

## [3.0.0] - 2026-12-05
Agent Teams (read-only collaboration), Sites (validated static content), the
editorial workspace UI, Monaco editor, and request-scoped MCP ownership isolation.
→ [full note](docs/archive/releases/RELEASE-3.0.0.md)

## [2.9.0]
The Qoder ladder: four rungs closed, mapped against the public changelog.
→ [full note](docs/archive/releases/RELEASE-2.9.0.md)

## [2.8.0]
Codex parity, tier 1 - rows move only when a resolver finds an implementation and
a test pins it. → [full note](docs/archive/releases/RELEASE-2.8.0.md)

## [2.7.1]
The skill atlas grows to 45,762 entries (2,208 core + 43,554 pinned Qoder catalog).
→ [full note](docs/archive/releases/RELEASE-2.7.1.md)

## [2.7.0]
Retry, surprise-me, and the calmer editorial design layer.
→ [full note](docs/archive/releases/RELEASE-2.7.0.md)

## [2.6.0]
Composio Connect, the CLI, UICore, and the skills ecosystem.
→ [full note](docs/archive/releases/RELEASE-2.6.0.md)

## [2.5.0]
Account-scoped search, Explore subagents, and atomic storage.
→ [full note](docs/archive/releases/RELEASE-2.5.0.md)

## [2.0.0] - 2026-11-17
The workspace baseline: website and packaged desktop app as one product - same
renderer, same `api/bridge.js`, same version. → [full note](docs/archive/releases/RELEASE-2.0.0.md)

[3.2.0]: https://github.com/ThaddeusHackz/ANTICODEX/releases/tag/v3.2.0
[3.1.2]: https://github.com/ThaddeusHackz/ANTICODEX/releases/tag/v3.1.2
[3.1.1]: https://github.com/ThaddeusHackz/ANTICODEX/releases/tag/v3.1.1
[3.1.0]: https://github.com/ThaddeusHackz/ANTICODEX/releases/tag/v3.1.0
[3.0.0]: https://github.com/ThaddeusHackz/ANTICODEX/releases/tag/v3.0.0
[2.9.0]: https://github.com/ThaddeusHackz/ANTICODEX/releases/tag/v2.9.0
[2.8.0]: https://github.com/ThaddeusHackz/ANTICODEX/releases/tag/v2.8.0
[2.7.1]: https://github.com/ThaddeusHackz/ANTICODEX/releases/tag/v2.7.1
[2.7.0]: https://github.com/ThaddeusHackz/ANTICODEX/releases/tag/v2.7.0
[2.6.0]: https://github.com/ThaddeusHackz/ANTICODEX/releases/tag/v2.6.0
[2.5.0]: https://github.com/ThaddeusHackz/ANTICODEX/releases/tag/v2.5.0
[2.0.0]: https://github.com/ThaddeusHackz/ANTICODEX/releases/tag/v2.0.0

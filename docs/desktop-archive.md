# STEP 0 — desktop app inventory and archive

Read-only inventory of every desktop artifact in this repo, plus the exact deletion manifest that
is **on hold until you say "yes"**.

**Archive tag created:** `archive/electron-desktop-3.2.1` → commit `73d1d1f`
(the commit this branch is on). Annotated, local, not pushed.

Restore anything, any time:

```bash
git checkout archive/electron-desktop-3.2.1 -- desktop grokbot ide .github/workflows/release.yml
```

## 1. The apps

| # | Path | `productName` | Version | Stack | Files | Size | What it actually is |
|---|---|---|---|---|---|---|---|
| 1 | `desktop/` | **ANTICODEX Harness** | 3.2.1 | Electron 31 + `main.mjs` (39 KB) | 17 | 468 KB | The website-connected PC app. Spawns a loopback bridge server, loads the SPA, and carries keychain, computer-use, updater, account-bridge, icon and three packaging scripts |
| 2 | `grokbot/` | **ANTICODEX GROK BOT** | 3.2.1 | Electron 31 | 13 | 192 KB | Bot messenger: local HTTP server + `ui/` (hand-written HTML/CSS/JS, animated SVG mark, `mascot.js`, companion tools), loopback-only |
| 3 | `ide/` | **ANTICODEX V3Code IDE** | 3.2.1 | Electron 31 | 5 | 104 KB | Shell that loads the site's `/codex` route in a window. Monaco and the agent live in the website, not in the app |

Supporting, **not** desktop apps, and **not** in the deletion manifest: `bin/anticodex.mjs` (CLI),
`sdk/` (`@anticodex/sdk`), `web/` (the site, incl. `web/ios/App` Capacitor target), `api/`,
`relay/`, `supabase/`, `data/`, `skills/`.

## 2. Name collision, now resolved

`desktop/package.json` claimed **`productName: "ANTICODEX Harness"`** for the website-connected
app, which the standalone Harness cannot share. With the Electron apps gone the name is free:
the standalone Harness owns "ANTICODEX Harness", and the website-as-an-app is plain
**ANTICODEX**.

## 3. Release pipeline attached to them

`.github/workflows/release.yml` has five jobs whose only purpose is packaging these three apps:

| Job | Line | Builds | Also does |
|---|---|---|---|
| `windows` | ~20 | `desktop/` via electron-packager | asserts tag == `desktop/package.json` version |
| `macos` | ~85 | `desktop/` .app + icns | runs a `--smoke-test` against `/api/health` |
| `linux` | ~163 | `desktop/` portable | same version gate |
| `ide` | ~236 | `ide/` matrix | version gate |
| `grokbot` | ~333 | `grokbot/` matrix | version gate |
| `cli-sdk` | ~426 | CLI + SDK | **kept** — not a desktop app |

## 4. Tests that existed only because of these apps - and what was done

`tests/` is the repo contract (`AGENTS.md`: *tests are the contract*), so deleting the apps
meant touching every suite that reached into them. The real blast radius was larger than the
first draft of this document said: **ten files**, not three.

| File | Why it touched Electron | What changed |
|---|---|---|
| `tests/test-desktop.mjs` (869 lines, 233 assertions) | imported `desktop/keychain.mjs` and `desktop/updater.mjs` | archived with the app |
| `tests/test-desktop-accounts.mjs` | website↔desktop account bridging | archived |
| `tests/test-grokbot.mjs` | the bot messenger's loopback server | archived |
| `tests/test-api.mjs` | `node --check desktop/main.mjs` + `package-win.mjs` | assertion removed |
| `tests/test-atlas.mjs` | read the macOS/Windows packagers | installer block removed (the iOS block stays) |
| `tests/test-agent.mjs` | read `desktop/main.mjs` for the `diagnose` op | assertion removed; the Glasser sweep now covers `rust/` instead of `desktop/` |
| `tests/test-releases.mjs` | imported `desktop/updater.mjs`, read the four packagers | updater and packager blocks removed; the asset-matcher and publish-gate assertions stay |
| `tests/test-smoke.mjs` | manifest MIME check against `desktop/main.mjs` | narrowed to `server.mjs` |
| `tests/test-transform-starter.mjs` | imported `desktop/website-account.mjs` | the two Electron window tests removed |
| `tests/test-universal-tools.mjs` | imported `desktop/keychain.mjs` | keychain-mirror test removed; the vault tests stay |
| `tests/test-web.mjs` | asserted `desktop/main.mjs` + `desktop/package.json` exist | entries removed |

**Coverage that is genuinely gone** until the Rust crates replace it: keychain encryption
honesty, in-process bridge parity for the packaged app, the updater's product matching and
download staging, and the messenger's loopback server. `acx-secrets` now owns the first of
those; `xtask` will own the update-manifest comparison; the rest returns with the apps.

Also removed: `docs/DESKTOP-SIGNIN.md`, the `package:*` / `release:*` / `test:desktop` npm
scripts, the desktop entries in `scripts/bump-release-version.mjs` and
`scripts/verify-release.mjs`, and the GROK BOT screenshot step in
`scripts/capture-screenshots.mjs`.

## 5. Deletion manifest - EXECUTED

Approved by the owner ("continue and start"). Everything below is gone from the working
tree and recoverable from `archive/electron-desktop-3.2.1`:

```
desktop/                                  (17 files)
grokbot/                                  (13 files)
ide/                                      (5 files)
.github/workflows/release.yml             jobs: windows, macos, linux, ide, grokbot
tests/test-desktop.mjs
tests/test-desktop-accounts.mjs
tests/test-grokbot.mjs
docs/DESKTOP-SIGNIN.md
```

Edited, not deleted: `README.md`, `AGENTS.md`, `CHANGELOG.md`, `.gitignore`,
`package.json`, `lib/codex-map.js`, `lib/shared-vault.js`, `scripts/run-tests.mjs`,
`scripts/bump-release-version.mjs`, `scripts/verify-release.mjs`,
`scripts/capture-screenshots.mjs`, `scripts/split-skill-atlas.mjs`, and the eight suites
listed above.

Not touched: everything under `web/`, `api/`, `server.mjs`, `vercel.json`, `bin/`, `sdk/`,
and every other suite.

## 6. Why archive-then-delete rather than delete outright

The three apps were ~30 files of behaviour documentation we are about to reimplement -
computer-use, keychain and updater logic, the bot messenger's loopback server, packaging
gates. The tag keeps that readable while `main` stops pretending it is a product.

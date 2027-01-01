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

## 2. Name collision that must be resolved

`desktop/package.json` already claims **`productName: "ANTICODEX Harness"`** for the
website-connected app. The standalone Harness in the new lineup cannot share that name. When the
Electron apps go, the name is freed for the real standalone Harness, and App 1 becomes plain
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

## 4. Tests that exist only because of these apps

`tests/` is the repo contract (`AGENTS.md`: *tests are the contract*), and three suites are
bound to Electron internals:

| Suite | Lines | What it pins |
|---|---|---|
| `tests/test-desktop.mjs` | 869 | 233 assertions importing `desktop/keychain.mjs` and `desktop/updater.mjs`: in-process bridge parity with the website, key encryption honesty, LAN gateway discovery, updater version comparison |
| `tests/test-desktop-accounts.mjs` | — | website↔desktop account bridging |
| `tests/test-grokbot.mjs` | — | the bot messenger's loopback server and UI |

Deleting the apps without addressing these turns `npm test` red on purpose. So the manifest below
has a decision attached to it: **retire the suites into the archive tag** (they are preserved
there) and let the Rust crates own equivalent coverage — `acx-secrets` for key storage honesty,
`acx-agent`/`acx-fs` for parity, `xtask` for update-manifest comparison. Until those crates have
tests, the coverage genuinely does not exist, and this document says so rather than pretending.

## 5. Deletion manifest — awaiting "yes"

```
desktop/                                  (17 files)
grokbot/                                  (13 files)
ide/                                      (5 files)
.github/workflows/release.yml             jobs: windows, macos, linux, ide, grokbot
tests/test-desktop.mjs
tests/test-desktop-accounts.mjs
tests/test-grokbot.mjs
docs/DESKTOP-SIGNIN.md                    (describes the website-linked Electron signin)
```

Then these files need edits, not deletion (they mention the paths):

- `README.md` (tree listing / feature claims), `AGENTS.md` (repo map + "desktop backend" role),
  `scripts/run-tests.mjs` (suite groups `desktop & apps`, `grokbot`), root `package.json` scripts,
  `lib/release-assets.js` if it maps desktop asset names, `CHANGELOG.md` (new entry, old entries
  stay), `docs/ENGINEERING-NOTES.md` if it references the Electron build.

Not touched at all: everything under `web/`, `api/`, `server.mjs`, `vercel.json`, the other
suites, and the current `arena/d0f86dd5-anticodex` work.

## 6. Why archive-then-delete rather than delete outright

The three apps are ~30 files of behaviour documentation we are about to reimplement — computer-use,
keychain and updater logic, the bot messenger's loopback server, packaging gates. The tag keeps
that readable while `main` stops pretending it is a product. Nothing is lost by deleting them from
the working tree, and nothing is gained by leaving three dead Electron shells in the release
pipeline.

<div align="center">

<img src="web/public/anticodex-logo.png" alt="ANTICODEX logo" width="110" />

# ANTICODEX

**The universal AI workspace. Every model, one workspace, your keys.**

Chat · Codex code agents · Agent Studio · Teams · Sites · Flux images · Hailuo video · MCP connectors · Computer use · Skills · REA

[![Release](https://img.shields.io/github/v/release/ThaddeusHackz/ANTICODEX?sort=semver&label=release&color=0285ff)](https://github.com/ThaddeusHackz/ANTICODEX/releases/latest)
[![CI](https://github.com/ThaddeusHackz/ANTICODEX/actions/workflows/release.yml/badge.svg)](https://github.com/ThaddeusHackz/ANTICODEX/actions/workflows/release.yml)
[![License](https://img.shields.io/badge/License-Apache_2.0-blue.svg)](LICENSE)
[![Node](https://img.shields.io/badge/node-%3E%3D20.3-339933?logo=node.js&logoColor=white)](https://nodejs.org)
[![PRs Welcome](https://img.shields.io/badge/PRs-welcome-brightgreen.svg)](https://github.com/ThaddeusHackz/ANTICODEX/pulls)

[Website](https://anticodex.vercel.app) · [Downloads](https://github.com/ThaddeusHackz/ANTICODEX/releases/latest) · [Landing](https://anticodex.vercel.app/welcome) · [Engineering notes](docs/ENGINEERING-NOTES.md) · [Report a bug](https://github.com/ThaddeusHackz/ANTICODEX/issues)

<img src="web/public/landing/app-codex.png" alt="The ANTICODEX Codex workspace: file tree, Monaco editor and the agent panel" width="100%" />

<sub>Real screenshot: the Codex workspace with the Monaco editor, per-action approvals and the agent panel. The chat home and every other surface ship in the same app.</sub>

</div>

---

## Why ANTICODEX

One workspace for every way you work with AI, running on **your** model keys across **28 provider endpoints** (NVIDIA NIM and Numes AI first, plus DeepSeek, OpenAI, Anthropic, Gemini, Grok, Kimi, Qwen and any OpenAI-/Anthropic-compatible gateway). Local-first, BYOK, Apache-2.0. No token markup, no bundled subscription, no hosted key broker.

**New in v3.2.0**

- **ANTICODEX GROK BOT**: a standalone messenger app where every chat is a real AI bot on your key — its own personality, persistent memory and an animated mascot ("Grokkit"). Local-first, no account, Windows/macOS/Linux. Design language after the open-source [openmausbot](https://github.com/milind-soni/openmausbot) project (Apache-2.0); the mascot and name are original ANTICODEX work.
- **A new mark**: the ANTICODEX logo is now a terminal caret "A" with a cursor-block crossbar, applied across the web app, PWA icons, desktop and IDE — including a real Windows `.ico` (the apps no longer ship the default Electron icon).
- **Account-free IDE**: sign-in is removed from the IDE entirely (not just optional). The shell remembers its window size/position and zoom, opens folders natively, and locks to a single instance.
- **Honest release pipeline**: CI now builds the IDE and GROK BOT apps for all five targets and packs the CLI/SDK tarballs — the assets the README promises are produced by the workflow, not uploaded by hand.

**New in v3.1.x**

- **No sign-in wall in the local apps**: the desktop app and the IDE open straight into the workspace. An account is optional, for sync only. The SDK never required one.
- **ANTICODEX IDE**: the code workspace as its own app for Windows, macOS and Linux, with the Monaco editor (the engine VS Code uses).
- **Grok bot in the CLI**: `anticodex grok` on your xAI key, any provider key, or the local demo core. Persistent sessions, JSON events, REPL.
- **Desktop email accounts fixed**: create an account and sign in with email in the desktop app. Online account (website ledger) or device-only, your explicit choice. No GitHub required.
- **Agent Teams and Sites** (v3.0): independent Explore workers with a lead synthesis, and validated static-site generation with a safe preview.
- **45,762 skills indexed**, retrievable by meaning and grounded into every turn. **2,335 free public APIs** the agent can call. **1,500+ connector apps** through Composio Connect.

## Get it

| Product | Download | Run |
|---|---|---|
| **Desktop app** (full workspace) | [Windows x64 · macOS arm64/x64 · Linux x64/arm64](https://github.com/ThaddeusHackz/ANTICODEX/releases/latest) | unzip, run `ANTICODEX.exe` / `ANTICODEX.app` / `ANTICODEX` |
| **IDE app** (code workspace) | [Same five targets](https://github.com/ThaddeusHackz/ANTICODEX/releases/latest) | unzip, run `ANTICODEX-IDE` |
| **GROK BOT app** (AI messenger) | [Same five targets](https://github.com/ThaddeusHackz/ANTICODEX/releases/latest) | unzip, run `ANTICODEX-GROKBOT` |
| **CLI** (agent + Grok bot) | [`anticodex-3.2.0.tgz`](https://github.com/ThaddeusHackz/ANTICODEX/releases/download/v3.2.0/anticodex-3.2.0.tgz) | `npm install -g ./anticodex-3.2.0.tgz` |
| **SDK** (typed client, preview) | [`anticodex-sdk-3.2.0.tgz`](https://github.com/ThaddeusHackz/ANTICODEX/releases/download/v3.2.0/anticodex-sdk-3.2.0.tgz) | `npm install ./anticodex-sdk-3.2.0.tgz` |
| **Web / PWA** | [anticodex.vercel.app](https://anticodex.vercel.app) | open, or install from the browser |

Builds are unsigned: your OS may ask you to confirm the first launch (macOS: right-click, Open). Everything works keyless in **demo mode** so you can explore before adding keys.

## Quick start (from source)

```bash
git clone https://github.com/ThaddeusHackz/ANTICODEX.git
cd ANTICODEX
cd web && npm install && npm run build && cd ..
npm start                     # http://localhost:8787
npm test                      # the full regression suite
```

Package the apps yourself:

```bash
node desktop/package-win.mjs      # Windows portable zip
node desktop/package-mac.mjs      # macOS .app (arm64 + x64; sign on macOS)
node desktop/package-linux.mjs    # Linux x64 + arm64
node ide/package-ide.mjs          # the IDE app, all five targets
node grokbot/package-grokbot.mjs  # the GROK BOT app, all five targets
```

## The CLI and the Grok bot

```bash
anticodex "refactor the auth flow and add tests"   # the agent: plans, diffs, approvals
anticodex exec "add a test" --json                 # one Codex-shaped event per line
anticodex resume                                   # pick up a JSONL session rollout
anticodex grok                                     # the Grok bot REPL
anticodex grok "what is a rollout?" --model xai::grok-4.7
anticodex grok --resume <id>                       # sessions persist
anticodex doctor                                   # bridge health
```

Key routing is honest: `--model` first, then `XAI_API_KEY` (Grok), then the first provider you have a key for, then the local demo core. Add keys for any provider in Settings → Providers or via env.

## The SDK

```js
import { createClient } from '@anticodex/sdk';
const acx = createClient({ baseUrl: 'http://127.0.0.1:8787' });
await acx.health();
const { text } = await acx.chat({ messages: [{ role: 'user', content: 'Hello' }] });
```

Dependency-free ES module with TypeScript declarations: health, models, me and text chat. Bounded timeouts, cancellation, structured errors, no hidden retries. Preview quality; not on the npm registry.

## What is inside

| Surface | What it does |
|---|---|
| **Chat** | Multi-model threads with streaming SSE, reasoning blocks, vision, web search with sources, retry on every answer, speed dial (Fast / Balanced / Max) |
| **Codex** | Monaco editor, file tree, agent with per-action approvals, `apply_patch` envelopes, plans, cumulative diffs, session rollouts, @file mentions |
| **Agent Studio** | Plans, persistent project memory (`ANTICODEX.md`), searchable skill picker, live tool log |
| **Agent Teams** | Independent Explore workers (Architect + Reviewer) with a lead synthesis; read-only by construction |
| **Sites** | Validated static-site generation, editorial/product/studio styles, safe preview, HTML export |
| **Images / Video** | Flux (schnell/dev) and MiniMax Hailuo on your keys |
| **Connectors** | 27-server MCP catalog + Composio Connect (1,500+ apps), real stdio transport, OAuth authorize flow, permission editor |
| **Computer Use** | Screen capture → vision, mouse/keyboard control, confirm-gated app launch (desktop) |
| **Sandbox** | Run JS/Python/shell locally or on Daytona over SSH; every result names the machine that ran it |
| **Skills** | 45,762 indexed skills, hybrid retrieval, grounded into turns, one-click install into `~/.qoder` / `~/.codex` / `~/.claude`, 19-rule safety scanner |
| **REA** | Reverse Engineer Anything: plan shown before it runs, fingerprinted, verified with a real MCP handshake (207 tools) |
| **Public APIs** | 2,335 free APIs, searchable and callable; refuses private ranges and missing keys with a fix |
| **Codex parity** | Every surface mapped to the upstream `openai/codex` crates, resolved against the filesystem |
| **Bring your setup** | Import Codex `config.toml` and Claude settings with a diff-style plan you approve |

## Architecture

One bridge serves every product. A fix that lands in one lands in all.

```
┌─────────────┐  ┌─────────────┐  ┌─────────────┐  ┌─────────────┐
│  Web / PWA  │  │ Desktop app │  │   IDE app   │  │  CLI / SDK  │
│  React+Vite │  │  Electron   │  │  Electron   │  │  Node 20.3+ │
└──────┬──────┘  └──────┬──────┘  └──────┬──────┘  └──────┬──────┘
       └────────────────┴───────┬────────┴────────────────┘
                          api/bridge.js (Node)
                                │
        lib/ providers · catalog · keys · store · mcp · policy · workspace
                                │
              JSON store (data/)  ⇄  optional Supabase (Postgres + RLS)
```

- `web/` React + Vite SPA, route-level code splitting, Monaco vendored locally
- `desktop/` Electron: keychain, pairing, auto-update with user accept, computer use
- `ide/` the slim standalone IDE shell over the same bundle and bridge
- `sdk/` typed client preview · `bin/` + `lib/cli.js` + `lib/grok.js` the terminal products
- `skills/` REA + leanrea packs · `supabase/` schema and migrations · `tests/` the contract

## Security and control

- **Keys**: desktop keychain (OS keyring) → your account keys → env → admin config. Never in source, never echoed back. Saving a key probes it; live model ids outrank the catalog.
- **Approvals**: the agent asks before it writes, deletes or runs. Plan mode is read-only by construction.
- **Accounts**: workspaces, chats, connectors and keys are scoped per account. The desktop email flow uses one authority per attempt: a network failure never silently creates a device account.
- **Local MCP**: stdio spawning is registry-only, loopback-gated and policy-flagged. A request can never name a command.
- **Owner access**: `OWNER_EMAIL` / `OWNER_PASSWORD` / `OWNER_NAME` materialize an admin account on demand. **There is no default owner credential**; the slots ship empty and a deployment that sets neither has no bootstrap sign-in. The admin console (`/admin`) keeps its own `ADMIN_USERNAME` / `ADMIN_PASSWORD`, also empty by default. `tests/test-owner-bootstrap.mjs` pins this.

Deep internals (sign-in ledger behavior, desktop parity table, key verification, REA engines, the agent loop, Daytona): **[docs/ENGINEERING-NOTES.md](docs/ENGINEERING-NOTES.md)**.

## Development

```bash
npm run build        # web bundle (vendors Monaco into web/public/monaco)
npm test             # every suite: api, auth, web, mount, desktop, agent, a11y,
                     # cli, grok, desktop-accounts, v3, qoder, skills, ...
node tests/test-web-mount.mjs    # mounts the real app in jsdom against the real bridge
```

CI runs the matrix on Node 20 and 22 (Electron 31 embeds the 20 line; Vercel runs 22). Tests are the contract: a behavior change without an assertion comes back. `AGENTS.md` is the rulebook for humans and agents working in this repo.

## Release history

| Version | What shipped | Notes |
|---|---|---|
| **3.2.0** | GROK BOT app, new logo, account-free IDE, honest release pipeline | [RELEASE-3.2.0](docs/RELEASE-3.2.0.md) |
| **3.1.2** | No sign-in wall in the desktop app and IDE | [RELEASE-3.1.2](docs/RELEASE-3.1.2.md) |
| **3.1.1** | Desktop email accounts fixed (online / device-only authority) | [RELEASE-3.1.1](docs/RELEASE-3.1.1.md) |
| **3.1.0** | IDE app, Grok bot, full downloads | [RELEASE-3.1.0](docs/RELEASE-3.1.0.md) |
| **3.0.0** | Agent Teams, Sites, shared UI, MCP ownership isolation | [RELEASE-3.0.0](docs/RELEASE-3.0.0.md) |
| 2.9.x | Qoder ladder rungs, Codex parity tier 1, editorial chat | [2.9](docs/RELEASE-2.9.0.md) · [2.8](docs/RELEASE-2.8.0.md) · [2.7](docs/RELEASE-2.7.0.md) |
| 2.6 | Composio Connect, CLI, UICore, skills ecosystem | [RELEASE-2.6.0](docs/RELEASE-2.6.0.md) |
| 2.5 | Account-scoped search, Explore subagents, atomic storage | [RELEASE-2.5.0](docs/RELEASE-2.5.0.md) |
| 2.0 | The workspace baseline | [RELEASE-2.0.0](docs/RELEASE-2.0.0.md) |

Every release note marks what was **seen**, what is **inferred**, and what is still **unknown**. Unsigned desktop builds are verified by the owner on real machines; live provider and mail-delivery checks are listed as open gates, never claimed.

## Docs

[Engineering notes](docs/ENGINEERING-NOTES.md) · [Agent](docs/AGENT.md) · [Daytona](docs/DAYTONA.md) · [Desktop sign-in](docs/DESKTOP-SIGNIN.md) · [MCP catalogue](docs/MCP-CATALOGUE.md) · [Public APIs](docs/PUBLIC-APIS.md) · [Qoder ladder](docs/QODER-LADDER.md) · [REA evidence](docs/REA-EVIDENCE.md) · [Forensic report](docs/FORENSIC-REPORT.md)

## License

Apache-2.0 (see [`LICENSE`](LICENSE)). Architecture study credits `openai/codex` (Apache-2.0); the GROK BOT app's design language credits `milind-soni/openmausbot` (Apache-2.0) — see [`NOTICE`](NOTICE). All ANTICODEX branding, UI, code and the Grokkit mascot are original; no proprietary OpenAI/Anthropic assets are redistributed, and no Supamaus trademarks are used.

<!-- Made by ThaddeusTechz in collaboration with TTECHNOLOGIES. -->
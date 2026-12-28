<p align="center"><img src="docs/readme/banner.svg" alt="ANTICODEX. Every model. One workspace. Your keys." width="100%"></p>

<p align="center"><a href="https://anticodex.vercel.app"><b>Open the live site</b></a></p>

<p align="center"><a href="https://anticodex.vercel.app"><img src="docs/readme/preview.gif" alt="ANTICODEX interface in motion" width="85%"></a></p>

<div align="center">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="web/public/brand/anticodex-lockup-dark.svg" />
  <img src="web/public/brand/anticodex-lockup-ink.svg" alt="ANTICODEX: interlocking split-spine a·c monogram in a midnight-indigo squircle, with the monoline wordmark" width="380" />
</picture>

# ANTICODEX

**Every model. One local-first workspace. Your keys.**

Harness Desktop · V3Code IDE · Chat Workspace · Agent Studio · GROK BOT · CLI & SDK · MCP Connectors · Daytona Sandbox

[![Release](https://img.shields.io/github/v/release/ThaddeusHackz/ANTICODEX?sort=semver&label=release&color=0285ff)](https://github.com/ThaddeusHackz/ANTICODEX/releases/latest)
[![CI](https://img.shields.io/github/actions/workflow/status/ThaddeusHackz/ANTICODEX/release.yml?branch=main&label=CI)](https://github.com/ThaddeusHackz/ANTICODEX/actions/workflows/release.yml)
[![License](https://img.shields.io/badge/License-Apache_2.0-blue.svg)](LICENSE)
[![Node](https://img.shields.io/badge/node-%3E%3D20.3-339933?logo=node.js&logoColor=white)](https://nodejs.org)
[![PRs Welcome](https://img.shields.io/badge/PRs-welcome-brightgreen.svg)](https://github.com/ThaddeusHackz/ANTICODEX/pulls)

[Website](https://anticodex.vercel.app) · [Releases](https://github.com/ThaddeusHackz/ANTICODEX/releases/latest) · [Changelog](CHANGELOG.md) · [Engineering Notes](docs/ENGINEERING-NOTES.md) · [Issues](https://github.com/ThaddeusHackz/ANTICODEX/issues)

</div>

---

## Interface Gallery (Real Live 2x Captures)

Every ANTICODEX surface shares one Node bridge (`api/bridge.js`), one obsidian & stone design token system, and one approval policy. All five screenshots below are captured directly from the live app via Playwright (`scripts/capture-screenshots.mjs`).

<img src="web/public/landing/app-landing.png" alt="ANTICODEX Website: editorial landing page and product showcase" width="100%" />

<sub><strong>Website &amp; Public Landing:</strong> Editorial stone &amp; obsidian launch surface with live product preview and direct OS downloads.</sub>

<br />

<table>
  <tr>
    <td width="50%">
      <img src="web/public/landing/app-codex.png" alt="ANTICODEX V3Code IDE: file tree, Monaco editor, live diffs, and coding agent panel" width="100%" />
      <br />
      <sub><strong>V3Code IDE &amp; Harness:</strong> Monaco editor, workspace file tree, per-action write approvals, cumulative diffs, and resumable session rollouts.</sub>
    </td>
    <td width="50%">
      <img src="web/public/landing/app-chat.png" alt="ANTICODEX Chat Workspace: unified monochrome icon rail, multi-model picker, and focused composer" width="100%" />
      <br />
      <sub><strong>Chat Workspace:</strong> Multi-model streaming across 28 endpoints, reasoning traces, web search citations, and focused keyboard-first composer.</sub>
    </td>
  </tr>
  <tr>
    <td width="50%">
      <img src="web/public/landing/app-agent.png" alt="ANTICODEX Agent Studio: plans, project memory, 45,762 skills, and live tool log" width="100%" />
      <br />
      <sub><strong>Agent Studio:</strong> Plans, persistent project memory (<code>ANTICODEX.md</code>), 45,762 searchable skills, MCP tools, and live execution log.</sub>
    </td>
    <td width="50%">
      <img src="web/public/landing/app-grokbot.png" alt="ANTICODEX GROK BOT: redesigned obsidian local-first AI messenger with Grokkit mascot" width="100%" />
      <br />
      <sub><strong>ANTICODEX GROK BOT:</strong> Standalone obsidian messenger where every chat is a real bot on your key with persistent memory and Grokkit mascot.</sub>
    </td>
  </tr>
</table>

---

## One-Line Install (CLI & SDK)

**Windows (PowerShell):**

```powershell
# Install ANTICODEX CLI globally
irm https://raw.githubusercontent.com/ThaddeusHackz/ANTICODEX/main/scripts/install.ps1 | iex

# Install @anticodex/sdk in your current project
& ([scriptblock]::Create((irm https://raw.githubusercontent.com/ThaddeusHackz/ANTICODEX/main/scripts/install.ps1))) -Sdk
```

**macOS & Linux (Terminal):**

```bash
# Install ANTICODEX CLI globally
curl -fsSL https://raw.githubusercontent.com/ThaddeusHackz/ANTICODEX/main/scripts/install.sh | bash

# Install @anticodex/sdk in your current project
curl -fsSL https://raw.githubusercontent.com/ThaddeusHackz/ANTICODEX/main/scripts/install.sh | bash -s -- --sdk
```

Start the local bridge and web workspace immediately after install:

```bash
anticodex serve                # launches local bridge + web workspace on http://localhost:8787
anticodex doctor               # verifies bridge reachability
anticodex grok                 # interactive GROK BOT terminal REPL
anticodex "add unit tests"     # runs the coding agent with per-tool approvals
```

---

## Products & Downloads

Every binary is built in CI on its native OS, verified by an automated boot-smoke test (`--smoke-test`), and published atomically with `SHA256SUMS.txt`.

| Product | Purpose | Targets | Launch |
|---|---|---|---|
| **ANTICODEX Harness** | Full desktop AI workspace, computer use, keychain, auto-updater | [Windows · macOS · Linux](https://github.com/ThaddeusHackz/ANTICODEX/releases/latest) | `ANTICODEX-HARNESS` |
| **ANTICODEX V3Code IDE** | Account-free standalone Monaco code IDE with native folder picker | [Windows · macOS · Linux](https://github.com/ThaddeusHackz/ANTICODEX/releases/latest) | `ANTICODEX-V3CODE` |
| **ANTICODEX GROK BOT** | Standalone local-first AI messenger with custom bots, memory, and Grokkit mascot | [Windows · macOS · Linux](https://github.com/ThaddeusHackz/ANTICODEX/releases/latest) | `ANTICODEX-GROKBOT` |
| **ANTICODEX CLI** | Terminal coding agent, `serve`, `exec --json`, `resume`, `grok`, `doctor` | Node 20.3+ (`.tgz` / installer) | `anticodex` |
| **@anticodex/sdk** | Zero-dependency typed ES module client with `AbortSignal` & structured errors | Node 20.3+ (`.tgz` / installer) | `import { createClient } from '@anticodex/sdk'` |
| **Web / PWA** | Full React + Vite workspace installable on desktop, iOS, and Android | [anticodex.vercel.app](https://anticodex.vercel.app) | Browser / Home Screen |

Desktop builds are unsigned; on first launch your OS may ask you to confirm (macOS: right-click, Open). Every app works out of the box in keyless **demo mode** before you add provider keys.

---

## What Ships Today

| Surface | Capabilities |
|---|---|
| **Multi-Model Chat** | Streaming SSE across **28 provider endpoints** (NVIDIA NIM, Numes AI, OpenAI, Anthropic, Gemini, Grok, DeepSeek, Kimi, Qwen, OpenRouter, custom gateways), reasoning traces, vision, grounded web search, retry, speed dial |
| **V3Code IDE & Codex** | Vendored Monaco editor, real local/virtual file tree, `apply_patch` envelopes, plans, cumulative diffs, `@file` mentions, JSONL session rollouts resumable from the CLI |
| **Agent Studio & Teams** | Persistent project memory (`ANTICODEX.md`), 45,762 searchable skills, live tool call log, and read-only multi-worker **Agent Teams** (Architect + Reviewer + Lead synthesis) |
| **ANTICODEX GROK BOT** | Obsidian native-style desktop messenger: per-bot memory shared with `anticodex grok`, model selector, write-only local key entry, code-block copy buttons, keyboard shortcuts (`Cmd/Ctrl+N`, `Cmd/Ctrl+,`) |
| **Connectors (MCP)** | 27-server MCP catalog + **1-click Composio Connect (1,500+ apps)** with built-in key forwarding, real stdio transport, OAuth 2.1 PKCE, and per-connection read/write permission controls |
| **Daytona & Local Sandbox** | Execute JS, Python, and shell locally or inside isolated **Daytona** sandboxes over SSH, with explicit host attribution on every output |
| **Computer Use** | Screen capture, vision grounding, mouse/keyboard actions, and confirmation-gated app launch inside ANTICODEX Harness |
| **Sites, Images & Video** | Validated static-site generator with sandboxed preview + HTML export, Flux image generation, and MiniMax Hailuo text-to-video |
| **REA & Public APIs** | Reverse Engineer Anything (207 verified MCP analysis tools) plus 2,335 searchable free public APIs with SSRF network guards |

---

## Quick Start (From Source)

```bash
git clone https://github.com/ThaddeusHackz/ANTICODEX.git
cd ANTICODEX
npm ci --prefix web && npm run build
npm start                      # http://localhost:8787
npm test                       # runs the full grouped test runner (scripts/run-tests.mjs)
```

Package standalone apps locally:

```bash
npm run package:win            # Windows portable zip (ANTICODEX-HARNESS)
npm run package:mac            # macOS .app bundle (arm64 + x64)
npm run package:linux          # Linux portable zip (x64 + arm64)
npm run package:ide            # ANTICODEX V3Code IDE (all 5 targets)
npm run package:grokbot        # ANTICODEX GROK BOT (all 5 targets)
```

### SDK Example

```js
import { createClient } from '@anticodex/sdk';

const acx = createClient({ baseUrl: 'http://127.0.0.1:8787' });
const health = await acx.health();
const { text } = await acx.chat({
  messages: [{ role: 'user', content: 'Summarize the workspace layout.' }]
});
console.log(health.version, text);
```

---

## Architecture

One local-first bridge powers every surface so every fix and security policy applies everywhere at once:

```text
┌──────────────┐  ┌───────────────────┐  ┌─────────────────┐  ┌──────────────┐  ┌───────────┐
│  Web / PWA   │  │ ANTICODEX Harness │  │   V3Code IDE    │  │   GROK BOT   │  │ CLI / SDK │
│ React + Vite │  │  Electron Desktop │  │ Monaco Electron │  │   Electron   │  │ Node 20+  │
└──────┬───────┘  └─────────┬─────────┘  └────────┬────────┘  └──────┬───────┘  └─────┬─────┘
       └────────────────────┴─────────────────────┼──────────────────┴────────────────┘
                                                  │
                                           api/bridge.js
                                                  │
                lib/ (providers · catalog · mcp · agent · workspace · daytona · authx)
                                                  │
                          JSON store (data/)  <->  optional Supabase (Postgres + RLS)
```

---

## Security & Control

- **BYOK Keys:** Resolved in strict order: OS keychain (desktop) -> account keys -> environment variables -> admin config. Secrets are write-only and never echoed back.
- **Explicit Approvals:** Code writes, deletes, shell execution, and computer-use actions require per-action confirmation. Plan mode is read-only by design.
- **Account Isolation:** Workspaces, chats, MCP connections, and keys are strictly scoped per account.
- **Local MCP Boundary:** Local stdio process spawning is registry-only, loopback-gated, and policy-controlled; arbitrary shell commands are rejected.
- **Owner Access:** `OWNER_EMAIL` / `OWNER_PASSWORD` / `OWNER_NAME` materialize an operator admin account on demand. **There is no default owner credential**; slots ship empty by default, and `/admin` keeps its own empty `ADMIN_USERNAME` / `ADMIN_PASSWORD` slots (`tests/test-owner-bootstrap.mjs` enforces this).

---

## Roadmap & Next-Gen Engineering Focus

Tracked openly for contributors and autonomous engineering runs:

1. **Chat Workspace Deep Parity:** Composer ghost-text predictions (`Tab` accept), live streaming dictation waveform, true message branching (`< 1 / N >` edit & fork), KaTeX math rendering, and side-by-side interactive Canvas with standalone app export.
2. **Next-Gen MCP & Agent Harness:** MCP Elicitation (inline forms/links mid-tool-call), asynchronous MCP Background Tasks + Activity View, Skills over MCP, `/plugin install <git>`, scheduled `/loop` tasks, and isolated git-worktree parallel subagents.
3. **V3Code IDE & Desktop Harness:** Split Monaco editor groups, ripgrep search/replace, hunk-by-hunk inline `Cmd+K` diffs, integrated PTY terminal, embedded Chromium WebView browser across Harness/IDE/GROK BOT, compact non-intrusive Dynamic Island status bar, and Daytona sandbox configuration across every surface.

---

## Brand & Motion

The v4 identity (the interlocking `a·c` monogram) ships as vectors, raster icons, and motion assets in-repo across Web, PWA, Harness Desktop, V3Code IDE, GROK BOT, and the CLI banner.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="animations/anticodex-reveal-dark.gif" />
  <img src="animations/anticodex-reveal-light.gif" alt="The ANTICODEX mark revealing itself, letters staggering in while the gradient settles" width="560" />
</picture>

| Asset | Purpose |
|---|---|
| `web/public/brand/` (17 SVGs) | Mark, lockups (static & animated), wordmark, stacked, mono (dark & light) |
| `web/public/favicon.svg`, `icon-192/512`, `apple-touch-icon` | Browser tab, PWA, and iOS home screen |
| `desktop/icons/icon.png/.ico/.icns` | Harness, V3Code IDE, and GROK BOT native app icons |
| `animations/` | 60 fps MP4 & GIF reveal and loop exports |

---

## Release History & Docs

Full history: **[CHANGELOG.md](CHANGELOG.md)**

| Version | Highlights |
|---|---|
| **3.2.1** | ANTICODEX Harness & V3Code IDE naming, macOS/Windows/Linux boot-smoke gates, Composio MCP 1-click key forwarding, PowerShell/Bash CLI & SDK installers, `anticodex serve`, sharded skill atlas, 57/57 green release with 23 assets + `SHA256SUMS.txt` |
| **3.2.0** | Standalone GROK BOT messenger, v4 brand mark, account-free IDE, atomic release pipeline |
| **3.1.x** | Standalone IDE app, `anticodex grok` CLI, zero sign-in wall on local apps, desktop email accounts |
| **3.0.0** | Agent Teams, Sites, Monaco editor, MCP owner isolation |

Docs: [Changelog](CHANGELOG.md) · [Engineering Notes](docs/ENGINEERING-NOTES.md) · [Agent](docs/AGENT.md) · [Daytona](docs/DAYTONA.md) · [Desktop Sign-in](docs/DESKTOP-SIGNIN.md) · [MCP Catalogue](docs/MCP-CATALOGUE.md) · [Public APIs](docs/PUBLIC-APIS.md) · [Qoder Ladder](docs/QODER-LADDER.md) · [Docs Index](docs/README.md) · [AGENTS.md](AGENTS.md)

## License

Apache-2.0 (see [`LICENSE`](LICENSE) and [`NOTICE`](NOTICE)). Architecture study credits `openai/codex` (Apache-2.0); GROK BOT design language credits `milind-soni/openmausbot` (Apache-2.0). All ANTICODEX branding, UI, code, and the Grokkit mascot are original.

<!-- Made by ThaddeusTechz in collaboration with TTECHNOLOGIES. -->

# Rust desktop rebuild — research, sources and licence ledger

Status: research pass for the four-app rebuild. Nothing here is a build claim — no Rust
toolchain exists in the working sandbox (see `PLAN.md` §9).

Every entry below was read during this session. "Take" means the *idea or interaction model*
we reimplement in our own Rust code. It never means copying files.

---

## 1. DeepSeek Harness — what it actually is (correcting the brief's assumption)

**It is open source. MIT.** `deepseek-ai/deepseek-harness`, first released 13 Aug 2026, and it
has been shipping desktop installers since v0.2 (29 Sep 2026).

| Fact | Value |
|---|---|
| Command | `dsh` |
| Architecture | "Everything is a plugin", built on **Cordis**; model adapter, tool registry and agent loop are all plugins |
| Licence | MIT |
| Current line | `0.3.0-rc.*` (rc.5, 23 Dec 2026) and `0.4.0-alpha.1`; 52 releases, all pre-release |
| Desktop | Electron shell in `apps/desktop` around the complete dsh Web app; macOS arm64 + Windows x64 official, Intel Mac stale, **no official Linux installer** (AppImage exists as an internal nightly target) |
| State dir | `$DSH_HOME` (default `~/.dsh`): sessions, settings, credentials, workspaces shared with the CLI |
| Providers | DeepSeek account or API key, plus built-in anthropic / openai / moonshotai / zai and custom endpoints speaking OpenAI Chat Completions, OpenAI Responses or Anthropic Messages. OAuth providers such as Codex **not supported** |
| Modes | Standard, Code (Code Mode SDK), Creator (build plugins by chatting), Minimal (two-tool), Chat |
| Plugin manager | Install by package name / git URL / tarball / local path; disable, uninstall, inspect origin |
| Official plugins | Shell, agent loop, subagent, web search, agent teams (beta), automatic approval review (beta), automation tasks (scheduled, once-a-minute floor), voice input (local SenseVoice), rate-limited terminal |
| Other | Trajectory view, permission presets, file/diff sidebar, office previews (Word/Excel/PDF/HTML/MD), background execution after window close, computer use (macOS 14+ / Windows 11 x64, on by default), `dsh` command install from the app menu |
| Safety posture | No security audit; runs model-generated commands and third-party plugins |

### Harness feature comparison (target vs the current field)

| Capability | DeepSeek Harness | **ANTICODEX Harness (target)** | Claude Code | OpenAI Codex | Cursor |
|---|---|---|---|---|---|
| Surfaces | Desktop (mac/win), web UI, CLI | Desktop (win/mac/linux), CLI, own protocol for IDE + BOT | Terminal, IDE, GitHub | CLI, IDE ext, desktop, web | Desktop IDE |
| Extension model | Everything is a plugin (Cordis) | Everything is a plugin, but plugins are ours: WASM (wasmtime) + JS sidecar, manifest + capability grants | Plugins, commands, agents | MCP, plugins, skills | Extensions (VS Code fork) |
| Agent loop | Plugin | Plugin, with rewind journal + cost meter built in | Built in | Built in | Built in |
| Scheduled tasks | Plugin | First-class, cron + run history + missed-run catch-up | — | — | — |
| Computer use | Built in, on by default | Built in, **off by default**, approval-gated, password-window blackout | — | Limited | — |
| Local voice | SenseVoice plugin | whisper.cpp (`whisper-rs`), loopback only, plus optional TTS | — | — | — |
| MCP | Yes | Client **and** server | Yes | Yes | Yes |
| Model lock-in | None (list above) | None: OpenRouter one-click, OpenAI, Anthropic, Google, DeepSeek, xAI, Ollama, any OpenAI-compatible URL, plus Anthropic-Messages and Gemini protocols | Anthropic only | OpenAI only | Multi |
| Layout | Sessions rail, workspace, right-hand file/diff pane, plugin page | Same skeleton, ANTICODEX grey-and-ink skin, mascot, spring motion | Terminal | Sidebar | Editor-first |
| Offline | Local models via custom endpoint | Local models + full offline mode (no network calls at all) | — | — | Partial |
| Licence | MIT | Ours | Proprietary | Proprietary | Proprietary |

"Take" list for Harness: plugin-everything architecture, plugin manager UX, Creator mode idea,
trajectory view, permission presets, scheduled tasks as a first-class surface, background
survival after window close.

---

## 2. Skydive family (App 4's live screen + voice half)

| Project | Licence | Stack | Idea we take |
|---|---|---|---|
| **OpenAI Skydive** (14 Dec 2026, Mac; 18 Dec Windows) | Closed | Swift/Metal/WebRTC, GPT-6.1 Terra only | Continuous desktop video instead of screenshot-per-step; voice as audio tokens; its own cursor; on-screen pointer/circle/note overlay; user mouse preempts; Esc×2 stop; action-speed tiers; 10 s review before irreversible; two-tier realtime safety monitor; task queue + notes window |
| **Valen-Team/open-skydive** v0.6.5 | **Apache-2.0** | Electron/JS | Dual-brain check (a small verifier independently checks intent, click target, risk, outcome); click approval; local ASR + OCR; virtual pointer shown before it acts; practice canvas with no key |
| **walidboulanouar/freefall** | **MIT** | Python brain + Swift Mac app | Planner / fast-decision-model split; safety gate enforced in code, not by the model; password-manager blackout; private mode (one app); SHA256+SBOM releases |
| **ThinkFlowLab/openSkydive** | Apache-2.0 | Python | Accessibility tree + screenshots; Dry-run / Guide / Background / Drive; MCP server; ~0.2 ms local grammar for "scroll down", "next tab" |
| **RealtimeAgents/awesome-skydive-agents** | CC0-1.0 | curated list | Directory of 36 agents; three cross-cutting patterns: act before the sentence ends, gate what leaves the machine, verified low-risk steps auto-run |
| **colonpanic8/freefall** | — | **Rust** + WebRTC | Proof that the click-through overlay is buildable in Rust: `tiny-skia` + `cosmic-text` ink, wlr-layer-shell on Wayland, X11 SHAPE, Win32 layered window |
| **virajverse/freefall** | MIT | **Rust** Windows client | Direct2D/DirectWrite native shell, DPAPI key encryption — precedent for native-keychain parity on Windows |

We do **not** target Skydive's undocumented WebRTC service (that is an account-entitlement
trap). We build our own loop, model-agnostic.

---

## 3. IDE inputs

| Project | Licence | What it is | Take |
|---|---|---|---|
| **Code - OSS** (`microsoft/vscode`) | MIT | The editor core behind VS Code | Workbench model, LSP/DAP client design, command palette, extension-host separation, settings/keybinding JSON |
| **Zed 1.0** (Apr 2026) | GPL/Apache/AGPL mix; GPUI is **Apache-2.0** | Rust editor on GPUI, 120 fps, ACP agent panel, DAP debugger since Jun 2025, ~1,000 sandboxed-WASM extensions | GPUI itself; ACP (Agent Client Protocol) as the agent boundary; "UI on its own thread, language work elsewhere" |
| **Lapce** 0.4.6 (Jan 2026) | Apache-2.0 | Rust editor, Floem UI, wgpu, Rope Science, WASI plugins, built-in LSP | Rope-based buffer + WASI plugin sandbox precedent |
| **Void** | Apache-2.0 | Open-source VS Code fork, React workbench | The fork baseline V3Code builds on |
| **V3Code** (`HeavenFYouMissed/V3Code`) | **Apache-2.0** after PR #2 relicensed KandD work from BSL 1.1 (VS Code portions remain MIT, Void portions Apache-2.0 — read `NOTICE.txt`/`LICENSING.md`) | VS Code 1.122 fork of Void: persistent memory, dual semantic index, ACP multi-agent, integrated browser, computer use, voice agent | **The ideas**, all of which we rebuild in Rust: 7-signal retrieval fused with Reciprocal Rank Fusion; two-stage embeddings (fast 256-d pass, quality 1024-d backfill, both live during upgrade); symbol/reference/impact graph; **Beast** — already a native Rust sidecar (trigram BM25, symbols, references, impact tracing, code-anchored memory); 8 memory layers inside the index; checkpoints/rewind; visual edit; per-workspace memory scoping |

**What may not be used:** the Visual Studio Marketplace (its terms permit only Visual Studio
family products — forks are excluded), Microsoft-licensed debug adapters (C++/C#, Live Share),
Remote-* server binaries, VS Code icons/`product.json`/branding, and any BSL-covered V3Code
history. Registry is **Open VSX**.

---

## 4. Bot inputs

| Project | Licence | Stack | Take |
|---|---|---|---|
| **OpenMausBot** (`milind-soni/OpenMausBot`, ~30k★) | **Apache-2.0** | TypeScript + Electron, harness server on 127.0.0.1, ACP drivers | The shape: a roster of named bots, each with personality, own model, own computer, own connected apps; local-first state in `~/.openmausbot`; stdio MCP control plane |
| **Codync** (`leepokai/codync` v2.57.x; also a MIT fork `ra-co88/Codync`) | **Apache-2.0** / MIT | **Rust `codync-host`** + ACP + SQLite transcripts + SwiftUI/GTK/TUI clients | Persistent named bots over ACP, group rooms with @mentions and 3-round turns, mutual bot-to-bot help over a team MCP server, approval cards (allow once / always / deny), per-bot memory, `since: rev` reconnect semantics |
| **Grok Bot** (xAI) / **Muse** (Meta) / **dots** (OpenAI) / **Cue** (Manus) | Proprietary | — | Only the *interaction model*: AI as a messaging app. No code, no assets, no naming. |

**Not found, checked, do not exist:** `rokbot`, `AppuBot`. There are unrelated `OpenBot`
(PolyForm **noncommercial** — unusable) and a MIT `ra-co88/Codync`. If you meant something else
by those two names, send a link.

---

## 5. Frameworks

| Thing | Fact | Consequence |
|---|---|---|
| **GPUI** | 0.3.0, published 2026-12-09 from the new `zed-industries/gpui` repo; **Apache-2.0**; macOS / Windows / Linux / FreeBSD / WASM; Metal, D3D11, wgpu; 120 fps target; declarative views + `cx.notify()`, flexbox-ish styling; **pre-1.0 with no MSRV promise**; needs `[patch.crates-io]` entries for `calloop`, `khronos-egl`, `windows-capture` | Viable UI layer for Apps 2/3/4. Pin `=0.3.0`, wrap in our own `acx-ui`, expect churn |
| GPUI gaps | No webview element, no DOM/CSS engine, no native text-editor widget, AccessKit accessibility is present but young, Linux wgpu bugs open (e.g. `primary_display()` returning `None` on Wayland, blank window on failed depth allocation) | Determines App 1's architecture and the IDE's editor scope |
| **wry / Tauri 2** | Rust, system webview (WebView2 / WKWebView / WebKitGTK) | The only honest way to render the existing site for App 1 |
| Keychain | `keyring` crate: Keychain / Credential Manager / Secret Service | Free-tier Linux without a Secret Service needs an honest fallback |
| Capture / input | `xcap`, `windows-capture`, PipeWire portal (Linux), `cpal` for audio, `whisper-rs` for STT, `ocrs` for OCR, `accessibility`/`uiautomation`/`atspi` for AX | Covers all three OSes, with Wayland caveats |
| Editor core | `ropey`, `tree-sitter`, `alacritty_terminal` + `portable-pty`, `lsp-types`, DAP over JSON | The whole IDE stack exists in Rust today |

---

## 6. OpenRouter one-click connect — verified against current docs

No client registration, no secret. PKCE only.

1. `verifier = base64url(32 random bytes)`; `challenge = base64url(SHA-256(verifier))`; our own
   `state = base64url(32 random bytes)` (OpenRouter does not give us one).
2. Listen on `http://127.0.0.1:<ephemeral>/callback`.
3. Open `https://openrouter.ai/auth?callback_url=…&code_challenge=…&code_challenge_method=S256`
   plus optional `state`, `key_label`, credit limit.
4. On callback: check `state`, read `code` (single use, 10-minute life).
5. `POST https://openrouter.ai/api/v1/auth/keys` with `{code, code_verifier, code_challenge_method:"S256"}`
   → `{ "key": "sk-or-…" }`.
6. Store in the OS keychain. `GET https://openrouter.ai/api/v1/key` → label, usage, limits.
7. Disconnect: delete the local copy and deep-link to `openrouter.ai/settings/keys` — a user key
   cannot revoke itself.
8. Errors: 400 bad `code_challenge_method`, 403 invalid/expired code or verifier, 405 wrong method.
9. Fallback for headless/CI/blocked-listener cases: paste-the-code field, same exchange.

---

## 7. Licence ledger (what ships in `NOTICE`)

| Source | Licence | What we do | Notice |
|---|---|---|---|
| GPUI / Zed crates | Apache-2.0 | depend on it | Apache notice + version pin recorded |
| DeepSeek Harness | MIT | read as a specification; no code copied | credit as design reference |
| V3Code / Void / Code-OSS | Apache-2.0 / Apache-2.0 / MIT | ideas only (index, memory, checkpoints); no code | credit; Open VSX not Marketplace |
| open-skydive (Valen) | Apache-2.0 | interaction model: dual check, approval, virtual pointer | credit |
| freefall (walidboulanouar) | MIT | planner/decision split, code-enforced gate | credit |
| ThinkFlowLab/openSkydive | Apache-2.0 | AX+screenshot hybrid, mode names | credit |
| OpenMausBot | Apache-2.0 | bot roster model | credit |
| Codync | Apache-2.0 (or MIT fork) | ACP bot protocol, rooms, approval cards | credit |
| awesome-skydive-agents | CC0-1.0 | research index | none required |
| Microsoft Marketplace, MS debug adapters, VS Code branding, Grok/Muse/dots/Cue assets | proprietary | **not used at all** | — |

Rule for the build: any file we port rather than reimplement gets its upstream copyright header
and an entry in `NOTICE` in the same commit. If a licence is unclear, we do not touch it.

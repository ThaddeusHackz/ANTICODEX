# Rust desktop rebuild — architecture, milestones, risks

Four apps, three OSes, one brand. Order of delivery: **Harness → BOT → App 1 → IDE**.
Research and licence ledger: [`RESEARCH.md`](./RESEARCH.md). Archive state: [`../desktop-archive.md`](../desktop-archive.md).

---

## Status

| Step | State |
|---|---|
| 0. Inventory + archive the Electron apps | **done** - tag `archive/electron-desktop-3.2.1`, manifest executed, see [`../desktop-archive.md`](../desktop-archive.md) |
| Foundation crates (`acx-motion`, `acx-secrets`, `acx-oauth`, `acx-providers`) | **done** - 50 tests, green on Ubuntu, macOS and Windows (run `53161769784`) |
| `acx` CLI (providers / spring / OpenRouter connect / key-info / disconnect) | **done** - 3 tests, and CI executes the binary rather than only linking it |
| Rust CI (`clippy -D warnings`, tests on three OSes, `cargo deny`, `cargo fmt --check`) | **green** - run `53161769784`; formatting is now blocking rather than advisory |
| GPUI window with the mascot | **done** - `apps/harness`, the shell plus Nib; green on run `53202250814`, where the `window` job builds it on three OSes and opens, draws and closes it under Xvfb |

One deliberate change to the milestone order below: the first slice shipped a **CLI** over the
shared crates rather than an empty window, so that "connect OpenRouter" would be provably wired
before a renderer existed. A window that cannot yet act would be the placeholder this project
refuses to ship. Row-by-row truth lives in [`../../rust/FEATURES.md`](../../rust/FEATURES.md).

The first compile cost four CI rounds. Written without a Rust toolchain and validated only by a
tree-sitter parse, the tree still had four type errors (a `Zeroizing` deref that Rust will not
chain with an unsize coercion, a `&self` method that wrote, a missing `Debug` bound, a wildcard
rule in `cargo deny`), four clippy lints under `-D warnings`, two wrong test expectations of our
own `redact` contract, and a frame-guard test that disagreed with the frame guard's own doc
comment. "It parses" is not "it builds", and neither is "it works".

---

## 0. Decisions on the table

| Question | Decision | Why |
|---|---|---|
| UI framework | **GPUI 0.3.0** (`=0.3.0`, Apache-2.0) for Harness, BOT, IDE | 120 fps GPU-native, flexbox-ish styling in Rust, declarative views, AccessKit. Pre-1.0, so we pin exactly and wrap it |
| App 1's UI | **`wry`/Tauri 2 webview** + optional GPUI chrome windows | GPUI has no webview element and no DOM/CSS engine. "Same features, layout, branding" means the real site, so a web engine is mandatory. See §1 |
| IDE editor core | Our own rope + tree-sitter + GPUI text view; **Monaco is not used** | Monaco needs a web view and would drag in Chromium's JS runtime for the core surface. The Rust stack exists (`ropey`, `tree-sitter`, `portable-pty`, DAP/LSP over JSON) |
| Extensions | Own manifest + **WASM (wasmtime)** guest API, plus a **JS sidecar** (`rquickjs` or bundled Node) for compatibility shims; registry **Open VSX** | Marketplace is off-limits to forks by ToS; VS Code's extension API is JS by definition |
| Providers | Thin `reqwest` HTTP adapters, no vendor SDKs | Matches the "connect any AI" requirement and keeps transport auditable |
| OpenRouter | PKCE + loopback listener + `keyring`, paste-code fallback | Verified against current docs (`RESEARCH.md` §6) |
| Motion | Own spring/timeline engine (`acx-motion`), global reduced-motion, frame-budget guard | GPUI has `with_animation` easing but no spring model; we need interruptible, physics-based transitions everywhere |
| Config/state | SQLite (`rusqlite`) + content-addressed blob store per app; secrets in OS keychain | Rewind, transcripts, memory, cost ledger all need durability |

---

## 1. GPUI verdict — honest

**It meets the requirement for three of the four apps.** Zed has shipped a full editor and,
since April 2026, a 1.0 on it; a third-party ecosystem (`gpui-component`, `gpui-base`) exists; it
targets 120 fps on Metal, D3D11 and wgpu.

**It cannot do App 1.** GPUI draws its own element tree on the GPU. There is no webview element, no
CSS engine, no way to render the existing React/Vite SPA — and App 1's requirement is literally
"the website as a native PC app: same features, layout, branding and account". Reimplementing the
site in GPUI would be a different product and would drift from `web/` on the next commit.

So App 1 is **Rust, but not GPUI**: `wry` (WebView2 / WKWebView / WebKitGTK) driven by a Rust core,
i.e. Tauri 2-class architecture with our own window chrome, tray, deep links, updater, keychain and
bridge. Two options for polish:

- **Recommended:** Tauri 2 shell; native surfaces that must feel bespoke (⌘K command deck, settings,
  update flow, splash) are separate small **GPUI windows**. Single-writer event loops, no shared
  GL context.
- **Fallback)** if the two-loop arrangement proves fragile on Linux: pure `wry` + custom Rust window
  manager glue, chrome drawn in HTML with the same design tokens. Less pretty, zero risk.

The same verdict applies to one IDE sub-surface: an embedded **preview browser** for the IDE/Harness
(web page previews) is a `wry` child view, not GPUI.

---

## 2. Workspace layout

```
rust/
├── Cargo.toml                  # workspace, resolver = "2", pinned versions
├── rust-toolchain.toml         # channel pinned; GPUI promises no MSRV, so we pin the compiler too
├── apps/
│   ├── anticodex/              # App 1 — wry/Tauri shell around the website
│   ├── harness/                # App 2 — standalone agent workbench
│   ├── ide/                    # App 3 — standalone IDE
│   └── bot/                    # App 4 — standalone bots + live screen/voice agent
├── crates/
│   ├── acx-ui/                 # GPUI kit: tokens, panes, diff view, palette, toasts, skeletons
│   ├── acx-motion/             # spring solver, timeline, interruptible tweens, reduced-motion bus, frame guard
│   ├── acx-mascot/             # the chibi: rig, states, perch physics, gaze IK, per-bot variants
│   ├── acx-providers/          # OpenAI-compatible + Anthropic Messages + Gemini adapters, SSE streaming, usage accounting
│   ├── acx-oauth/              # OpenRouter PKCE, loopback listener, state check, exchange, deep links
│   ├── acx-secrets/            # keyring + encrypted-file fallback + "we could not encrypt this" honesty API
│   ├── acx-agent/              # agent loop, tool registry, approval gate, cost meter, rewind journal
│   ├── acx-fs/                 # workspace sandbox, atomic writes, watcher, git diff/status
│   ├── acx-shell/              # PTY sessions, screen-model terminal, ANSI
│   ├── acx-mcp/                # MCP client and server
│   ├── acx-computer/           # screen capture, change gate, input injection, AX tree, overlay ink
│   ├── acx-stt/                # mic + whisper-rs + optional TTS
│   ├── acx-index/              # tree-sitter chunks, BM25/trigram, symbol graph, embeddings, RRF fusion
│   ├── acx-lsp/                # LSP client
│   ├── acx-dap/                # DAP client
│   └── acx-ipc/                # typed local protocol (bots ↔ host, app ↔ daemon)
└── xtask/                      # icons, packaging, release manifest signing, screenshot harness
```

Rules: apps depend on crates, never on each other; no crate calls an ANTICODEX service except
`apps/anticodex`; every crate has unit tests or an explicit `// untested: <reason>` line.

---

## 3. Per-app architecture

### App 2 — ANTICODEX Harness (first)
GPUI single binary + `dsh`-class skeleton: left rail (sessions, projects, scheduled), centre
conversation with streaming tool cards, right pane (files / diff / preview / trajectory), bottom
status strip (model, effort, cost, approvals). Everything is a plugin behind a trait: `Model`,
`Tool`, `Panel`, `Command`, `Scheduler`. Plugin runtime: wasmtime guests + JS sidecar; manifest
declares capabilities (`fs:workspace`, `net:<host>`, `shell`) shown at install time.
Local files, terminal, diff review with per-hunk approval, MCP client+server, scheduled tasks with
run history, computer use (off by default, approval-gated, password-window blackout), permission
presets (Ask / Balanced / Trusted / Read-only), rewind journal, live cost meter.
Providers: OpenRouter (one-click), OpenAI, Anthropic, Google, DeepSeek, xAI, Ollama,
any OpenAI-compatible URL, plus Anthropic-Messages and Gemini protocols for third parties.

### App 4 — ANTICODEX BOT
Same GPUI core, different product: a **roster** of named bots, each with personality, model, tools,
memory, project scope and a look of its own. Rooms with @mentions and bounded multi-round turns;
bots can ask each other for help over a team MCP server; approval cards (allow once / always / deny);
routines on cron or webhook; transcripts in SQLite.
Three subsystems for the Skydive half: **Descent** (change-gated screen stream → streaming
line-DSL planner → separate fast decision model → code-enforced safety gate → four modes
Dry-run/Guide/Background/Drive; Esc×2 kills everything; mouse or keyboard pauses), **Ink**
(click-through vector overlay: circles, arrows, callouts, step plates), **Perch** (the floating
desktop pet — each bot's mascot, always optional, never steals focus). Local voice: whisper-rs on
loopback; interruptible — speech cancels the in-flight plan.

### App 1 — ANTICODEX
`wry` shell: the real site, plus native account (system browser OAuth or the site's own flow),
tray, global shortcut, deep links (`anticodex://`), native notifications, offline splash, updater,
keychain-backed session storage, download/open-in-app handling, and the existing `/api/bridge`
contract served by a Rust-hosted loopback server instead of Electron's Node.

### App 3 — ANTICODEX IDE (last)
GPUI workbench: explorer, tabs, split panes, fuzzy finder, project search, git panel with blame and
per-hunk staging, terminal, LSP (completion, diagnostics, rename, references, code actions), DAP
debugger (breakpoints, stack, variables, evaluate), command palette, settings/keymaps as JSON,
extension host, AI agent panel speaking ACP.
Intelligence is V3Code-shaped but Rust-native: `acx-index` fuses 7 signals (tree-sitter structure,
exact, IDF-lexical, trigram, fast 256-d vector, symbol/reference graph, recent edits) with
Reciprocal Rank Fusion; two-stage embeddings with live backfill; signature/impact tracing;
code-anchored memory scoped per workspace; checkpoints that restore files, terminal and chat.

---

## 4. Shared systems

- **Motion (`acx-motion`):** damped-spring solver (mass/stiffness/damping, semi-implicit Euler at
  frame dt), interruptible transition handles (retarget without snapping), staggered reveal
  timelines, streaming-text reveal driven by token arrival, particle bursts on success. Every
  animation is sampled by the render loop, never by `sleep`; input is polled before animation each
  frame, and a frame over 16.6 ms drops the next animation step rather than the next keystroke.
- **Mascot (`acx-mascot`):** "Nib" — original chibi, prism-headed, no borrowed silhouette. Eight
  states: idle, thinking, typing, running a tool, waiting for approval, success, error, sleeping —
  each driven by *real* app events (agent state machine, not decoration). Vector body + procedural
  rig, 12 fps pose atlas for expression, 60–120 fps transforms for perch sway, gaze IK toward the
  active caret or cursor, overshoot on state change. Off by default; `⌥Space` summons. BOT gets
  per-bot variants (accessory, palette, idle loop) from the same rig.
- **Secrets (`acx-secrets`):** keyring first; if the platform has none (headless Linux), an
  encrypted-at-rest file with a passphrase, and the UI must say which one is in use. Never silently
  pretend.
- **Approvals (`acx-agent`):** every mutating tool call is classified (reversible / costly /
  irreversible). Irreversible actions cannot be auto-approved even in Trusted mode. Approval UI is
  a diff or a command preview, not a yes/no box.
- **Rewind:** append-only journal of writes and command effects; content-addressed blobs; restore
  files, agent state and (IDE) terminal scrollback.
- **Cost meter:** token usage from provider responses × a shipped, dated price table; unknown model
  shows tokens and "price unknown" rather than a fabricated number.
- **Updates:** `self_update` + GitHub Releases with an ed25519-signed manifest. Builds are
  unsigned unless certificates exist; that will be stated in the README, not hidden.

---

## 5. Milestones

Each milestone ends with: **CI green** (`cargo fmt --check`, `clippy -D warnings`, `cargo test
--workspace`, `cargo deny`), a **screenshot job** producing PNGs per OS as workflow artifacts, and
a `FEATURES.md` row stating what is done, partial, or absent.

| # | Milestone | Contents | Done when |
|---|---|---|---|
| **M0** | Foundation | workspace, CI matrix, `acx-motion`/`acx-secrets`/`acx-oauth`/`acx-providers` + the `acx` CLI | **met**: green on three OSes, binary executed, licences enforced. Two parts of the original row move into M1 because they need a renderer and a human: the GPUI window with Nib idle, and a connect proven on a real account |
| **M1** | Harness alpha | sessions/projects, agent loop, tools (read/write/edit/patch/grep/glob/shell/todo/web), approval gate, diff pane, cost meter, rewind, MCP client, model picker | a real task from an empty repo to a correct diff, with approval, under 3 providers |
| **M2** | Harness beta | plugin runtime + manager, scheduled tasks + history, terminal, previews, themes, computer use, MCP server, auto-update, onboarding | fresh install → connected → first scheduled task fires; plugin install/disable/uninstall |
| **M3** | BOT | roster, rooms, per-bot memory/models/tools, approval cards, routines, voice, connectors, then **Descent + Ink + Perch** | a bot completes a task with approval; live voice+screen task interrupted mid-flight; overlay draws correctly under Wayland/X11/Win32 |
| **M4** | App 1 | wry shell, account, tray, shortcuts, deep links, loopback bridge in Rust, updater | site feature parity check against `web/` route list, signed-in flow included |
| **M5** | IDE core | rope editor, tree-sitter, tabs/panes, search, git, terminal, LSP, palette | open a real repo, edit, jump-to-definition, stage a hunk, run tests in terminal |
| **M6** | IDE full | DAP debugger, extension host + Open VSX, `acx-index` + memory + checkpoints, agent panel | debug a Rust binary with breakpoints; install an extension from Open VSX |
| **M7** | Polish | mascot everywhere, reduced motion, a11y pass, perf budgets, docs, `FEATURES.md` truthfulness audit | 120 fps measured on target hardware, 60 fps floor on integrated GPUs |

Sizing reality: M0–M2 ≈ 4–6 weeks of focused work; M3 ≈ 4 weeks (Descent/Ink is the hard part);
M4 ≈ 1–2 weeks; M5–M6 ≈ 8–12 weeks (the IDE is the largest item by far); M7 ≈ 2 weeks. These are
estimates, not commitments, and they assume CI can compile.

---

## 6. Risks

| # | Risk | Impact | Mitigation |
|---|---|---|---|
| 1 | **GPUI is pre-1.0 and breaks API** between releases | rebuild churn | pin `=0.3.0` exactly; all GPUI contact confined to `acx-ui`/`acx-mascot`; upgrades are deliberate PRs read against release notes |
| 2 | **Linux quality** — wgpu/Wayland bugs (missing `primary_display()`, blank window on failed depth alloc), compositor differences | Linux looks second-class | X11 fallback path, Linux CI on every PR, root `[patch.crates-io]` entries for `calloop`/`khronos-egl`, Wayland-specific test list |
| 3 | **No Rust toolchain in this environment** — nothing compiles here | cannot verify locally; "it builds" would be a lie | all verification via GitHub Actions; I will not claim a successful build until a workflow run says so; you can also run `cargo check` locally |
| 4 | **Wayland input injection** is restricted (no global input by design) | Descent is degraded on Wayland | drive mode via XDG Desktop Portal where available, Guide/Background modes otherwise, documented per-compositor |
| 5 | **VS Code extension incompatibility** | expectations gap | §7 states exactly what cannot work; own API + Open VSX from day one |
| 6 | **Editor correctness/perf** (rope edits, huge files, syntax trees) | the IDE could feel worse than VS Code | `ropey` + differential property tests against a naive buffer, virtualized rendering, 1M-line stress test in CI |
| 7 | **Keychain absence** on minimal Linux | secrets at rest weaker than promised | explicit fallback + honest UI + test asserting the reported mode |
| 8 | **Licence drift** — MIT/Apache mixing in upstreams (V3Code's BSL history, Void vs Code-OSS parts) | legal exposure | licence ledger in `RESEARCH.md`, `cargo deny` in CI, `NOTICE` entry in the same commit as any port |
| 9 | **Scope** — 4 apps × 3 OSes is multi-person-year work | nothing ships | milestone gates, ruthless MVP slices, no feature enters a milestone without a test |
| 10 | **Unsigned builds** — no signing certs in this repo | scary installers | documented state; SBOM + checksums; signing is a business decision, not a code one |
| 11 | **Electron deletion breaks 3 test suites** | `npm test` red | suites preserved in the archive tag, replaced crate-by-crate; until replaced, the gap is stated in `desktop-archive.md` |
| 12 | **OAuth listener** blocked by firewall/CI/headless | connect fails | paste-the-code fallback (already required by the brief) |

---

## 7. What will not work — said once, plainly

These VS Code extensions cannot run in the IDE, ever, under any amount of work:

1. Anything installed only from the **Visual Studio Marketplace** — forks are not permitted to
   access it. Open VSX carries open extensions only.
2. Anything bundling **Microsoft-licensed binaries**: C/C++ (`ms-vscode.cpptools`), C#
   (`ms-dotnettools.*`), Live Share, Remote-SSH/WSL/Containers server components.
3. Anything using **proposed API** (`vscode.proposed.*`) or private internals — Copilot Chat,
   GitHub's own chat, and many agent extensions.
4. Anything with **native Node modules** or a shipped `node` binary that assumes Electron's ABI.
5. Anything depending on VS Code's **DOM/webview quirks** and undocumented theme variables.
6. Extensions whose licence forbids third-party hosts even where the code is technically portable.

Workable: LSP/DAP-based language support, formatters, linters, themes, snippets, keymap
extensions, and the large class of pure-JS extensions that only use the public API — provided our
host implements that API faithfully.

Also honestly unfinished by design at first: no Marketplace, no Microsoft debuggers, no
enterprise policy management, no remote development server, no collaboration/screensharing in v1.

---

## 8. Environment reality

`cargo` and `rustc` are absent in the working sandbox and `index.crates.io` / `static.crates.io`
are unreachable (`curl` → `000`). Consequences, stated up front:

- No local `cargo build`, `cargo test`, `clippy` or screenshot run. Ever. In this environment.
- Every "it builds" claim will cite a specific GitHub Actions run URL.
- Code written before the first CI run is unverified — I will label it as such, milestone by
  milestone, and keep M0 small so the first compile is a short feedback loop.
- `xtask screenshot` runs on CI runners (macOS/Windows/Linux) and uploads PNGs; that is how the
  "must come with screenshots" requirement is met without a desktop.

---

## 9. What I need from you

1. **"yes"** on the deletion manifest in `desktop-archive.md` (tag `archive/electron-desktop-3.2.1`
   is already in place, so it is reversible).
2. Confirmation on App 1's architecture: Tauri/wry shell (recommended) vs. pure `wry` + HTML chrome.
3. Whether CI may publish **unsigned** preview artifacts to GitHub Releases for each milestone.
4. Two names that came back empty in research — `rokbot`, `AppuBot` — a link, or drop them.

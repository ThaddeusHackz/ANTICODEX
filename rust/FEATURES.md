# Feature status — no placeholders, no grey buttons

Legend: **done** (written and unit-tested) · **written** (code exists, not yet
compiled anywhere) · **partial** · **absent** (not written, and not shown in any
UI). A feature that is absent is not rendered as a disabled control.

Last updated with the first Rust slice. Nothing in this table has been compiled:
the authoring environment has no Rust toolchain and no crates.io access. The
first green `rust` workflow run is what moves a row out of "written".

## Foundation crates

| Capability | State | Notes |
|---|---|---|
| Spring transitions, interruptible retarget, overshoot presets | done | `acx-motion`, 11 tests |
| Frame-budget guard (skip animation, never input) | done | 60/120 fps budgets |
| Reduced motion (duration 0, particles off) | done | platform flag → policy |
| OS keychain storage | written | `keychain` feature; `keyring` v3; off by default so CI can build |
| Sealed-file storage (Argon2id + XChaCha20-Poly1305) | done | 9 tests incl. tamper + plaintext-on-disk |
| Honest storage reporting (`StoreMode`) | done | UI must print `describe()` verbatim |
| OpenRouter PKCE connect | done | RFC 7636 vector test; real-socket loopback tests |
| Loopback callback with CSRF `state` | done | mismatched state, missing code, browser error, timeout all tested |
| Code exchange + typed error mapping (400/403/405) | written | transport injectable; `ureq` backend behind `http` |
| Key metadata (label, usage, limit) | written | `GET /api/v1/key` |
| Paste-the-code fallback | **absent** | required by the brief; open question below |
| 8 providers, 3 protocols | done | OpenRouter, OpenAI, Anthropic, Google, DeepSeek, xAI, Ollama, custom URL |
| SSE decoder surviving arbitrary chunk splits | done | 11 tests |
| Streaming text / reasoning / tool calls / usage | done | OpenAI, Anthropic and Gemini shapes |
| Live cost meter | **absent** | needs a *verified* price table; showing $0.00 for an unknown model would be a lie |

## Apps

| App | State | What exists | What does not |
|---|---|---|---|
| ANTICODEX Harness | **partial** | `acx` CLI: provider table, motion self-check, OpenRouter connect/key-info/disconnect | the GPUI window, sessions, agent loop, tools, approvals, diffs, terminal, plugins, MCP, scheduler, computer use |
| ANTICODEX BOT | **absent** | — | roster, rooms, memory, voice, Descent/Ink/Perch |
| ANTICODEX (PC) | **absent** | — | wry shell, account, tray, updater |
| ANTICODEX IDE | **absent** | — | editor core, LSP, DAP, index, extensions |

## Cross-cutting

| Capability | State |
|---|---|
| Chibi mascot with eight states | **absent** (design fixed in `docs/rust-desktop/PLAN.md`; no rig written) |
| Undo / rewind journal | **absent** |
| Approval gate | **absent** |
| Offline mode | **partial**: Ollama is in the provider table; nothing switches modes yet |
| Themes | **absent** |
| Auto-update | **absent** |
| Screenshots | **absent** until the first GPUI window renders |

## Open questions this file is waiting on

1. The paste-the-code fallback for `connect`: OpenRouter's documented exchange
   needs the PKCE verifier that produced the challenge, so a code pasted from a
   *different* machine cannot be exchanged. The honest version is "start the
   flow here, paste the callback URL from the machine that has the browser",
   which keeps the verifier local. Confirming that shape before building it.
2. The price table needs a source the project is willing to print money figures
   from. Until then the cost surface shows tokens only.

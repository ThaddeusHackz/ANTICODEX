# Feature status — no placeholders, no grey buttons

Legend: **done** (written, compiles, and its behaviour is asserted by a test that
runs in CI) · **compiles** (written and built on three OSes, but no test asserts
its behaviour) · **partial** (some of it exists) · **absent** (not written, and
not shown in any UI). A feature that is absent is not rendered as a disabled
control.

Everything below was compiled and tested by the `rust` workflow, run
**53161769784**: Ubuntu, macOS and Windows, clippy with `-D warnings`, 98 unit
tests with all features, the same tests with no optional features, a real
invocation of the `acx` binary, `cargo deny`, `cargo fmt --check`.

## Foundation crates

| Capability | State | Notes |
|---|---|---|
| Spring transitions, retarget mid-flight, overshoot presets | done | `acx-motion`, 11 tests; a retarget never jumps the value |
| Frame-budget guard (skip animation, never input) | done | one skipped step per late frame, never two |
| Reduced motion (duration 0, particles off) | done | platform flag → policy |
| Sealed-file storage (Argon2id + XChaCha20-Poly1305) | done | 10 tests incl. tamper detection and “the plaintext never reaches the disk” |
| Honest storage reporting (`StoreMode`) | done | the UI must print `describe()` verbatim |
| OS keychain storage | **compiles** | `keyring` v3 links on all three OSes; the round-trip cannot be tested on a CI runner, which has no login keychain |
| OpenRouter PKCE connect | done | RFC 7636 vector test; loopback exercised over a real socket |
| Loopback callback with CSRF `state` | done | mismatched state, missing code, browser-side error and timeout all tested |
| Code exchange + typed error mapping (400/403/405) | done | logic tested through an injectable transport |
| The real `ureq` transport | **compiles** | no test dials OpenRouter for real — that needs a key and a human |
| Key metadata (label, usage, limit) | done | `GET /api/v1/key`, tested through the fake transport |
| 8 providers, 3 protocols | done | OpenRouter, OpenAI, Anthropic, Google, DeepSeek, xAI, Ollama, custom OpenAI-compatible URL |
| SSE decoder surviving arbitrary chunk splits | done | 13 tests in `acx-providers` |
| Streaming text / reasoning / tool calls / usage | done | OpenAI, Anthropic and Gemini shapes |
| Paste-the-code fallback | **absent** | required by the brief; open question 1 below |
| Live cost meter | **absent** | needs a *verified* price table; showing $0.00 for an unknown model would be a lie (open question 2) |
| Theme tokens, three themes, WCAG-checked | done | `acx-ui`, 21 tests: body text ≥ 7:1, secondary ≥ 4.5:1, tertiary ≥ 3:1 on every surface; the Harness theme is asserted greyscale |
| Nib: eight moods, springs, blink, burst, shake | done | `acx-ui` rig, deterministic per seed; the pose is plain numbers, so it is tested without a GPU |
| Reduced motion across the rig and panels | done | snaps every value in one tick and drops particles mid-burst |
| Draggable split ratios (spring-tracked, clamped) | done | intent clamps instantly; the drawn value can never leave its range |
| Staggered reveals | done | 22 ms apart, capped at 220 ms, zero under reduced motion |
| Turn assembly from a provider stream | done | `acx-agent`, 22 tests: text, reasoning, tool arguments in fragments, usage, errors, late events |
| Approval gate (risk-ordered, unknown tools refused) | done | policy decisions and the human answer queue are pure logic, tested without a window |
| Undo / rewind journal | done | records writes and deletes; undo restores, rewind goes newest-first, stale marks are inert |

## Apps

| App | State | What exists | What does not |
|---|---|---|---|
| ANTICODEX Harness | **partial** | the first GPUI window (`apps/harness`): theme-driven shell, Nib drawn from the rig with eight live moods, reduced-motion toggle, the frame guard's own stats; plus the `acx` CLI (provider table, motion self-check, OpenRouter connect / key-info / disconnect) | sessions, agent loop, tools, approvals, diffs, terminal, plugins, MCP, scheduler, computer use; no persistence |
| ANTICODEX BOT | **absent** | — | roster, rooms, memory, voice, Descent/Ink/Perch |
| ANTICODEX (PC) | **absent** | — | `wry` shell, account, tray, updater |
| ANTICODEX IDE | **absent** | — | editor core, LSP, DAP, index, extensions |

## Cross-cutting

| Capability | State |
|---|---|
| Chibi mascot with eight states | **partial**: rig, moods and timing are done and tested (`acx-ui`); no art is drawn yet, because there is no window to draw it in |
| Undo / rewind journal | **done in the core, absent in the window**: `acx-agent::Journal` is tested; nothing calls it yet |
| Approval gate | **done in the core, absent in the window**: `acx-agent::Policy` and `Approvals` are tested; nothing asks yet |
| Offline mode | **partial**: Ollama is in the provider table and the workspace builds with `--no-default-features`; nothing switches modes yet |
| Themes | **absent** |
| Auto-update | **absent** |
| Screenshots | **partial**: the `window` job keeps a real PNG of the first window (`harness-window-linux`, ~75 KB) from an Xvfb run. It proves frames render; nobody has looked at it yet |

## What the green run does not prove

- Gates are open on three OSes, not that the apps work: there is no window yet.
- The keychain crate compiles and links; nobody has read a secret back out of a
  real Keychain, Credential Manager or Secret Service.
- No request has ever left a machine: the HTTP layer is tested against a fake
  transport and a loopback socket, never against OpenRouter.
- The provider table is a table. No conversation has been streamed.
- The window's screenshot is captured, not reviewed: CI can prove that pixels
  differ from a blank root window, not that the layout is right.
- Nib is a rig, not a drawing: the tests assert numbers a renderer will read,
  and no pixel of the mascot has been rendered.

## Open questions this file is waiting on

1. The paste-the-code fallback for `connect`: OpenRouter's documented exchange
   needs the PKCE verifier that produced the challenge, so a code pasted from a
   *different* machine cannot be exchanged. The honest version is “start the
   flow here, paste the callback URL from the machine that has the browser”,
   which keeps the verifier local. Confirming that shape before building it.
2. The price table needs a source the project is willing to print money figures
   from. Until then the cost surface shows tokens only.

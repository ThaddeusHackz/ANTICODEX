# Rust workspace

Four native apps, one brand, three operating systems. This directory is the
rebuild; the Electron shells it replaces are archived at the git tag
`archive/electron-desktop-3.2.1`.

**Read the honest status first: [`FEATURES.md`](./FEATURES.md).** It says what
runs, what does not, and what has only been compiled but never exercised.

## What is here

| Path | What it is | State |
|---|---|---|
| `crates/acx-motion` | spring physics, reduced-motion policy, frame budget guard | 11 tests, green on 3 OSes |
| `crates/acx-secrets` | OS keychain / Argon2id+XChaCha20-Poly1305 file / memory, with an honest `StoreMode` | 10 tests, green on 3 OSes; the keychain round-trip itself is untested (no login keychain on a CI runner) |
| `crates/acx-oauth` | OpenRouter PKCE: verifier, S256 challenge, state, loopback listener, code exchange, key info | 16 tests, green on 3 OSes (loopback exercised over a real socket); the `ureq` transport is compiled, not exercised |
| `crates/acx-providers` | the eight providers, three wire protocols, SSE decoder, per-protocol event mapping | 13 tests, green on 3 OSes |
| `crates/acx-ui` | theme tokens with WCAG-checked contrast, the Nib mascot rig, split ratios, staggered reveals | 21 tests, green on 3 OSes; renderer-independent by design |
| `crates/acx-agent` | turns and streamed-message assembly, the risk-ordered approval gate, the undo journal | 22 tests, green on 3 OSes; no I/O, no network, no window |
| `apps/harness-cli` | `acx` — providers, motion self-check, OpenRouter connect, key info, disconnect | 3 tests; the binary is executed by CI, not just linked |
| `apps/harness` | the first GPUI window: shell layout from the theme tokens, Nib drawn from the rig, eight mood chips, reduced-motion toggle, live frame stats | builds on all three OSes; on Linux CI it opens, draws 300 frames, screenshots itself and exits 0 |
| `apps/{bot,ide,anticodex}` | the remaining GPUI apps | **not written yet** |

98 tests total. The window is deliberately thin on purpose: it draws the shell
and the mascot and states what is missing, rather than faking a transcript with
disabled buttons. Sessions, tools and the agent loop are the next commits.

## Build and test

```bash
cd rust
cargo test --workspace            # unit tests for the four crates
cargo clippy --workspace --all-targets -- -D warnings
cargo run -p acx-harness-cli -- providers
cargo run -p acx-harness-cli -- spring
cargo run -p acx-harness-cli -- connect openrouter --limit 10 --label "ANTICODEX Harness"
```

Optional features (on by default for the CLI binary):

- `http` — the real `ureq` transport. Without it the crates are offline-testable
  and `connect` stops at "would exchange the code here".
- `keychain` — the `keyring` backend. Without it the store falls back to the
  sealed file or memory, and says so.

## Connecting OpenRouter

`acx connect openrouter` starts a listener on `127.0.0.1`, opens

```
https://openrouter.ai/auth?callback_url=…&code_challenge=…&code_challenge_method=S256&state=…
```

exchanges the code at `POST /api/v1/auth/keys`, and stores the key. Nothing is
pasted. The `state` parameter is ours (OpenRouter does not issue one), the code
lives ten minutes and is single-use, and `acx disconnect` deletes our copy while
pointing at `openrouter.ai/settings/keys` — a user key cannot revoke itself.

## CI

`.github/workflows/rust.yml` is the only place a build is claimed, and it is
green: run **53204376534** on Ubuntu, macOS and Windows — clippy with
`-D warnings`, `cargo test --workspace --all-features` (98 tests),
`cargo test --workspace --no-default-features` (the offline path with no
keychain and no HTTP), a real invocation of the `acx` binary, `cargo deny`
(licences, bans, sources), a now-blocking `cargo fmt --check`, and a `window`
job that builds the GPUI app on Ubuntu, macOS and Windows - plus a Linux run
that opens the window under Xvfb, draws 300 frames and keeps a screenshot.

Getting there took four rounds, which is worth knowing: the tree was written
without a Rust toolchain, a tree-sitter parse proved only that it was valid
syntax, and the first compile still found four type errors, four clippy lints,
a wrong test expectation and two deny-policy gaps. "Parses" and "builds" are
different claims.

## Layout conventions

- apps depend on crates; crates never depend on each other's apps.
- nothing in this tree may call an ANTICODEX service except `apps/anticodex`.
- every crate is `#![forbid(unsafe_code)]` unless a platform API forces it, and
  then the reason is a comment on the line above.
- a public item without a doc comment fails review.

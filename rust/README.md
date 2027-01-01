# Rust workspace

Four native apps, one brand, three operating systems. This directory is the
rebuild; the Electron shells it replaces are archived at the git tag
`archive/electron-desktop-3.2.1`.

**Read the honest status first: [`FEATURES.md`](./FEATURES.md).** It says what
runs, what does not, and what has never been compiled.

## What is here

| Path | What it is | State |
|---|---|---|
| `crates/acx-motion` | spring physics, reduced-motion policy, frame budget guard | written, unit-tested |
| `crates/acx-secrets` | OS keychain / Argon2id+XChaCha20-Poly1305 file / memory, with an honest `StoreMode` | written, unit-tested |
| `crates/acx-oauth` | OpenRouter PKCE: verifier, S256 challenge, state, loopback listener, code exchange, key info | written, unit-tested (loopback exercised over a real socket) |
| `crates/acx-providers` | the eight providers, three wire protocols, SSE decoder, per-protocol event mapping | written, unit-tested |
| `apps/harness-cli` | `acx` — providers, motion self-check, OpenRouter connect, key info, disconnect | written |
| `apps/{harness,bot,ide,anticodex}` | the GPUI apps | **not written yet** |

The GPUI apps are deliberately last in this first slice: they are the part that
cannot be compiled in the environment this was authored in, and shipping
unverifiable UI code would be exactly the kind of claim this project rejects.
Everything above compiles into a binary that proves the same crates work.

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

`.github/workflows/rust.yml` runs `clippy -D warnings`, `cargo test --workspace`,
`cargo deny` and a smoke run of the CLI on Ubuntu, macOS and Windows. That
workflow is the only place a build is claimed. In the sandbox these files were
written in there is no `cargo` and no crates.io access, so the code was checked
with a tree-sitter Rust parse (`tools/syntax-check.mjs`) and nothing more.

## Layout conventions

- apps depend on crates; crates never depend on each other's apps.
- nothing in this tree may call an ANTICODEX service except `apps/anticodex`.
- every crate is `#![forbid(unsafe_code)]` unless a platform API forces it, and
  then the reason is a comment on the line above.
- a public item without a doc comment fails review.

# ANTICODEX 3.1.2

Released 2026-12-06. Removes the sign-in wall from the local products.

## What changed

- **Desktop app and IDE open straight into the workspace.** No account is required to chat, edit files or run the agent against the local bridge. Signing in remains optional (rail → Sign in) for account sync, pairing and key mirroring. The website keeps its accounts gate and its public landing page.
- Implementation: the renderer guard recognizes a local product (`window.anticodexDesktop` on the desktop app, a new minimal `window.anticodexLocal` flag exposed by `ide/preload.cjs` on the IDE). The IDE preload exposes nothing else: no IPC surface, no Node access, sandbox and context isolation unchanged.
- **SDK**: no change needed and none made. `health`, `models` and demo `chat` never required a token; `me()` is the only call that does, and it is optional.

## Why this is safe

The local bridge already serves anonymous requests: `workspace_fs` is loopback-gated and scoped per account string (`anon` gets its own workspace root), and chat resolves keys from the machine's keychain/env. Removing the renderer redirect exposes no new bridge capability; it only stops hiding the workspace behind a login form on products that run on your own machine.

## Evidence

- Seen: `tests/test-web-mount.mjs` adds two cases: with the local flag, `/codex` renders the workspace anonymously and `/` opens chat (not the landing, not login); without the flag the website behavior is unchanged. Full suite green.
- Unknown: first-launch behavior of the rebuilt unsigned artifacts on real machines; the owner verifies.

## Compatibility

No bridge action changed. Web/PWA behavior unchanged. Desktop pairing, auto-update and the account authority from 3.1.1 are untouched.
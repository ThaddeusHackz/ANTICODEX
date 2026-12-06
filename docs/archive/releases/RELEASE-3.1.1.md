# ANTICODEX 3.1.1

Released 2026-12-06. Fixes desktop email accounts: create an account and sign in with email in the packaged app, no GitHub required.

## The defect

The packaged app's email forms submitted to the local bridge's device ledger. An account created on the website could not sign in on the device, and an account created on the device did not exist on the website. The sandboxed website window from 3.0.0 was an intermediate step, not native sign-in.

## The fix

- `desktop/account-bridge.mjs`: one dedicated account authority per attempt. Online (the website ledger) is the default; "Use only on this device" is an explicit choice. Only allowlisted auth fields cross the boundary (email, password, name, code, purpose, token): no provider keys, no client-supplied roles.
- A transport failure is reported as a transport failure and never falls back to the other ledger. A wrong password stays a wrong password.
- A successful online session is remembered for the next launch and adopted by the local bridge so `/me` and `/threads` work against the local copy.
- The whole lifecycle (register, verify code, resend, forgot, reset, logout) submits to the authority that issued the challenge; the choice persists across the flow.
- Renderer: `api.auth.*` routes through the desktop account bridge when present; Login/Signup show an Online account / Use only on this device switch. Plain browsers keep the same-origin behavior unchanged. The sandboxed website window remains as a secondary option.

## Evidence

- Seen: `tests/test-desktop-accounts.mjs` 7/7 (authority routing, field stripping, no silent fallback, wrong-password fidelity, verification lifecycle, logout, unknown-action refusal, and a real local-bridge device register/login/me round trip). Added to `npm test` and the CI matrix.
- Seen: `tests/test-transform-ui.mjs` mounts the real Signup form and asserts the online default and the explicit device choice both go through the account authority.
- Seen: full regression suite green; desktop suite 258 assertions unchanged.
- Unknown: the live website's verification policy and mail delivery from an installed binary on Windows/macOS/Linux. The owner verifies on real machines; builds remain unsigned.

## Compatibility

No bridge action renamed or removed. Web, PWA, CLI, SDK and IDE contracts unchanged; the IDE (no preload) keeps device-local accounts through its own bridge.
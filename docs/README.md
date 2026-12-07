# ANTICODEX docs

Crisp, human-grade guides. The rulebook for humans and agents is
[`AGENTS.md`](../AGENTS.md); the release history is [`CHANGELOG.md`](../CHANGELOG.md).

## Architecture & engineering
- [Engineering notes](ENGINEERING-NOTES.md) — how the pieces fit together.
- [Cloud baseline](CLOUD-BASELINE.md) — what the hosted deployment can and cannot do.
- [Speed & sandbox](SPEED-AND-SANDBOX.md) — effort presets and how the sandbox behaves.
- [UI](UI.md) · [UI navigation](ui-navigation.md) — the workspace surfaces and their routes.

## Setup & platforms
- [Hosting](HOSTING.md) — the Vercel deployment state and how to restore it.
- [Desktop sign-in](DESKTOP-SIGNIN.md) — pairing and account authority in the packaged app.
- [Daytona](DAYTONA.md) — remote SSH execution.
- [iOS](IOS.md) — the home-screen PWA and the native shell.
- [MCP catalogue](MCP-CATALOGUE.md) — connectors and the local server registry.
- [Public APIs](PUBLIC-APIS.md) — the public-API directory.

## Agents & skills
- [Agent](AGENT.md) — the code agent contract.
- [Qoder](QODER.md) · [Qoder setup](QODER-SETUP.md) · [Qoder ladder](QODER-LADDER.md) — the Qoder field kit and parity ladder.
- [REA engines](REA-ENGINES.md) · [REA setup plan](REA-SETUP-PLAN.md) — reverse-engineering analysis engines.
- [Qwen](QWEN.md) — Qwen provider notes.

## Archive
Historical release notes and internal audit trails are preserved, not deleted, in
[`archive/`](archive/):
- [`archive/releases/`](archive/releases/) — the full per-version release notes (seen / inferred / unknown).
- [`archive/FORENSIC-REPORT.md`](archive/FORENSIC-REPORT.md) — the original desktop-package sweep.
- [`archive/REA-EVIDENCE.md`](archive/REA-EVIDENCE.md) · [`archive/QODER-REA-EVIDENCE.md`](archive/QODER-REA-EVIDENCE.md) — command-by-command evidence trails.
- [`archive/UI-2.7.md`](archive/UI-2.7.md) · [`archive/V3-VERIFICATION.md`](archive/V3-VERIFICATION.md) — UI verification dumps.

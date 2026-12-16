![ANTICODEX](../web/public/brand/anticodex-lockup-dark.svg)

# ANTICODEX · A local-first AI workspace

Bring your own provider keys. Start in chat, take a coding task into the IDE, or connect an external tool through MCP without switching projects.

[Website](https://anticodex.vercel.app) · [Interface gallery](../README.md#interface-gallery-real-live-2x-captures) · [Downloads](../README.md#products--downloads) · [License](../LICENSE)

## Pick an entry point

| If you want to… | Start with |
|---|---|
| Compare model responses | Chat Workspace and a short, repeatable prompt |
| Review a code change | V3Code IDE or Harness Desktop |
| Integrate a workflow | [CLI and SDK](../README.md) · [SDK source](../sdk) |
| Explore media tools | Image and video generation in the [feature guide](../README.md#what-ships-today) |

## Build from source

```sh
git clone https://github.com/ThaddeusHackz/ANTICODEX.git
cd ANTICODEX
npm ci --prefix web
npm run build
npm start
```

Open [localhost:8787](http://localhost:8787). Run `npm test` in a second terminal. See the [full guide](../README.md) for desktop packaging and connector setup.

**Local-first doesn't mean offline.** Providers may receive prompts and files and charge for usage. Test a new connection with a sample document before sharing real project data. For a bug report, include the client, provider, model and smallest reproducible prompt, never a key.

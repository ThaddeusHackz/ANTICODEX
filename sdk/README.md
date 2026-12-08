<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/ThaddeusHackz/ANTICODEX/main/web/public/brand/anticodex-lockup-dark.svg" />
    <img alt="ANTICODEX" src="https://raw.githubusercontent.com/ThaddeusHackz/ANTICODEX/main/web/public/brand/anticodex-lockup-ink.svg" width="300" />
  </picture>
  <br />
  <sub><b>ANTICODEX SDK</b> — the typed, zero-dependency ESM client behind the CLI and the desktop shell</sub>
</p>

# ANTICODEX SDK development preview

From the repo root, start `HOST=127.0.0.1 node server.mjs` then in another terminal:

```sh
node --input-type=module -e "import {createClient} from './sdk/index.js'; console.log(await createClient().health())"
```
The client also has `models`, `me`, and text-only `chat`. `createClient({baseUrl, getToken: () => process.env.ANTICODEX_TOKEN})` supplies an existing session if needed. Do not bundle credentials into client-side apps. Requests accept `{signal}`. Chat has tools disabled. No implicit retries, redirects, or model calls on health. This is a private local package, not a published or version-stable release.

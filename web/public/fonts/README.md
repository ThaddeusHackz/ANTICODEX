# Self-hosted typefaces

ANTICODEX ships its own fonts. Nothing here is fetched from a third-party CDN at
runtime: the landing, the app, the PWA and the desktop build all read these files
from `/fonts/`, so typography survives offline and a page view never tells a font
CDN which article you read.

| File | Family | Axis / weight | Used for |
| --- | --- | --- | --- |
| `inter-latin-var.woff2` | Inter | variable weight 100–900 | UI, body text |
| `inter-latin-ext-var.woff2` | Inter | variable weight 100–900 | Latin Extended accents |
| `jetbrains-mono-latin-var.woff2` | JetBrains Mono | variable weight 100–800 | code, paths, keys, IDs, logs |
| `jetbrains-mono-latin-ext-var.woff2` | JetBrains Mono | variable weight 100–800 | Latin Extended accents |
| `instrument-serif-400.woff2` | Instrument Serif | 400 | display headlines |
| `instrument-serif-400-italic.woff2` | Instrument Serif | 400 italic | display, emphasis |

## Provenance

Subset from the `@fontsource` distributions (the npm mirror of the Google Fonts
builds), which package the upstream releases unchanged:

- Inter 5.3.2 — https://github.com/rsms/inter
- JetBrains Mono 5.3.1 — https://github.com/JetBrains/JetBrainsMono
- Instrument Serif 5.3.1 — https://github.com/Instrument/instrument-serif

## Licensing

All three families are SIL Open Font License 1.1. The full licence text ships
beside the fonts (`OFL-Inter.txt`, `OFL-JetBrainsMono.txt`,
`OFL-InstrumentSerif.txt`) because the OFL requires the licence to travel with the
font software. Redistributing the app means redistributing these files.

`web/src/fonts.css` declares the faces; `web/src/styles.css` owns the
`--font` / `--mono` / `--display` tokens, so changing a family is a one-line
change, not a search-and-replace.

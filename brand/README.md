# Rugtell brand

![banner](rugtell-banner.png)

**The logo:** `rugtell.` — lowercase, heavy, with an amber full stop. The full stop is the "tell": the one small mark
that means *done, out*. The app icon is the same idea in two letters: `r.`

| File | Use |
|---|---|
| `rugtell-wordmark-dark.svg` / `-light.svg` | Main logo, on dark / light backgrounds |
| `rugtell-logo-dark.svg` / `-light.svg` | Icon + wordmark lockup |
| `rugtell-icon.svg` / `-512.png` / `-192.png` | App icon, avatar (X, Telegram, DoraHacks) |
| `rugtell-favicon.svg` / `rugtell-icon-32.png` | Browser tab (bigger letters for 16–32 px) |
| `rugtell-mark.svg` / `-light.svg` | `r.` alone, no tile |
| `rugtell-banner.svg` / `.png` | 1280×640 social preview (GitHub, X, DoraHacks) |

**Colours:** background `#0E0F12` · ink `#ECEDEF` · amber `#F2B544` (on white use `#D9951A`) · green `#3DD68C` · red `#FF5C5C`.
**Type:** Inter Tight ExtraBold (800) for the logo, tracking −2.2%, outlined to paths, so no font is needed.
The app uses Inter and JetBrains Mono.

**Rules:** always lowercase; the full stop is always amber and never removed; don't stretch, outline or add effects;
keep clear space of one `r` height around the logo; minimum 80 px wide (wordmark), 16 px (icon).

Rebuild: `npm i opentype.js@1 @fontsource/inter-tight@5 && node build.cjs` (writes `out/`). Inter Tight: SIL Open Font License.

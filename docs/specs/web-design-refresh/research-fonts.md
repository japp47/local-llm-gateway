# Research: web-design-refresh, fonts

Date: 2026-12-06. Questions from: manager. Scope: self-hosted fonts for the web chat page (React + Vite in `web/`, built to `dist/web`, strict CSP). Direction chosen by the owner: "Calm & trustworthy" (warm neutrals, serif headings, clean sans body, deep green, light + dark).

Nothing in `docs/research/` covers fonts. Version numbers and file sizes below were read from npm / jsDelivr package listings on 2026-12-06. No build or browser test was run (this role has no shell), so every "does X work in our build" claim is marked unchecked.

## Questions
1. Font candidates (3-4 pairings serif + sans + mono): license, variable availability, Latin woff2 size, small-size readability, language coverage; and is the system font stack a reasonable alternative?
2. How to bundle with Vite (@fontsource / @fontsource-variable vs copying woff2), and what fits this repo's `web/` setup?
3. Does the current CSP and static serving allow same-origin fonts; content type for .woff2; caching; does the npm `files` allow-list include emitted fonts?
4. Loading behaviour: font-display, preloading, layout shift, KB cost on a phone over Wi-Fi.

## Summary for the product and architect roles
- All candidate fonts below are SIL OFL 1.1 and exist as variable fonts on Fontsource, except IBM Plex Serif and IBM Plex Mono (static files only there). OFL allows bundling in software under another license (MIT); the OFL text should travel with the fonts (OFL FAQ 1.10 "strongly recommended").
- Cost, Latin subset, variable files with only the weight axis, normal style: roughly 100-140 KB for a full serif + sans + mono set (about 136 KB for Source Serif 4 + Inter + JetBrains Mono). Italic is a separate file per family (28-65 KB each). The repo's markdown CSS already uses italic and bold (`web/src/styles.css` lines 327, 330), so body italic is a real cost item.
- The current setup needs no server change for fonts: CSP has `default-src 'self'` and no `font-src`, so same-origin fonts are allowed (font-src falls back to default-src). Vite already has `assetsInlineLimit: 0`, so fonts will be emitted as files under `dist/web/assets/` (and a `data:` font would be blocked by the CSP anyway). `@fastify/static` serves `.woff2` as `font/woff2` with `public, max-age=31536000, immutable`. `package.json` `files` already lists `dist/web`.
- Fontsource CSS ships `font-display: swap` and one `@font-face` per script with `unicode-range`, so a user who only chats in English downloads only the Latin file. Changing `font-display` is not documented on the pages read; the options are listed in Q2/Q4.
- System fonts cost 0 KB. `ui-serif` works only in Safari (13.1+), not Chrome or Firefox, so a "serif for headings" system stack differs a lot across browsers and OSes.
- Open points the evidence does not settle: whether Vite 8 resolves a bare package path inside CSS `url()`; which optical size the weight-only variable files are frozen at; real-device look and load time.

## Q1: Font candidates

Sizes are bytes of the Latin-subset woff2 in the Fontsource variable package, `wght` axis only (the package's default `index.css`), normal style, unless stated. KB = bytes / 1024. Latin-ext and other scripts are separate files fetched only if the page contains those characters (see Q2).

| Font | Role | License | Variable? | Latin woff2 (normal / italic) | Other sizes | Scripts in Fontsource | Source |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Source Serif 4 | serif | OFL-1.1 | yes (opsz 8-60, wght 200-900), pkg 5.3.1 | 50,936 (49.7 KB) / 51,576 | with opsz axis: 122,360 / 130,188 | latin, latin-ext, vietnamese, greek, cyrillic, cyrillic-ext | [Fontsource API](https://api.fontsource.org/v1/fonts/source-serif-4), [file list](https://data.jsdelivr.com/v1/package/npm/@fontsource-variable/source-serif-4@5.3.1/flat), [metadata](https://cdn.jsdelivr.net/npm/@fontsource-variable/source-serif-4@5.3.1/metadata.json) |
| Literata | serif | OFL-1.1 | yes (opsz 7-72, wght 200-900), pkg 5.3.0 | 52,496 (51.3 KB) / 53,728 | with opsz: 110,080 / 113,180 | latin, latin-ext, vietnamese, greek, greek-ext, cyrillic, cyrillic-ext | [Fontsource API](https://api.fontsource.org/v1/fonts/literata), [file list](https://data.jsdelivr.com/v1/package/npm/@fontsource-variable/literata@5.3.0/flat), [metadata](https://cdn.jsdelivr.net/npm/@fontsource-variable/literata@5.3.0/metadata.json) |
| Newsreader | serif | OFL-1.1 | yes (opsz 6-72, wght 200-800), pkg 5.3.0 | 58,084 (56.7 KB) / 64,520 | with opsz: 132,000 / 146,872 | latin, latin-ext, vietnamese only | [Fontsource API](https://api.fontsource.org/v1/fonts/newsreader), [file list](https://data.jsdelivr.com/v1/package/npm/@fontsource-variable/newsreader@5.3.0/flat), [metadata](https://cdn.jsdelivr.net/npm/@fontsource-variable/newsreader@5.3.0/metadata.json) |
| Fraunces | serif (display "soft-serif") | OFL-1.1 | yes (opsz, wght, SOFT, WONK), pkg 5.3.0 | 36,620 (35.8 KB) / 45,656 | with opsz: 67,304 / 81,520; all four axes: 121,016 / 149,720 | latin, latin-ext, vietnamese only | [Fontsource API](https://api.fontsource.org/v1/fonts/fraunces), [file list](https://data.jsdelivr.com/v1/package/npm/@fontsource-variable/fraunces@5.3.0/flat), [upstream README](https://github.com/undercasetype/Fraunces) |
| IBM Plex Serif | serif | OFL-1.1 | no (static weights only), pkg 5.3.0 | 400: 19,580 / 20,900; 600: 20,516; 700: 19,904 | per weight, per style | latin, latin-ext, vietnamese, cyrillic, cyrillic-ext | [Fontsource API](https://api.fontsource.org/v1/fonts/ibm-plex-serif), [file list](https://data.jsdelivr.com/v1/package/npm/@fontsource/ibm-plex-serif@5.3.0/flat) |
| Inter | sans | OFL-1.1 | yes (opsz 14-32, wght 100-900), pkg 5.3.0 | 48,256 (47.1 KB) / 51,832 | with opsz: 72,920 / 79,716 | latin, latin-ext, vietnamese, greek, greek-ext, cyrillic, cyrillic-ext | [Fontsource API](https://api.fontsource.org/v1/fonts/inter), [file list](https://data.jsdelivr.com/v1/package/npm/@fontsource-variable/inter@5.3.0/flat), [metadata](https://cdn.jsdelivr.net/npm/@fontsource-variable/inter@5.3.0/metadata.json) |
| IBM Plex Sans | sans | OFL-1.1 | yes (wght, wdth), pkg 5.3.0 | 45,712 (44.6 KB) / 50,184 | with wdth: 65,488 / 75,808 | latin, latin-ext, vietnamese, greek, cyrillic, cyrillic-ext | [Fontsource API](https://api.fontsource.org/v1/fonts/ibm-plex-sans), [file list](https://data.jsdelivr.com/v1/package/npm/@fontsource-variable/ibm-plex-sans@5.3.0/flat) |
| Source Sans 3 | sans | OFL-1.1 | yes (wght only), pkg 5.3.1 | 28,872 (28.2 KB) / 28,460 | none | latin, latin-ext, vietnamese, greek, greek-ext, cyrillic, cyrillic-ext | [Fontsource API](https://api.fontsource.org/v1/fonts/source-sans-3), [file list](https://data.jsdelivr.com/v1/package/npm/@fontsource-variable/source-sans-3@5.3.1/flat) |
| Atkinson Hyperlegible Next | sans | OFL-1.1 | yes (wght only), pkg 5.3.0 | 33,996 (33.2 KB) / 37,644 | none | latin, latin-ext only | [Fontsource API](https://api.fontsource.org/v1/fonts/atkinson-hyperlegible-next), [file list](https://data.jsdelivr.com/v1/package/npm/@fontsource-variable/atkinson-hyperlegible-next@5.3.0/flat), [upstream](https://github.com/googlefonts/atkinson-hyperlegible-next) |
| JetBrains Mono | mono | OFL-1.1 | yes (wght only), pkg 5.3.0 | 40,404 (39.5 KB) / 42,964 | none | latin, latin-ext, vietnamese, greek, cyrillic, cyrillic-ext | [Fontsource API](https://api.fontsource.org/v1/fonts/jetbrains-mono), [file list](https://data.jsdelivr.com/v1/package/npm/@fontsource-variable/jetbrains-mono@5.3.0/flat) |
| IBM Plex Mono | mono | OFL-1.1 | no (static weights only), pkg 5.3.0 | 400: 14,708 (14.4 KB); 600: 15,620; 700: 14,908 | per weight, per style | latin, latin-ext, vietnamese, cyrillic, cyrillic-ext | [Fontsource API](https://api.fontsource.org/v1/fonts/ibm-plex-mono), [file list](https://data.jsdelivr.com/v1/package/npm/@fontsource/ibm-plex-mono@5.3.0/flat) |

What the upstream projects say about purpose (designer claims, not independent tests of readability):
- Source Serif 4: optical sizes added in the 2021 version 4 release ([Adobe repo](https://github.com/adobe-fonts/source-serif)).
- Literata: serif for digital text, originally the Google Play Books brand typeface; meant for long-form reading on screens, covering headline, paragraph and caption text ([repo](https://github.com/googlefonts/literata)).
- Newsreader: "primarily intended for continuous on-screen reading in content-rich environments" ([repo](https://github.com/productiontype/Newsreader)).
- Fraunces: a display "Old Style" soft-serif inspired by Windsor, Souvenir and Cooper; axes opsz 9-144, wght 100-900, SOFT 0-100, WONK 0/1 ([repo](https://github.com/undercasetype/Fraunces)). Its quirky "wonky" forms are an axis; whether they look calm is a design judgement, not a fact.
- Inter: designed for computer screens, tall x-height, has small-size optimizations; OFL, "Inter" is a reserved font name ([repo](https://github.com/rsms/inter)).
- Atkinson Hyperlegible Next (2024): designed for low-vision readers and comprehension, six weights with italics ([repo](https://github.com/googlefonts/atkinson-hyperlegible-next)).

Candidate pairings, with the Latin-subset cost computed from the table (variable `wght`-only files; mono shown at one weight):

| Pairing | Normal styles only | Plus body italic | Notes |
| --- | --- | --- | --- |
| A: Source Serif 4 + Inter + JetBrains Mono | 139,596 B (136.3 KB) | +51,832 = 191,428 B (186.9 KB) | widest script coverage (greek, cyrillic) |
| B: Literata + Atkinson Hyperlegible Next + IBM Plex Mono 400 | 101,200 B (98.8 KB) | +37,644 = 138,844 B (135.6 KB) | Latin scripts only for the sans |
| C: Newsreader + IBM Plex Sans + IBM Plex Mono 400 | 118,504 B (115.7 KB) | +50,184 = 168,688 B (164.7 KB) | Newsreader is Latin scripts only |
| D: Fraunces (wght only) + Source Sans 3 + JetBrains Mono | 105,896 B (103.4 KB) | +28,460 = 134,356 B (131.2 KB) | smallest sans; Fraunces is the most "display" of the serifs |
| Baseline: system fonts | 0 | 0 | see below |

If the mono font is dropped for the system monospace, subtract 14-40 KB. Serif italic is not counted: the headings are the only planned serif use.

Language coverage note: Fontsource splits each family by script (`unicode-range`), so a Greek or Cyrillic answer triggers one more download only where the family has that script; for scripts a family lacks (CJK, Arabic, Hebrew, Devanagari and so on) the browser falls back to a system font. Fonts lacking a script in Fontsource: Newsreader, Fraunces and Atkinson Hyperlegible Next have no Greek or Cyrillic there. Whether the models used here are often asked in other scripts is a product question, not a research fact.

System font stack as an alternative:
| Finding | Evidence | Source |
| --- | --- | --- |
| `system-ui` is supported broadly | Chrome 56, Safari 11 (`-apple-system` from 9), Firefox 92 (`-apple-system` 43, macOS only) | [MDN browser-compat-data](https://raw.githubusercontent.com/mdn/browser-compat-data/main/css/properties/font-family.json) |
| `ui-serif`, `ui-sans-serif`, `ui-monospace` work only in Safari (13.1, also iOS) | Chrome and Firefox: no (open bugs crbug 40194142, bugzil.la 1461302) | same BCD file; [web-features explorer](https://web-platform-dx.github.io/web-features-explorer/features/font-family-ui) |
| `system-ui` resolves per OS: San Francisco (Apple), Segoe UI (Windows); the README says Linux defaults include Ubuntu/Cantarell and that weight support varies | README statements | [Modern Font Stacks](https://github.com/system-fonts/modern-font-stacks) |
| For a serif without webfonts, the Modern Font Stacks "Old Style" and "Transitional" stacks list named fonts (Iowan Old Style, Palatino Linotype, Charter, Sitka Text, Cambria ...); the README gives Android's default serif as Noto Serif | font-family strings | [modernfontstacks.com](https://modernfontstacks.com/), [README](https://github.com/system-fonts/modern-font-stacks) |
| web.dev: `system-ui` avoids downloads and "works well for body text" | article | [web.dev font best practices](https://web.dev/articles/font-best-practices) |

What it means for us: a system stack is 0 KB and always offline-safe, but the serif heading would be a different face on each browser/OS (and `ui-serif` is Safari-only), so the look across the owner's MacBook (Safari and Chrome), iPhone and any Windows/Android user would not match. The current page already uses a system sans stack (`-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif`) and system mono (`ui-monospace, SFMono-Regular, Menlo, monospace`) in `web/src/styles.css`.

Licence facts that apply to every row:
| Finding | Evidence | Source |
| --- | --- | --- |
| OFL fonts may be bundled in software under another license; only the font stays under OFL | OFL FAQ 1.3, 1.4 | [OFL FAQ](https://openfontlicense.org/ofl-faq/) |
| License text may be omitted when the font is bundled in a program, but including it is "strongly recommended" | FAQ 1.10 | same |
| Converting to woff2 keeps the name only if the font data is unchanged apart from compression; subsetting a webfont counts as modification; a modified version cannot use a Reserved Font Name unless "Functionally Equivalent" | FAQ 2.2, 2.6, 2.7, 2.8, 5.3 | same |

What it means for us: bundling OFL fonts in the MIT package is allowed. If the team uses Fontsource's files unchanged it ships what Fontsource ships; if it subsets or converts files itself, the RFN rules above apply (the Inter README says "Inter" is a reserved font name).

Unchecked:
- Which optical size the `wght`-only variable files are frozen at (the metadata gives defaults: Source Serif 4 opsz 14, Literata 14, Newsreader 16, Inter 14; Fontsource's pages do not say the `wght`-only file uses the default, and Fraunces' upstream default opsz is 144 but the Fontsource wght-only file was not inspected). This matters for large serif headings: the opsz-axis files are about 2.4x larger for Source Serif 4 (122,360 vs 50,936 B).
- Whether each shipped copy declares a Reserved Font Name (only Inter's README was seen).
- Small-size readability on screens: only designer statements were found; no independent test or study was checked, and nothing was rendered on a device.
- What `ui-serif` maps to on Apple platforms (New York is commonly said but no primary source read), and what `system-ui` is on Android (not stated in the sources read).
- Exact per-weight sizes for static fonts beyond the weights listed.

## Q2: Bundling with Vite

| Finding | Evidence | Source |
| --- | --- | --- |
| Variable packages are `@fontsource-variable/<name>`; static ones are `@fontsource/<name>`; import once in the entry file | `import "@fontsource-variable/open-sans";` | [Fontsource install](https://fontsource.org/docs/getting-started/install) |
| Current versions: `@fontsource-variable/inter` 5.3.0 (OFL-1.1, 58 files, 1,909,049 B unpacked), `@fontsource-variable/source-serif-4` 5.3.1 (OFL-1.1, 52 files, 2,203,306 B unpacked). Others per the Fontsource API: 5.3.0, Source Sans 3 5.3.1 | npm registry | [Inter](https://registry.npmjs.org/@fontsource-variable/inter/latest), [Source Serif 4](https://registry.npmjs.org/@fontsource-variable/source-serif-4/latest), [API](https://api.fontsource.org/v1/fonts/inter) |
| Package `main` is `index.css`; `exports` expose `.`, `./*.css`, `./files/*.woff2`, `./package.json`, `./LICENSE` | package.json | [Inter package.json](https://cdn.jsdelivr.net/npm/@fontsource-variable/inter@5.3.0/package.json) |
| `index.css` for Inter has 7 `@font-face` blocks (cyrillic-ext, cyrillic, greek-ext, greek, vietnamese, latin-ext, latin), family name `'Inter Variable'`, `font-style: normal`, `font-weight: 100 900`, `font-display: swap`, `src: url(./files/inter-latin-wght-normal.woff2) format('woff2-variations')`, plus `unicode-range` per block | CSS file | [Inter index.css](https://cdn.jsdelivr.net/npm/@fontsource-variable/inter@5.3.0/index.css) |
| `unicode-range` means the browser downloads only the script files whose characters appear on the page; for variable fonts you cannot import a single subset CSS | docs | [Fontsource subsets](https://fontsource.org/docs/getting-started/subsets) |
| Other CSS files per package: `wght.css` (default), `wght-italic.css`, `opsz.css`, `standard.css`, `full.css` for fonts with those axes; each import includes `wght`; you cannot combine two axis imports; the italic is a separate import | docs and file list | [Fontsource variable guide](https://fontsource.org/docs/getting-started/variable) |
| Fontsource says bundlers like Vite hash font file names; for preloading, import the URL with `?url` and add a `<link rel="preload" as="font" crossorigin="anonymous">`; "avoid preloading all font files" | docs | [Fontsource preload](https://fontsource.org/docs/getting-started/preload) |
| Vite: assets referenced from JS or CSS `url()` join the build graph and get hashed names (for example `/assets/img.2d8efhg.png`); below `assetsInlineLimit` they are inlined as base64 | docs | [Vite static assets](https://vite.dev/guide/assets) |
| Vite processes `<link href>` in `index.html` as an asset (no `rel` filter stated) | docs | [Vite features](https://vite.dev/guide/features) |

This repo (read, not changed):
- `web/vite.config.ts`: `root` is `web/`, output `../dist/web`, `emptyOutDir`, `assetsInlineLimit: 0` (comment: the CSP allows only same-origin files), `modulePreload: { polyfill: false }`, React plugin, Vite `^8.3.8` (root `package.json`).
- `web/index.html`: no stylesheet link; CSS enters through `web/src/main.tsx` (`import './styles.css'`). The existing build output has one hashed CSS and one hashed JS file in `dist/web/assets/`.
- There is no `web/package.json`: web dependencies live in the root `package.json` as devDependencies (react, vite, and so on). A Fontsource package added there as a devDependency would be used at build time only; the emitted woff2 files go into `dist/web/assets/`, which is what ships (inference from the layout; not tested).
- Options that fit this layout:
  1. `import '@fontsource-variable/inter'` (and the serif, mono, plus the `wght-italic.css` import if italic is wanted) in `web/src/main.tsx`: the documented Fontsource way; ships `font-display: swap`.
  2. Own `@font-face` rules in `web/src/styles.css` pointing at woff2 copied into `web/src/fonts/` (relative `url()` is documented as hashed and rebased): full control of `font-display`, `size-adjust`, which subsets to ship, and no dependency; costs a manual update when a font updates, and the OFL text must be copied alongside by hand.
  3. Own `@font-face` rules whose `url()` is a bare package path (for example `@fontsource-variable/inter/files/inter-latin-wght-normal.woff2`): the package `exports` allow `./files/*.woff2`, but the Vite pages read do not say whether a bare specifier in CSS `url()` resolves; unchecked.

What it means for us: the Fontsource route needs no Vite config change; the manual route is the way to change `font-display` or fall back metrics with certainty, since Fontsource's docs pages read do not mention a `font-display` option (a Fontsource Scss mixin exists in the package, `scss/mixins.scss`, but its options were not read).

Unchecked:
- No build was run: that Vite 8 emits the hashed woff2 files with `assetsInlineLimit: 0` and rewrites the `url(./files/...)` in the CSS is documented behaviour, not verified here.
- Bare package paths in CSS `url()` under Vite 8 (Vite docs do not cover it).
- Whether `<link rel="preload" as="font" href="/node_modules/...woff2">` in `web/index.html` is hashed by Vite 8 (docs list `<link href>` as processed; node_modules paths not addressed). The Fontsource-documented alternative is the `?url` import plus a script-injected or HTML link.
- Font-family names of packages other than Inter (pattern is "`<Family> Variable`"; confirmed for Inter only).
- Scss mixin options in Fontsource for `font-display`.

## Q3: Serving under this repo's CSP

Read: `src/routes/web-page.ts`, `src/app.ts` (lines 104-126), `node_modules/@fastify/static` 10.1.12, `node_modules/@fastify/send/lib/send.js`, `node_modules/mime` 3.0.0.

| Finding | Evidence | Source |
| --- | --- | --- |
| CSP is `default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'; object-src 'none'`. There is no `font-src`. | `CONTENT_SECURITY_POLICY` in `src/routes/web-page.ts` lines 11-21 | repo |
| `font-src` falls back to `default-src` when absent, so `@font-face` fonts from the page's own origin are allowed; `data:` fonts would not be (`data:` appears only in `img-src`). | MDN: "if `font-src` is absent, the user agent looks for `default-src`" | [MDN font-src](https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/Content-Security-Policy/font-src) |
| `style-src 'self'` allows the external CSS file holding `@font-face`, which is how Vite emits it. | repo + Vite output (hashed `.css` in `dist/web/assets`) | repo |
| The CSP header is sent on `GET /` (the HTML document) only; `/assets/*` responses carry only `x-content-type-options: nosniff`. Font loading is governed by the document's CSP, so this is expected. | `securityHeaders(reply)` called only in the `/` handler | repo |
| `/assets/*` is served by `@fastify/static` 10.1.12 (root `dist/web/assets`, prefix `/assets/`) with `immutable: true` and `maxAge: '365d'`. Its `send` code builds `Cache-Control: public, max-age=<seconds>, immutable`; 365 days = 31,536,000 s, so the header should read `public, max-age=31536000, immutable` (derived, not captured from a live response). | `web-page.ts` lines 32-38; `send.js` lines 498-507 | repo / [@fastify/static](https://github.com/fastify/fastify-static) |
| Content type comes from `mime` 3.0.0 (`@fastify/send` depends on `mime ^3`, no nested copy): its standard table maps `woff2` to `font/woff2`. `charset=utf-8` is added only for text types, so the header is `font/woff2`. | `node_modules/mime/types/standard.js`; `send.js` lines 521-531 | repo |
| `ETag` (weak) and `Last-Modified` are also set by the library defaults; content-hash file names make the one-year rule safe. | `send.js` lines 509-519 | repo |
| Phone access: in single-user mode a request from the network is allowed to `/assets/*` (`app.ts` line 112), so a phone on Wi-Fi can fetch fonts; the auth hooks are not applied to this path (the static plugin is registered without auth; the existing JS and CSS load the same way and `test/network.test.ts` line 154 asserts a phone gets 200 for `/assets/app.js`). | repo | repo |
| The npm `files` allow-list includes `dist/web`, so every file Vite writes under `dist/web/assets/` (woff2 included) is packed. `scripts/pack-smoke.sh` currently looks only at the `.js` asset (line 75), so a missing font would not fail that check. | `package.json` lines 27-36 | repo |
| Existing tests: `test/contract.int.test.ts` lines 145-154 check the CSP contains `script-src 'self'`, `frame-ancestors 'none'`, no `unsafe-inline`, and fetch `/assets/app.js` from a fixture; there is no test for a font file. | repo | repo |

What it means for us: no CSP change, route change or `files` change is needed for same-origin woff2 fonts. A font served from the gateway works offline and never leaves the machine. Shipping the OFL license text with the fonts would need a file in the package (README, LICENSE and package.json are always packed by npm; any extra notice file, or the one Fontsource includes, is not in `dist/web` unless copied there).

Unchecked:
- No live response header was captured (no server was started); `Cache-Control` and `Content-Type` above come from reading the library code and the mime table.
- Whether the HTTP/Last-Modified/ETag behaviour matters for iOS Safari; not researched.
- Dev mode (`npm run dev:web`, Vite on :5173) serves fonts through Vite's dev server; the CSP is applied by the gateway only, so dev does not exercise it.

## Q4: Font loading behaviour

| Finding | Evidence | Source |
| --- | --- | --- |
| `font-display` periods: `swap` = extremely short block, infinite swap; `fallback` = extremely short block, short swap; `optional` = extremely short block, no swap (the browser may skip the font if it is not ready); `block` = short block, infinite swap | table | [MDN font-display](https://developer.mozilla.org/en-US/docs/Web/CSS/@font-face/font-display) |
| web.dev: `optional` is the choice when performance and layout stability come first and "suggested for body text"; `swap` shows text immediately but causes a visible shift when the font arrives; `auto` differs by browser (Chromium and Firefox block up to 3 s, Safari blocks indefinitely, per the article) | article | [web.dev font best practices](https://web.dev/articles/font-best-practices) |
| web.dev: preloading is for fonts discovered late in an external stylesheet; it takes resources from other loads, ignores `unicode-range`, and should be used sparingly | article | same |
| Preload + `optional`: in Chrome 83+, rendering waits until the font loads or about 100 ms passes; the article calls it "the most effective way to guarantee no layout jank" | article | [web.dev preload optional fonts](https://web.dev/articles/preload-optional-fonts) |
| Font preloads need the `crossorigin` attribute even for same-origin files, because fonts are always fetched in anonymous CORS mode; otherwise the preload may not be reused (the page implies this; the consequence is an inference) | MDN | [MDN rel=preload](https://developer.mozilla.org/en-US/docs/Web/HTML/Reference/Attributes/rel/preload) |
| `size-adjust` support: Chrome 92, Firefox 92, Safari 17 (iOS 17). `ascent-override`, `descent-override`, `line-gap-override`: Chrome 87, Firefox 89, Safari only "preview" (not shipped). `font-display`: Safari 11.1. | BCD | [MDN BCD @font-face](https://raw.githubusercontent.com/mdn/browser-compat-data/main/css/at-rules/font-face.json) |
| web.dev: use `size-adjust` to match the fallback font's size to the web font to reduce layout shift | article | [web.dev font best practices](https://web.dev/articles/font-best-practices) |
| Fontsource default CSS uses `font-display: swap` (Inter confirmed) | CSS | [Inter index.css](https://cdn.jsdelivr.net/npm/@fontsource-variable/inter@5.3.0/index.css) |
| Weight cost of the pairings (Latin only): 99-136 KB for normal styles, 131-187 KB with a body italic (table in Q1). Each file is fetched once: after first load the one-year `immutable` header applies (Q3). | computed from file lists | Q1 |

Context from this repo that bears on the choice (facts, not a recommendation):
- Fonts come from the same gateway the page comes from (this computer, or the LAN for a phone), not a CDN; no DNS or TLS to a third party is involved. Transfer time was not measured. For scale only: 136 KB at an assumed 50 Mbit/s Wi-Fi is about 22 ms of transfer, an arithmetic estimate and not a measurement.
- The page is a React app: HTML loads the JS and CSS, and the font URL is only discovered after the CSS is parsed, which is the case where web.dev says preload helps. `modulePreload: { polyfill: false }` is already set, so no inline script is involved.
- The page is a single-page app that shows no text until React renders, so a long block period on fonts would only matter after first render; with `swap` (Fontsource default) the first paint uses the fallback font and swaps when the file arrives.
- Reload behaviour: `swap` can cause one visible reflow on the first visit; `optional` can leave a first visit on the fallback font if the file is not ready in time (web.dev; MDN). With the one-year cache, repeat visits have the font already.
- A weight-only variable font covers regular and bold (the markdown renderer uses `font-weight: 700` and `font-weight: 600` in the CSS) with one file; italic needs its own file or the browser synthesizes a slanted version (general browser behaviour, not sourced here).
- Fallback metrics: Safari ships `size-adjust` (17+) but not yet the ascent/descent/line-gap overrides, so a metric-matched fallback `@font-face` would be fully effective in Chrome and Firefox and only partly in Safari/iOS Safari, the main targets. A tool such as Capsize/fontaine computes these values; none was read.

Unchecked:
- Real transfer and render times on an iPhone over Wi-Fi (no device test; the 22 ms figure is arithmetic).
- Whether iOS Safari honours `font-display: optional` the same way as Chromium for a preloaded font (web.dev describes Chrome 83+ only).
- Whether the fallback system font on iOS/macOS for the chosen sans is metrically close enough that `size-adjust` alone removes the shift.
- MDN's notes on `optional` and slow connections (the text of that page past the first 100,000 characters was not read).

## Sources
- [Fontsource install](https://fontsource.org/docs/getting-started/install), [variable guide](https://fontsource.org/docs/getting-started/variable), [subsets](https://fontsource.org/docs/getting-started/subsets), [preload](https://fontsource.org/docs/getting-started/preload): packages, CSS shipped, preload advice
- [Fontsource API (Inter)](https://api.fontsource.org/v1/fonts/inter) and the same endpoint for each font id: license, variable flag, subsets, package version
- [jsDelivr package file lists](https://data.jsdelivr.com/v1/package/npm/@fontsource-variable/inter@5.3.0/flat) (one per package): woff2 sizes in bytes
- [npm registry: @fontsource-variable/inter](https://registry.npmjs.org/@fontsource-variable/inter/latest), [source-serif-4](https://registry.npmjs.org/@fontsource-variable/source-serif-4/latest): versions, unpacked sizes
- [OFL FAQ](https://openfontlicense.org/ofl-faq/): bundling, woff2 conversion, subsetting, Reserved Font Names
- Upstream font repos: [Literata](https://github.com/googlefonts/literata), [Newsreader](https://github.com/productiontype/Newsreader), [Fraunces](https://github.com/undercasetype/Fraunces), [Source Serif](https://github.com/adobe-fonts/source-serif), [Atkinson Hyperlegible Next](https://github.com/googlefonts/atkinson-hyperlegible-next), [Inter](https://github.com/rsms/inter): purpose, axes, license statements
- [MDN browser-compat-data font-family](https://raw.githubusercontent.com/mdn/browser-compat-data/main/css/properties/font-family.json) and [@font-face](https://raw.githubusercontent.com/mdn/browser-compat-data/main/css/at-rules/font-face.json): `system-ui`, `ui-serif`, `size-adjust`, override descriptors
- [web-features explorer: font-family-ui](https://web-platform-dx.github.io/web-features-explorer/features/font-family-ui): ui-* support status (search result signal)
- [Modern Font Stacks](https://modernfontstacks.com/) and [README](https://github.com/system-fonts/modern-font-stacks): system font stack strings and platform notes (community project, a signal)
- [web.dev font best practices](https://web.dev/articles/font-best-practices), [preload optional fonts](https://web.dev/articles/preload-optional-fonts), [MDN font-display](https://developer.mozilla.org/en-US/docs/Web/CSS/@font-face/font-display), [MDN rel=preload](https://developer.mozilla.org/en-US/docs/Web/HTML/Reference/Attributes/rel/preload), [MDN CSP font-src](https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/Content-Security-Policy/font-src): loading and CSP behaviour
- [Vite static assets](https://vite.dev/guide/assets), [Vite features](https://vite.dev/guide/features), [Vite build](https://vite.dev/guide/build): asset hashing and HTML processing
- Repo files read: `src/routes/web-page.ts`, `src/app.ts`, `web/vite.config.ts`, `web/index.html`, `web/src/styles.css`, `package.json`, `scripts/pack-smoke.sh`, `test/contract.int.test.ts`, `test/network.test.ts`, `node_modules/@fastify/static`, `node_modules/@fastify/send/lib/send.js`, `node_modules/mime`

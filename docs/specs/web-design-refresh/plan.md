# Plan: web-design-refresh

Spec: `spec.md` (approved 2026-12-06, gate H1; its "Decisions (owner, 2026-12-06)" override
earlier recommendations: Literata + Atkinson Hyperlegible Next, system mono, all accessibility
fixes, a Light / Dark / System switch, visual plus three behaviour fixes, rules plus automated
checks, build now before F2). Design: `design.md` (draft for H2; contrast table rechecked by
script, 0 failures). Research: `research.md`, `research-fonts.md`, `research-visual.md`.
Base for review: `f125bd1` on `main`. Quality baseline there (2026-12-06): typecheck 0 errors,
unit 183, cli 106, int Postgres 104, int SQLite 101.

**In one paragraph.** This is a page-only change: everything happens in `web/`, in build
config, in test scripts and in a new `frontend-production` skill. The gateway (`src/`) is not
edited: no route, service, storage, schema, OpenAPI or CSP change. Two OFL fonts come in as
build-time Fontsource packages and are emitted by Vite as hashed files under `/assets/`, which
the gateway already serves with a one-year cache. A tiny same-origin script, injected into
`<head>` by a local Vite plugin, applies the saved theme before the first paint (the CSP forbids
inline scripts). Colours become named tokens in one file that a script checks for contrast. The
behaviour fixes (status line, scroll that leaves the reader alone, announcements, drawer and
dialog focus, real headings, receipt icons) are written as small pure functions with unit tests,
the way `receipt.ts`, `phone.ts` and `sse.ts` already are, because the spec rules out browser
automation.

---

## Design

### Layers

**Routes, services, storage ports, adapters (`src/`): no change.** Argued, not assumed:
- Fonts are same-origin files under `/assets/`. The CSP has no `font-src`, so fonts fall back to
  `default-src 'self'`, which allows them (research-fonts Q3). `data:` fonts would be blocked, and
  `assetsInlineLimit: 0` in `web/vite.config.ts` already prevents inlining.
- The theme boot script is a same-origin file under `/assets/`: allowed by `script-src 'self'`.
  It is a classic `<script src>`, not inline.
- Inline SVG icons are DOM elements, not scripts or styles; they use presentation attributes
  (`stroke`, `fill`), never a `style` attribute, so `style-src 'self'` is untouched.
- `@fastify/static` already serves `.woff2` as `font/woff2` with
  `public, max-age=31536000, immutable` (research-fonts Q3), and the single-user network guard
  in `src/app.ts` already lets phones fetch `/assets/*`.
- So `CONTENT_SECURITY_POLICY` in `src/routes/web-page.ts` stays byte-for-byte as it is, and a new
  unit test pins it (T3), so a later edit has to be deliberate.

**The page (`web/`)**

| File | Change |
| --- | --- |
| `web/index.html` | Two placeholders the plugin fills: `<!--theme-boot-->` right after the meta tags, `<!--font-preload-->` after it. Adds `<meta name="text-scale" content="scale">` (see "Decisions made in this plan"). Keeps `color-scheme`, viewport, title "Assistant". |
| `web/page-head.ts` (new) | Vite plugin `pageHead()`: in `buildStart` emits `web/theme-boot.js` as a hashed asset; in `transformIndexHtml` (`order: 'post'`) replaces the placeholders with `<script src="/assets/theme-boot-<hash>.js"></script>` and two `<link rel="preload" as="font" type="font/woff2" href="/assets/<file>" crossorigin>` tags. Fails the build if a placeholder or a preloaded font is missing, so a Fontsource file rename breaks loudly. In dev (`npm run dev:web`) it injects `<script src="/theme-boot.js">` and no preload. |
| `web/vite.config.ts` | Adds `pageHead()` to `plugins`. Nothing else. |
| `web/tsconfig.json` | `include` gains `page-head.ts`. |
| `web/theme-boot.js` (new) | About 12 lines of plain JS, no imports: reads the saved choice, resolves System from `prefers-color-scheme`, sets `data-theme` on `<html>`. Storage errors fall back to System. |
| `web/public/licenses/Literata-OFL.txt`, `web/public/licenses/AtkinsonHyperlegibleNext-OFL.txt` (new) | The OFL texts, copied unchanged from the pinned packages. Vite copies `web/public/` to `dist/web/`, so they land in `dist/web/licenses/`, which `files: ["dist/web"]` already packs. Not served (the gateway serves only `/` and `/assets/*`), visible on GitHub. |
| `web/src/main.tsx` | Imports `@fontsource-variable/literata/wght.css` and `@fontsource-variable/atkinson-hyperlegible-next/wght.css` (explicit axis files, which also match `vite/client`'s `*.css` typings), then the stylesheets in cascade order (comment says why order matters). |
| `web/src/styles.css` | Deleted; replaced by `web/src/styles/`. |
| `web/src/styles/tokens.css` (new) | All colours: `:root, :root[data-theme='light'] {...}`, `:root[data-theme='dark'] {...}`, the same two blocks inside `@media (prefers-contrast: more)`, plus `dialog::backdrop` copies of `--color-scrim` (see "Design points that can't be built exactly as written"). A separate plain `:root {}` block holds sizes: `--space-*`, `--radius-*`, type sizes, `--measure: 38rem`, `--duration-move`. `color-scheme: light` / `dark` per theme so native controls follow the choice. |
| `web/src/styles/contrast-pairs.json` (new) | Every pair from design 1.3 (text >= 4.5, non-text >= 3) as `{ fg, bg, min, where }`, and a `decorative` list (`line`, `scrim`) with the reason. It sits next to the tokens so a new colour and its pairs change in the same diff. |
| `web/src/styles/base.css`, `layout.css`, `chat.css`, `dialog.css` (new) | Reset, type, buttons, fields, focus ring, visually hidden, skip link; sidebar, drawer, header, banners, composer, signed-out page; messages, answer type, notes, status line, Jump to latest, footer row, receipt card; Devices dialog and QR. `forced-colors` and `prefers-reduced-motion` rules sit next to the component they change. Motion is opt-in: transitions and the dot pulse only inside `@media (prefers-reduced-motion: no-preference)`. |
| `web/src/theme.ts` (new) | Pure: `THEME_STORAGE_KEY = 'llm-gateway.theme'`, `type ThemeChoice = 'light' \| 'dark' \| 'system'`, `parseChoice(stored)`, `resolveTheme(choice, osPrefersDark)`, `readChoice(storage)`, `saveChoice(storage, choice)` (System removes the key; a storage error is caught with a comment: the design says it still applies for this visit, with no message). |
| `web/src/useTheme.ts` (new) | Hook used by `App`: holds the choice, writes `data-theme`, and while the choice is System listens to `matchMedia('(prefers-color-scheme: dark)')` changes (live follow). |
| `web/src/ThemeSwitch.tsx` (new) | `<fieldset>` + `<legend>Appearance</legend>` + three native radios (visually hidden, not `display: none`) + hint tied with `aria-describedby`. |
| `web/src/icons.tsx` (new) | The ten drawn icons from design section 3 (menu, close, chevron-down, computer, home, globe, stop, arrow-down, pencil, trash): `stroke="currentColor"`, `aria-hidden="true"`, `focusable="false"`, no `style`. No icon library. |
| `web/src/chat-status.ts` (new) | Pure: `statusText(phase, elapsedMs)` (wording and the 3 s / 10 s thresholds from design 4.8), `sendOutcome({ opened, aborted, failedInStream, error })` -> `done \| stopped \| refused \| failed`, `announcementFor(outcome, answerText)`, `noteFor(status)`. |
| `web/src/scroll.ts` (new) | Pure: `isNearEnd(metrics, thresholdPx)`, `shouldFollow(reason, wasAtEnd)` (`sent` and `opened` always, `delta` only at the end), `scrollBehavior(reducedMotion)`. |
| `web/src/drawer.ts` (new) | Pure: `drawerState({ narrow, open })` -> `{ sidebarInert, mainInert, showScrim }`, `closesOnKey(key)`, `NARROW_QUERY = '(max-width: 45em)'` (the same literal as the CSS breakpoint; `check-styles` enforces one breakpoint). |
| `web/src/markdown.tsx` | `#` -> `<h2>`, `##` -> `<h3>`, deeper -> `<h4>` (design: chat title is the `<h1>`). Code blocks: `<pre class="code" tabIndex={0} role="region" aria-label="Code" \| "Code, <lang>">`. New pure `plainText(markdown)` for the finished-answer announcement (built on `parseBlocks`, no HTML). Still React elements only. |
| `web/src/receipt.ts` | `receiptLine` loses the emoji; new `receiptIcon(r)` -> `'computer' \| 'home' \| 'globe'`. `receiptRows`, `receiptText`, `tone` unchanged. |
| `web/src/ReceiptLine.tsx` | Icon + words + chevron; always-present polite status span for the copy result; class names `receipt-line` and `receipt-details` kept (`scripts/screenshot.mjs` uses them). |
| `web/src/api.ts` | `StreamHandlers` gains `onOpen?()`, called once `call()` has the 200 response. A network error while reading the stream becomes the existing `unreachable()` `ApiError` instead of a raw `TypeError`. Web-internal; lets the page tell "refused" from "failed after the start" (see Failure modes, a bug today). |
| `web/src/App.tsx` | Theme hook; `Streaming` gains `phase` and `startedAt`; one always-present visually hidden `role="status"` region; outcome handling; `viewKey` replaces `key={activeId ?? 'new'}` (see T11); list-load state (loading / ready / failed), Load more busy, "Opening…" state; drawer inert/Escape/focus; signed-out page words; backup hint "File: <path>". |
| `web/src/ChatView.tsx` | `<h1>` title (`tabIndex={-1}` for focus after picking a conversation); status line; footer row; Branch under answers only (question 1), disabled instead of hidden while answering; notes wording; scroll logic and Jump to latest; message list labelled "Conversation", no longer `aria-live`; composer hint, placeholder, "Not sent" line (always-present container); focus to the field after Send-by-click and Stop; phone icon buttons with visually hidden words. |
| `web/src/Sidebar.tsx` | Theme switch, loading / empty / error words, Load more busy, drawer header with Close (phone), focus target for "New chat", class `conv` kept. |
| `web/src/DevicesPanel.tsx` | Native `<dialog>` opened with `showModal()`: title focus, Escape via the `close` event, focus returned by the caller, own always-present status region (the rest of the page is inert while a modal dialog is open, so the App region can't speak there); "Loading…" until the first load; expired code announced. |
| `web/src/Banner.tsx` | Close icon; classes for the two tones; text unchanged. |
| `web/src/effects.test.ts` | Widened from `*.tsx` to `*.ts` too, because the new hook in `useTheme.ts` has effects. Only widens the guard. |

**Build, test and package scripts**

| File | Change |
| --- | --- |
| `package.json` | devDependencies `@fontsource-variable/literata` and `@fontsource-variable/atkinson-hyperlegible-next`, exact versions (no `^`), confirmed with `npm view` in T1. `files` unchanged. |
| `scripts/pack-smoke.sh` | Picks the module script explicitly (the first `.js` in the page is now the boot script); fetches a preloaded font (200, `font/woff2`, immutable); checks the boot script is served; runs `check-built-page.mjs` on the installed package's `dist/web` (licences present, no outside URLs, font budget). |
| `scripts/e2e.sh` | `cli_features` (both modes): the page's preloaded font is served as `font/woff2`. Phone section: the phone fetches that font from the Wi-Fi address (200). |
| `scripts/screenshot.mjs` | Emulates `prefers-color-scheme: light` (deterministic README picture) and waits for `document.fonts.ready` before the capture. Selectors unchanged. |
| `.github/workflows/ci.yml` | `server` job: after `npm run build`, `node .claude/skills/frontend-production/scripts/check-built-page.mjs dist/web`. |
| `.claude/skills/backend-production/scripts/quality-gates.sh` | New gate `page` (skipped under `QG_FAST`): `vite build` into a temp folder, then `check-built-page.mjs` on it. One command for the owner, not two. |

**The `frontend-production` skill (new, `.claude/skills/frontend-production/`)**
- `SKILL.md`: same shape as the backend skill (Read / Baseline / Implement / Verify / Report), the
  14 rules from design "Rules for future screens", the CSP and plain-HTTP rules, the
  "live regions exist before their text" rule, and how to run the checks. Facts (values, files,
  commands) stay in `design.md` and `CLAUDE.md`; the skill points to them (spec risk "skill
  drift").
- `references/hand-checks.md`: the browser checklist from "How to test by hand" below, generalised
  for any new screen (Safari + Chrome + phone, reduced motion, forced colours, more contrast, 200%,
  320px, Wi-Fi off, VoiceOver).
- `scripts/check-styles.mjs` (Node built-ins only, like `diff-guard.mjs`): (a) reads the four
  colour blocks of `tokens.css` and every pair in `contrast-pairs.json`, computes WCAG 2.2 ratios
  without rounding for light, dark, light + more contrast and dark + more contrast, and fails on
  any pair under its minimum, any pair naming an unknown token, a token present in one theme only,
  or a colour token that is in no pair and not in `decorative` (so a new colour can't skip the
  check); (b) fails on a colour literal (hex, `rgb()`, `hsl()`, `oklch()`, named colours other than
  `transparent` / `currentColor` / system colours) in any `web/src/styles/*.css` other than
  `tokens.css`, unless the line carries `/* allow-colour: <reason> */` (the QR's white); (c) fails
  on `font-style: italic`, on a `font-size` in `px` (except inside `max()`, the iOS composer rule),
  on a `font-size` set on `html`/`:root`, and on more than one `max-width` breakpoint value. `--json`
  output for tests.
- `scripts/check-built-page.mjs <dist/web>`: (a) no outside URL: every `src`/`href` in
  `index.html` is `/assets/...` (or the existing `data:,` icon); every CSS `url()` and `@import` is
  same-origin (no scheme, no `//`); no JS `import()`/`import from` of an absolute URL; (b) no inline
  code: every `<script>` has `src`, no `<style>`, no `style=` attribute in `index.html`; (c) the boot
  script is a classic script (no `type="module"`, `defer`, `async`) before the first stylesheet
  link; (d) every preload has `as="font"`, `type="font/woff2"`, `crossorigin` and points at a file
  that exists; (e) fonts: each `@font-face` `url()` exists in `assets/`; the preloaded Latin pair is
  at most 100 KB (spec measure); all `.woff2` together under 1 MB (the tarball-growth measure; woff2
  does not compress further); (f) licences: `licenses/*-OFL.txt` exist for both families and
  contain "SIL OPEN FONT LICENSE Version 1.1". Exit 0 / 1 / 2 like the backend scripts.
- Tests: `test/skills/check-styles.test.ts` and `test/skills/check-built-page.test.ts`, in the
  style of `test/skills/diff-guard.test.ts` (fixtures written to a temp folder; each rule fires on
  its bad case and stays quiet on the good one), plus one case in `check-styles.test.ts` that runs
  the script on the real `web/src/styles/` and expects exit 0. That last case is what makes
  `npm test` (and so CI and `quality-gates.sh verify`) fail on any contrast regression.

Why scripts and not more tests in `web/src`: the same checks must run on a built folder and on an
installed package (pack-smoke), not only inside vitest. Why Node built-ins only: no new dependency
for a check, same as the backend skill.

### Fonts: how they get into the build

- **Fontsource packages, not copied files** (option 1 of research-fonts Q2), as devDependencies
  pinned to exact versions. Why: the files arrive unchanged (the OFL names stay valid, spec "no
  subsetting of our own"), Vite already rewrites the packages' relative `url(./files/...)` (the
  documented path; the unchecked bare-path case, option 3, is not used), the `unicode-range`
  split comes for free, and an update is a reviewed version bump. Trade-off: two devDependencies
  (build-time only; installing our npm package does not pull them; no JS reaches the page).
  Fallback if T1 shows Vite 8 does not emit them: own `@font-face` rules in
  `web/src/styles/fonts.css` pointing at unchanged copies in `web/src/fonts/`, with the
  `unicode-range` values copied from the package CSS.
- **Subsets**: the package CSS lists Latin first and the other scripts each with a
  `unicode-range` (Literata: latin, latin-ext, vietnamese, greek, greek-ext, cyrillic,
  cyrillic-ext; Atkinson: latin, latin-ext). All files are emitted; a browser downloads a file
  only when the page shows characters in its range. Scripts neither family covers (Devanagari)
  fall through the stack to the device font per character.
- **`font-display: swap`** (the Fontsource default; no override needed). Why not `optional`: on
  a first visit, a phone could then keep the system font for the whole visit, so the first
  impression would differ from the designed page; and the page shows no text until the React
  bundle runs, while the fonts load in parallel with that bundle from the same machine, so the
  swap is usually finished before any text is painted. Trade-off: on a slow first load a reflow
  is possible, once; repeat visits use the one-year cache.
- **Preload**: the two Latin files only (Literata for the title and empty-state line,
  Atkinson for everything else; both are on the first screen, about 84 KB). `crossorigin` is
  required even for same-origin files, because fonts are always fetched in CORS mode; without it
  the browser downloads twice. Other subsets are not preloaded (preload ignores
  `unicode-range`).
- **Fallback metrics: none in v1, measured in T1.** `size-adjust` fallback faces need `local()`
  names that differ per OS, and Safari (the main target) ignores the ascent/descent overrides.
  With preload and same-machine serving the swap should be invisible. If T1 measures a visible
  jump (Chrome first visit, cache disabled, "Fast 4G": layout shift above 0.05, or visible on the
  phone), T4 adds one `size-adjust` fallback face per family with values measured in T1.
- **No italics**: no italic files are imported; `font-synthesis: weight` on `:root` stops the
  browser faking an italic while still allowing bold for device fonts.
- **Licence**: the OFL text for each family ships at `dist/web/licenses/` in the npm package
  (from `web/public/licenses/`); README gets a one-line credit. `web/src/fonts.test.ts` checks the
  committed copies equal the `LICENSE` files of the installed packages, so a version bump that
  changes the licence text fails a test.

### The Light / Dark / System switch

- **Applied before the first paint without inline code**: a classic, synchronous script file,
  `/assets/theme-boot-<hash>.js`, placed in `<head>` before the stylesheet. A classic script in
  the head blocks rendering until it has run, and it does not wait for the stylesheet because it
  comes first. It sets `data-theme="light" | "dark"` from the saved choice, or from the OS for
  System. Why not set it from `main.tsx`: module scripts are deferred, so the browser may paint
  the page background in the OS theme first (the flash the spec forbids). Why hashed through a
  plugin and not a fixed file in `web/public/`: `/assets/*` is cached for a year as immutable, so
  an unhashed file could never be updated safely. Trade-off: one extra tiny same-origin request
  on a first visit, and about 60 lines of plugin code.
- **Tokens via a data attribute, always resolved to light or dark** (not `light-dark()`). Why: one
  copy of each palette (the checker reads two blocks, nothing to keep in sync), and it works on
  browsers older than `light-dark()` (Safari 17.5 / Chrome 123), which matters for relatives'
  older iPhones (wedge D). Trade-off: System's live follow needs a few lines of JS
  (`useTheme.ts` listens to the media query while the choice is System) instead of being free in
  CSS. `color-scheme` follows the attribute, so the model picker's menu and scrollbars follow the
  chosen theme too.
- **Saved** under `localStorage['llm-gateway.theme']` = `light` or `dark`; System removes the key
  (absence is the default). Never sent to the gateway. If storage is blocked, the choice applies
  until the page closes, with no message (design 4.4).
- **Two implementations of one rule** (the boot script can't import `theme.ts`): pinned by
  `web/src/theme-boot.test.ts`, which runs `web/theme-boot.js` in `node:vm` with a fake
  `localStorage`, `matchMedia` and `document`, for a table of (stored value, OS dark, storage
  throws), and compares with `resolveTheme(parseChoice(...))`; it also checks the key literal
  in the boot file equals `THEME_STORAGE_KEY`.

### Tokens and CSS structure

- Token names and values exactly as design 1.1 and 1.4 (light, dark, more contrast). Type,
  spacing, radius and duration tokens as design sections 2 and 3. One measure token,
  `--measure: 38rem`, used by messages and the composer (design: adjust between 36 and 40rem after
  the character count; one value).
- **One stylesheet per area, not one big file**: `tokens.css` isolates every colour for the
  checker and reviewers; the others are found by area. Vite still emits a single CSS file, so no
  extra requests. Trade-off: the cascade order now depends on the import order in `main.tsx`
  (commented there).
- **rem sizing**: the root size is never set; body 1rem (UI), reading text 1.0625rem with line
  height 1.6; all sizes in `rem`/`em`; line heights unitless; `min-height`, never `height`, on
  controls; breakpoint `max-width: 45em`. The phone composer uses `max(1rem, 16px)` (iOS zoom rule).
- **prefers-contrast: more**: the token overrides of design 1.4 plus the 3px focus ring, 4px
  selected bar, and borders on your message, code blocks, receipt card and banners.
- **forced-colors: active**: per design 1.5 (transparent borders on every button, `Highlight`
  focus outline, selected row and checked theme option as `Highlight`/`HighlightText`, real
  `CanvasText` edges on drawer, dialog, banners and receipt card, `forced-color-adjust: none` on the
  QR frame, status dot hidden).
- **Reduced motion**: motion is opt-in (`no-preference` media query), so the drawer appears at
  once, the dot does not pulse, and "Jump to latest" scrolls instantly (`scrollBehavior()`).

### Behaviour and accessibility logic (pure functions, unit-tested)

| Behaviour | Pure function and file | Wired in | Tests |
| --- | --- | --- | --- |
| Follow new text only at the end (within 4rem), always after Send and on open; Jump to latest when above | `isNearEnd`, `shouldFollow`, `scrollBehavior` in `scroll.ts` | `ChatView.tsx`: `onScroll` keeps "was at end"; content effect (block body) sets `scrollTop = scrollHeight` when `shouldFollow`; the 4rem threshold is computed from the root font size at runtime, so it scales with text | `web/src/scroll.test.ts` |
| Status line words, counter from 3 s, hint from 10 s, "Writing…" | `statusText` in `chat-status.ts` | `StatusLine` in `ChatView.tsx` with a 1 s interval only while waiting | `web/src/chat-status.test.ts` |
| Outcome of a send: done, stopped, refused (nothing saved), failed after the start | `sendOutcome` in `chat-status.ts` | `App.tsx` `send()` using the new `onOpen` | `web/src/chat-status.test.ts`; `web/src/api.test.ts` (stubbed `fetch`: a 503 JSON body rejects without `onOpen`; a 200 SSE body that breaks mid-stream calls `onOpen` first) |
| One polite status region: "Waiting for the answer.", then "Answer ready." + the answer text once, or "Stopped."; errors via the banner's alert | `announcementFor` (+ `plainText` from `markdown.tsx`) | `App.tsx`: region outside the keyed `ChatView`, always rendered; message list no longer live | `web/src/chat-status.test.ts`, `web/src/markdown.test.tsx` |
| Drawer closed is inert; open makes main inert; Escape closes; focus to New chat on open, back to the menu button on close, to the chat title after picking | `drawerState`, `closesOnKey`, `NARROW_QUERY` in `drawer.ts` | `App.tsx`, `Sidebar.tsx` (React 19 `inert` prop) | `web/src/drawer.test.ts` |
| Devices dialog: focus to title, Escape closes, focus back to "Phones & devices" (phone: menu button), page inert | native `<dialog>` + `showModal()` (gives top layer, inert page, Escape); the return target uses `drawerState`'s `narrow` | `DevicesPanel.tsx`, `App.tsx` | hand check (no DOM in unit tests); return-target choice in `drawer.test.ts` |
| Real headings h2-h4; code blocks focusable regions named by language | `Markdown`, `parseBlocks` | `markdown.tsx` | `web/src/markdown.test.tsx`: new expectations; all three "never becomes HTML" tests unchanged, plus `# <script>` in a heading and a fence language in the label stay escaped |
| Receipt icon instead of emoji | `receiptIcon`, `receiptLine` | `ReceiptLine.tsx` with `icons.tsx` | `web/src/receipt.test.ts` (expected strings lose the emoji, by design), `web/src/icons.test.tsx` (each icon: `aria-hidden`, no `style`) |
| Notes under saved answers | `noteFor(status)` in `chat-status.ts` | `ChatView.tsx` | `web/src/chat-status.test.ts` |
| Theme | `parseChoice`, `resolveTheme`, `readChoice`, `saveChoice` | `useTheme.ts`, `ThemeSwitch.tsx`, `theme-boot.js` | `web/src/theme.test.ts`, `web/src/theme-boot.test.ts` |
| Other wording changes (design "Words on screen") | constants at the top of the component that shows them | components | hand checklist |

### Data

None. No schema, migration, index or upgrade-test change in either dialect. The only new stored
value is the theme choice in the browser's `localStorage` (per browser, per origin, never sent).
Rollback: the previous page ignores the key.

### Contracts

- **API, SSE, error codes, OpenAPI**: unchanged. `schemas.ts`, `endpoints.ts`,
  `docs/openapi.json` untouched; `test/contract.int.test.ts` unchanged and must stay green.
- **CSP**: byte-for-byte unchanged; pinned by the new `test/web-page.test.ts`.
- **CLI output**: unchanged (design "CLI output: none").
- **Package**: `files` unchanged. New contents of `dist/web`: woff2 files and the boot script in
  `assets/`, `licenses/*-OFL.txt`. Tarball grows by roughly the woff2 total (estimated
  0.3-0.5 MB, measured in T3; budget 1 MB).
- **Web-internal (not public)**: `StreamHandlers.onOpen`, the `llm-gateway.theme` key, the
  `data-theme` attribute, CSS token names, the class names `conv`, `receipt-line`,
  `receipt-details` (kept for `scripts/screenshot.mjs`).
- **Old clients**: an old CLI is unaffected. A phone page left open across an upgrade keeps
  working (same API); after a reload it gets the new page (`index.html` is `no-cache`).

### Both run modes

The page, its build and its checks are identical in both modes; only the data behind the API
differs. Nothing in `web/` branches on the mode.

| | Single-user (`npm run dev:single`, SQLite) | Server (`npm run dev`, Postgres + Redis) |
| --- | --- | --- |
| Fonts, boot script, theme, restyle | same | same |
| Receipt line words | "On this computer" / "On your computer" (phone) | "On the assistant's server" (existing `receipt.ts` rule) |
| Signed-out footer | "Conversations are saved on the computer running the assistant, not in this browser." (true in both: in server mode that computer is the server) | same |
| Back up | info banner with "File: <path>" | the gateway's existing error and hint (pg_dump), shown in the restyled banner |
| Phones & devices | QR pairing (with `--phone` or Tailscale) | page reached through `WEB_HOSTS`; same dialog, `canPair` rules unchanged |
| Automated | `npm test` (web unit tests, skill checks, `test/web-page.test.ts`, `test/network.test.ts`), `test:int:sqlite` unchanged, e2e single section (font served, phone fetches font), pack-smoke (single-user) | `test:int` unchanged, e2e server section (font served) |
| By hand | full checklist below | sign-in, a chat, receipt card, theme, Back up message |

### Failure modes

| What fails | What the person sees | How we test it |
| --- | --- | --- |
| A font file doesn't load (blocked, network blip on a phone) | The system font from the stack; page fully usable; next load uses the cache | `check-built-page` proves every `url()` exists; hand: block the font URL in DevTools |
| Text in a script the fonts lack (Hindi) | That text in the device's font, mixed with ours | hand check with a Hindi answer |
| Storage blocked or full (private mode, settings) | The theme switch works until the page closes; reload shows System | `theme.test.ts` (throwing storage), `theme-boot.test.ts` |
| An unknown or edited stored value | System | `theme.test.ts`, `theme-boot.test.ts` |
| Boot script missing from a build (plugin broken, Vite change) | Build fails, or CI / pack-smoke / `page` gate fails; never ships | plugin throws on missing placeholder; `check-built-page` rule (c) and its fixture test |
| A Fontsource update renames files | Build fails ("preloaded font not found") | plugin; exact version pins |
| An outside URL sneaks into the build (e.g. a CSS `@import` from a dependency) | Never ships: CI and pack-smoke fail; at runtime the CSP would block it anyway | `check-built-page` rule (a), fixture test |
| A new colour fails contrast | `npm test` fails with the pair, its ratio and the minimum | `check-styles` real-token case; fixture tests |
| Refused before the start (Ollama down, model missing, busy) | Banner with the gateway's message and hint; turn removed; text back in the box; "Not sent. Your message is back in the box." | `chat-status.test.ts`, `api.test.ts`; hand: quit Ollama |
| **Connection drops after the answer started** (phone leaves Wi-Fi, gateway stopped). Today the page shows "Something went wrong." with the raw error, treats it as a refusal and puts the text back in the box although the gateway saved the question, so sending again duplicates it (bug) | Banner with the page's existing unreachable words ("The assistant isn't running." / "Start it with: llm start, then reload this page."), the same the page shows today when it can't reach the gateway before an answer; the saved part shows with its note after a reload; the text is not put back | failing tests first in `api.test.ts` + `chat-status.test.ts`; hand: stop the gateway mid-answer |
| Gateway sends an SSE `error` mid-answer | Banner with message and hint; saved part with "This answer was cut off before the end." | `chat-status.test.ts` (`failedInStream`) |
| Stop pressed (with or without text) | Status line goes away, "Stopped." announced, focus in the message box, reloaded conversation shows what was saved | `chat-status.test.ts`; hand |
| Slow first answer (cold model) | Counter from 3 s, hint from 10 s, Stop available | `chat-status.test.ts`; hand with a cold model |
| A very long answer is announced in full | VoiceOver reads it once; if too much in the hand test, `announcementFor` switches to "Answer ready." + first paragraph (design fallback) | `chat-status.test.ts` pins whichever is chosen |
| Live region inside an inert page (Devices dialog open during an answer) | The App-level announcement is not spoken while the dialog is open; the answer is on screen | accepted; noted in risks |
| Browser without `inert` (Safari < 15.5) or `<dialog>` (< 15.4) | Below Vite's build target already (T1 records it); the drawer would behave as today | T1 records the resolved `build.target` |
| Clipboard API missing (phone over plain HTTP) | Existing select-and-copy fallback; result announced | unchanged code path; hand on a phone |
| Model output with HTML or a `javascript:` link | Shown as text, never HTML or a clickable link | `markdown.test.tsx` security tests, unchanged and extended |

### Design points that can't be built exactly as written

1. **`dialog::backdrop` and tokens**: Safari before 17.4 does not inherit custom properties into
   `::backdrop`, so `var(--color-scrim)` there would be empty (transparent scrim). Plan: declare
   `--color-scrim` on `dialog::backdrop` for both themes in `tokens.css`. The checker treats it as
   the same decorative token.
2. **`role="status"` lines that appear with their text** ("Not sent…", "This code has expired.",
   the copy result) are often not announced: a live region must exist before its text changes.
   Plan: each is an always-rendered, empty-until-needed element. And because `showModal()` makes
   the rest of the page inert, the dialog has its own status element.
3. **Code blocks "focusable when they scroll sideways"**: knowing that needs measuring each block
   (ResizeObserver) on every streamed piece. Plan: every code block is focusable (one more Tab
   stop for short blocks; simple and testable as static markup). Each named region is also a
   landmark; acceptable for v1, revisit if VoiceOver's landmark list gets noisy.
4. **Composer hint hidden on touch but tied with `aria-describedby`**: a CSS-hidden element still
   gives its text as a description. Plan: render the hint (and the `aria-describedby`) only when
   `matchMedia('(hover: hover) and (pointer: fine)')` matches.
5. **"Tab stays inside" the dialog**: native `showModal()` lets Tab reach the browser's own
   controls after the last element. That is the platform's behaviour and accepted practice; no
   custom trap.
6. **Font family names** `'Literata Variable'`, `'Atkinson Hyperlegible Next Variable'` are
   unconfirmed (only Inter was seen); T1 reads them from the package CSS.
7. **Rendered look and 60-75 characters a line** can't be checked by tests (no browser
   automation). Plan: the owner's look after T5 (question 3) and the hand count in Safari and
   Chrome; `--measure` is the one value to adjust.
8. **"Opening…"** needs an opening state that does not exist: today `open()` sets the new id
   before the transcript arrives, so the old conversation's messages show briefly under the new
   title (a small bug). T12 adds `opening` as `detail?.id !== activeId`.
9. **"Failed after the start: the banner shows the gateway's message and hint"**: when the
   connection itself drops there is no gateway message. Plan: the page's existing unreachable
   words (see Failure modes); no new wording.

---

## Tasks (in order; each ends with green suites)

"Green" means `npm run typecheck`, `npm test` (root, including `web/src` and `test/skills`) and
`cd cli && npm test` pass with no new failures against the baseline (`QG_FAST=1
quality-gates.sh verify` while iterating). The integration suites can't be affected by `web/`
changes; they run in T3 (gateway-side tests change there) and in the final verify. Where logic
changes, the failing test comes first.

- [x] **T0 Baseline and blast radius** (no code). Re-run
  `bash .claude/skills/backend-production/scripts/quality-gates.sh baseline` if `main` moved from
  `f125bd1`. Grep `src cli/src web test scripts docs README.md .github` for: `styles.css`, the old
  tokens (`--bg`, `--panel`, `--line`, `--accent`, `--user`, `--warn-`), `aria-live`, `receiptLine`,
  `🔒`, `⚠`, `heading h1`, `className="title"`, `key={activeId`, `scrollIntoView`, `.conv`,
  `.receipt-line`, `.receipt-details`, `/assets/[^"]*\.js` (pack-smoke), `CONTENT_SECURITY_POLICY`,
  `test/fixtures/web`, `docs/images/receipt.png`. Known hits are named in this plan; record others.

- [x] **T1 Spike: fonts and the page head (time-box 2 hours).** Output
  `docs/specs/web-design-refresh/spike.md`; screenshots in `spikes/web-design-refresh/` (not
  shipped). Install the two packages (`npm view` first: version, licence, last publish), import
  their `wght.css`, `npm run build:web`, and read `dist/web`. Answer:
  - F1 Are the woff2 files emitted under `assets/` with hashes, and the CSS `url()` rewritten?
    File names of the Latin files; sizes of all files; total.
  - F2 Family names, `font-display`, `unicode-range` blocks in the package CSS.
  - F3 Does each package's `LICENSE` hold the full OFL 1.1 text with the copyright line, and is a
    Reserved Font Name declared?
  - F4 Does a prototype of `pageHead()` see the emitted boot asset and the font assets in
    `ctx.bundle` (field names under Vite 8 / Rolldown: `names`, `originalFileNames`), and does the
    placeholder replacement survive the build? Does dev mode serve `/theme-boot.js`?
  - F5 `npm run typecheck` with the CSS imports; the resolved `build.target`.
  - F6 In Safari and Chrome: fonts render; Network shows each font once (preload reused) and
    nothing from another host; with OS dark and `localStorage['llm-gateway.theme']='light'`, a
    reload with cache disabled and throttling shows no dark flash; layout shift on a first visit
    (Chrome Performance panel); Literata headings at 20-32px look acceptable (opsz question).

  Decisions the spike feeds (write them at the top of `spike.md`):

  | Result | Then |
  | --- | --- |
  | F1 no: Vite does not emit or rewrite | T3 uses own `@font-face` in `styles/fonts.css` with unchanged copies in `web/src/fonts/` |
  | F2 names differ | use the real names in the stacks; note in design |
  | F3 LICENSE is not the full OFL text | copy `OFL.txt` from the upstream repos (googlefonts/literata, googlefonts/atkinson-hyperlegible-next); `fonts.test.ts` checks content instead of equality |
  | F4 assets not visible in `transformIndexHtml` | rewrite the `index.html` asset in `generateBundle` (after `vite:build-html`) instead |
  | F6 double download | drop the preload; keep `swap` |
  | F6 layout shift above 0.05 or visible on the phone | T4 adds `size-adjust` fallback faces with measured values |
  | Latin pair above 100 KB | tell the owner before T3 (spec budget) |

  Done when F1-F6 are answered or "unknown, assumed X". Spike edits are reverted or kept only if
  they match T3. Tests: none.

- [x] **T2 The `frontend-production` skill: rules and checks, tested on fixtures.** Files:
  `.claude/skills/frontend-production/SKILL.md`, `references/hand-checks.md`,
  `scripts/check-styles.mjs`, `scripts/check-built-page.mjs`. Tests first:
  `test/skills/check-styles.test.ts` (a passing token set; a text pair at 4.49 fails; a non-text
  pair under 3 fails; unknown token; dark-only token; colour not in any pair; colour literal
  outside `tokens.css`, and the same with `allow-colour`; italic; `px` font size and the allowed
  `max()`; root font size; two breakpoints), `test/skills/check-built-page.test.ts` (a clean
  folder exits 0; outside URL in CSS `url()`, `@import`, `<link>`, `<script src>`; inline script;
  `style=`; module or deferred boot script; boot after the stylesheet; preload without
  `crossorigin`; missing font file; over budget; missing or wrong licence). Product code untouched.

- [x] **T3 Page head: fonts, licences, theme boot, and their checks.** Files: `package.json` +
  `package-lock.json` (exact devDependencies), `web/src/main.tsx` (font imports),
  `web/page-head.ts`, `web/vite.config.ts`, `web/tsconfig.json`, `web/index.html`,
  `web/theme-boot.js`, `web/src/theme.ts`, `web/public/licenses/*.txt`, a temporary font-family
  line in `web/src/styles.css` (body sans, `.title` / `h1` serif) so the fonts are used;
  `scripts/pack-smoke.sh`, `scripts/e2e.sh`, `.github/workflows/ci.yml`, `quality-gates.sh` (`page`
  gate). Tests first: `web/src/theme.test.ts`, `web/src/theme-boot.test.ts`,
  `web/src/fonts.test.ts` (licence copies equal the packages' `LICENSE`), `test/web-page.test.ts`
  (new: the CSP string equals its literal; `/assets/fixture.woff2` from
  `test/fixtures/web/assets/` is 200, `font/woff2`, immutable), one more assertion in
  `test/network.test.ts` ("the page, its files…": a phone gets the woff2 fixture, 200). Then
  `npm run build && node .claude/skills/frontend-production/scripts/check-built-page.mjs dist/web`
  exits 0; `npm run pack:smoke` passes with its new checks. Suites: all, including both int
  backends (the contract test is unchanged and must stay green with the extra fixture file).

- [x] **T4 Tokens and stylesheet structure.** Files: `web/src/styles/tokens.css`,
  `contrast-pairs.json`, `base.css`, `layout.css`, `chat.css`, `dialog.css` (every existing rule
  ported to the new token names, type scale, rem sizes, focus ring, `font-synthesis: weight`,
  forced-colors and reduced-motion base, prefers-contrast tokens, `dialog::backdrop` scrim),
  `web/src/main.tsx` (imports in order), delete `web/src/styles.css`. Stop becomes a secondary
  button; the hover-only Branch rules go; the italic note becomes the upright muted note. Tests:
  `test/skills/check-styles.test.ts` real-token case (exit 0 on `web/src/styles/`); all suites.
  Hand: page renders in light and dark (attribute set by the boot script).

- [x] **T5 Restyle every place to the design.** CSS plus the small markup each place needs
  (wrapper elements and classes; no behaviour yet): sidebar rows (selected bar, tags), header (h1
  title, model field with chevron icon, Rename/Delete with icons, phone two-row header), messages
  (38rem column, turn labels, your message block, answer type per design 2), banners (bars, close
  icon), composer (field, Send, Stop with icon), receipt line and card (icon, chevron, grid),
  Devices dialog CSS, QR frame, signed-out page layout, loading page, 44px phone targets,
  safe areas. Files: `web/src/styles/*.css`, `web/src/icons.tsx`, `Sidebar.tsx`, `ChatView.tsx`,
  `Banner.tsx`, `ReceiptLine.tsx`, `DevicesPanel.tsx`, `App.tsx` (markup only). Tests:
  `web/src/icons.test.tsx`; `check-styles` real-token case; all suites.
  **Owner's look (question 3)**: the builder builds, takes screenshots in Safari and Chrome, light
  and dark, desktop and 390px, of an answer with headings, a list, code and the receipt card, and
  counts characters per line on a real answer; shows them to the owner before T6. One round of
  tweaks (weights, `--measure`) here; the spec's round after the full build stays.

- [x] **T6 Light / Dark / System switch.** Files: `web/src/useTheme.ts`, `web/src/ThemeSwitch.tsx`,
  `Sidebar.tsx` (placement per design 4.4), `App.tsx` (hook, always mounted, also on the signed-out
  page), `layout.css` (segmented control, forced colours, 44px on phones),
  `web/src/effects.test.ts` (widened to `.ts`). Tests first: `web/src/theme.test.ts` extended
  (System removes the key; choice -> attribute), effects guard. All suites. Hand: three states,
  live OS change under System, reload keeps the choice, no flash.

- [x] **T7 Answer formatting: real headings and keyboard-reachable code.** Files:
  `web/src/markdown.tsx`, `web/src/styles/chat.css`. Tests first in `web/src/markdown.test.tsx`:
  `# Title` -> `<h2>Title</h2>`, `##` -> `<h3>`, `####` -> `<h4>`; the code-block markup with
  `tabindex="0" role="region" aria-label="Code, ts"` (and "Code" without a language); a heading
  containing `<script>` is escaped; `plainText()` of headings, lists, paragraphs and code. The
  three existing security tests stay unedited. All suites.

- [x] **T8 Receipt line icons and the answer footer row.** Files: `web/src/receipt.ts`,
  `web/src/ReceiptLine.tsx`, `web/src/ChatView.tsx` (footer row: receipt line at the start, Branch
  at the end, wrapping on phones; Branch under answers only per question 1, disabled while
  answering, accessible name per design), `web/src/styles/chat.css`. Tests first in
  `web/src/receipt.test.ts`: `receiptLine` without emoji for the four cases (expectation change by
  design: the emoji move to a drawn icon), `receiptIcon` for the three places, `receiptText`
  unchanged. All suites.

- [x] **T9 Send outcomes, status line and announcements (includes a bug fix).** Files:
  `web/src/api.ts` (`onOpen`; a network error while reading the stream becomes the existing
  `unreachable()` `ApiError`, no new wording), `web/src/chat-status.ts`, `web/src/App.tsx`
  (`Streaming.phase`, `startedAt`, status region, outcome handling, focus to the field after Stop
  and Send-by-click, "Not sent" flag), `web/src/ChatView.tsx` (`StatusLine` with the 1 s counter,
  the 10 s hint, the always-present "Not sent" line, the list no longer `aria-live`),
  `web/src/styles/chat.css` (dot, pulse only with motion). Failing tests first:
  `web/src/api.test.ts` (a 503 JSON body rejects with the gateway's code and no `onOpen`; a stream
  that breaks after the 200 calls `onOpen` and rejects with code `unreachable`; today it rejects
  with a raw `TypeError` and the page classifies it as a refusal), `web/src/chat-status.test.ts`
  (`statusText` at 0, 2.9, 3, 7.4, 10 s and writing; `sendOutcome` for the four outcomes,
  including "opened then network error" -> `failed`; `announcementFor` texts). All suites.

- [x] **T10 Scrolling and Jump to latest.** Files: `web/src/scroll.ts`, `web/src/ChatView.tsx`
  (`onScroll`, follow effect with a block body, the pill just before the composer in DOM order,
  focus to the list labelled "Conversation" with `tabIndex={-1}`), `web/src/styles/chat.css`. Tests
  first: `web/src/scroll.test.ts` (at the end, 1px inside the threshold, just outside; follow on
  send and open even when scrolled up; no follow on delta when scrolled up; instant under reduced
  motion). All suites.

- [x] **T11 Drawer, dialog, skip link and focus.** Files: `web/src/drawer.ts`, `web/src/App.tsx`
  (`viewKey` instead of `key={activeId ?? 'new'}`: today the first message in a new chat remounts
  `ChatView` when the conversation gets its id, which drops focus and the status line; the key now
  changes only when the person opens another conversation or starts a new chat), `Sidebar.tsx`
  (inert when closed on phones, drawer header with Close, focus targets), `ChatView.tsx` (menu
  button `aria-expanded`/`aria-controls`, title focus, rename focus returns to Rename),
  `DevicesPanel.tsx` (native `<dialog>`, `showModal()`, title focus, `close` event -> `onClose`,
  own status element, focus return target from `App`), skip link "Skip to the message box"
  (first Tab stop; focuses the field without changing the URL), `layout.css`, `dialog.css`. Tests
  first: `web/src/drawer.test.ts` (inert and scrim for narrow/wide x open/closed; Escape only;
  return target phone vs desktop). All suites. Hand: Tab order, VoiceOver, Escape paths.

- [x] **T12 Remaining states and words.** Files: `web/src/App.tsx` (list state loading / ready /
  failed; Load more busy; `opening` state; backup hint "File: <path>"; signed-out page with `<h1>`,
  two `<h2>` steps and the new footer), `Sidebar.tsx` ("Loading conversations…", "No conversations
  yet. Your chats will appear here.", "Couldn't load your conversations. Reload the page to try
  again."), `ChatView.tsx` (empty state "Ask anything." + line; "Opening…"; notes via `noteFor`;
  placeholder "Message the assistant"; desktop-only hint), `DevicesPanel.tsx` ("Loading…" until the
  first load, "Nothing signed in." only after a successful empty load, "This code has expired."
  announced and "New code" primary). Words as constants at the top of each component. Tests first:
  `noteFor` in `web/src/chat-status.test.ts` ("This answer was cut off before the end.", "This
  answer failed. You can send your message again.", none for complete); all suites. Hand: each
  state in the checklist.

- [x] **T13 Docs, screenshot, release notes.** Files: `scripts/screenshot.mjs` (light theme
  emulated, waits for `document.fonts.ready`), `docs/images/receipt.png` (`npm run build && npm run
  screenshot`), `README.md` (one line: the page's fonts are Literata and Atkinson Hyperlegible
  Next under the SIL OFL 1.1, bundled and served by the gateway; "the page loads nothing from the
  internet; a test checks the built page"; check the image alt text still matches),
  `CHANGELOG.md` (Unreleased: new look, fonts, theme switch, accessibility fixes, status line,
  scroll, the mid-answer drop fix, the skill), `docs/specs/agent-skills.md` (the new skill and the
  `page` gate), `.claude/skills/backend-production/SKILL.md` (gate list mentions `page`),
  `.claude/skills/feature/SKILL.md` step 5 ("and `frontend-production` for `web/` changes"). The
  manager adds the one-line "Next" entries: CLAUDE.md line 216 ("web-design-refresh (built
  <date>, `docs/specs/web-design-refresh/`) before F2") and `docs/product-roadmap-3.md` section
  4 (a bullet before F2); drafts for the CLAUDE.md "Web chat" bullet (fonts, theme boot script,
  tokens, `frontend-production`) and "How we work" line go in
  `docs/specs/web-design-refresh/claude-md-draft.md`. The owner approves all of these at the commit
  gate. Run `bash scripts/e2e.sh` (both modes) and `npm run pack:smoke`.

- [ ] **T14 Verify and hand checks.** `quality-gates.sh verify` (all gates including `page`), walk
  the regression rows below, run the hand checklist in both modes and on a phone, apply the one
  round of tweaks, write the report with the suggested commit message
  (`feat: calmer, more readable chat page with bundled fonts, a theme switch and accessibility
  fixes`).

---

## Regression rows

R0, R6, R8, R16, R17, R18, and Rollback.

- **R0** baseline at `f125bd1`; blast radius in T0; verify compares; no disappeared tests (the
  changed `receipt.test.ts` and `markdown.test.tsx` expectations are by design and named in the
  report).
- **R6** two devDependencies: exist on npm, OFL-1.1, maintained (Fontsource), exact pins, lockfile
  by npm; build-time only, so pack-smoke proves the installed package needs nothing new; added
  because this feature needs them (not an upgrade mixed in).
- **R8** three bug fixes: a mid-answer drop treated as a refusal (T9, failing tests first in
  `api.test.ts` + `chat-status.test.ts`); the first message in a new chat remounting the view (T11,
  by hand: focus stays in the field, the status line doesn't restart); stale messages while
  opening (T12, by hand). No stored data was damaged by them (questions a person sent twice after
  a drop are their own data; not repaired).
- **R16** shared page in both modes: e2e checks the font in both sections; hand checks in both.
- **R17** nothing new leaves the machine: no outside URLs (checked in CI and pack-smoke), the
  theme choice stays in the browser, the receipt words claim the same facts (only the emoji
  change), the lock emoji is dropped because encryption is not checked.
- **R18** CSP byte-for-byte unchanged (pinned); no inline code, no `style` attributes, no
  `dangerouslySetInnerHTML` (diff guard); model output still React elements (security tests
  unchanged); effects with block bodies (guard widened to `.ts`); works over plain HTTP (no new
  secure-context API; `localStorage` and `matchMedia` work on plain HTTP); `index.html` still
  `no-cache`; `npm run build:web`.
- **Not applicable**: R1 (no route or shape change; contract test unchanged), R2, R3 (no data),
  R4 (the stream contract is unchanged; only the page's reading of it changes, covered by R8 and
  `api.test.ts`), R5 (no setting), R9 (no route or network rule change; new files under the
  already-public `/assets/*`, checked from a phone in `network.test.ts` and e2e), R10, R11, R12,
  R13 (page weight is covered by the font budgets), R14, R15.
- **Rollback**: installing 0.5.0 again just serves the old page; there is no data or schema; the
  old page ignores the `llm-gateway.theme` key. Fully safe.

---

## Analyze (consistency check before building)

**Every user story has tasks and tests**

| Story | Tasks | Tests / checks |
| --- | --- | --- |
| 1 A long answer reads like a page | T3, T4, T5, T7 | `check-styles` (rem, no italics), `markdown.test.tsx` (headings); hand: 60-75 characters, 17px, line height 1.6 |
| 2 Bigger phone text, the chat follows | T4, T5 (rem, `min-height`, 45em breakpoint), `text-scale` meta in T3 | `check-styles` (no `px` sizes, no root size, one breakpoint); hand: browser text size, 200%, 320px, Safari aA on iPhone |
| 3 Calm for a client; receipt line easy to read | T4, T5, T8 | `receipt.test.ts`, `icons.test.tsx`, contrast of `muted`/`warn-text` pairs; owner's look after T5 |
| 4 After Send I can tell it's working | T9 | `chat-status.test.ts`, `api.test.ts`; hand with a cold model |
| 5 Scrolling up isn't pulled down | T10 | `scroll.test.ts`; hand in Safari and Chrome (the `scrollIntoView` lesson) |
| 6 Branch visible without hover | T4 (CSS), T8 | hand on desktop; question 1 decides under which messages |
| 7 Screen reader: answer ready once | T9, T7 (`plainText`, headings), T11 (inert drawer) | `chat-status.test.ts`, `markdown.test.tsx`, `drawer.test.ts`; hand with VoiceOver on Mac and iPhone |
| 8 Dark mode just as calm | T4, T6 | `check-styles` on the dark and dark + more-contrast sets; hand |
| 8b Pick a theme once, remembered | T3 (boot), T6 (switch) | `theme.test.ts`, `theme-boot.test.ts`, `check-built-page` (boot before CSS); hand: reload, no flash, live System |
| 9 Nothing from the internet, works with Wi-Fi off | T3 | `check-built-page` (fixtures in `npm test`; real build in CI, `page` gate, pack-smoke), `test/web-page.test.ts` (CSP pinned, woff2 served), `network.test.ts`, e2e; hand: Network panel, Wi-Fi off |
| 10 Contributor rules | T2, T13 | `test/skills/check-styles.test.ts`, `test/skills/check-built-page.test.ts`; SKILL.md |

**Every success measure has a check**

| Measure (spec) | Where |
| --- | --- |
| Text pairs >= 4.5, borders/focus/selected >= 3, light and dark, no rounding | `check-styles` real-token case in `npm test` (also the more-contrast sets) |
| No outside URL in the built page; CSP unchanged | `check-built-page` (CI, `page` gate, pack-smoke); `test/web-page.test.ts` |
| Pack smoke fetches a font (200, `font/woff2`) and finds the OFL text | `scripts/pack-smoke.sh` (T3) |
| First-visit fonts <= 100 KB; tarball grows < 1 MB | `check-built-page` budgets; pack-smoke prints the tarball size, compared with 0.5.0 in the report |
| All existing suites pass | `quality-gates.sh verify`, e2e, pack-smoke |
| Hand-checked measures (line length, 200%, 320px, Wi-Fi off, theme, motion, forced colours, VoiceOver, everything that worked) | "How to test by hand" |

**Project rules respected**
- Layers: no gateway code touched; the page talks only through the existing API.
- CSP unchanged and pinned; no inline code; model output never HTML; phones on plain HTTP keep
  working (no new secure-context API).
- Named constants at the top of modules (`THEME_STORAGE_KEY`, `NARROW_QUERY`, status thresholds,
  `PRELOAD_FONTS` in the plugin, budgets in the check script); words as constants in the
  component that shows them.
- Pure functions for rules with unit tests (`receipt.ts` style); effects with block bodies.
- Claim only what the code checks: the status line says only what the page knows; the lock icon
  goes; the 10-second hint says "can" (question 2); a dropped connection reuses existing words.
- No `.env`, no keys, no new network exposure; no Playwright (spec).

**No new infrastructure or dependencies.** Two build-time font packages, justified above (the
alternative is committing binary font files by hand, kept as the T1 fallback). The Vite plugin
and the two check scripts are local code using Node built-ins. No icon or UI library, no CSS
framework, no browser automation.

**Risks**
- **Taste** (spec risk): handled by the owner's look after T5 and one round after the build.
- **Heavy large headings** (opsz frozen): T1 and T5 look at them; design's fallback is lighter
  weights (450 / 550), before the 2.4x larger opsz file.
- **Theme boot depends on a plugin and Vite internals** (`ctx.bundle` field names): T1 checks;
  the plugin fails the build rather than shipping without the script; `check-built-page`
  double-checks.
- **Two implementations of the theme rule**: pinned by `theme-boot.test.ts`.
- **Screen readers differ**; a full-answer announcement may be long: VoiceOver on Mac and iPhone
  in T14; fallback to the first paragraph is a one-function change.
- **Announcements are silent while the Devices dialog is open** (the page behind is inert):
  accepted; the answer is on screen when the dialog closes.
- **iPhone "bigger text"**: without Dynamic Type (out of scope in the spec), the iOS Settings
  text slider does not reach web pages; Safari's per-site text size (aA) and zoom do. Story 2 is
  met for browser text size and zoom; the hand check says so, and nothing claims more.
- **`<meta name="text-scale">`** support is unconfirmed: harmless if ignored; where supported
  (Chrome on Android) it does what story 2 asks, and the rem layout is built for it.
- **No browser tests**: logic in pure functions; the layout is hand-checked; the Chrome-only
  `scrollIntoView` lesson is why the hand check covers Safari and Chrome (the new scroll code sets
  `scrollTop` instead).
- **Overlap with F2 and F4**: both touch `ChatView`; this lands first (spec decision 7).
- **Quality gate, CI and skill edits** are owner-maintained tooling: small, named, approved at
  commit.

**Not covered on purpose**
- Markdown tables, quotes, nested lists, italics, clickable links (spec; tables are the suggested
  follow-up).
- Starter prompts, copy button on code, syntax colouring, settings page, app icon (spec).
- iOS Dynamic Type (`-apple-system-body`) and bundled fonts for other scripts (spec).
- Fallback metric faces, unless T1 measures a visible shift.
- Page `<title>` with the conversation name (design "not designed yet").
- A server-side theme setting or syncing the theme across devices (spec decision 4).
- Playwright or screenshot tests (spec).

---

## Decisions made in this plan (visible at H2; the owner may override)

1. Fonts through Fontsource devDependencies with exact pins; licences committed under
   `web/public/licenses/` and shipped in `dist/web/licenses/`.
2. `font-display: swap`, preload the two Latin files, no fallback metric faces unless T1 measures
   a visible shift.
3. Theme: a hashed classic boot script injected by a local Vite plugin; tokens by `data-theme`
   always resolved to light or dark; `localStorage['llm-gateway.theme']`.
4. Add `<meta name="text-scale" content="scale">`.
5. Code blocks are always focusable (not only when they overflow).
6. A connection that drops after the answer started is shown as a failed answer with the page's
   existing unreachable words, not as "Not sent", and the text is no longer put back in the box
   (today's behaviour leads to a duplicate question). A bug fix; no data or contract change.
7. A `page` gate in `quality-gates.sh` and a CI step, rather than a separate frontend gate script.

## Questions for the owner (from design.md), with recommendations

1. **Branch under your own messages, or under answers only?** Recommended: **answers only.**
   Why: story 6 says "branch from an answer"; branching at a question copies a question with no
   answer, which the page then can't do anything useful with (there is no regenerate); and it
   halves the always-visible buttons. Nothing is lost: the API and `llm fork` still fork from any
   message. The plan builds answers only (T8); keeping both is a one-line change.
2. **Keep the 10-second waiting hint?** Recommended: **keep it.** Why: a cold model on a 16 GB
   Air commonly takes several seconds, which is exactly when people think it froze; the sentence
   is general and true ("can take longer"), claims nothing about this request, and is not
   announced. The plan builds it (T9).
3. **First build as the rendered font check, or a static sample page first?** Recommended: **the
   real build, looked at early**: after T5 (fonts, tokens, restyle; before any behaviour work) the
   builder shows the owner screenshots and a character count, with one round of tweaks there; the
   spec's round after the full build stays. Why: a static sample would be a second page to build
   and keep in sync and would not show the real answer formatting; T1 already renders the fonts
   in the real build, and the early look catches a font or weight problem before the remaining
   tasks build on it.

---

## Done when

- T0-T14 complete; `spike.md` answers F1-F6 and its decision table was applied.
- `quality-gates.sh verify`: typecheck 0 errors; unit, cli, int Postgres and int SQLite at
  baseline plus the new tests, no new failures, nothing skipped that ran before; OpenAPI fresh
  (untouched); drift clean (untouched); format clean; diff guard clean or justified; `page` gate
  PASS.
- `test/contract.int.test.ts` unchanged and green; `git diff docs/openapi.json src/` is empty.
- `node .claude/skills/frontend-production/scripts/check-built-page.mjs dist/web` exits 0;
  `check-styles.mjs` exits 0 on `web/src/styles/`.
- `npm run pack:smoke` passes, including font, boot script, licence and outside-URL checks; the
  tarball size is reported against 0.5.0 (under +1 MB).
- `bash scripts/e2e.sh` passes in both modes, including the font checks.
- `docs/images/receipt.png` retaken; README, CHANGELOG, agent-skills doc and skill files updated;
  CLAUDE.md and roadmap "Next" lines added and other CLAUDE.md edits drafted, for the owner's
  approval at commit.
- The hand checklist below done in both modes, Safari and Chrome on the Mac, and a phone, with
  results noted in the build notes (anything not done is listed as not done).

## How to test by hand

Before: `npm run build && (cd cli && npm run build)`, Ollama running with `llama3.2:3b`.
Single-user: `npm run dev:single` then `llm open`. Server: `docker compose up -d redis postgres`,
`npm run db:migrate`, `npm run dev`, a key from `npm run key:create`, then `llm open`.

**Look and reading (Safari and Chrome on the Mac)**
1. Ask "Explain how compound interest works, with a heading, a list and a short code example."
   Headings are serif, body is Atkinson, code is the system monospace; nothing is italic.
2. Count characters on three full lines of a paragraph: average 60-75. Body text is 17px at
   default size (DevTools computed style).
3. Raise the browser's default text size (Safari Settings > Websites > Page Zoom / Chrome
   Settings > Appearance > Font size): text and the column grow together; nothing clips.
4. Zoom to 200%, then a 320px-wide window (responsive mode): one column, the drawer layout, no
   sideways scrolling except inside code blocks.

**Theme**
5. Appearance: Light, Dark, System each apply at once. With System, change macOS Appearance:
   the page follows live.
6. Set macOS to Dark, choose Light, reload with cache disabled and "Slow 4G" throttling: no dark
   flash. Reload normally: the choice is kept. The model picker's menu follows the chosen theme.
7. In a private window: the switch works; after closing and reopening, System again; no error.

**System settings**
8. Reduce motion on (macOS Accessibility > Display): on a narrow window the drawer appears at
   once; the status dot doesn't pulse; Jump to latest jumps instantly.
9. Increase contrast on: muted text and field borders get stronger; your message and code blocks
   get an edge.
10. Chrome DevTools > Rendering > Emulate `forced-colors: active`: every button, field, the
    selected conversation, the focus ring, the drawer edge, the dialog edge and the QR stay
    visible.

**Behaviour**
11. Unload the model (`ollama stop llama3.2:3b`), send a message: "Waiting for the answer to
    start…", a counter from 3 s, the hint at 10 s, then "Writing…", then the footer row.
12. During a long answer, scroll up: the view stays; "Jump to latest" appears; pressing it goes to
    the end and focus lands on the conversation.
13. Branch from here is visible under answers without hovering (per question 1), disabled while
    answering; it creates a branch and the info banner says the original is unchanged.
14. Stop during an answer: status line goes, focus in the message box, the saved part shows "This
    answer was cut off before the end."
15. Quit Ollama and send: banner with the gateway's message; "Not sent. Your message is back in
    the box."; the text is in the box.
16. Stop the gateway mid-answer (Ctrl+C in its terminal): the banner says "The assistant isn't
    running." with its hint; the text is not put back in the box; after restarting and reloading,
    the conversation shows the question once with the saved part.

**Keyboard and VoiceOver (Cmd+F5)**
17. Tab from the top: skip link first; it moves to the message box. Tab order follows design
    "Accessibility"; every focus shows the ring.
18. Narrow window, drawer closed: Tab never enters it. Open it: focus on New chat, Escape closes,
    focus back on the menu button. Pick a conversation: focus on the chat title.
19. Phones & devices: focus on the title, Tab stays in the dialog, Escape closes, focus returns.
    "Loading…" shows before the list; an expired QR code is announced.
20. VoiceOver: send a message; hear "Waiting for the answer." once, nothing while it writes, then
    "Answer ready." and the answer once. Rotor > Headings lists the answer's headings. A code block
    is reachable by Tab and announced as "Code, <language>".

**Offline and network**
21. DevTools Network, filter `-domain:localhost -domain:127.0.0.1`: zero requests on load and
    during a chat. The font files show `font/woff2` and come from `/assets/`.
22. Wi-Fi off on the Mac, reload: the page and fonts work (served by this computer).

**Phone (single-user, `llm start --phone`, iPhone Safari on the same Wi-Fi)**
23. Pair with the QR code. Fonts load; text is comfortable; targets feel 44px; the drawer opens
    from the menu, closes on the scrim and on Close; the receipt line wraps under the answer and
    says "On your computer".
24. Safari aA: larger text: the chat follows without breaking. Note: the iOS Settings text slider
    does not apply to web pages (Dynamic Type is out of scope).
25. Copy receipt over plain HTTP: the select-and-copy way works and the result is spoken by
    VoiceOver.
26. The theme on the phone can differ from the laptop's.

**Everything that worked before (both modes)**
27. `llm open` sign-in, phone pairing, streaming, Stop, rename, delete, branch, model picker,
    Back up (single-user: "File: <path>"; server: the pg_dump hint), devices list and removal,
    Copy receipt, sign out. Server mode: the receipt line says "On the assistant's server".
28. A Hindi answer (ask "Say good morning in Hindi"): Devanagari shows in the device's font,
    the rest in ours.

## Approval (owner, 2026-12-06, gate H2)

Plan approved, including the two bug fixes found while planning (dropped connection treated
as "Not sent"; focus lost on the first message of a new chat).

1. Branch: **under answers only.**
2. Waiting hint after 10 seconds: **kept.**
3. Look check: **the real build, looked at early.** After T5 the builder stops and shows the
   owner screenshots (light and dark, desktop and phone) and a characters-per-line count; one
   round of tweaks there, then T6 onward. One more tweak round after the full build.

The plan's own choices (Fontsource pins, swap + preload, the theme boot script via the Vite
plugin, `meta text-scale`, code blocks always tabbable, a `page` gate) stand as written.

## Build notes

- **T0 extra hits** (outside the plan's file list): `cli/src/format.ts` and `cli/src/repl.ts` use
  🔒/⚠ in the CLI: out of scope (web only), left as they are. The README's "🔒 On this computer"
  and `scripts/screenshot.mjs` (`.receipt-line`, `receipt.png`) are updated in T13.
  `pack-smoke.sh` took the first `.js` in the page as the app: fixed in T3 (picks the module
  script).
- **Fontsource pins: 5.3.0**, not the newest 5.3.1, which was published hours before T1; an
  exact pin on a release that had a day to settle. Both OFL-1.1.
- **Spike (T1)**: all of F1-F6 held in Chrome; results in `spike.md`. Safari is left for the
  owner's look after T5. Latin pair: 84.5 KB (budget 100 KB).
- **T2**: the real-styles case of `check-styles.test.ts` moves to T4, where `web/src/styles/`
  is created; adding it in T2 would have left `npm test` red between tasks. `check-styles`
  checks a pair under "more contrast" only when that block overrides one of its two tokens
  (otherwise it is the base pair again and would be reported twice). Colour tokens must be hex
  or `var(--color-*)`, so the script can compute them; `color-mix()` outside `tokens.css`
  counts as a colour literal (it makes a colour no pair checks).
- **T3**: `web/vite.config.ts` imports `./page-head.ts` with its extension and
  `web/tsconfig.json` sets `allowImportingTsExtensions` (it never emits): Vite 8 warned that the
  extensionless import will break with its coming native config loader. Pack smoke: tarball
  420 KB.
- **T4**: `dialog::backdrop` gets the scrim in `tokens.css` for both themes. The sizes `:root`
  block comes before the `prefers-contrast: more` block: same weight, so the 3px ring and 4px
  bar must come later to win. Hand look moved into the T5 screenshots.
- **T5 (look, before the owner's round)**: `spikes/web-design-refresh/look.mjs` (throwaway
  gateway, a real llama3.2:3b answer, headless Chrome, 2x screenshots in `look/`). It sets
  `RATE_LIMIT_MAX=1000`: with the default 20 a minute, the page's own requests on 5-6 reloads
  in a minute got "Rate limit exceeded" (outside this feature's scope; noted for the owner).
  Characters per full line at `--measure: 38rem`: **81 on average (76-85)** at desktop, 44 at
  390px. Above the 60-75 target: Atkinson Hyperlegible Next is narrower than the design's
  0.5em-per-character estimate. Owner's call in the tweak round. The receipt place icon waits
  for T8 (the emoji is still in the words until then); the chevron is in.
- **Owner's look (tweak round after T5, 2026-12-06)**: owner asked for no green, a bigger
  message box with Send aligned, and a better model picker, from reference sites. Research in
  `research-composer.md` (one researcher; its hand-computed contrast was re-run with
  `check-styles` on all four candidate sets: all pass). Owner chose: **ink** accent, **one box
  with Send inside**, **model picker in the box as a quiet pill** (native select; stylable list
  on laptops where supported). Built: tokens (5 values per theme), `ChatView.tsx` (picker moved
  from header to the composer row; round Send/Stop with `aria-label`), `icons.tsx` + test
  (`arrowUp`, a design change approved here), `chat.css`/`layout.css` (box, pill, one-row phone
  header). Characters per line now 78.6 at desktop (38rem kept; the width question is still
  open with the owner).
- **Owner, 2026-12-06**: `--measure` **34rem** (38rem measured 79-81 characters a line, above
  the 60-75 target; 34rem estimated about 72, outside design's 36-40rem range by the owner's
  choice). Headings kept as designed. Continue with T6.
- **T6**: `applyTheme` added to `theme.ts` (choice -> `data-theme`, tested). The switch draws
  the checked and focused states on the span after each radio (`input:checked + span`), so it
  needs no `:has()`. `ThemeSwitch.test.tsx` (static markup: one group, three radios, hint tied
  by `aria-describedby`) is extra to the plan. Hand check scripted in
  `spikes/web-design-refresh/theme-check.mjs` (headless Chrome): first visit System, live
  device change, Light/Dark saved, reload keeps it, System removes the key, arrow keys move the
  choice: 7/7 pass. Safari not checked (owner).
- **Owner, 2026-12-06 (after T6)**: the theme switch shows **symbols only**: sun, moon and the
  computer icon for System (the computer icon is reused from the receipt set). Each option's
  word stays as its accessible name (visually hidden) and as a tooltip; the legend
  "Appearance" and the hint stay for screen readers only. Icons `sun` and `moon` added to the
  set (a design change approved here). Browser check 7/7 still passes.
- **T7**: `plainText()` added to `markdown.tsx` (used by T9's announcement), tested. The gate
  reports one "disappeared" unit test: `markdown: the common formatting > code blocks keep
  their text exactly, with the language` was renamed to `... reachable by keyboard and named
  by language`; same text assertion plus the new attributes, nothing weakened. The full verify
  run at this point: int 104 and sqlite 101 pass, no new failures.
- **T8**: `receiptIcon()` (computer / home / globe) and `receiptLine()` without emoji. The gate
  reports one "disappeared" unit test: `one line: named from where the reader is` was renamed to
  `... , no emoji`; same five cases, the expected strings lose the emoji by design. The footer
  row is `.answer-footer` (flex, wraps; Branch pushed to the end with `margin-inline-start:
  auto`), rendered by `ReceiptLine` with Branch passed as `end`, or alone for answers without a
  receipt. Branch: answers only, `disabled` while answering, `aria-label` per design; the old
  hover `title` is dropped (the name now carries the explanation, per the design's wording table). The receipt
  card got its "Privacy receipt" title (design 4.10). The CLI keeps its own emoji (out of
  scope); the README's "🔒" example is T13. Screenshots retaken (`look/`): one row on desktop,
  Branch on its own line at the end on 390px.
- **T9**: `api.send` calls `onOpen` once it has the 200; a read that breaks after that throws the
  existing `unreachable()` ApiError (an AbortError still passes through for Stop). New
  `api.test.ts` (stubbed `fetch`) and `chat-status.test.ts`. Two small differences from the plan:
  the phase is derived (`answer === ''` is waiting) instead of stored in `Streaming`, which only
  gained `startedAt`; the "Not sent" flag lives in `ChatView` next to the draft it describes, not
  in `App`. The answer's footer row is replaced by the status line while it is written (the
  streaming answer has no receipt or Branch yet, so nothing is hidden). Focus moves to the field
  after Send by click, after Stop, and when the answer ends while Stop had focus.
  **Found and fixed (owner, 2026-12-06, outside the approved plan):** after Stop the gateway saves
  the part a moment after the page hears the end, so the page's reload could miss it until the
  chat was opened again (old behaviour). `answerStillSaving()` (tested) makes the page look again
  every 0.5 s for up to ~2 s, only when text arrived and the transcript still ends with the
  question, and never over another conversation the person opened meanwhile. Browser check
  `spikes/web-design-refresh/status-check.mjs`: 17/17 (waiting, writing, Answer ready, Stop with
  focus and the cut-off part shown, refused with "Not sent" and the text back, gateway killed
  mid-answer: unreachable banner, text not put back, no "Not sent"). Focus after the first
  message of a NEW chat is still lost: the view remounts when the chat gets its id (T11's
  `viewKey`). Full verify: unit 277, int 104, sqlite 101, openapi, drift, page all pass; the
  unit WARN is the two renamed tests from T7 and T8.
- **T10**: `scroll.ts` (`isAtEnd`, `shouldFollow`, `scrollBehavior`) and `scroll.test.ts`. The
  list follows in layout effects (`open` on a new `detail.id`, `send` on a new `startedAt`,
  `text` on new answer text or a changed message count). Found in the browser check: judging
  "was the reader at the end" from the last scroll event pulled a reader who had just scrolled up
  back down (the event can come a frame after the text). It is now judged from the live
  `scrollTop` against the list height before the new text. The list is a region labelled
  "Conversation" with `tabIndex={-1}`; its focus ring is drawn inside the box. Browser check
  `spikes/web-design-refresh/scroll-check.mjs`: 13/13 (opens at the end; pill when scrolled up,
  never over the composer, just before it in Tab order; Send goes to the end; a reader above
  stays put while text arrives; Jump scrolls, focuses the list, pill goes; instant under Reduce
  motion). The header title ending mid-word in the screenshot is the gateway's 60-character
  automatic title, not the page.
- **T11**: `drawer.ts` (`drawerState`, `closesOnKey`, `devicesReturnTarget`, `NARROW_QUERY`
  pinned to layout.css by a test) and `drawer.test.ts`. `viewKey` replaces the id key: it
  changes when the person picks another conversation, starts a new chat, or branches; the
  first message of a new chat no longer remounts the view (focus, status line and a refused
  message's text stay). App moves focus after React draws (`focusAfterRender`), so an element
  that was inert can take it. Rename also gained: text selected on start, Escape cancels, Save
  disabled while empty, the field reset on cancel. The Devices panel is a native `<dialog>`
  (`showModal()`, `close` event to App), with its own status element, which already says
  "This code has expired." (T12 makes "New code" primary). Device-row buttons no longer wrap
  on a phone. Browser check `spikes/web-design-refresh/focus-check.mjs`: 24/24 (skip link
  first and focusing the box without changing the address; a refused and an answered first
  message in a new chat; title focus after picking; rename; the dialog: modal, title focus,
  Tab never reaches the page, Escape, focus back; the phone drawer: inert when closed, focus
  to New chat, Escape / scrim / Close back to the menu button, picking to the title; the
  dialog from the drawer returns focus to the menu button). In Chrome, Tab past the dialog's
  last control goes to the browser's own toolbar (headless reports `<body>`), never the page.
  Seen, not changed (older behaviour): a first message refused in a new chat leaves an empty
  "Untitled" conversation, because the page creates the conversation before sending.
- **T12**: `noteFor` (tested) for the notes. App: the list's first load has its own state
  (loading / ready / failed; later reloads keep the list and use the banner), Load more is
  disabled with "Loading…" while fetching, `openingId` (set when the person picks another
  conversation, cleared when it loads) instead of `detail?.id !== activeId`, which would also
  have shown "Opening…" for a new chat between its creation and the answer. While opening, the
  title and the message area say "Opening…" and the old messages and Rename/Delete are hidden.
  The signed-out page has the `<h1>`, two `<h2>` steps and the new footer; the loading page is a
  `role="status"`; the backup hint reads "File: <path>". `ListState` lives in `Sidebar.tsx`.
  The list's words sit in the list item itself, without a role (a role would break the list).
  Devices: "Loading…" until the first good load, "Nothing signed in." only after it, "New
  code" primary once the code expired. Browser check `spikes/web-design-refresh/states-check.mjs`
  (slow and failing requests made real with the DevTools Fetch domain): 18/18. One earlier run
  timed out waiting for the first conversation to open and did not repeat (timing, recorded).
  Not browser-checked: the expired code (5 minutes) and the `error` note (only older rows have
  it); both are unit-tested or in the hand checklist. Unit tests now 291.
- **T13**: `scripts/screenshot.mjs` emulates the light theme, waits for `document.fonts.ready`
  and scrolls to the end, so the whole receipt card (down to "Saved", which the README's alt
  text names) is in the picture; `docs/images/receipt.png` retaken. README: the receipt line
  example without the emoji and with the icon explained, and one paragraph on the bundled
  fonts (OFL 1.1) and the checked built page. CHANGELOG "Unreleased". `agent-skills.md` and the
  feature skill name `frontend-production` and the `page` gate (`backend-production/SKILL.md`
  already did since T3). CLAUDE.md and the roadmap have the one-line "Next" entry; the longer
  CLAUDE.md text is in `claude-md-draft.md` for the owner. `bash scripts/e2e.sh`: 196 passed,
  0 failed (both modes). `npm run pack:smoke`: passed.

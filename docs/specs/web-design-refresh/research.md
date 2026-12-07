# Research summary: web-design-refresh

Two research files, 2026-12-06. Read them for sources; this is the short version for the
product, designer and architect roles.

- `research-fonts.md`: fonts and how to ship them.
- `research-visual.md`: audit of today's page, reading comfort, chat layout patterns,
  accessibility, warm palettes.

## Facts the decisions depend on

**Fonts**
- Every candidate (Source Serif 4, Literata, Newsreader, Fraunces, Inter, IBM Plex Sans,
  Source Sans 3, Atkinson Hyperlegible Next, JetBrains Mono, IBM Plex Mono) is SIL OFL 1.1,
  so it may ship inside the MIT npm package; the OFL text should ship with the fonts.
- A full serif + sans + mono set, Latin only, is about 100-140 KB; body italic adds 30-50 KB
  (the answer renderer uses bold; italic only for the answer note).
- System fonts cost 0 KB, but `ui-serif` exists only in Safari, so serif headings would differ
  by browser.
- No server change is needed: the CSP's `default-src 'self'` allows same-origin fonts, Vite
  already emits assets as files (`assetsInlineLimit: 0`), `@fastify/static` serves `.woff2` as
  `font/woff2` with a one-year immutable cache, and `files` already includes `dist/web`.
- Fontsource CSS uses `font-display: swap`; own `@font-face` rules with copied woff2 files are
  the certain way to control `font-display` and `size-adjust`. Unchecked: whether Vite 8
  resolves a package path in CSS `url()`.

**Today's page (audit)**
- Already close to the direction: warm-ish neutrals, deep green accent `#2f5d50` (6.99:1),
  light and dark by OS setting, a global focus ring, phone drawer and safe areas.
- Contrast failures (checked with a script): white on the dark-mode Stop button 2.79:1;
  muted text on hover background (light) 4.20:1; field borders 1.2-1.4:1 (needs 3:1 where the
  border is the only cue).
- Missing: `prefers-reduced-motion`, `prefers-contrast`, `forced-colors`; body is `15px` (does
  not follow text-size settings); the whole message list is `aria-live`, re-announcing every
  streamed piece; the closed phone drawer stays in the tab order; the Devices dialog has no
  focus handling or Escape; "Branch from here" is hidden until hover on desktop; the chat
  scrolls to the end on every piece even while the user reads older messages.

**Reading comfort**
- 45-90 characters per line (66 a common target), body at least 16px, line height about 1.5,
  visible paragraph spacing. Today: 15px/1.55 in a 780px column (estimated ~100 characters).

**Layout patterns (patterns only, nothing copied)**
- User turn in a tinted block, assistant as open near-full-width text, a short row of actions
  and metadata visible (not hover-only) under the answer: fits the receipt line.
- Specific status wording while generating, instead of a bare "…"; starter prompts in the
  empty state; do not auto-scroll while the reader looks at older messages.

**Palettes**
- Radix `sand` (warm gray) and `green` scales exist with roles per step, but guarantee APCA,
  not WCAG 2; Radix green 11 on sand 2 is 4.48:1 (fails AA). Every chosen pair must be computed.
- Tokens can stay as today (`:root` + dark media query) or use `light-dark()` (widely
  available); no new tooling needed.

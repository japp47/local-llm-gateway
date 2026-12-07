---
name: frontend-production
description: Visual and accessibility standards, plus automatic checks, for this repo's web chat page (React + Vite in web/, served by the gateway under a strict CSP to everyday, non-technical users, on desktop and on phones over plain HTTP). Use whenever you add or change anything a person sees on the web page (components, styles, tokens, words on screen, icons, fonts, index.html, the theme), even for a "small tweak". Runs alongside backend-production, whose baseline and gates still apply.
---

# Production web page work in local-llm-gateway

The page is the product for people who will never open a terminal. A visual regression means
text someone can't read, a button they can't reach on a phone, a theme that flashes, a font
that phones home, or a screen reader that talks over itself. The goal of every change:

> **A change that uses the design system as it is, reads well in light, dark and high
> contrast, works by keyboard, screen reader and a 390px phone, loads nothing from the
> internet, and is proven by the checks below, not by eye alone.**

The design system lives in `docs/specs/web-design-refresh/design.md` (tokens, type, spacing,
every screen and state). Read the sections you touch; this skill does not repeat the values.
Facts about the repo (commands, CSP, phone access) live in `CLAUDE.md`.

| Read | When |
|---|---|
| `docs/specs/web-design-refresh/design.md` | any visual change: tokens 1.1-1.5, type 2, spacing 3, the screen you touch in 4 |
| `references/hand-checks.md` | before calling a visual change done: what no script can check |
| `.claude/skills/backend-production/SKILL.md` | always: baseline, gates and report shape are shared |

Scripts (run from the repo root, Node built-ins only):

| Command | Does |
|---|---|
| `node .claude/skills/frontend-production/scripts/check-styles.mjs web/src/styles` | contrast of every token pair in every theme, colour literals outside `tokens.css`, italics, px font sizes, root font size, breakpoints |
| `npm run build && node .claude/skills/frontend-production/scripts/check-built-page.mjs dist/web` | the built page: nothing from another host, no inline code, theme boot script first, font preloads, font budgets, OFL licences |

Both print `[rule] file:line` and a plain fix; `--json` for tests. Exit 0 clean, 1 findings,
2 could not run. `npm test` runs `check-styles` on the real styles; CI, pack-smoke and the
`page` gate of `quality-gates.sh` run `check-built-page` on the real build.

---

## Workflow

1. **Read** the design sections for what you change, the component and its test, and one
   neighbouring component (copy the house style).
2. **Baseline:** `bash .claude/skills/backend-production/scripts/quality-gates.sh baseline`.
3. **List the states first** for a new or changed screen: normal, empty, loading or slow, error,
   phone, with the exact words (rule 7). Missing from `design.md`? Ask, don't invent.
4. **Implement** with tokens only. A new colour is a design change: add it to `tokens.css` in
   all four blocks and its pairs to `contrast-pairs.json` (or `decorative` with a reason).
5. **Verify:** `check-styles`, `QG_FAST=1 ... verify` while iterating, then the full `verify`
   (it includes the `page` gate), then the hand checks for what you touched.
6. **Report** like `backend-production`, plus: screenshots in light and dark at desktop width
   and 390px for any visible change, and which hand checks you did and did not do.

---

## Rules for every screen

1. **Tokens only:** colours (`--color-*`), type roles, spacing, radii from `design.md`. A new
   colour or size is a design change with its contrast pairs added.
2. **Contrast,** in light, dark and both under `prefers-contrast: more`, WCAG formula, never
   rounded: text at least 4.5:1; field borders, focus ring, selected states at least 3:1.
   `check-styles` enforces it from `contrast-pairs.json`; a new pair goes in that file.
3. Never put muted text on a fill darker than `--color-hover`; never use `--color-line` as the
   only edge of a control.
4. **Sizes:** text in `rem`/`em`, unitless line heights, `min-height` not `height`; reading
   text 1.0625rem at 1.6 in a column of about 60-75 characters; UI text at least 1rem. Never
   set a font size on `html`/`:root` (it overrides the reader's own setting).
5. **Type:** serif for page, dialog and answer headings only; sans for everything else; system
   monospace for code. No italics.
6. **Targets:** 44px on phones; at least 24px (prefer 32-36px) on desktop. Actions are
   visible, never hover-only.
7. **States before building:** normal, empty, loading/slow, error and phone, with exact words;
   errors show the gateway's `message` and `hint`.
8. **Words** say what happened and what to do, in plain language. Status text claims only what
   the page knows; privacy text claims only what the code checks (`privacy-receipt.md`).
9. **Focus:** every interactive element shows the ring; dialogs and drawers move focus in,
   trap it, close on Escape and return it; nothing hidden is focusable; focus never lands on a
   removed element.
10. **Screen readers:** one polite status region per screen for progress; `role="alert"` only
    for problems; never make streaming or ticking text live. A live region must exist in the
    page *before* its text changes, or nothing is announced: render it empty, then fill it.
11. **Preferences:** respect `prefers-reduced-motion`, `prefers-contrast: more`,
    `forced-colors` and the light / dark / system choice in every new component. Anything that
    must stay visible uses a real border or outline, not a shadow (forced colours remove
    shadows); ghost buttons keep a `1px solid transparent` border.
12. **CSP and plain HTTP:** no inline code, no `style` attributes, no outside URLs (fonts,
    images, scripts); model output only as React elements, never HTML. Phones on Wi-Fi use
    plain HTTP, so every secure-context API (clipboard, service worker, crypto.subtle) needs a
    fallback or must not be used.
13. **Icons:** drawn SVG from the shared set (`web/src/icons.tsx`), `currentColor`, hidden from
    screen readers, always next to words or with an accessible name. No emoji as icons.
14. **Reuse** native elements (button, select, radio, dialog) and existing components before
    adding new ones; no UI or icon library.

Colour literals outside `tokens.css` fail the check. The one kind of exception is a colour
that must not follow the theme, stated on the line: `/* allow-colour: <reason> */` (the QR
code's white frame, so phones can scan it in dark mode).

---

## Anti-patterns to catch in your own diff

- A hex value, `rgb()` or named colour in a component stylesheet "just for this one".
- `outline: none` without a replacement ring; a focus style that is only a shadow.
- A button that appears on hover only; an icon button with no name.
- `height` on anything holding text; `px` font sizes; text that truncates without `title`.
- A live region created at the same moment as its text; streaming text inside a live region.
- A new font, image or script from a CDN; an inline `<script>` or `style=` "for speed".
- A layout that needs a second breakpoint: let it flow instead (one breakpoint, 45em).
- Emoji standing in for an icon, or colour as the only difference between two states.

## Checklist before "done"

- [ ] `check-styles` clean; new colours in all four blocks with their pairs
- [ ] `npm run build` + `check-built-page` clean (or the `page` gate in `verify`)
- [ ] web unit tests for logic you added (status text, scroll, theme, drawer focus)
- [ ] light, dark, desktop and 390px screenshots looked at
- [ ] the hand checks in `references/hand-checks.md` that apply, done or listed as not done

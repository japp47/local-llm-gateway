# CLAUDE.md drafts (for the owner to approve at the commit gate)

Proposed replacement text. Nothing here is applied to CLAUDE.md yet, except the one-line
"Next" entry already added under Phases.

## "Web chat" bullet (Architecture), add after "Tests pass `webRoot` = `test/fixtures/web`."

- Look (`docs/specs/web-design-refresh/`): all colours are tokens in
  `web/src/styles/tokens.css` (light, dark, and each under `prefers-contrast: more`), pairs
  listed in `contrast-pairs.json`; styles in `web/src/styles/` (base, layout, chat, dialog), one
  breakpoint `(max-width: 45em)` (`NARROW_QUERY` in `web/src/drawer.ts`). Fonts are bundled
  (Fontsource variable Literata + Atkinson Hyperlegible Next, OFL copies in
  `web/public/licenses/`). The theme (`data-theme` on `<html>`, `localStorage`
  `llm-gateway.theme`) is set before the first paint by `web/theme-boot.js`, a hashed classic
  script the `pageHead` Vite plugin (`web/page-head.ts`) puts before the stylesheet, with the
  font preloads; `theme-boot.test.ts` pins it to `theme.ts`. Pure page logic with unit tests:
  `chat-status.ts` (status line, send outcome, announcements, notes), `scroll.ts`,
  `drawer.ts`, `receipt.ts`. The Devices panel is a native `<dialog>`.

## "How we work" line, replace the first sentence

How we work (`docs/specs/agent-skills.md`): backend changes follow the `backend-production`
skill and web page changes the `frontend-production` skill (`.claude/skills/`;
`scripts/quality-gates.sh baseline|verify`, which includes the built-page `page` gate,
`scripts/diff-guard.mjs`, `check-styles.mjs`, `check-built-page.mjs`, tested in `test/skills/`).

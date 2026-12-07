# Spike T1: fonts and the page head (2026-12-06)

Probe: `spikes/web-design-refresh/probe.mjs` (headless Chrome over the DevTools protocol, the
built page's signed-out view, throwaway data folder). Raw output: `results.json`, screenshots
`case-*.png` in the same folder.

## Decisions

| Result | Decision |
| --- | --- |
| F1 Vite 8.3.8 emits every woff2 hashed under `assets/` and rewrites the package CSS `url()` | Fontsource packages as planned; no copied files |
| F2 Family names are `'Literata Variable'` and `'Atkinson Hyperlegible Next Variable'`; `font-display: swap`; Literata ships 7 subsets, Atkinson 2 | Use these names in the font stacks |
| F3 Each package's `LICENSE` holds the full OFL 1.1 text with the copyright line; no Reserved Font Name is declared | Licence copies equal the package files (`fonts.test.ts` checks equality) |
| F4 `transformIndexHtml` (`order: 'post'`) sees the emitted boot asset and font files in `context.bundle` through `names`; placeholders are replaced in the built HTML; the boot script lands before the stylesheet | Plugin as planned (`web/page-head.ts`) |
| F5 `npm run typecheck` passes with the CSS imports and `page-head.ts` in `web/tsconfig.json` | No type shims needed |
| F6 Chrome: each Latin font downloaded once (the preload is reused), zero requests to other hosts, layout shift 0 on a cache-disabled first load, theme attribute right in all 5 (saved choice, device scheme) cases, woff2 served `font/woff2` with `public, max-age=31536000, immutable` | Keep preload + `swap`; no fallback metric faces in v1 |
| Latin pair size: 52,496 + 33,996 bytes = 84.5 KB | Under the 100 KB budget |

## Versions

`@fontsource-variable/literata` and `@fontsource-variable/atkinson-hyperlegible-next` pinned to
**5.3.0** (published 2026-07-19), not 5.3.1: 5.3.1 was published a few hours before this spike
(2026-12-06 13:23 UTC). Same maintainers; neither package has install scripts.

## Emitted files (bytes)

| File | Size |
| --- | --- |
| literata latin / latin-ext / cyrillic / cyrillic-ext / greek / greek-ext / vietnamese | 52,496 / 42,656 / 28,068 / 9,728 / 19,252 / 12,192 / 11,408 |
| atkinson-hyperlegible-next latin / latin-ext | 33,996 / 19,092 |
| theme-boot | 851 |

## Not checked here (hand checks)

- Safari (Mac and iPhone): rendering, single download, no flash. Left for the owner's look
  after T5 and the hand checklist; Chrome results above.
- Throttled ("Fast 4G") first load on a phone: the gateway is on the same machine or Wi-Fi;
  headless Chrome measured layout shift 0 with the cache disabled.
- Literata at 20-32px: the bold title in `case-0.png` looks heavy at 700; the design uses 500
  for the largest heading. Judged in the T5 look.

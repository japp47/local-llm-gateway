# Spec: web design refresh

Status: approved (H1, owner, 2026-12-06). One change from the recommendations: a
Light / Dark / System switch is in v1 (decision 4).
Roadmap: not in `docs/product-roadmap-3.md` and not in the agreed order (F0-F5,
`docs/specs/oss-direction/direction.md`). The owner asked for it on 2026-12-06. It
restyles the web chat (0.2.0), its phone layout (0.3.0) and the receipt line (0.4.0).
Research: `research.md`, `research-fonts.md`, `research-visual.md` in this folder.

> **Placement, not a conflict.** Nothing here goes against a decision already made: no new
> features, no Open WebUI parity, no new infrastructure, the CSP stays as it is. It is new
> work inserted between F1 (done) and F2 `session-recovery`; decision 7 asks where it goes.
> If approved, the "Next" line in `CLAUDE.md` and the roadmap need one line (owner's edit).

## Decisions (owner, 2026-12-06, gate H1)
1. Fonts: **Literata (headings) + Atkinson Hyperlegible Next (body)**, about 85 KB.
2. Code font: **the system's monospace font**; only serif and sans are bundled.
3. Accessibility: **all fixes** listed in decision 3 below.
4. Light and dark: **a Light / Dark / System switch** (not the recommendation). System
   (follow the OS) is the default; the choice is saved in this browser only.
5. Behaviour: **visual plus the three small fixes** (Branch visible, no auto-scroll while
   reading, a status line). No starter prompts.
6. Skill: **rules plus automated checks**, tested in `test/skills/`.
7. Timing: **now, before F2 `session-recovery`.** The "Next" line in `CLAUDE.md` and the
   roadmap get one line for it (manager adds it with the build, owner approves at commit).

## Decisions already made (owner, 2026-12-05/06; not reopened here)
- Direction **"Calm & trustworthy"**: warm paper neutrals, serif headings, a clean sans for
  body text, a deep green accent, light and dark.
- **Fonts bundled and served by the gateway.** No Google Fonts, no CDN. The page works
  offline and the CSP stays `default-src 'self'`.
- **A `frontend-production` skill** is written from the approved `design.md` (like
  `.claude/skills/backend-production/`), so later UI work follows the same rules. In scope.
- Product direction: a free, open-source local AI server for Ollama that shows its work;
  everyday people first; no Open WebUI parity.

## Why
The owner's words: "change the UI design more better... use more good fonts and designs
colors and everything." Today the page works but looks like a developer demo: system fonts at
15px, text lines about 100 characters wide, a bare "…" while waiting, and three colour pairs
that fail contrast rules (`research-visual.md` Q1).

The page is now the product's face. The README's first picture is a screenshot of it
(`docs/images/receipt.png`), and phones open the same page. For a project whose promise is
"you can check what it did", the screen that shows the receipt should be calm, easy to read
and correct for people who use larger text, dark mode or a screen reader.

Honest limit: a nicer look proves nothing about privacy; the receipt does. The design's job
is to make the receipt and the answer easy to read, not to decorate them. Msty and Jan are
already known for polish (roadmap section 9); the aim is to stop looking unfinished, not to
win on looks.

**Why now:** F2 (Retry and Continue on the chat) and F4 (a privacy center page) both add
screens. Setting the visual rules and the skill first means they are built once, in the
new style, instead of restyled later.

## Who uses it
The wedges are audiences, not a gate. This feature favours the everyday audiences (A, B, D)
over developers (C).
- Wedge A (personal workspace): the main reader. Long answers on a laptop, quick questions
  from the phone on the sofa. Needs comfortable reading and a page that feels finished.
- Wedge B (private AI box for a small office): staff and clients see the screen. A calm,
  consistent page and a receipt line that is easy to read when shown to a client ("this
  never left the office"). Older staff benefit from text that follows their size setting.
- Wedge C (developers): small gain. Readable code blocks, scrollable by keyboard. They mostly
  use the CLI and API, which do not change.
- Wedge D (family records): parents and relatives on phones, often with larger text or
  weaker eyesight. Needs text that scales and strong contrast. Hindi and other non-Latin
  answers use the device's own font (see Risks).

## User stories
1. "A long answer reads like a page in a book, not a log file: comfortable size, not too
   wide."
2. "I made my phone's text bigger, and the chat follows it without breaking." (D)
3. "When I show the screen to a client, it looks calm and professional, and the line saying
   it stayed on this computer is easy to read." (B)
4. "After I press Send, I can tell it's working, not frozen, even when the model takes a few
   seconds to start."
5. "I scroll up to re-read something while it's still answering, and it doesn't pull me back
   down."
6. "I can see how to branch from an answer without hovering over it."
7. "My screen reader tells me when the answer is ready, instead of reading every fragment."
8. "At night, dark mode is just as calm and readable."
8b. "My laptop is in light mode, but I want this page dark (or the other way round). I pick
    it once and the page remembers it." (decision 4)
9. "Nothing on this page comes from the internet. It looks the same with the Wi-Fi off."
10. (Contributor) "When I build the next screen, the rules tell me which colours, sizes and
    checks to use, so it matches."

## What exists today (and what's different in ours)
Comparable apps (patterns from documentation and design systems; nothing copied):

| | Existing tools and guidance | Ours |
| --- | --- | --- |
| Turn layout | User turn in a tinted block, assistant as open, near-full-width text (Cloudscape, SAP design systems) | Already the same; keep it |
| Actions under an answer | Visible, not hover-only, about five at most (Cloudscape). Open WebUI: regenerate, fork, edit, copy, time (Open WebUI docs) | A receipt line under every answer, which none of nine tools checked ships (`oss-direction/research-competitors.md`); Branch made visible |
| While generating | Specific status wording, not "Processing..." (Apple HIG, Generative AI) | Today a bare "…"; v1 says only what the page knows |
| Scrolling | Don't auto-scroll while the reader looks at older messages (Cloudscape) | Today it always scrolls; v1 follows the end only when the reader is there |
| Empty state | Starter prompts (Apple HIG, Cloudscape) | Not in v1 (decision 5) |
| Fonts | Not researched for competitors | Bundled, served by the gateway; zero requests to the internet |

What is unique is not the look itself. It is that the look is built around the receipt, that
it fetches nothing from the internet (fitting "nothing leaves"), and that contrast and
"no external URLs" are checked by tests, not by eye.

What exists in our page today vs v1 (from `research-visual.md` Q1 and Q4):

| Area | Today | v1 |
| --- | --- | --- |
| Colours | Warm-ish greys, deep green `#2f5d50`, light/dark from the OS. Fails: white on dark Stop 2.79:1, muted on hover 4.20:1, field borders 1.2-1.4:1 | Warm paper neutrals and deep green, one named set for light and dark; every pair passes, checked by a test |
| Type | System sans at a fixed 15px, system mono, no serif | Bundled serif headings and sans body (decisions 1-2); body at least 16px and following the user's text size |
| Reading | 780px column (about 100 characters, estimated), paragraph gap 0.6em, answer "headings" are bold paragraphs | 60-75 characters a line, line height at least 1.5, clear paragraph gaps, real headings |
| Under an answer | Receipt line (emoji icons); Branch hidden until hover on desktop | Receipt and Branch in one quiet, visible row |
| While answering | "…", jumps to the end on every piece, whole list re-announced to screen readers | Status line, scroll that respects reading, status announced once (decisions 3, 5) |
| Phone | Drawer, 40px buttons, safe areas; the closed drawer stays in the Tab order | Same structure, restyled; 44px targets; closed drawer out of reach (decision 3) |
| Devices dialog | No focus handling, no Escape | Focus moves in, Escape closes, focus returns (decision 3) |
| System settings | No reduced motion, contrast or forced-colours support | All three respected |
| Rules for future UI | Backend skill only | `frontend-production` skill |

## Scope
In v1:
- **One visual system**: named colours for light and dark, a type scale, spacing and corner
  sizes, defined once. The designer picks the values within the direction above.
- **Bundled fonts** for the roles in decisions 1-2, Latin first; other scripts load only
  when an answer uses them. The font licence text (SIL OFL 1.1) ships in the npm package.
  Font files are used as published (no subsetting of our own), so the font names stay valid
  under the OFL.
- **No italic font files.** The only italic today is the "This answer was cut off" note; it
  gets a different style.
- **Every existing screen restyled**: loading, signed-out page, sidebar and phone drawer,
  chat header (title, model picker, Rename, Delete), messages and answer formatting
  (headings, lists, code, inline code, bold), the cut-off and failed notes, receipt line,
  details and Copy receipt, composer with Send and Stop, banners, the Phones & devices dialog
  with its QR code.
- **Reading comfort**: text sizes relative to the user's setting, body at least 16px,
  60-75 characters a line, line height at least 1.5, visible paragraph gaps.
- **Accessibility fixes**: per decision 3.
- **Light / Dark / System switch** (decision 4): System is the default and follows the OS
  as today. The choice is saved in this browser only (no server setting, no API change), so
  a phone and a laptop can differ. The page must not flash the wrong theme on load; the CSP
  forbids inline scripts, so how the saved choice is applied before the first paint is the
  architect's call. The designer places the control and words it.
- **Small behaviour fixes**: per decision 5. The status line says only what the page knows
  (sent and waiting, writing, stopped, failed, done). No invented stages, the same rule as
  the receipt: claim only what the code checks.
- **The `frontend-production` skill**, written after `design.md` is approved, in the form
  chosen in decision 6. It holds rules and checks; facts stay in `CLAUDE.md` and the design.
- **README screenshot** (`docs/images/receipt.png`) retaken after the change.
- Constraints: no API, database or CLI change; CSP unchanged; no new runtime dependency in
  the page; model output still never becomes HTML.

Not in v1 (and why):
- **New features** (search, export, regenerate, settings page, assistant gallery): this is
  a restyle. Each has its own place in the roadmap.
- **Markdown tables, quotes, nested lists, italics, clickable links in answers**: they need
  changes to the answer renderer, a security boundary (model output must never become HTML)
  with its own tests. Tables are the best next candidate: models write them often, and today
  they show as lines of `|` characters. Suggested as a small follow-up feature.
- **Starter prompts in the empty state**: decision 5. The Phase 2 assistant gallery will own
  that space.
- **Copy button on code blocks, syntax colouring**: new features; colouring adds size and a
  dependency for a small audience (C).
- **An icon library, logo or app icon**: the app icon belongs with the installable phone
  page (phone v2); the designer may replace the emoji with a few drawn icons, without a
  library.
- **iOS Dynamic Type (`-apple-system-body`)**: the evidence is mixed (a reported WebKit
  bug). Sizes relative to the user's setting already cover browser text size and zoom.
- **Bundled fonts for Devanagari and other scripts**: not researched; the device font is
  used.
- **Browser automation or screenshot tests (Playwright)**: the web chat spec already chose
  not to add that tool. Logic is tested as plain functions; the look is checked by hand.

## Success measures
Checked by tests or scripts:
- Every text colour pair, light and dark, is at least 4.5:1 (WCAG 2.2, computed from the
  colour values, no rounding). Field borders, focus ring and the selected conversation are at
  least 3:1. The three current failures are gone.
- The built page contains no URL to another host: no `http(s)://` in CSS `url()`, `<link>`
  or scripts, except plain text. The CSP header is byte-for-byte unchanged (contract test).
- The package smoke test fetches one font file from `/assets/` (200, `font/woff2`) and finds
  the OFL licence text in the package.
- Fonts downloaded on a first visit with an English chat: at most 100 KB (recommended set
  about 85 KB; 140 KB if decision 2 bundles all three roles). The packed npm tarball grows
  by less than 1 MB.
- All existing suites still pass: root unit and integration (Postgres and SQLite), `cli/`,
  web unit tests (renderer, stream parser, receipt text, phone, effects), the contract test,
  `scripts/e2e.sh` and the package smoke test.

Checked by hand (a checklist in the plan, on a MacBook Air in Safari and Chrome, and on a
phone):
- An answer paragraph averages 60-75 characters a line in a laptop-sized window at default
  text size. Body text is at least 16px by default and grows when the browser's text size is
  raised.
- At 200% zoom and at 320px width, nothing needs sideways scrolling except code blocks.
- With Wi-Fi off, the page shows the bundled fonts (after the gateway served them once).
  The browser's network panel shows zero requests to any other host.
- The theme switch: Light, Dark and System each work; System follows an OS change while the
  page is open; the choice survives a reload; no flash of the other theme on load.
- With Reduce motion on, nothing slides or fades (the drawer opens at once).
- In forced-colours mode (Windows contrast theme, or Chrome DevTools emulation), every
  button, field, the selected conversation, the focus ring and the drawer edge stay visible.
  With "increase contrast", muted text and borders get stronger.
- If decision 3 includes them: Tab never lands on the closed drawer; the Devices dialog takes
  focus, closes with Escape and gives focus back; VoiceOver says the status and the finished
  answer once, not each fragment; answer headings appear in the heading list.
- If decision 5 includes them: scrolled up during an answer, the view stays put and offers a
  way back to the latest; Branch is visible on desktop without hovering.
- Everything that works today still works in both modes: sign-in by `llm open`, phone
  pairing, streaming, Stop, rename, delete, branch, model picker, backup, devices, Copy
  receipt.

## Decisions for the owner
1. **Font pairing (serif headings + sans body).** Sizes are the Latin files, regular and bold
   in one variable file each. The readability notes are the designers' own claims, not
   tests.
   - **B: Literata + Atkinson Hyperlegible Next, about 85 KB (recommended).** The body face
     was designed for low-vision readers, which suits everyday people and older relatives
     (D). Literata was made for long reading on screens. The lightest real pairing. Cost:
     the sans has no Greek or Cyrillic, so a stray `π` falls back to a system font, and its
     letter shapes are distinctive. The designer shows it rendered before sign-off.
   - A: Source Serif 4 + Inter, about 97 KB. The safest, most familiar look and the widest
     script coverage. Cost: Inter is everywhere, so the page looks like many other apps.
   - C: Newsreader + IBM Plex Sans, about 101 KB. A newspaper feel; Newsreader is Latin only.
   - D: Fraunces + Source Sans 3, about 64 KB. The lightest; Fraunces is a "soft", display
     serif, the least calm of the four.
2. **Which roles use bundled fonts.**
   - **Serif and sans bundled, code font from the system (recommended).** Code is rare for
     everyday users and every system has a good monospace font. Saves 14-40 KB.
   - All three bundled: +14 KB (IBM Plex Mono) or +40 KB (JetBrains Mono); code looks the
     same on every device.
   - Only the serif bundled, sans and code from the system: about 50 KB. Native feel, but
     the body, which is most of what people read, then differs per device.
3. **Which accessibility fixes go in this feature.**
   - **All the ones research found (recommended):** the three contrast failures; text sizes
     that follow the user's setting; reduced motion, increased contrast and forced colours;
     a status announcement instead of re-reading the whole list; the closed drawer out of
     the Tab order; focus and Escape in the Devices dialog; real headings in answers; code
     blocks reachable by keyboard; 44px touch targets on phones (today 40px). Why: each is
     small, they are in the files being restyled anyway, and the new skill can't set rules
     the page itself breaks.
   - Visual ones only (contrast, text sizes, the three system settings); the behaviour ones
     in a later accessibility pass.
   - Contrast only.
4. **Light and dark.**
   - **Follow the OS only, as today (recommended).** It already works, needs no stored
     setting, and nothing to keep in sync between laptop and phone. Colours are named so a
     switch can be added later as a small change.
   - Add a Light / Dark / System switch. Helps people who want the page different from
     their OS. Costs a saved preference per browser, a control, and testing three states.
5. **How far the behaviour changes go.**
   - **Visual plus three small fixes (recommended):** Branch visible without hover; no
     auto-scroll while the reader is looking at older messages; a status line while waiting
     and writing. Why: each fixes something a person would read as "broken" or "frozen",
     and none needs an API change.
   - The same plus starter prompts in the empty state. Helps a first-time user begin, but
     the Phase 2 assistant gallery will replace them, and they need honest wording for small
     models.
   - Visual only. The smallest; keeps the frozen-looking "…" and the jumping scroll.
6. **What the `frontend-production` skill contains.**
   - **Rules plus automated checks (recommended):** contrast of the named colours, no
     external URLs in the built page, font and licence present in the package; the checks
     tested in `test/skills/` like the backend skill. Why: rules alone go stale; checks keep
     F2, F4 and later screens honest.
   - Rules and a manual checklist only.
7. **When to build it.**
   - **Now, before F2 `session-recovery` (recommended).** F2 and F4 add screens; built after
     the rules exist, they don't need restyling. The README screenshot gets updated once.
   - After F2, or after F4: keeps the agreed order, at the cost of restyling those screens.

## Risks and open questions
- **Taste is open-ended.** "More better" has no finish line. Mitigation: the owner approves
  `design.md`, one round of tweaks after the build, then ship.
- **Font loading.** The first visit may show a system font for a moment, then swap. How the
  page loads fonts (swap or optional, preload, fallback metrics) is the architect's choice;
  repeat visits use the one-year cache. Unchecked: whether Vite 8 resolves a package path
  inside CSS `url()` (`research-fonts.md` Q2).
- **Headings at large sizes.** The weight-only font files are tuned for text sizes; big serif
  headings may look slightly heavy. The files with an optical-size axis are about 2.4 times
  larger. The designer checks this rendered.
- **Other scripts.** Hindi (Devanagari) and others use the device font in all options, so a
  mixed-script answer mixes faces. Acceptable for v1; revisit if wedge D grows.
- **No browser tests.** Scroll and announcement logic can regress unnoticed. Mitigation: keep
  the logic in plain functions with unit tests (as `effects.test.ts` does), plus the hand
  checklist on Safari, Chrome and a real phone (the Chrome-only `scrollIntoView` bug from
  phone access is the reminder).
- **Overlap with F2 and F4.** Both change `ChatView` and add UI. Running them in parallel with
  this would conflict; decision 7.
- **Screen readers differ.** The announcement approach comes partly from practitioner
  articles, not standards; test with VoiceOver on Mac and iPhone.
- **Skill drift.** Keep facts (commands, files) in `CLAUDE.md` and `design.md`; the skill
  holds rules and checks only, as the backend skill does.

# Research: web-design-refresh (visual)

Date: 2026-12-06. Questions from: manager. Scope: the web chat page in `web/src` (React + Vite). Direction already chosen by the owner: "Calm & trustworthy" (warm paper neutrals, serif headings, clean sans body, deep green accent, light + dark). Fonts are covered in `research-fonts.md` (not touched here).

Method note: no browser or script runner was available, so every contrast ratio below was computed by hand from the WCAG 2.2 formula (relative luminance, ratio = (L1+0.05)/(L2+0.05)) and is good to about +/-0.03. A ratio within 0.1 of a threshold is marked "borderline"; re-check it with a tool before it goes into a spec. (Manager check, 2026-12-06: the three failures and the borderline Radix pair were recomputed with a script using the WCAG formula: 2.79, 4.20, 1.19, 4.48, and the accent 6.99, muted 4.99; all match.) WCAG does not round: "a computed 4.499:1 fails" ([Understanding 1.4.3](https://www.w3.org/WAI/WCAG22/Understanding/contrast-minimum.html)). Layout and size claims about the current page come from reading the CSS and components, not from measuring a rendered page.

## Questions
1. Audit the current page: palette, type, spacing, layout, WCAG 2.2 contrast of text, focus and borders.
2. Evidence for reading comfort of chat answers (line length, size, line height, spacing, code, lists, tables).
3. How comparable chat apps lay out conversations, and which patterns suit "calm, trustworthy" plus a receipt under each answer.
4. Accessibility requirements to keep or add, and what the code already does.
5. Warm "paper" palettes with a deep green accent that pass contrast, and how to define them as CSS custom properties.

## Summary for the product and architect roles
- The current page is already close to the chosen direction: warm-ish neutral background (#f7f7f5), deep green accent (#2f5d50, 6.99:1 on the page background), `color-scheme: light dark`, a global `:focus-visible` ring, a 16px phone composer, safe-area insets, and pinch-zoom allowed. Most text pairs pass AA (Q1, Q4).
- Measured failures in the current CSS (hand-computed): (a) white text on the dark-mode Stop button (`#fff` on `#e0807a`) is about 2.8:1; (b) muted text on the hover background in light mode (`.receipt-line:hover`, `.tag` in a hovered row) is about 4.2:1; (c) the border colour `--line` around the textarea, rename input and model select is 1.2 to 1.4:1 against its surroundings, far under the 3:1 that WCAG 1.4.11 expects when a border is the only cue for a field.
- Not present today: any `prefers-reduced-motion`, `prefers-contrast` or `forced-colors` rule; the body is `15px` (not `rem`), so it does not follow a user's browser or OS text-size setting; the whole `.messages` container is `aria-live="polite"`, which re-announces on every streamed delta; the closed phone drawer is only translated off-screen, so it stays in the tab order; code blocks scroll sideways with no keyboard path in older browsers (Q4).
- Reading comfort: sources agree on roughly 45 to 90 characters per line (66 as a target), body text of at least 16px, and line height of about 1.5 for long text (Q2). The current column is `max-width: 780px` at 15px; the resulting characters per line were not measured (estimate only, Q2). The Markdown renderer has no tables, blockquotes, italics, rules or nested lists, so those need no styling unless the renderer changes.
- Layout pattern most common in design systems and consistent with a calm receipt: the user's turn in a tinted container, the assistant's turn as open, near-full-width text, with a visible (not hover-only) row of actions and metadata directly beneath the answer. Apple's HIG says to show people what is shared and to put Retry-type controls near generated content (Q3). The current "Branch from here" button is invisible until hover on desktop, which conflicts with the visible-actions guidance.
- Palettes: Radix Colors gives ready warm-gray (`sand`) and `green` scales in light and dark with defined roles per step (Q5), but its contrast guarantee is APCA (Lc 60 and Lc 90), not WCAG 2 ratios. Computed here: Radix `green` step 11 on `sand` step 2 is about 4.48:1 (borderline, may fail WCAG 2 AA), and Radix border step 8 on step 1 is only about 1.9:1. CSS `light-dark()` and `oklch()` are both marked Baseline "widely available" by MDN, and the current CSS already sets `color-scheme: light dark`.

## Q1: Audit of the current page

Files read: `web/src/styles.css`, `App.tsx`, `ChatView.tsx`, `Sidebar.tsx`, `Banner.tsx`, `ReceiptLine.tsx`, `DevicesPanel.tsx`, `markdown.tsx`, `receipt.ts`, `web/index.html`, `src/routes/web-page.ts` (CSP).

### Palette (custom properties in `:root`; the dark set is a `prefers-color-scheme: dark` media block; no manual toggle)

| Token | Light | Dark | Used for |
| --- | --- | --- | --- |
| `--bg` | #f7f7f5 | #161615 | page |
| `--panel` | #ffffff | #1e1e1c | sidebar, inputs, receipt details, dialog |
| `--text` | #1d1d1b | #ececea | body |
| `--muted` | #6b6b66 | #a3a39d | labels, receipt line, tags, hints |
| `--line` | #e4e4df | #33332f | borders, ghost-button hover |
| `--accent` | #2f5d50 | #7fb8a6 | primary button, focus ring |
| `--accent-text` | #ffffff | #10201b | text on accent |
| `--user` | #eef3f1 | #22302b | user message, active conversation, info banner |
| `--code` | #f1f1ed | #2a2a27 | code background |
| `--danger` | #a3302a | #e0807a | delete, Stop button, errors |
| `--warn-bg / -line / -text` | #fff4e5 / #f0c27a / #8a5300 | #3a2c16 / #7a5a26 / #f0c27a | problem banner, "sent to internet" receipt |

Also hard-coded: `#fff` text on the Stop button, `rgb(0 0 0 / .4)` and `.35` overlays, `#fff` behind the QR image.

### Type, spacing, layout (from the CSS)
- Body: `15px/1.55` system stack (`-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif`), set in `px`. Everything else is in `rem`/`em` (so it is relative to the 16px root, not to the 15px body): title 1.05rem (16.8px), `.who` .78rem (12.5px), `.model`/`.receipt` .8rem (12.8px), `.tag` .72rem (11.5px), account row .85rem, `.small` .82rem, signed-out h1 1.6rem, answer "headings" 1.2em / 1.1em / (level 3 = body size, bold). Code `.9em` in `ui-monospace`. Phone composer 16px (to stop iOS zooming into the field).
- Spacing: message gap 14px; paragraph margin `0 0 .6em`; lists `.3em 0 .8em`, indent 1.4em; code block padding 10px 12px, margin `.4em 0 .8em`; page padding 16px; corner radii 5/6/8/10/12/14px (mixed).
- Layout: flex row; sidebar 260px with right border and `--panel` fill; main column; messages centred in `max-width: 780px`, composer `max-width: 812px`. Messages are not bubbles: a small "You" / "Assistant" label, the user text in a tinted block (`--user`, radius 12px), the assistant text as plain open text. Under the answer: optional italic note, a one-line receipt button (🔒 / ⚠ + text), a "Branch from here" ghost button (opacity 0 until hover on desktop, always visible when `hover: none` or width <= 720px). Empty state: one muted sentence, centred. Streaming: the answer text grows in place; before the first token the text is a literal "…"; the Send button turns into Stop; no animation.
- Phone (<= 720px): sidebar becomes a fixed drawer (`translateX(-100%)`, 0.2s transition, scrim), all buttons `min-height: 40px`, safe-area padding for header and composer.
- Receipt: one-line button in muted colour (warn colour when the answer left the computer); tap opens a bordered card with a label/value grid (7.5em label column) and a "Copy receipt" button.
- Markdown (`markdown.tsx`) supports: fenced code, headings (rendered as `<p class="heading">`, capped at 3 sizes), bullet and numbered lists (one level), paragraphs, inline code, bold, links shown as text. It does not render tables, blockquotes, italics, horizontal rules, nested lists or clickable links.
- CSP (`src/routes/web-page.ts`): `default-src 'self'; style-src 'self'; img-src 'self' data:`; there is no `font-src`, so fonts fall back to `default-src 'self'` (own-origin files only; no CDN, no `data:` fonts). This follows the CSP fallback rule and was not tested in a browser. Relevant to the fonts file.

### Contrast, text (hand-computed; AA needs 4.5:1 for normal text; text here is 11.5 to 17px, so none counts as "large")

| Pair (where used) | Light | Dark | Result |
| --- | --- | --- | --- |
| text on bg (body) | 15.74 | 15.30 | pass |
| text on panel (sidebar, inputs) | 16.88 | 14.11 | pass |
| text on user (user message, active conversation) | 15.06 | 11.63 | pass |
| text on code | 14.91 | 12.16 | pass |
| muted on bg (`.who`, `.note`, `.model`, receipt line) | 4.99 | 7.14 | pass (light is close to the limit) |
| muted on panel (receipt details labels, account, tags) | 5.36 | 6.58 | pass |
| muted on user (`.tag` in the active row, info-banner hint) | 4.78 | 5.43 | pass |
| muted on warn-bg (banner hint) | 4.93 | 5.34 | pass |
| **muted on `--line` (hover on `.receipt-line`; `.tag` in a hovered row)** | **4.20** | 5.00 | **light fails** |
| accent-text on accent (primary button) | 7.50 | 7.48 | pass |
| accent on bg (link-like use, focus) | 6.99 | 8.02 | pass |
| danger on bg / panel (Delete, errors) | 6.50 / 6.97 | 6.50 / 5.99 | pass |
| danger on `--line` (ghost Delete on hover) | 5.46 | 4.55 | pass (dark borderline) |
| `#fff` on danger (Stop button) | 6.97 | **2.79** | **dark fails** |
| warn-text on bg (internet receipt line) | 5.90 | 10.95 | pass |
| warn-text on `--line` (hover) | 4.96 | 7.67 | pass |
| text on warn-bg (banner message) | 15.5 | 11.44 | pass |

Disabled buttons (`opacity: .5`) are exempt ([1.4.3 exceptions](https://www.w3.org/WAI/WCAG22/Understanding/contrast-minimum.html)). The browser's default placeholder colour in the composer was not checked; it carries the "Enter to send, Shift+Enter for a new line" hint.

### Contrast, non-text (WCAG 1.4.11: 3:1 for what is needed to identify a control or show its state)

| Item | Light | Dark | Result |
| --- | --- | --- | --- |
| focus ring `--accent` vs bg / panel / user | 6.99 / 7.50 / 6.69 | 8.02 / 7.40 / 6.10 | pass |
| `--line` border vs bg / vs panel | 1.19 / 1.28 | 1.43 / 1.32 | below 3:1 |
| active-conversation fill (`--user`) vs sidebar panel | 1.12 | 1.21 | below 3:1; state is also shown by bold weight and `aria-current` |
| banner border (`--warn-line`) vs `--warn-bg` | 1.52 | 2.14 | not a control; text carries the meaning |

How 1.4.11 treats this ([Understanding 1.4.11](https://www.w3.org/WAI/WCAG22/Understanding/non-text-contrast.html)): visual information needed to identify a control must reach 3:1; a boundary is "only required when there is no other visual way"; for controls identified by visible text "a border ... is not required"; disabled controls are exempt. So the buttons are fine, but the composer textarea, the rename input and the model `<select>` have a boundary at about 1.2 to 1.4:1 and no other cue besides the placeholder/label; those are the fields the criterion points at.

### Focus indicator
One global rule: `:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px }`. It passes 3:1 on every surface above. WCAG 2.2 also has 2.4.11 Focus Not Obscured (AA: focus must not be hidden completely by author content, [Understanding](https://www.w3.org/WAI/WCAG22/Understanding/focus-not-obscured-minimum.html)); the closed phone drawer is not `display:none`/`inert`/`visibility:hidden`, only translated, so its buttons stay focusable off-screen (see Q4).

### Touch and click target sizes (computed from CSS, not measured)
Desktop button: 15px x 1.55 line height + 12px padding + 2px border is about 37px high. `.receipt-line` (no border, 2px padding, 12.8px x 1.55) is about 24px high. `.branch` is about 25px. `select.model` (not covered by the `font: inherit` rule, 2px padding) is probably about 21 to 25px. On phones every `button` gets `min-height: 40px`; the `<select>` does not. WCAG 2.5.8 needs 24 x 24 CSS px (with a spacing exception); Apple asks for 44 x 44 pt (Q4).

What it means for us: the page is a sound base; the redesign must fix three contrast items (dark Stop button, light hover muted text, field borders) and can keep the accent and focus ring values as a reference for what already passes. The single paragraph style, the plain "…" streaming placeholder and the hover-only Branch button are the main visual-behaviour gaps.

Unchecked: rendered pixel sizes, actual characters per line, the browser-default placeholder colour, behaviour at 320px width (header with menu, title, model, Rename, Delete may be crowded), and whether `DevicesPanel` traps focus or closes on Escape (no key handler or focus management appears in the code read).

## Q2: Reading comfort for chat answers

| Finding | Evidence | Source |
| --- | --- | --- |
| Line length: 45 to 90 characters average, including spaces | "Aim for an average line length of 45-90 characters"; for web layouts an "alphabet test" of 2 to 3 alphabets per line | [Practical Typography, line length](https://practicaltypography.com/line-length.html) |
| Same range, with 66 as the target for long text | US Web Design System: 45 to 90, 66 for long texts; greater line height tolerates a somewhat longer measure | [USWDS typography](https://designsystem.digital.gov/components/typography/) |
| WCAG AAA 1.4.8: no more than 80 characters per line (40 CJK), line spacing at least 1.5, paragraph spacing at least 1.5x line spacing, no justified text | AAA, so a target not a requirement; the mechanism may come from the browser | [Understanding 1.4.8](https://www.w3.org/WAI/WCAG22/Understanding/visual-presentation.html) |
| Research on screen line length: speed and preference diverge | Longer lines read faster (to about 10 in); users prefer about 4 to 5 in; one industry summary suggests about 100 characters for speed-focused content and about 55 for satisfaction-focused reading (Dyson and Kipping 1998 found about 55 characters per line easiest to read). Secondary summary of 1881 to 2002 studies, not the papers | [Human Factors International newsletter](https://humanfactors.com/newsletters/optimal_line_length.html) |
| Body size: 15 to 25px on the web | "On the web, the optimal size is 15-25 pixels" | [Practical Typography, point size](https://practicaltypography.com/point-size.html) |
| Body size: at least 16px for most text, smaller only for captions and footnotes | USWDS: effective size of at least 16px | [USWDS typography](https://designsystem.digital.gov/components/typography/) |
| A public-sector example: 19px body with 25px line height, 16px "small" with 20px | Values given for both desktop and small screens in the current GOV.UK type scale | [GOV.UK type scale](https://design-system.service.gov.uk/styles/type-scale) |
| Line height: 120% to 145% of the point size (print-oriented), or at least 1.5 for longer texts | Butterick: "between 120% and 145%"; USWDS: "at least 1.5" for longer texts, slightly less for long lines | [Practical Typography, line spacing](https://practicaltypography.com/line-spacing.html), [USWDS](https://designsystem.digital.gov/components/typography/) |
| Layout must survive users overriding spacing (AA): line height 1.5, paragraph spacing 2x font size, letter spacing 0.12, word spacing 0.16 | SC 1.4.12, Level AA | [Understanding 1.4.12](https://www.w3.org/WAI/WCAG22/Understanding/text-spacing.html) |
| Chatbot answers: short paragraphs (about 2 to 3 sentences), lists, bold, headers and white space for long answers; long streamed answers can overwhelm | Qualitative study, 9 participants, 8 chatbots, article dated 2026-04-17 | [NN/g, Less Chat, More Answer](https://www.nngroup.com/articles/less-chat-more-answer/) |
| Code and tables are exempt from reflow only where two-dimensional layout is needed; code is "not a blanket exception" | SC 1.4.10: no two-dimensional scrolling at 320 CSS px; data tables may scroll, but cells should still reflow where possible | [Understanding 1.4.10](https://www.w3.org/WAI/WCAG22/Understanding/reflow.html) |
| A scrolling code block should be keyboard-reachable | Chrome made scrollers without focusable children keyboard focusable by default in Chrome 132 (first announced for 130, then pushed back); before that, `tabindex="0"` was needed | [Chrome for Developers](https://developer.chrome.com/blog/keyboard-focusable-scrollers) |

Current values against these sources (computed, not measured on screen):
- Size and leading: 15px/1.55 is at the bottom of Butterick's range, below USWDS's 16px floor, and above the 1.5 line height. Paragraph spacing is `.6em` (about 0.6 x font size), below the AAA 1.5 x line spacing and below the 2x tolerance test; that test only requires the layout not to break when a user sets it.
- Line length: column `max-width: 780px` with a 15px proportional font. Latin text in a proportional sans commonly averages roughly half an em per character, which would give on the order of 100 characters per line on a wide screen and well under 50 on a 320 to 375px phone. This is an estimate, not a source and not a measurement; measure in the browser before setting a number.
- Code: `pre.code` scrolls horizontally (`overflow-x: auto`), has no `tabindex`, no wrap option, no copy button. Inline code is 0.9em with a tinted background.
- Lists: indent 1.4em, `.3em 0 .8em` margins, one level only. Tables: the renderer does not produce them (a model-written table shows as lines of pipe characters).
- Streaming: NN/g notes long incremental output can feel overwhelming; that is a qualitative signal for answer length and formatting, not a rule for streaming speed.

What it means for us: for the sources above, a measure cap near 66 to 75 characters, body at 16px or more (17px is the iOS body default but see Unchecked), line height about 1.5 and visible paragraph spacing are all within the cited ranges; the number to choose is a design decision. If tables or nested lists are wanted in the redesign, the Markdown renderer must change first.

Unchecked: the original Dyson papers (only secondary summaries read); the iOS body text size of 17pt and Material's 16sp (not fetched); whether 15px vs 16px changes reading speed (no source compares them); how monospace blocks should wrap (no primary source found).

## Q3: How comparable chat apps lay out conversations

Evidence quality: Claude.ai and ChatGPT screens could not be verified from primary sources (no documentation describes their layout; a search for analysis returned only commentary and design-system guidance). Open WebUI and LM Studio are documented; Jan and Msty docs pages that were opened say little about the chat layout. Everything here is a pattern description from documentation and design systems, not a copy brief.

| Pattern | What the sources say | Source |
| --- | --- | --- |
| User turn in a bubble or tinted container, assistant turn as open text | Design systems offer bubbles at full container width or fitted to text, make bubbles optional, and let generated content take the full width; "the common pattern ... is a bubble ... for the user's prompt, with the assistant's reply ... as open, full-width or near-full-width text" is a synthesis from several of them, not an official statement from any chat product | [Cloudscape chat pattern](https://cloudscape.design/patterns/genai/generative-AI-chat/), [SAP AI chat bubble](https://www.sap.com/design-system/btp/patterns/generative-ai/ai-chat-bubble/usage) |
| Alignment and width on a dedicated chat page | Outgoing messages at the inline end, incoming at the inline start, bubble width constrained; on dense or side-panel surfaces, align all one side and use names or avatars | [Cloudscape chat pattern](https://cloudscape.design/patterns/genai/generative-AI-chat/) |
| Do not rely on colour alone to tell speakers apart | Add labels, alignment or icons (the current page uses a text label plus tint) | [Cloudscape](https://cloudscape.design/patterns/genai/generative-AI-chat/) (search summary of its bubble page; that page returned 404 when opened) |
| Composer pinned; only the message log scrolls; do not auto-scroll while the reader is looking at older messages | Explicit guidance | [Cloudscape chat pattern](https://cloudscape.design/patterns/genai/generative-AI-chat/) |
| Actions directly under the answer, visible without hover, about five at most | Copy, feedback, others in a dropdown | [Cloudscape chat pattern](https://cloudscape.design/patterns/genai/generative-AI-chat/) |
| Open WebUI: under a response: Regenerate (arrows to switch versions), Fork chat, Edit, Copy on code blocks, the time the reply finished, follow-up suggestions. Sidebar of chats and folders; hover shows a preview; swipe opens the sidebar on phones; model picker in the new-chat screen (position not stated; a release note summary says it moved into the message box in v0.11.0, unverified) | Official docs | [Open WebUI chat features](https://docs.openwebui.com/features/chat-conversations/chat-features.md) |
| LM Studio: separate threads, folders, new chat with plus button or Cmd+N, Duplicate, split view for two chats; conversations stored as JSON files on disk. A per-answer stats line (tokens per second) is reported by a third-party article only | Official docs; stats line unverified | [LM Studio chat docs](https://lmstudio.ai/docs/app/basics/chat.md) |
| Jan: left sidebar with a model Hub and (per a search summary of another docs page, not opened) New Chat, Projects, Thread History, Settings; model selector available "in any chat" | Partial | [Jan quickstart](https://docs.jan.ai/desktop/quickstart) |
| Msty: conversations, split chats to compare models, branching and editing of responses | Feature names only; layout not described | [Msty main chat](https://docs.msty.ai/studio/conversations/main-chat) |
| Apple (HIG, Generative AI, updated 2026-06-08): clearly identify where AI is used; for server processing show people what is shared and where data may be stored; put Edit/Undo/Retry/Adjust controls near generated content; during generation give specific status wording instead of "Processing..."; offer alternate versions | Official guidance | [Apple HIG, Generative AI](https://developer.apple.com/design/human-interface-guidelines/generative-ai.md) |
| Streaming and loading: show a loading state so people know input was received; announce new messages with a visually hidden live region; wrap the log in a labelled region | Cloudscape; the page does not describe a streaming indicator itself | [Cloudscape chat pattern](https://cloudscape.design/patterns/genai/generative-AI-chat/) |
| Sources and checking: people seldom click chatbot citations; interfaces can set expectations that sources need checking | NN/g research on AI information seeking (search summary; the article was not fully retrieved) | [NN/g, Explainable AI](https://www.nngroup.com/articles/explainable-ai/) |
| Empty state: suggested starter prompts help people begin | Apple: "offer diverse, predefined example inputs"; Cloudscape: support prompts | [Apple HIG](https://developer.apple.com/design/human-interface-guidelines/generative-ai.md) |

Which of these patterns fit "calm, trustworthy" with a receipt per answer, using only the sources above:
- A tinted user block and open assistant text keeps the answer as the main reading surface and leaves a quiet strip below it for the receipt; the current page already does this.
- Apple's "show what is shared" and "identify where AI is used" are the closest primary statement of the receipt idea. The receipt line is an action-row neighbour; Cloudscape wants such rows visible without hover and short (about five items).
- Specific status wording while generating (Apple) is a possible replacement for the bare "…"; the page currently has no waiting state beyond the dots and the Stop button.
- Cloudscape's "do not auto-scroll while someone reads older messages": `ChatView.tsx` scrolls to the end on every streamed delta unconditionally.
- Not copied: logos, names, icon sets, exact colours or layouts of any named product.

Unchecked: current visual layout of Claude.ai, ChatGPT, Jan, Msty and LM Studio's chat pane (no primary description found); Open WebUI's current model-picker position; LM Studio's per-message stats line; Jan's sidebar item list; Cloudscape's conversational-bubbles page (404).

## Q4: Accessibility requirements, and what the code does today

| Requirement | Source says | Current code | Source |
| --- | --- | --- | --- |
| Contrast: 4.5:1 normal text, 3:1 large (18pt, or 14pt bold) | AA | Three failures found in Q1 | [1.4.3](https://www.w3.org/WAI/WCAG22/Understanding/contrast-minimum.html) |
| Non-text contrast 3:1 for control boundaries and focus | AA | Focus ring passes; field borders do not | [1.4.11](https://www.w3.org/WAI/WCAG22/Understanding/non-text-contrast.html) |
| Resize text to 200%; reflow at 320 CSS px without two-dimensional scroll | AA | Viewport meta has no `maximum-scale` or `user-scalable` (so pinch-zoom works); not tested at 320px or 200% | [1.4.4](https://www.w3.org/WAI/WCAG22/Understanding/resize-text.html), [1.4.10](https://www.w3.org/WAI/WCAG22/Understanding/reflow.html) |
| Text-spacing overrides must not break the layout | AA | Several `white-space: nowrap` and fixed 40px heights; not tested with the override | [1.4.12](https://www.w3.org/WAI/WCAG22/Understanding/text-spacing.html) |
| Target size: at least 24 x 24 CSS px, with a spacing exception | AA (2.5.8) | Phone buttons 40px high; desktop receipt line and Branch about 24 to 25px; `<select>` possibly below 24 | [2.5.8](https://www.w3.org/WAI/WCAG22/Understanding/target-size-minimum.html) |
| Apple: at least 44 x 44 points for touch controls | HIG | 40px on phones, so 4px short | [Apple HIG Buttons](https://developer-mdn.apple.com/design/human-interface-guidelines/components/menus-and-actions/buttons) and [design tips](https://developer.apple.com/design/tips/) (found via search; the buttons page is on a mirror host, the tips page on developer.apple.com; the HIG accessibility page itself could not be read) |
| Focus visible and not hidden | 2.4.7 and 2.4.11 (AA) | Global 2px ring; the closed drawer remains focusable | [2.4.11](https://www.w3.org/WAI/WCAG22/Understanding/focus-not-obscured-minimum.html) |
| Status messages announced without moving focus | 4.1.3 (AA): `role="status"` for results/state, `role="alert"` for errors | `Banner` uses `role="status"` (info) and `role="alert"` (problems): good | [4.1.3](https://www.w3.org/WAI/WCAG22/Understanding/status-messages.html) |
| `prefers-color-scheme` | Honour the OS | Yes: `color-scheme: light dark` in CSS and meta, dark block | (repo) |
| `prefers-reduced-motion` | Reduce large-scale motion; Baseline widely available since Jan 2020 | No rule. The only animation is the 0.2s drawer slide; `scrollIntoView` is instant. Nothing else moves | [MDN](https://developer.mozilla.org/en-US/docs/Web/CSS/Reference/At-rules/@media/prefers-reduced-motion) |
| `prefers-contrast` (`more`, `less`, `custom`) | Baseline widely available since May 2022 | No rule | [MDN](https://developer.mozilla.org/en-US/docs/Web/CSS/Reference/At-rules/@media/prefers-contrast) |
| `forced-colors` | Author colours, `border-color`, `outline-color` replaced by system colours; `box-shadow` and `text-shadow` forced to none; Baseline widely available since Sept 2022. Needs a real border where a shadow was the only edge | No rule. Buttons keep borders; the drawer shadow disappears (the scrim and a border would remain); the active-conversation fill (a background tint) is lost, bold and `aria-current` remain | [MDN](https://developer.mozilla.org/en-US/docs/Web/CSS/Reference/At-rules/@media/forced-colors) |
| Font scaling: size text in `rem`/`em`, unitless line height; mobile browsers by default ignore OS text-size settings; the opt-in `<meta name="text-scale" content="scale">` lets rem/em follow it; avoid fixed heights and `nowrap` on text blocks; test at 200% and 320px | Chrome guidance | Body is `15px`; most other sizes are `rem`/`em` of a 16px root, so neither follows a browser text-size choice. `nowrap` is used on titles and conversation names (truncation by design) | [Chrome: respect OS text scale](https://developer.chrome.com/docs/modern-web-guidance/guides/accessibility/respect-os-text-scale) |
| iOS Dynamic Type on the web: `font: -apple-system-body` on `html` makes text follow the iOS Text Size setting; text in `em`/`rem` then scales with it; also applies the system typeface so `font-family` must be set after it; WebKit reports Safari on macOS also reacting; a WebKit bug reports Safari treats `1rem` as `16px`; a workaround restricts the rule to `@media (hover: none)` | Blog and bug tracker signals plus the WebKit blog | Not used | [Craig Hockenberry, Dynamic Type on the Web](https://furbo.org/2024/07/04/dynamic-type-on-the-web/), [WebKit blog](https://webkit.org/blog/3709/using-the-system-font-in-web-content/), [WebKit bug 260880](https://bugs.webkit.org/show_bug.cgi?id=260880) |
| Streaming text and screen readers | W3C's chat example puts `role="log"` on the conversation region. Practitioner articles (signals, not standards) report that rewriting one element many times inside a live region is not announced reliably or gets noisy, and recommend a separate polite status element ("Generating", "Done", "Failed") and announcing the finished answer; screen reader behaviour varies, so test with VoiceOver, NVDA | `<div class="messages" aria-live="polite">` wraps the whole list, including the growing answer, with no separate status element and no `role="log"` | [W3C working example](https://www.w3.org/WAI/WCAG22/working-examples/aria-role-log/chatlog.html), [ARIA23 technique](https://w3.org/WAI/WCAG22/Techniques/aria/ARIA23.html), [MDN log role](https://developer.mozilla.org/docs/Web/Accessibility/ARIA/Reference/Roles/log_role), [azukiazusa.dev (blog)](https://azukiazusa.dev/en/blog/accessible-streaming-chat-ui), [Smashing 2026-11 (article)](https://smashingmagazine.com/2026/11/making-immersive-llm-chat-experiences-more-accessible/) |
| Scrollable code blocks reachable by keyboard | Chrome 132+ does it by default | `pre.code` has no `tabindex`; Safari and Firefox behaviour not checked | [Chrome blog](https://developer.chrome.com/blog/keyboard-focusable-scrollers) |

Other code facts relevant to accessibility (read from the code):
- Answer "headings" are `<p class="heading">`, so screen reader heading navigation will not find them; the chat view has an `<h2>` for the title and no `<h1>`.
- `DevicesPanel` has `role="dialog"`, `aria-modal`, `aria-labelledby`; no focus move, trap or Escape handler appears in the code.
- The model's status icons in the receipt line are emoji (🔒, ⚠); the line also carries words ("On this computer", "Sent to ..."), so the meaning is not colour-only.
- `html lang="en"`, `<main>`, `<nav aria-label>` and labelled form fields exist.
- Android: Chrome's own text-scaling behaviour changed across 2025 to 2026 (an Accessibility Page Zoom rollout, the `text-scale` meta, an `env(preferred-text-scale)` proposal); the support status of `<meta name="text-scale">` per browser was not confirmed.

What it means for us: required additions evidenced by the sources are the three contrast fixes, `rem`-based type if the page should follow text-size settings, the three media features (motion, contrast, forced colors), a live-region approach that does not announce every delta, and a decision about the 40px vs 44pt phone target. How to meet them is for the architect.

Unchecked: the text of Apple's HIG accessibility page (not readable; the 44 x 44 pt figure comes from the Apple buttons and design-tips pages seen via search); VoiceOver and TalkBack behaviour with the current live region (no device test); Safari and Firefox keyboard behaviour for scrollable code blocks; support status of `meta name="text-scale"`; whether iOS Safari scales `px` text (the Hockenberry article does not say).

## Q5: Warm "paper" palettes with a deep green accent

| Finding | Evidence | Source |
| --- | --- | --- |
| Radix Colors has a warm-gray scale `sand` and greener grays `olive`, `sage`, plus `green` and `grass`, each with 12 steps in light and dark, each step with a defined job | Steps: 1 app background, 2 subtle background (cards, code blocks, sidebars), 3 to 5 component backgrounds, 6 subtle borders, 7 to 8 interactive borders (8 also focus rings), 9 solid colour, 10 its hover, 11 low-contrast text, 12 high-contrast text | [Radix, understanding the scale](https://www.radix-ui.com/colors/docs/palette-composition/understanding-the-scale) |
| Radix sand, light (steps 1 to 12) | #fdfdfc #f9f9f8 #f1f0ef #e9e8e6 #e2e1de #dad9d6 #cfceca #bcbbb5 #8d8d86 #82827c #63635e #21201c | [radix-ui/colors `light.ts`](https://github.com/radix-ui/colors/blob/main/src/light.ts) |
| Radix sand, dark | #111110 #191918 #222221 #2a2a28 #31312e #3b3a37 #494844 #62605b #6f6d66 #7c7b74 #b5b3ad #eeeeec | [radix-ui/colors `dark.ts`](https://github.com/radix-ui/colors/blob/main/src/dark.ts) |
| Radix green, light | #fbfefc #f4fbf6 #e6f6eb #d6f1df #c4e8d1 #adddc0 #8eceaa #5bb98b #30a46c #2b9a66 #218358 #193b2d | `light.ts` (above) |
| Radix green, dark | #0e1512 #121b17 #132d21 #113b29 #174933 #20573e #28684a #2f7c57 #30a46c #33b074 #3dd68c #b1f1cb | `dark.ts` (above) |
| Radix contrast guarantee is APCA, not WCAG 2 ratios | "Steps 11 and 12 are guaranteed ... APCA contrast of Lc 60 and Lc 90 ... on a step 2 background from the same scale" | [Radix, understanding the scale](https://www.radix-ui.com/colors/docs/palette-composition/understanding-the-scale) |
| Radix usage as CSS variables: light on `:root`, dark on `.dark`; names like `var(--sand-2)`; the docs suggest white or step 1 in light and step 1 or 2 in dark as app background, via an alias | | [Radix usage](https://www.radix-ui.com/colors/docs/overview/usage) |
| Tailwind v4 defines its default palette in OKLCH; `stone` is its warm gray (50 to 950, e.g. 50 = `oklch(98.5% 0.001 106.423)`, 950 = `oklch(14.7% 0.004 49.25)`), `green` 50 to 950 (e.g. 800 = `oklch(44.8% 0.119 151.328)`); hex is derived on click | | [Tailwind colors](https://tailwindcss.com/docs/colors) |
| `oklch()` is Baseline widely available since May 2023; L is perceived lightness, C chroma, H hue; values can exceed sRGB, so browsers gamut-map; the pattern is a hex fallback first, then `oklch()` | | [MDN oklch](https://developer.mozilla.org/en-US/docs/Web/CSS/Reference/Values/color_value/oklch) |
| `light-dark(a, b)` picks a colour by scheme; needs `color-scheme: light dark` on `:root`; Baseline widely available since May 2024; works without a media query | MDN example: `background-color: light-dark(#efedea, #223a2c)` | [MDN light-dark()](https://developer.mozilla.org/en-US/docs/Web/CSS/Reference/Values/color_value/light-dark) |
| Method for guaranteeing WCAG 2 pass: compute ratios; text pairs 4.5:1, control boundaries and focus 3:1 | | [1.4.3](https://www.w3.org/WAI/WCAG22/Understanding/contrast-minimum.html), [1.4.11](https://www.w3.org/WAI/WCAG22/Understanding/non-text-contrast.html) |

Hand-computed WCAG 2 ratios for Radix steps (same +/-0.03 tolerance; step numbers as above):

| Pair | Light | Dark |
| --- | --- | --- |
| sand 11 on sand 1 | 5.93 | not computed |
| sand 11 on sand 2 | 5.73 | 8.39 |
| sand 12 on sand 2 | 15.48 | not computed |
| green 11 on sand 2 | **4.48 (borderline, likely a fail; ratios are not rounded)** | 9.38 (green 11 `#3dd68c` on sand 2) |
| sand 8 (`#bcbbb5`, "stronger borders on interactive components") on sand 1 | 1.89 | not computed |
| sand 9 (`#8d8d86`) on sand 1 | 3.28 | not computed |

Reading it against the current palette: the current `--accent` `#2f5d50` is darker than Radix green 11 and passes (6.99:1 on `--bg`); the current muted `#6b6b66` (4.99:1) is lighter than Radix sand 11 `#63635e` (5.73:1 on sand 2). Radix's own border steps do not reach 3:1, so a field boundary at 3:1 needs a step like 9 or a custom value, not step 7 or 8.

Defining tokens as CSS custom properties (three patterns found in the sources, all compatible with the page's CSP because they live in the stylesheet):
1. As today: light values in `:root`, dark values in an `@media (prefers-color-scheme: dark)` block (what the repo does; Radix uses `.dark` instead of the media query).
2. `light-dark()` per token, e.g. `--bg: light-dark(#f7f7f5, #161615)`, with `color-scheme: light dark` already set.
3. OKLCH tokens (Tailwind-style) with a hex fallback line before each, if wide-gamut or perceptual lightness steps are wanted; MDN gives the fallback pattern.
Semantic alias names (Radix: `AppBg`; repo: `--bg`, `--panel`) with a per-scheme mapping are the shared idea; this repo already uses them.

What it means for us: there are ready, openly published warm-neutral and green scales with roles per step, but none carries a WCAG 2 AA guarantee, so each text/background pair chosen for the redesign must be computed (the Q1 method) and the borderline case above shows why. Light/dark tokens can be defined either with the existing media query or with `light-dark()` without new tooling.

Unchecked: Radix `olive`/`sage` ratios; Tailwind `stone` and `green` in WCAG ratios (OKLCH lightness is not WCAG luminance); a Radix P3 variant (not read); Material 3 / HCT tonal palettes (not researched); whether warm "paper" tints measurably help reading comfort (no source found).

## Sources
- [WCAG 2.2 Understanding 1.4.3 Contrast (Minimum)](https://www.w3.org/WAI/WCAG22/Understanding/contrast-minimum.html): thresholds, no rounding, exemptions
- [Understanding 1.4.11 Non-text Contrast](https://www.w3.org/WAI/WCAG22/Understanding/non-text-contrast.html): borders, focus, state
- [Understanding 1.4.4 Resize Text](https://www.w3.org/WAI/WCAG22/Understanding/resize-text.html), [1.4.10 Reflow](https://www.w3.org/WAI/WCAG22/Understanding/reflow.html), [1.4.12 Text Spacing](https://www.w3.org/WAI/WCAG22/Understanding/text-spacing.html), [1.4.8 Visual Presentation](https://www.w3.org/WAI/WCAG22/Understanding/visual-presentation.html)
- [Understanding 2.4.11 Focus Not Obscured](https://www.w3.org/WAI/WCAG22/Understanding/focus-not-obscured-minimum.html), [2.5.8 Target Size (Minimum)](https://www.w3.org/WAI/WCAG22/Understanding/target-size-minimum.html), [4.1.3 Status Messages](https://www.w3.org/WAI/WCAG22/Understanding/status-messages.html)
- [W3C chat log working example (role="log")](https://www.w3.org/WAI/WCAG22/working-examples/aria-role-log/chatlog.html), [ARIA23](https://w3.org/WAI/WCAG22/Techniques/aria/ARIA23.html), [MDN log role](https://developer.mozilla.org/docs/Web/Accessibility/ARIA/Reference/Roles/log_role): live-region guidance (ARIA23 and MDN seen through search results only)
- [azukiazusa.dev, accessible streaming chat UI](https://azukiazusa.dev/en/blog/accessible-streaming-chat-ui) and [Smashing Magazine, 2026-11](https://smashingmagazine.com/2026/11/making-immersive-llm-chat-experiences-more-accessible/): signals on streaming announcements, known only through search summaries
- [MDN prefers-reduced-motion](https://developer.mozilla.org/en-US/docs/Web/CSS/Reference/At-rules/@media/prefers-reduced-motion), [prefers-contrast](https://developer.mozilla.org/en-US/docs/Web/CSS/Reference/At-rules/@media/prefers-contrast), [forced-colors](https://developer.mozilla.org/en-US/docs/Web/CSS/Reference/At-rules/@media/forced-colors), [light-dark()](https://developer.mozilla.org/en-US/docs/Web/CSS/Reference/Values/color_value/light-dark), [oklch()](https://developer.mozilla.org/en-US/docs/Web/CSS/Reference/Values/color_value/oklch)
- [Chrome: Respect OS text scale](https://developer.chrome.com/docs/modern-web-guidance/guides/accessibility/respect-os-text-scale), [Chrome: keyboard focusable scrollers](https://developer.chrome.com/blog/keyboard-focusable-scrollers)
- [Craig Hockenberry, Dynamic Type on the Web](https://furbo.org/2024/07/04/dynamic-type-on-the-web/), [WebKit blog, system font](https://webkit.org/blog/3709/using-the-system-font-in-web-content/), [WebKit bug 260880](https://bugs.webkit.org/show_bug.cgi?id=260880) (seen through search results only)
- [Apple HIG, Generative AI](https://developer.apple.com/design/human-interface-guidelines/generative-ai.md), [Apple design tips](https://developer.apple.com/design/tips/), [Apple HIG Buttons (mirror host)](https://developer-mdn.apple.com/design/human-interface-guidelines/components/menus-and-actions/buttons)
- [Cloudscape, generative AI chat](https://cloudscape.design/patterns/genai/generative-AI-chat/), [SAP, AI chat bubble](https://www.sap.com/design-system/btp/patterns/generative-ai/ai-chat-bubble/usage)
- [Open WebUI chat features](https://docs.openwebui.com/features/chat-conversations/chat-features.md), [LM Studio chat](https://lmstudio.ai/docs/app/basics/chat.md), [Jan quickstart](https://docs.jan.ai/desktop/quickstart), [Msty main chat](https://docs.msty.ai/studio/conversations/main-chat)
- [NN/g, Less Chat, More Answer (2026-04-17)](https://www.nngroup.com/articles/less-chat-more-answer/), [NN/g, Explainable AI](https://www.nngroup.com/articles/explainable-ai/)
- [Practical Typography: line length](https://practicaltypography.com/line-length.html), [line spacing](https://practicaltypography.com/line-spacing.html), [point size](https://practicaltypography.com/point-size.html)
- [USWDS typography](https://designsystem.digital.gov/components/typography/), [GOV.UK type scale](https://design-system.service.gov.uk/styles/type-scale), [HFI newsletter on line length research](https://humanfactors.com/newsletters/optimal_line_length.html)
- [Radix: understanding the scale](https://www.radix-ui.com/colors/docs/palette-composition/understanding-the-scale), [Radix usage](https://www.radix-ui.com/colors/docs/overview/usage), [radix-ui/colors light.ts](https://github.com/radix-ui/colors/blob/main/src/light.ts), [dark.ts](https://github.com/radix-ui/colors/blob/main/src/dark.ts), [Tailwind colors](https://tailwindcss.com/docs/colors)

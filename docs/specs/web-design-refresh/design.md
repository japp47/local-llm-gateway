# Design: web design refresh

For everyday, non-technical people first; the CLI and API are the power layer.
Status: draft for the owner (designer, 2026-12-06). Built on `spec.md` (approved, gate H1),
`research-visual.md`, `research-fonts.md` and the current page in `web/src/`.

What this design is: one set of colours, type, spacing and corners for the whole page; every
place and state restyled; three behaviour fixes (Branch always visible, scrolling that leaves
the reader alone, a status line); the accessibility fixes from decision 3; and a Light / Dark /
System switch. No new features, no new words that claim more than the code checks.

Honest limit: I could not render anything (no browser in this role). The fonts, the heading
weight at large sizes and the line length are specified with numbers and must be checked on
screen in the first build (see "Not designed yet" and the questions at the end).

---

## 1. Design tokens

### 1.1 Colours

One named set, two themes. Token names are new (`--color-*`); the old names (`--bg`, `--panel`,
`--line`...) go away. Every value below is used somewhere; nothing else is hard-coded except the
QR code's white.

| Token | Light | Dark | Role |
| --- | --- | --- | --- |
| `--color-page` | `#faf8f3` | `#1a1916` | Main reading area, signed-out page, loading page |
| `--color-sidebar` | `#f1eee6` | `#22201c` | Sidebar and phone drawer |
| `--color-surface` | `#fffefa` | `#2a2824` | Fields (composer, rename, model picker), receipt card, dialog, secondary buttons, "Jump to latest" |
| `--color-hover` | `#e6e1d6` | `#322f2a` | Hover fill for ghost buttons, list rows, receipt line |
| `--color-selected` | `#fffefa` | `#3a3731` | Fill of the open conversation in the list (owner's look: was green `#dde7df` / `#253a31`) |
| `--color-user` | `#efe9dc` | `#2e2b26` | The person's own message block; info banner (owner's look: was green `#e8efe9` / `#23302a`) |
| `--color-code` | `#efebe2` | `#26241f` | Code blocks and inline code |
| `--color-text` | `#201e1a` | `#ece8df` | All main text |
| `--color-muted` | `#605c54` | `#b3ada1` | Labels ("You", "Assistant"), receipt line, status line, hints, placeholder, tags |
| `--color-accent` | `#26231f` | `#e8e3d8` | Primary button fill, focus ring, selected-row bar, checked theme option, status dot (owner's look: ink, was green `#285a4b` / `#86c0a9`) |
| `--color-accent-hover` | `#433f38` | `#f6f2e9` | Primary button hover/active fill |
| `--color-on-accent` | `#ffffff` | `#1a1916` | Text and icons on accent fills |
| `--color-danger` | `#9e2f27` | `#ec8f86` | Delete, Remove, Sign out-this-browser text; dialog error text |
| `--color-warn-bg` | `#fbefd9` | `#3a2e1a` | Problem banner fill |
| `--color-warn-text` | `#85500a` | `#e8b65f` | "Sent to ..." receipt line and icon; problem banner edge bar |
| `--color-field-border` | `#8a8478` | `#7f796e` | Borders of fields, secondary buttons, the theme switch group, "Jump to latest" |
| `--color-line` | `#e3ded3` | `#34312b` | Decorative dividers only (header rule, sidebar edge, list separators, card outline, tags). Never the only edge of a control |
| `--color-scrim` | `rgb(32 30 26 / 0.45)` | `rgb(0 0 0 / 0.6)` | Behind the phone drawer and the dialog |
| `--shadow-raised` | `0 1px 2px rgb(32 30 26 / .08), 0 8px 24px rgb(32 30 26 / .12)` | `0 1px 2px rgb(0 0 0 / .4), 0 8px 24px rgb(0 0 0 / .5)` | Drawer, dialog, "Jump to latest" |
| QR background | `#ffffff` | `#ffffff` | Always white behind the QR code (scanners need dark on light) |

Gone on purpose: the red Stop button (Stop is not dangerous; it becomes a normal secondary
button, which removes the 2.79:1 failure), hover on `--line` (removes the 4.20:1 failure), and
the 1.2-1.4:1 field borders (replaced by `--color-field-border`).

> **Owner's look, 2026-12-06 (after T5):** no green. The accent is ink (set A of
> `research-composer.md`), with neutral tints for your message and the open row. Sections 1.2
> and 1.3 below still show the hand-computed numbers for the first (green) palette; the live
> numbers come from `check-styles` (every pair in `web/src/styles/contrast-pairs.json`, light,
> dark and both under more contrast: all pass). Known cost: the accent is close to the text
> colour, so buttons, ring and selected bar are ink rather than a separate hue; your-message
> tint is close to the code fill (they never sit inside each other).

### 1.2 Relative luminance of each colour (input for the check script)

WCAG 2.2: each channel `c = v/255`, linear `c/12.92` if `c <= 0.04045`, else
`((c + 0.055)/1.055)^2.4`; `L = 0.2126 R + 0.7152 G + 0.0722 B`; ratio `(L1 + 0.05)/(L2 + 0.05)`,
no rounding. Values below are hand-computed to about 4 decimals.

| Token | Light L | Dark L |
| --- | --- | --- |
| page | 0.9393 | 0.0097 |
| sidebar | 0.8556 | 0.0146 |
| surface | 0.9905 | 0.0214 |
| hover | 0.7553 | 0.0288 |
| selected | 0.7785 | 0.0364 |
| user | 0.8477 | 0.0264 |
| code | 0.8326 | 0.0177 |
| warn-bg | 0.8725 | 0.0293 |
| text | 0.0131 | 0.8087 |
| muted | 0.1078 | 0.4205 |
| accent | 0.0827 | 0.4563 |
| accent-hover | 0.0553 | 0.5591 |
| on-accent | 1.0000 | 0.0150 |
| danger | 0.0945 | 0.3920 |
| warn-text | 0.1075 | 0.5144 |
| field-border | 0.2326 | 0.1931 |

### 1.3 Contrast of every pair used

**All ratios are hand-computed (method above). The manager re-checks every row with a script
before the build; the `frontend-production` skill turns this table into its automated check.**

> Manager check, 2026-12-06: all 44 pairs below and the increased-contrast values were
> recomputed with a script (WCAG 2.2 formula). 0 failures; every value matches within 0.01.
Rows marked "closest" have the least margin; check those first.

Text pairs (need at least 4.5:1):

| Foreground on background | Where | Light | Dark |
| --- | --- | --- | --- |
| text on page | answers, titles, empty state | 15.68 | 14.38 |
| text on sidebar | list, sidebar buttons | 14.35 | 13.30 |
| text on surface | fields, receipt card, dialog, Stop, Jump to latest | 16.49 | 12.03 |
| text on user | your messages, info banner | 14.23 | 11.24 |
| text on hover | hovered rows and buttons | 12.76 | 10.90 |
| text on selected | open conversation | 13.13 | 9.94 |
| text on code | code blocks, inline code | 13.99 | 12.68 |
| text on warn-bg | problem banner message | 14.62 | 10.83 |
| muted on page | "You"/"Assistant", receipt line, status line, Branch, notes | 6.27 | 7.88 |
| muted on sidebar | account email, theme hint, tags | 5.74 | 7.29 |
| muted on surface | placeholder, receipt labels, dialog small text | 6.59 | 6.59 |
| muted on user | info banner hint | 5.69 | 6.16 |
| muted on hover | hovered receipt line, Branch, tag in hovered row | 5.10 | 5.97 |
| muted on selected | tag in the open row | 5.25 | 5.44 |
| muted on code | (reserved: code language label if ever shown) | 5.59 | 6.95 |
| muted on warn-bg | problem banner hint | 5.85 | 5.93 |
| on-accent on accent | primary buttons, checked theme option | 7.91 | 7.79 |
| on-accent on accent-hover | primary button hover | 9.98 | 9.37 |
| accent on page / surface | (reserved for accent text; not used for body text) | 7.45 / 7.84 | 8.48 / 7.09 |
| danger on page | Delete in header | 6.85 | 7.40 |
| danger on surface | Remove / error text in dialog | 7.20 | 6.19 |
| danger on sidebar | (none today; allowed) | 6.27 | 6.85 |
| danger on hover | hovered Delete / Remove | 5.57 | 5.61 |
| warn-text on page | "Sent to ..." receipt line | 6.28 | 9.45 |
| warn-text on hover | hovered "Sent to ..." line | 5.11 | 7.16 |
| warn-text on surface | (reserved) | 6.61 | 7.91 |

Non-text pairs (need at least 3:1):

| Item | Against | Light | Dark |
| --- | --- | --- | --- |
| field border | page (composer, rename, model picker) | 3.50 (closest) | 4.07 |
| field border | surface (inside the field) | 3.68 | 3.41 (closest) |
| field border | sidebar (theme switch group) | 3.20 (closest) | 3.77 |
| focus ring (accent) | page | 7.45 | 8.48 |
| focus ring | surface | 7.84 | 7.09 |
| focus ring | sidebar | 6.82 | 7.84 |
| focus ring | user | 6.76 | 6.63 |
| focus ring | selected | 6.24 | 5.86 |
| focus ring | code (focused code block) | 6.65 | 7.48 |
| focus ring | warn-bg (Dismiss in banner) | 6.95 | 6.39 |
| selected bar (accent) | sidebar | 6.82 | 7.84 |
| selected bar | selected fill (adjacent) | 6.24 | 5.86 |
| checked theme option (accent fill) | sidebar | 6.82 | 7.84 |
| primary button fill (accent) | page | 7.45 | 8.48 |
| problem banner bar (warn-text) | warn-bg | 5.86 | 7.12 |
| info banner bar (accent) | user | 6.76 | 6.63 |

Not required and not claimed: the selected fill against the sidebar (about 1.09:1; the bar,
bold weight and `aria-current` carry the state), `--color-line` dividers (decorative), shadows,
and disabled controls (exempt under 1.4.3 / 1.4.11).

### 1.4 Increased contrast (`prefers-contrast: more`)

Applies on top of whichever theme is active.

| Change | Light | Dark | Result |
| --- | --- | --- | --- |
| `--color-muted` | `#45413b` (L 0.0536) | `#d2cdc3` (L 0.6130) | muted on hover 7.77 / 8.42; on selected 8.00 / 7.67; on page 9.55 / 11.10 |
| `--color-field-border` | `#5c5850` (L 0.0983) | `#a39d91` (L 0.3394) | vs page 6.67 / 6.52; vs surface 7.01 / 5.46; vs sidebar 6.11 / 6.03 |
| `--color-line` | takes the normal field-border value (`#8a8478` / `#7f796e`) | | dividers become visible edges |
| Focus ring | 3px instead of 2px | | |
| Selected bar | 4px instead of 3px | | |
| Your message block, code blocks, receipt card, banners | gain a 1px `--color-field-border` border | | edges no longer rely on a tint |
| Status dot pulse | off | | |

### 1.5 Forced colours (`forced-colors: active`)

The browser replaces our colours with the system's. Design rules so nothing disappears:
- Every button, including ghost ones, keeps a `1px solid transparent` border, so the system
  draws a visible edge. Fields keep their real border.
- Focus ring: `outline: 2px solid` with `outline-color: Highlight` (an outline, never a shadow).
- Open conversation: `background: Highlight; color: HighlightText`, plus the bar as a
  `border-inline-start` (not a background), so it survives.
- Checked theme option: same `Highlight` / `HighlightText`.
- Drawer and dialog: shadows are removed by the browser, so both have a real
  `1px solid CanvasText` edge in this mode (drawer: inline-end edge; dialog: all sides).
- Banners and the receipt card: `1px solid CanvasText` border.
- QR code: `forced-color-adjust: none` on the QR and its white frame, so it stays scannable.
- Icons use `currentColor`, so they follow the system text colour. Meaning never depends on
  colour: the internet receipt says "Sent to ..." and has its own icon.
- The status dot is hidden (the words remain).

---

## 2. Type

Fonts (decisions 1-2):
- **Serif, headings:** Literata, variable `wght` file, Latin. Stack:
  `'Literata Variable', 'Iowan Old Style', Charter, Georgia, serif` (the family name follows the
  Fontsource "`<Family> Variable`" pattern, confirmed only for Inter; the architect confirms).
- **Sans, everything else:** Atkinson Hyperlegible Next, variable `wght`, Latin. Stack:
  `'Atkinson Hyperlegible Next Variable', system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif`.
  Hindi and other scripts the font lacks fall through to the device's own font per character.
- **Code:** system monospace. Stack:
  `ui-monospace, 'SF Mono', SFMono-Regular, Menlo, Consolas, 'Liberation Mono', monospace`.
- **No italics anywhere** (no italic files; the browser must never fake one). The one italic
  today, the cut-off note, becomes a plain muted note (section 4.7).

Sizes are in `rem` and the root size is never set in `px`, so 1rem follows the person's browser
or OS text size (16px by default). Line heights are unitless.

| Role | Font | Size | px at default | Weight | Line height |
| --- | --- | --- | --- | --- | --- |
| Display (signed-out heading) | serif | 2rem | 32 | 500 | 1.15 |
| Dialog title | serif | 1.25rem | 20 | 600 | 1.3 |
| Chat title (header) | serif | 1.125rem | 18 | 600 | 1.3 |
| Empty-state line | serif | 1.25rem | 20 | 500 | 1.4 |
| Reading text (both turns) | sans | 1.0625rem | 17 | 400 | 1.6 |
| UI text (buttons, list, fields, composer, dialog body) | sans | 1rem | 16 | 400 (buttons 500) | 1.5 |
| Meta (receipt line, status line, notes, banner hint, model picker) | sans | 0.9375rem | 15 | 400 | 1.45 |
| Small (turn labels, account email, theme hint, dialog small text) | sans | 0.875rem | 14 | 400 (turn labels 600) | 1.4 |
| Tag ("branch", "this one", "cloud") | sans | 0.8125rem | 13 | 500 | 1.3 |
| Code block | mono | 0.875em of reading text | about 15 | 400 | 1.5 |
| Inline code | mono | 0.9em of the surrounding text | | 400 | inherit |

Answer formatting (sizes in `em` of the 17px reading text):

| Markdown | Element | Font | Size | Weight | Spacing |
| --- | --- | --- | --- | --- | --- |
| `#` | `<h2>` | serif | 1.375em (about 23px) | 600 | 1.4em above, 0.4em below; line height 1.3 |
| `##` | `<h3>` | serif | 1.1875em (about 20px) | 600 | 1.25em above, 0.35em below |
| `###` and deeper | `<h4>` | serif | 1.0625em (about 18px) | 600 | 1.1em above, 0.3em below |
| paragraph | `<p>` | sans | 1em | 400 | 0 above, 1em below |
| list | `<ul>`/`<ol>` | sans | 1em | 400 | 0 above, 1em below; indent 1.5em; 0.375em between items |
| bold | `<strong>` | sans | | 700 | |
| link (shown as text) | `<span>` | sans | | 400 | dotted underline in `--color-muted`, 0.15em offset |
| code block | `<pre>` | mono | 0.875em | 400 | 0 above, 1em below; padding 0.75rem 1rem; `--color-code`; radius md; scrolls sideways, never wraps |
| inline code | `<code>` | mono | 0.9em | 400 | padding 0.1em 0.35em; `--color-code`; radius sm |

The first element in an answer has no top margin; the last has no bottom margin. Heading
levels start at `<h2>` because the chat title is the page's `<h1>` (section 6).

**Measure (line length).** Your message and the answer sit in one centred column,
`max-width: 38rem` (608px at default), which is about 35.8em of the 17px reading text. At an
average of about 0.5em per Latin character that is about 68-72 characters a line, inside the
60-75 target. This is an estimate from font metrics, not a measurement: the hand check counts
characters on a real answer in Safari and Chrome; if the average falls outside 60-75, adjust
the column between 36rem and 40rem (one value, used by messages and composer alike). Because the
column is in `rem`, it grows with the person's text size and the line length in characters stays
about the same.

**Large-heading risk.** The weight-only Literata file is frozen at one optical size (text
size, opsz 14 by metadata default; unchecked), so big headings can look dense and heavy. The
largest serif text is the 2rem (32px) signed-out heading, set at weight 500 (not 600) for that
reason; the largest heading inside answers is about 23px at 600. If the rendered check still
looks heavy, lower the display weight to 450 and answer `<h2>` to 550 (variable weights allow
this) before considering the 2.4x larger opsz file.

---

## 3. Spacing, corners, sizes

Spacing scale (4px steps, in `rem` so it grows with text):

| Token | Value | px | Typical use |
| --- | --- | --- | --- |
| `--space-1` | 0.25rem | 4 | label to message, icon to text |
| `--space-2` | 0.5rem | 8 | gaps between buttons, sidebar gaps, footer row gap |
| `--space-3` | 0.75rem | 12 | sidebar padding, banner and card padding (vertical), header padding (vertical) |
| `--space-4` | 1rem | 16 | phone page padding, card padding (horizontal) |
| `--space-5` | 1.5rem | 24 | desktop page padding, dialog padding |
| `--space-6` | 2rem | 32 | between turns |
| `--space-7` | 3rem | 48 | signed-out page top space |

Corner radii (one set, replaces today's 5/6/8/10/12/14px):

| Token | Value | Use |
| --- | --- | --- |
| `--radius-sm` | 6px | inline code, tags |
| `--radius-md` | 10px | buttons, fields, model picker, list rows, code blocks, receipt card, banners, theme switch group |
| `--radius-lg` | 16px | composer field, your message block, dialog |
| `--radius-pill` | 999px | "Jump to latest", status dot |

Control sizes:

| Control | Desktop min height | Phone (<= 45em) min height and width |
| --- | --- | --- |
| Buttons (primary, secondary, ghost), select, theme options, list rows | 2.25rem (36px) | 2.75rem (44px) |
| Small ghost actions (receipt line, Branch, Dismiss) | 2rem (32px) | 2.75rem (44px) |
| Icon-only buttons (menu, close, phone Rename/Delete) | 2.25rem square | 2.75rem square |

Every target is at least 24 x 24 CSS px on desktop (WCAG 2.5.8) and 44 x 44 on phones. Sizes
are `min-height`, never fixed `height`, so text-spacing overrides and large text never clip.

Layout:
- Sidebar: `16rem` wide, `--color-sidebar`, `1px --color-line` inline-end edge.
- Phone breakpoint: `max-width: 45em` (720px at default text size). In `em`, so a person with
  larger default text gets the single-column layout sooner, and 200% zoom on a laptop lands in it.
- Icons: drawn inline SVG (no library, no icon font), 1.25rem in 2.75rem buttons and 1rem in
  text rows, `stroke="currentColor"`, 1.5 stroke width, `aria-hidden="true"`, presentation
  attributes only (no `style` attribute). The set: menu, close, chevron-down, computer, home,
  globe, stop (square), arrow-down, pencil, trash. That is the whole set; adding one is a design
  change.
- Motion: one duration, `--duration-move: 200ms ease-out`, used by the drawer only. The status
  dot pulse is 1.6s. Both become 0 / off under `prefers-reduced-motion: reduce`.

---

## Flows

1. **First open from `llm open`.** The page shows "Loading…" on the plain page colour, signs in
   from the link, then shows the sidebar and an empty "New chat" with the serif line "Ask
   anything." Focus starts at the top of the page (the skip link is the first Tab stop).
2. **Ask a question.** The person types in the message box and presses Enter (or Send). Their
   message appears in the tinted block at once; under it, the assistant turn shows the status
   line "Waiting for the answer to start…" with a softly pulsing dot. Send turns into Stop.
   Screen readers hear "Waiting for the answer." once.
3. **Slow start (cold model).** After 3 seconds the status line counts: "Waiting for the answer
   to start… 4 s". After 10 seconds a second muted line appears: "The first answer after a
   break, or with a different model, can take longer to start." Nothing is announced.
4. **Writing.** When the first words arrive the status line says "Writing…" under the growing
   text. If the person is at the end of the conversation, the view follows the new text. If they
   scroll up to re-read, the view stays where they are and "Jump to latest" appears above the
   message box.
5. **Done.** The status line is replaced by the answer's footer row: the receipt line
   ("On this computer · llama3.2:3b") and "Branch from here". Screen readers hear "Answer ready."
   followed once by the answer's text.
6. **Stop.** The person presses Stop. Focus moves to the message box. Screen readers hear
   "Stopped." The conversation reloads; if part of the answer was saved, it shows with the note
   "This answer was cut off before the end."
7. **Refused before the start** (Ollama not running, model missing). The problem banner shows
   the gateway's message and hint; the text goes back into the message box and a line above it
   says "Not sent. Your message is back in the box."
8. **Failed after the start.** The banner shows the gateway's message and hint; the saved part
   shows with its note.
9. **Check the receipt.** The person clicks the receipt line; the card opens beneath it with the
   facts and "Copy receipt".
10. **Branch.** "Branch from here" under any answer starts a new conversation with the history up
    to that point; the info banner says the original is unchanged.
11. **Change the look.** In the sidebar's "Appearance" switch, the person picks Light, Dark or
    System. The page changes at once; the choice is kept in this browser.
12. **Phone.** The menu button opens the conversation drawer; picking a conversation closes it.
    Everything else is the same as on a laptop, with 44px targets.

---

## 4. Screens and states

Sketches show layout only, not exact proportions. `[ ]` = button, `[v]` = picker.

### 4.0 Overview, desktop

```
+-------------------+-------------------------------------------------------------+
| [+ New chat     ] | Tax questions for March (serif)   [llama3.2:3b v] [Rename] [Delete] |
|                   |-------------------------------------------------------------|
|| Tax questions... |   (problem / info banner, when there is one)                |
|  Trip plan branch |                                                             |
|  Recipe ideas     |          You                                                |
|                   |          +---------------------------------------------+    |
|                   |          | How do I split the bill for ...             |    |
|                   |          +---------------------------------------------+    |
|                   |                                                             |
|                   |          Assistant                                          |
|                   |          A heading in serif                                 |
|                   |          Answer text in a column of about 68-72             |
|                   |          characters, 17px, line height 1.6 ...              |
|                   |          [computer] On this computer · llama3.2:3b v        |
|  [Load more]      |                                        [Branch from here]   |
| ----------------- |                                                             |
| Phones & devices  |                     [ v Jump to latest ]                    |
| Back up           |          +------------------------------------+ [ Send ]    |
| Appearance        |          | Message the assistant              |            |
| [Light|Dark|System]          +------------------------------------+            |
| System follows... |          Enter to send · Shift+Enter for a new line         |
| local@... Sign out|                                                             |
+-------------------+-------------------------------------------------------------+
```

### 4.0b Overview, phone (<= 45em)

```
Drawer closed                         Drawer open
+--------------------------------+    +----------------------+---------+
| [=] Tax questions f… [pen][bin]|    | Conversations    [x] |/////////|
|     llama3.2:3b v              |    | [+ New chat        ] |/ scrim /|
|--------------------------------|    || Tax questions...    |/////////|
| You                            |    |  Trip plan  branch   |/////////|
| +----------------------------+ |    |  Recipe ideas        |/////////|
| | How do I split the bill... | |    |  [Load more]         |/////////|
| +----------------------------+ |    | -------------------- |/////////|
| Assistant                      |    | Phones & devices     |/////////|
| Answer text ...                |    | Back up              |/////////|
| [computer] On this computer ·  |    | Appearance           |/////////|
|   llama3.2:3b v                |    | [Light|Dark|System]  |/////////|
|             [Branch from here] |    | System follows...    |/////////|
|      [ v Jump to latest ]      |    | local@…   [Sign out] |/////////|
| +----------------------+[Send] |    +----------------------+---------+
| | Message the assistant|       |
| +----------------------+       |
+--------------------------------+   (safe-area padding top and bottom)
```

### 4.1 Places and states (summary table)

| Place | Normal | Empty | Loading / slow | Error (and the fix we show) | On a phone |
| --- | --- | --- | --- | --- | --- |
| Whole page | Sidebar + chat | n/a | "Loading…" centred, muted, `role="status"` | Signed-out page with the banner | Same, drawer instead of sidebar |
| Signed-out page | Centred card (4.2) | n/a | n/a | Banner above the heading with the gateway's message and hint (e.g. expired code) | Full width, 1rem padding |
| Sidebar list | Rows, open one selected (4.3) | "No conversations yet. Your chats will appear here." | "Loading conversations…" until the first page arrives; "Load more" shows "Loading…" and is disabled while fetching | "Couldn't load your conversations. Reload the page to try again." (plus the banner with the gateway's message) | In the drawer; rows 44px |
| Theme switch | Three options, one checked (4.4) | n/a | n/a | Storage blocked (private browsing): works for this visit, no message | 44px options |
| Phone drawer | n/a on desktop | | | | Closed: off-screen and unreachable; open: scrim, focus inside (4.5) |
| Chat header | Title, model, Rename, Delete (4.6) | "New chat", model only | Opening another conversation: title shows "Opening…" | Rename/Delete failure: banner | Two rows; Rename/Delete as icons |
| Messages | Turns (4.7) | "Ask anything." + muted line | Opening a conversation: "Opening…" in the message area; answering: status line (4.8) | Notes on cut-off/failed answers; banner | Full width, 1rem padding |
| Status line | While waiting and writing (4.8) | | Counter after 3 s, hint after 10 s | Failure goes to the banner; refusal adds the "Not sent" line | Same |
| Jump to latest | Shown when scrolled up (4.9) | | | | 44px, above composer |
| Answer footer | Receipt line + Branch (4.10) | Old answers without a record: Branch only | During an answer: Branch disabled | Copy fails: "Couldn't copy: select the text above" | Wraps to two lines; 44px |
| Composer | Field + Send (4.11) | Send disabled | Answering: Stop | Refused: text back in the box + "Not sent" line | 16px minimum text, safe-area padding |
| Banners | Problem / info (4.12) | none | | | Full width minus 1rem margins |
| Devices dialog | QR and device list (4.13) | "Nothing signed in." | "Loading…" until the first load | Inline error box, `role="alert"` | Full-screen sheet |

### 4.2 Signed-out page

```
+-------------------------------------------+
|  (banner, if sign-in failed)              |
|                                           |
|  Your private assistant      (serif 2rem) |
|  This browser isn't signed in.            |
|                                           |
|  On the computer running the assistant    |  <- 600 weight, 1rem
|  Run this, and it opens this page         |
|  signed in:                               |
|  +-------------------------------------+  |
|  | llm open                            |  |  <- code block
|  +-------------------------------------+  |
|                                           |
|  On a phone                               |
|  On the computer, open "Phones &          |
|  devices" and scan the QR code. Or run    |
|  llm phone there.                         |
|                                           |
|  Conversations are saved on the computer  |  <- muted, small
|  running the assistant, not in this       |
|  browser.                                 |
+-------------------------------------------+
```
- Column `max-width: 32rem`, left-aligned text (centred blocks of text are harder to read),
  `--space-7` from the top, page colour background. No card border.
- The two sub-headings are `<h2>` in sans 600 1rem (keeps the outline correct, small visually).
- Phone: same, `--space-4` side padding, `--space-5` top.

### 4.3 Sidebar

- Order top to bottom: "New chat" (primary, full width, `+` drawn as text aria-hidden), the list,
  "Load more" (ghost, only if there are more), a `--color-line` divider, "Phones & devices"
  (ghost, left-aligned), "Back up" (ghost, left-aligned), the Appearance switch, the account row
  (email, muted small, truncated with `title`; "Sign out" ghost).
- **List row**: ghost button, full width, radius md, `--space-2` / `--space-3` padding, title
  truncated with an ellipsis (`title` attribute holds the full title), optional "branch" tag.
  - Hover: `--color-hover` fill.
  - Open conversation: `--color-selected` fill, a 3px `--color-accent` bar on the inline-start
    edge (inset 6px top and bottom, rounded), weight 600, `aria-current="page"`.
  - Focus: the ring, inset by 2px so it is not clipped by the scrolling list.
- Tag: muted text, `1px --color-line` outline, radius sm, Tag size.
- Desktop: always visible. Phone: in the drawer (4.5).

### 4.4 Theme switch (Appearance)

Where: the sidebar footer, above the account row; on a phone, in the same place in the drawer.
Why there: it is a setting for this browser, next to the other "this device" things (devices,
sign out). No settings page is added.

```
Appearance                         <- legend, small, muted, 600
+--------+--------+--------+
| Light  |  Dark  | System |       <- one group, field-border outline, radius md
+--------+--------+--------+
System follows this device. Saved in this browser only.   <- small, muted
```

- Control: a `<fieldset>` with `<legend>Appearance</legend>` and three native radio inputs
  (`name="theme"`), drawn as a segmented control. The radio inputs stay in the page (visually
  hidden, not `display: none`) so keyboard and screen readers get native radio behaviour: Tab
  enters the group on the checked option, arrow keys move and select.
- Labels, in this order: "Light", "Dark", "System". Default: System.
- Checked option: `--color-accent` fill, `--color-on-accent` text. Unchecked: transparent,
  `--color-text`. Hover on unchecked: `--color-hover`. Focus: the ring around the focused option.
- The hint line is tied to the group with `aria-describedby`.
- What System means: the page follows the device's light/dark setting and changes live when
  the device changes (for example at sunset), as the page does today.
- Light or Dark: the page stays in that theme whatever the device does. Native parts (the model
  picker's menu, scrollbars) follow the chosen theme too.
- Saved in this browser only (decision 4). If the browser refuses to store it, the choice still
  applies until the page is closed; no error is shown.
- No flash of the other theme on load: how the saved choice is applied before the first paint
  under the CSP is the architect's call (spec).
- Phone: each option 44px high; the group spans the drawer width.

### 4.5 Phone drawer

- Closed: off-screen, and unreachable: `inert` (or hidden after the slide), so Tab, VoiceOver
  swipes and Switch Control never land in it.
- Open: slides in from the inline-start edge in 200ms (instantly with Reduce motion);
  `min(84vw, 20rem)` wide; `--shadow-raised` plus a `1px --color-line` edge; the scrim covers
  the rest and closes the drawer on tap.
- A drawer header row (phone only): "Conversations" (sans 600, 1rem) and a Close button
  (close icon, `aria-label="Close conversations"`, 44px).
- While open, the rest of the page is inert; focus moves to "New chat"; Escape or Close closes
  it and focus returns to the menu button.
- Picking a conversation closes the drawer and moves focus to the chat title.
- Menu button (header, phone only): menu icon, `aria-label="Conversations"`,
  `aria-expanded`, `aria-controls` pointing at the drawer.
- Safe areas: the drawer's top and bottom padding include `env(safe-area-inset-*)`.

### 4.6 Chat header

Desktop:
```
| Tax questions for March                 [llama3.2:3b v] [pen Rename] [bin Delete] |
```
- Title: `<h1>`, serif 1.125rem 600, one line, ellipsis, `title` holds the full text;
  "Untitled" if empty; "New chat" before the first message.
- Model: with more than one model, a native `<select>` drawn as a field (surface fill,
  field border, radius md, Meta size, a chevron icon in a wrapper, `aria-label="Model"`).
  With one model, the name as plain muted Meta text, not a box (it is not a control).
  During an answer the picker is disabled (dimmed).
- Rename and Delete: ghost buttons with icon and word on desktop; Delete in `--color-danger`.
  Delete is disabled during an answer (as today). Delete asks first with the browser's own
  confirm (as today).
- Rename editing: the title becomes a field (`aria-label="Conversation title"`, focused, text
  selected), then "Save" (primary, disabled while the field is empty) and "Cancel" (ghost).
  Enter saves, Escape cancels; afterwards focus returns to Rename.
- Bottom edge: `1px --color-line`. Padding `--space-3` / `--space-5`.
- Opening another conversation (between click and load): title shows "Opening…" in muted.

Phone:
```
| [=]  Tax questions f…        [pen] [bin] |
|      llama3.2:3b v                       |   <- second row only if there is a model to show
```
- Row 1: menu, title, Rename and Delete as icon-only 44px buttons. Their accessible names are
  "Rename" and "Delete" (the words are visually hidden, not removed).
- Row 2: the model picker (44px) when there is a choice; with one model, the name as muted
  small text (about 20px high, not a target).
- Rename editing on a phone takes the whole of row 1 (field, Save, Cancel), as today.
- Top padding includes `env(safe-area-inset-top)`.

### 4.7 Messages

- Column: `max-width: 38rem`, centred; `--space-5` side padding on desktop, `--space-4` on
  phones; `--space-6` between turns.
- Each turn starts with a label: "You" or "Assistant", Small size, weight 600, muted.
- **Your message:** `--color-user` block, radius lg, padding `--space-3` `--space-4`, Reading size,
  line breaks kept as typed, text only (never formatted).
- **Answer:** open text on the page colour, Reading size, formatted as in section 2.
- **While answering:** the status line sits where the footer row will be (4.8).
- **Notes** (saved answers that did not finish), under the answer text, before the footer row:
  Meta size, muted, upright (no italics), preceded by a 2px `--color-field-border` inline-start
  rule and `--space-2` padding so it reads as a note, not as answer text.
  - status `partial`: "This answer was cut off before the end."
  - status `error`: "This answer failed. You can send your message again."
- **Empty (new chat):** centred in the message area: "Ask anything." (serif, 1.25rem) and below
  it, muted Meta: "Under each answer you'll see where it was made." No starter prompts.
- **Opening a conversation** (slow): "Opening…" muted, centred, until it loads.
- **Code blocks:** see section 2. When a block scrolls sideways it is reachable by keyboard
  (`tabindex="0"`, `role="region"`, `aria-label="Code"` or "Code, python" from the fence
  language) and shows the focus ring; arrow keys scroll it.

### 4.8 Status line (new)

Shown under the answer that is being written, in place of the footer row. Meta size, muted,
a 0.5rem `--color-accent` dot before the words (pulsing between full and 35% opacity every
1.6s; still under Reduce motion and More contrast; hidden in forced colours).

It says only what the page knows: it sent the message, it has (or has not) received text, the
person pressed Stop, the gateway reported an error, or the answer finished.

| State (what the page knows) | Visible words | Announced (once, politely) |
| --- | --- | --- |
| Sent; no text yet, under 3 s | "Waiting for the answer to start…" | "Waiting for the answer." |
| Sent; no text yet, 3 s or more | "Waiting for the answer to start… 7 s" (counts each second; the counter is not announced) | nothing more |
| Sent; no text yet, 10 s or more | as above, plus a second muted line: "The first answer after a break, or with a different model, can take longer to start." | nothing |
| Text arriving | "Writing…" | nothing |
| Finished | the status line is replaced by the footer row (receipt line, Branch) | "Answer ready." then the answer's text, once |
| Stopped by the person | the status line goes away; if part was saved, the answer shows its "cut off" note | "Stopped." |
| Failed after the start | the status line goes away; the banner shows the gateway's message and hint; the saved part shows its note | the banner's `role="alert"` reads the message |
| Refused before the start | the turn disappears; above the composer: "Not sent. Your message is back in the box." | the banner's alert, then "Not sent. Your message is back in the box." |

Why the 10-second line is allowed: it is a general fact about Ollama (models are unloaded after
a while and loaded again on use), phrased as "can", and it makes no claim about this request.
The page does not know whether a model is loading, so it never says "Loading the model".

### 4.9 Scrolling and "Jump to latest" (new)

- The view follows new text only if the reader was at the end (within 4rem of the bottom) when
  the text arrived. If they scrolled up, it stays exactly where they are.
- Sending a message always brings the view to the end (the person just acted there). Opening a
  conversation starts at the end.
- When the reader is more than 4rem above the end, a pill button appears, centred just above the
  composer: arrow-down icon + "Jump to latest". Surface fill, field border, `--shadow-raised`,
  radius pill, Meta size, 2rem high on desktop, 44px on phones. It does not cover the composer.
- Pressing it scrolls to the end (instant under Reduce motion, otherwise smooth) and moves
  focus to the message list (`tabindex="-1"`, labelled "Conversation"), so keyboard and screen
  reader users continue from the latest message. The button then disappears.
- In the DOM it sits just before the composer, so its Tab position matches where it is drawn.

### 4.10 Answer footer row: receipt line and Branch

```
[computer] On this computer · llama3.2:3b  v                 [Branch from here]
```
- One row under each answer, `--space-2` above; receipt line at the start, Branch at the end.
  On a phone, or when they do not fit, it wraps: receipt line first, Branch on the next line at
  the end.
- **Receipt line:** ghost button, Meta size, muted, icon + words + chevron-down (the chevron
  turns up when open), `aria-expanded`. Hover: `--color-hover`. The icon shows where, not how
  safe:
  - `this_computer`: computer icon. "On this computer · llama3.2:3b" (on a phone: "On your
    computer · ..."; server mode: "On the assistant's server · ...").
  - `your_network`: home icon. "On gpu-box (your network) · llama3.2:3b".
  - `internet`: globe icon, `--color-warn-text`. "Sent to ollama.com · gemma4:cloud".
  - The emoji (lock, warning sign) are removed from the words; the icon is drawn separately. A
    lock is dropped on purpose: it suggests encryption, which the receipt does not check (the
    path to a network Ollama can be plain HTTP).
  - Old answers without a record: no receipt line; Branch alone at the end of the row.
- **Receipt card** (open): below the row, surface fill, `1px --color-line` outline, radius md,
  padding `--space-3` `--space-4`, max width the column.
  ```
  Privacy receipt                                  <- sans 600, Meta size
  Answered    On this computer (Ollama at 127.0.0.1). Not sent over the internet.
  Model       llama3.2:3b (file a80c4f17acd5)
  Sent        This question and 4 earlier messages from this chat. Nothing else: ...
  Asked from  Safari on Mac
  Saved       In this computer's database.
  When        6 Dec 2026, 14:02
  Reference   9f1c...
  [Copy receipt]
  ```
  Labels muted, values text colour, Meta size; label column 7.5em on desktop; on a phone each
  label sits above its value. "Copy receipt" is a secondary button; its states stay as today:
  "Copied" and "Couldn't copy: select the text above" (the phone over plain HTTP uses the
  select-and-copy way). The result is announced politely.
- **Branch:** ghost button, Meta size, muted, visible at all times (no hover-only), shown under
  every message as today (see question 1). Accessible name: "Branch from here: start a new
  conversation from this point". During an answer it is disabled (dimmed) instead of hidden, so
  the rows do not jump.

### 4.11 Composer

> **Owner's look, 2026-12-06 (supersedes the layout below and the model picker in 4.6):** one
> box as wide as the reading column (surface fill, field border, radius lg, raised shadow). The
> field sits on top: 3 lines to start (2 on phones), grows with the text up to 40% of the
> window where the browser supports `field-sizing`, then scrolls. A row inside the box, at the
> bottom: the model picker on the left (a quiet pill: the browser's own select, no border,
> muted text, chevron, hover fill; on laptops with the stylable select, Chrome 135+ / Safari
> 27+, the open list is styled like the page; phones keep their own picker; one model: the
> name as muted text) and a round Send at the right (ink fill, arrow-up icon, name "Send";
> while answering a round secondary Stop with the square icon, name "Stop"). The focus ring
> goes around the whole box. The header no longer shows the model; on phones it is one row.
> Research: `research-composer.md` Q1-Q2.

```
+------------------------------------------------+  [ Send ]
| Message the assistant                          |
|                                                |
+------------------------------------------------+
Enter to send · Shift+Enter for a new line            <- desktop only
```
- Row in the same 38rem column; field and button side by side, aligned to the bottom.
- Field: surface fill, field border, radius lg, UI size, padding `--space-3` `--space-4`,
  3 rows on desktop, 2 on phones; placeholder "Message the assistant" in muted.
- Keyboard hint below, Small size, muted, tied to the field with `aria-describedby`; shown only
  where a hardware keyboard is likely (`hover: hover` and `pointer: fine`).
- States:
  - Empty: Send (primary) disabled.
  - Typing: Send enabled.
  - Answering: Send is replaced by **Stop**: secondary button (surface, text colour, field
    border) with a small square icon and "Stop". Not red. The field stays editable so the next
    message can be typed; it cannot be sent until the answer ends.
  - After Send by click, and after Stop, focus goes to the field (never left on a button that
    just disappeared).
  - Refused: the text returns to the field and the line "Not sent. Your message is back in the
    box." shows above the field (UI size, text colour, `role="status"`) until the person types
    or sends.
- Phone: text size `max(1rem, 16px)` (stops iOS zooming into the field); bottom padding includes
  `env(safe-area-inset-bottom)`; Send/Stop 44px.

### 4.12 Banners

Top of the main area, `--space-3` above, `--space-5` side margins (phone `--space-4`), radius
md, padding `--space-3` `--space-4`, Dismiss (close icon, `aria-label="Dismiss"`) at the end.

- **Problem** (`role="alert"`): `--color-warn-bg`, a 4px `--color-warn-text` bar on the
  inline-start edge, message in text colour weight 600, hint below in muted Meta size. Long
  paths in hints wrap anywhere (`overflow-wrap: anywhere`), ordinary words do not break.
- **Info** (`role="status"`): `--color-user`, a 4px `--color-accent` bar, same text styles.
- Messages and hints come from the gateway's `{ message, hint }` unchanged; the page writes only
  its own few (table in "Words on screen").

### 4.13 Phones & devices dialog

```
+---------------------------------------------+
| Phones & devices (serif 1.25rem)       [x]  |
|                                             |
| Connect a phone                (h3, sans)   |
| [ Show a QR code ]                          |
|   -- or, once shown --                      |
|      +-----------+                          |
|      |  QR code  |  white, 16px frame       |
|      +-----------+                          |
|  Scan with your phone's camera. Works once, |
|  for 4:59.                                  |
|  Same Wi-Fi only; the connection is not     |
|  encrypted. http://192.168.1.20:3000        |
|  [ New code ]                               |
|                                             |
| Signed in                      (h3, sans)   |
| MacBook Safari  [this one]       [Sign out] |
|   This computer · last used 6 Dec, 14:02    |
| ------------------------------------------- |
| iPhone Safari                    [Remove]   |
|   Paired device · last used 6 Dec, 13:40    |
+---------------------------------------------+
```
- Modal over the scrim; surface fill, radius lg, padding `--space-5`, `max-width: 30rem`,
  `--shadow-raised`. Phone: a full-screen sheet with a sticky header and safe-area padding.
- Opening moves focus to the dialog title (`tabindex="-1"`), Tab stays inside, Escape and the
  Close button close it, and focus returns to "Phones & devices" (on a phone, to the menu
  button, because the drawer closed). The page behind is inert. A native `<dialog>` opened with
  `showModal()` gives most of this; the architect decides.
- Loading: "Loading…" (muted) until the first load ends; "Nothing signed in." only after a
  successful load with no devices (today it shows while still loading).
- QR: on white whatever the theme, 16px white frame, radius md, 240px.
- Countdown: updates every second visually but is not a live region. When the code expires:
  "This code has expired." (`role="status"`) and "New code" becomes the primary button.
- Error: an inline box styled like the problem banner (without Dismiss), `role="alert"`, the
  gateway's message and hint.
- Device rows: name (600), "this one" tag, muted Small meta line, "Remove" / "Sign out" as ghost
  danger buttons; `1px --color-line` separators.
- Existing confirm prompts stay as they are.

### 4.14 Loading page and skip link

- Loading: "Loading…" centred, muted, UI size, `role="status"`, page colour.
- Skip link: the first Tab stop on the signed-in page, hidden until focused, then shown at the
  top-left as a surface-filled button with field border: "Skip to the message box". It moves
  focus to the composer field.

---

## Words on screen

New or changed text only; everything else keeps today's words.

| Where | Text | Why this wording |
| --- | --- | --- |
| Status line, waiting | "Waiting for the answer to start…" | Says what the page knows: sent, nothing back yet. Replaces the bare "…" |
| Status line, waiting 3 s+ | "Waiting for the answer to start… 7 s" | The counter shows it is not frozen without guessing why |
| Status line, waiting 10 s+ | "The first answer after a break, or with a different model, can take longer to start." | Plain, general and true; "can" because the page does not know this request's reason |
| Status line, writing | "Writing…" | Text is arriving; nothing more claimed |
| Announcement, sent | "Waiting for the answer." | One announcement instead of every fragment |
| Announcement, done | "Answer ready." + the answer text | Says it once, then the content |
| Announcement, stopped | "Stopped." | The page knows only that Stop was pressed; whether anything was saved shows as the note |
| Refused line above composer | "Not sent. Your message is back in the box." | What happened and that nothing is lost; the banner says why and what to do |
| Note, `partial` | "This answer was cut off before the end." | Was "This answer was cut off." (italic); now upright and a little clearer. Covers Stop and a dropped connection, which the saved record does not tell apart |
| Note, `error` | "This answer failed. You can send your message again." | Was "This answer failed."; adds what to do |
| Jump to latest | "Jump to latest" | Short, says where it goes |
| Branch, accessible name | "Branch from here: start a new conversation from this point" | Visible text unchanged ("Branch from here"); the name explains it on touch, where there is no hover title |
| Receipt line words | "On this computer · llama3.2:3b" / "On gpu-box (your network) · llama3.2:3b" / "Sent to ollama.com · gemma4:cloud" | Same facts as today without the emoji; the drawn icon carries the picture |
| Receipt card title | "Privacy receipt" | Matches the first line of the copied text |
| Empty chat | "Ask anything." + "Under each answer you'll see where it was made." | The second line is today's; the first is shorter and set in the serif |
| Composer placeholder | "Message the assistant" | The keyboard hint moves out of the placeholder (placeholders vanish when typing) |
| Composer hint (desktop) | "Enter to send · Shift+Enter for a new line" | Was inside the placeholder |
| Sidebar empty | "No conversations yet. Your chats will appear here." | Says what will happen |
| Sidebar loading | "Loading conversations…" | Today the list is blank, which looks like "empty" |
| Sidebar error | "Couldn't load your conversations. Reload the page to try again." | The banner may be hidden behind the drawer on a phone |
| Load more, busy | "Loading…" | |
| Opening a conversation | "Opening…" | |
| Drawer header (phone) | "Conversations" / Close: "Close conversations" | The drawer gets a visible name and a real close button |
| Appearance legend | "Appearance" | |
| Theme options | "Light", "Dark", "System" | The owner's three choices, in plain words |
| Theme hint | "System follows this device. Saved in this browser only." | Explains System, and why a phone may look different from the laptop |
| Skip link | "Skip to the message box" | |
| Signed-out lead | "This browser isn't signed in." | Says what happened before what to do |
| Signed-out, computer | "On the computer running the assistant" / "Run this, and it opens this page signed in:" / `llm open` | Same steps as today, clearer about where |
| Signed-out, phone | "On a phone" / "On the computer, open "Phones & devices" and scan the QR code. Or run `llm phone` there." | Same as today, in order of ease |
| Signed-out footer | "Conversations are saved on the computer running the assistant, not in this browser." | Was "Your conversations stay on that computer."; now true in both modes (in server mode that computer is the server) and makes no claim about where answers are made |
| Backup info hint | "File: <path>" | Was the bare path |
| Devices dialog, loading | "Loading…" | Fixes "Nothing signed in." showing while loading |
| Devices dialog, expired | "This code has expired." (now announced) + "New code" as primary | |
| Header, phone icon buttons | accessible names "Rename", "Delete" | Same words as desktop |
| Model picker while answering | disabled, no new text | |

Unchanged and kept: "New chat", "Load more", "Phones & devices", "Back up", "Sign out", "Rename",
"Save", "Cancel", "Delete", the delete and remove confirm prompts, "Send", "Stop", "Copy
receipt", "Copied", "Couldn't copy: select the text above", every receipt card row, every
Devices dialog sentence not listed above, every gateway `message` and `hint`, "Loading…",
"Untitled", "branch", "this one".

## CLI output (if any)

None. This feature changes no CLI text.

## Privacy cues

- **The receipt line under every answer** stays the main cue and is now easier to read
  (15px instead of 12.8px, its own row, always visible). Its icon says where the answer was
  made (computer, home network, internet), never how safe it is; the lock is removed because
  encryption is not checked. "Sent to ..." keeps its warning colour and is the only receipt in
  colour, so the one case that matters stands out. All words come from `receipt.ts`, which
  says only what the gateway recorded.
- **The page fetches nothing from the internet.** Fonts are served by the gateway; the CSP
  (`default-src 'self'`) enforces it at runtime and the planned test checks the built page for
  outside URLs. The page does not show a line about this (no new claim on screen); the README
  can say it, because it is checked.
- **The theme choice** is stored in this browser only and never sent to the gateway; the hint
  says so.
- **The signed-out footer** now says where conversations are saved in words that are true in
  both modes.
- Devices dialog keeps "Same Wi-Fi only; the connection is not encrypted." for the plain-HTTP path.

## Accessibility

- **Keyboard and focus order:** Skip link → sidebar (New chat, list, Load more, Phones &
  devices, Back up, Appearance, Sign out) → banner Dismiss → header (menu on phones, model,
  Rename, Delete) → messages (in each: focusable code blocks, receipt line, card's Copy receipt,
  Branch) → Jump to latest (when shown) → composer field → Send/Stop. Focus is never left on an
  element that just disappeared (Send/Stop swap, Rename form, Jump to latest, closed drawer,
  closed dialog). Every focus state shows the ring: 2px accent outline, 2px offset (3px under
  More contrast; `Highlight` in forced colours).
- **Dialog:** focus moves to its title; Tab stays inside; Escape and Close close it; focus
  returns to the button that opened it; the page behind is inert.
- **Phone drawer:** closed means not focusable and not read; open moves focus inside, makes the
  page behind inert, Escape and Close close it, focus returns to the menu button.
- **Announcements:** the message list is no longer a live region. One polite status region,
  visually hidden, says "Waiting for the answer." at send and, at the end, "Answer ready." and
  the answer's rendered text once (or "Stopped."). Errors are announced by the banner's
  `role="alert"`. Writing, the seconds counter and the QR countdown are never announced. The
  message list is labelled "Conversation" (`role="log"` is acceptable only if the streaming
  text is kept out of it until done; the architect picks the mechanism).
- **Headings:** chat title `<h1>`; answer headings real `<h2>`-`<h4>` (markdown level + 1,
  capped); dialog `<h2>` with `<h3>` sections; signed-out page `<h1>` with `<h2>` steps.
- **Code blocks:** scrollable blocks are focusable, named "Code" (or "Code, <language>"), and
  scroll with arrow keys.
- **Labels:** every field and icon-only button has a name (Model, Conversation title, Message,
  Conversations, Close conversations, Dismiss, Close, Rename, Delete). Visible words are always
  part of the accessible name (WCAG 2.5.3).
- **Contrast:** section 1.3; text at least 4.5:1, field borders, focus ring and the selected
  conversation at least 3:1, in light and dark, plus More contrast and forced colours.
- **Sizes and reflow:** text in `rem`/`em`, root never in `px`; layout works at 200% zoom and
  320px wide with sideways scrolling only inside code blocks; no fixed heights on text; only
  titles truncate (with the full text in `title`).
- **Targets:** 44 x 44px on phones for every button, option, picker, list row, receipt line,
  Branch and Dismiss; at least 32px high on desktop for small actions, 36px for others.
- **Reduced motion:** the drawer appears without sliding, Jump to latest scrolls instantly, the
  status dot does not pulse; nothing else moves.
- **Colour is never the only cue:** "You"/"Assistant" labels, the selected bar plus bold, the
  receipt's words and icon, banner roles and text.

## Constraints from the page

- CSP unchanged: no inline scripts or styles, no `style` attributes in markup (SVG icons use
  presentation attributes and `currentColor`), fonts and everything else from the gateway's own
  origin, no `data:` fonts.
- Model output stays React elements, never HTML; the heading change only swaps `<p class>` for
  real heading elements in `markdown.tsx`.
- Phones on Wi-Fi use plain HTTP: no clipboard API (Copy receipt keeps its fallback), no service
  worker. Browser storage for the theme choice works without a secure page.
- No new dependency in the page (no UI or icon library); the QR stays `qrcode`.
- `receipt.ts` loses the emoji from `receiptLine` and its unit tests change with it.
- `<select>`, radio inputs, the native confirm and (if chosen) `<dialog>` are native elements,
  so they behave as people expect on every device.

## Not designed yet

- **Rendered check (required before sign-off of the look):** I could not render the fonts, the
  heading weights, the dark theme or the line length. Someone with a browser must look at a
  built page (or a static sample in `spikes/`) in Safari and Chrome, light and dark, and count
  characters per line. Spec says the designer shows Atkinson rendered before sign-off; that
  step is still open.
- **Applying the saved theme before first paint** under the CSP, and **font loading**
  (`swap` or `optional`, preload, fallback metrics): architect (spec says so).
- **`<meta name="text-scale" content="scale">`** for mobile text size: support unconfirmed in
  research; architect's call.
- **Stop before any text arrives:** the spec does not say what the gateway saves in that case;
  the design claims nothing (it shows "Stopped." and whatever the reloaded conversation holds).
- **The announcement of very long answers** read in full once: to be tried with VoiceOver on Mac
  and iPhone; fallback if it is too much: "Answer ready." plus the first paragraph.
- **Page `<title>`** stays "Assistant"; showing the conversation title there is a small
  follow-up, not designed here.
- **Markdown tables, quotes, nested lists:** out of scope (spec); no styles defined.

## Rules for future screens (input for the `frontend-production` skill)

1. Use only the named tokens: colours (1.1), type roles (2), spacing (3), radii (3). A new
   colour or size is a design change with its contrast rows added to section 1.3.
2. Every text/background pair is at least 4.5:1, and every field border, focus ring and
   selected state at least 3:1, in light and dark, computed with the WCAG formula without
   rounding. The check script reads the token values; a new pair is added to its list.
3. Never put muted text on a fill darker than `--color-hover`; never use `--color-line` as the
   only edge of a control.
4. Text in `rem`/`em`, unitless line heights, `min-height` not `height`; reading text 1.0625rem
   at 1.6 in a column of about 60-75 characters; UI text at least 1rem.
5. Serif for page, dialog and answer headings only; sans for everything else; system mono for
   code. No italics.
6. Targets: 44px on phones, at least 24px (prefer 32-36px) on desktop. Actions are visible,
   never hover-only.
7. Every new screen lists its normal, empty, loading/slow, error and phone states before it is
   built, with exact words; errors show the gateway's `message` and `hint`.
8. Words say what happened and what to do, in plain language; status text claims only what the
   page knows; privacy text claims only what the code checks (`privacy-receipt.md`).
9. Focus: every interactive element shows the ring; dialogs and drawers move focus in, trap it,
   close on Escape and return it; nothing hidden is focusable; focus never lands on a removed
   element.
10. Screen readers: one polite status region per screen for progress; `role="alert"` only for
    problems; never make streaming or ticking text live.
11. Respect `prefers-reduced-motion`, `prefers-contrast: more`, `forced-colors` and the light /
    dark / system choice in every new component; use real borders or outlines, not shadows, for
    anything that must stay visible.
12. CSP: no inline code, no `style` attributes, no outside URLs (fonts, images, scripts); model
    output only as React elements. Plain-HTTP phones: every secure-context API needs a fallback.
13. Icons: drawn SVG from the shared set, `currentColor`, hidden from screen readers, always next
    to words or with an accessible name.
14. Reuse native elements (button, select, radio, dialog) and the existing components before
    adding new ones; no UI or icon library.

## Questions for the owner

1. **Branch under your own messages.** Today "Branch from here" appears under every message,
   including your questions. Now that it is always visible, that is one extra button per turn.
   Keep it under both (as designed, no behaviour change), or show it under answers only?
2. **The 10-second waiting hint** ("The first answer after a break, or with a different model,
   can take longer to start."): keep it, or show only the seconds counter?
3. **Rendered check:** may the first build serve as the rendered font check (one round of tweaks
   after, as the spec's mitigation says), or do you want a static sample page first?

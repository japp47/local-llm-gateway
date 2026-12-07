# Research: web-design-refresh (composer, model picker, non-green accent)

Date: 2026-12-06. Questions from: manager (owner tweak round after screenshots). Owner said: no green; make the message box bigger/longer; fix the Send button alignment; the model dropdown should use good design, with reference sites.

Not repeated here: what `research-visual.md` already holds (audit, reading comfort, Cloudscape bubble pattern, Radix scales, contrast method). Context read: `design.md` 1.1, 1.2, 1.3, 4.6, 4.11; `web/src/styles/tokens.css`; `research-visual.md`.

Method note for Q3: no script runner was available in this role. Every relative luminance (L) and ratio below was computed by hand with the WCAG 2.2 formula (channel `c = v/255`; `c/12.92` if `c <= 0.04045`, else `((c+0.055)/1.055)^2.4`; `L = 0.2126 R + 0.7152 G + 0.0722 B`; ratio `(L1+0.05)/(L2+0.05)`, no rounding). Good to about +/-0.01 in L and +/-0.03 in ratio. L values of the existing neutrals are taken from `design.md` 1.2 (manager re-checked those with a script). **The manager should re-run the new rows with the script before the build.** Nothing came within 0.15 of a threshold (see the flag list in Q3).

## Questions
1. How current chat apps and design systems lay out the composer (send button inside or outside the field, shape, size, position; field height, growth, max; width against the reading column; where the model picker sits; disabled and stop states).
2. How those apps present model choice; the accessible patterns for a custom picker and their keyboard rules; browser support (Dec 2026) for customizable native select, and whether it is usable with a fallback.
3. Non-green accent sets on the warm paper neutrals, with non-green replacements for `--color-user` and `--color-selected`, and hand-computed WCAG 2.2 contrast.

## Q1: Composer layout in chat apps and design systems

Evidence quality is uneven. Official, readable sources exist for Open WebUI (source code), Microsoft Atlas, Cloudscape (component props), SAP, PatternFly, Anthropic and Google (where the model control sits). No official page was found that gives the send-button shape, size or field heights for ChatGPT, Claude.ai, Gemini, Le Chat or Perplexity; those cells say "not verified" rather than guess.

| App / system | Send button: inside field or outside; shape, size, position | Field: start height, growth, max | Model picker and other controls | Disabled / stop | Source |
| --- | --- | --- | --- | --- | --- |
| Open WebUI (source, `main` branch read 2026-12-06) | The send and stop buttons are in the right-hand control group of a row placed **below the text area, inside the same `<form>`**. Send: `type="submit"`, `aria-label="Send message"`, `rounded-full` (a circle), padding `0.3125rem` around a `size-5` icon (about 30 px by arithmetic from the classes, not measured). `self-end`/`self-center` alignment. Whether one outer rounded box wraps text area and row was not visible in the excerpt read | Min/max height classes of the text area not in the excerpt. Docs: when the prompt wraps onto a second line, an expand button appears at the top right of the box and opens a full-height editor | Bottom row: left group has a **+** button (attachments, per-chat switches); middle group has tool/web-search/image toggles; **right group holds the model selector**, model controls, dictate, voice and send/stop. In narrow bars the controls move into the bar | Send is `disabled` and light grey when the box is empty; with text it is filled ink (`bg-base-1000 text-base-0`, i.e. inverted black/white). Stop replaces send, same circle, light fill, shown only while the user's response is running | [MessageInput.svelte (raw)](https://raw.githubusercontent.com/open-webui/open-webui/main/src/lib/components/chat/MessageInput.svelte), [Open WebUI chat features](https://docs.openwebui.com/features/chat-conversations/chat-features/) |
| Microsoft Atlas (the "copilot-style" input; Microsoft's own design system, not Fluent 2 itself) | Buttons sit in a **footer below the textarea, right side**, after an Attach button and a thin divider; "within the visual (not semantic) boundaries of the textarea", so they look like part of the field but are separate elements. Labelled "Send" button in the example | Examples use fixed `rows` (3 standard, 2 error variant); no auto-grow described. Character counter at the footer's left | Attach in the same footer. No model picker described | Error help text sits above the footer; textarea outline stays blue even in error. Send and Attach have `aria-label`; divider and icons `aria-hidden` | [Atlas chat pattern](https://microsoft.github.io/atlas-design/patterns/chat.html) |
| Microsoft Copilot / Fluent 2 | Not verified. A Web Chat issue records that Copilot disables Send when the box is empty while Teams keeps it clickable and shows a message (a proposal thread, not guidance) | not verified | not verified | See left | [BotFramework-WebChat #5149](https://www.github.com/microsoft/BotFramework-WebChat/issues/5149) |
| Cloudscape (AWS) prompt input | Placement of the action button not stated in the text read. Component source: one **action button** (icon configurable, can be disabled), plus slots for `secondaryActions` and `secondaryContent` (e.g. attachments); placement not stated in the doc comments | `maxRows` "Defaults to 3. Use -1 for infinite rows"; `minRows` sets the minimum number of lines | Pattern page: frequently used actions (e.g. file upload) go in the prompt input as secondary actions; composer stays pinned and only the message log scrolls; placeholder "Ask a question". Model selection not mentioned | Stop and loading are delegated to other patterns; not described on the page read | [Cloudscape prompt input props (source)](https://raw.githubusercontent.com/cloudscape-design/components/main/src/prompt-input/interfaces.ts), [Cloudscape chat pattern](https://cloudscape.design/patterns/genai/generative-AI-chat/) |
| SAP (Joule input field) | Send is one of the field's states (via search summary; the SAP pages returned 403 when opened) | "Can grow up to six lines" before the content scrolls (search summary) | AI prompt input "may display additional actions in a toolbar" (search summary) | not verified | [SAP Joule input field](https://www.sap.com/design-system/fiori-design-ios/v26-4/joule/components/joule-input-field), [SAP AI prompt](https://www.sap.com/design-system/btp/patterns/generative-ai/ai-prompt/usage) (403 on open; content from search result text only) |
| PatternFly AI chatbot | Send disabled until the user has typed text (search summary; the PatternFly page returned 404 when opened) | not verified | not verified | Disabled until text | [PatternFly chatbot guidelines](https://patternfly.org/patternfly-ai/chatbot/overview/design-guidelines) (search summary only) |
| Carbon AI chat | Official docs confirm a **stop-streaming button in the input field**; older Carbon chatbot pattern lists a text input, a configurable button for other input (e.g. voice) and a submit button. Placement and growth not described | not verified | not verified | Stop exists; look not described | [Carbon AI chat docs](https://chat.carbondesignsystem.com/tag/latest/docs/documents/Server_communication.html), [Carbon chatbot usage](https://carbondesignsystem.com/community/patterns/chatbot/usage) (via search results) |
| Material Design 3 | No chat-composer pattern found. Building blocks only: text field with a trailing slot (a trailing icon button fits there) and multiline fields that grow up to a line limit | Line limit is a parameter in Compose | n/a | n/a | [Compose Material3 TextField](https://developer.android.com/reference/kotlin/androidx/compose/material3/TextField.composable) (via search; building blocks, not a chat pattern) |
| Claude.ai | Not verified (no official layout page). Official help: "The selected model and effort level appear next to the send button" | not verified | **Model name (and effort) next to the send button**; a click opens the choice; "More models" lists extra ones. An older version of the article said the model name appeared under the text input | not verified | [Claude help: model, effort, thinking](https://support.claude.com/en/articles/8664678-change-the-model-effort-and-thinking-settings) |
| ChatGPT | Not verified. Secondhand: OpenAI's help is quoted (by a user in the community forum) as placing the picker at the top of the conversation on iOS and Android; users report it missing there after a simplification; a third-party guide says web uses a tier label in the conversation header with a "Configure" section in the flyout | not verified | Header, not the composer, per those secondhand sources | not verified | [OpenAI community: model picker disappeared](https://community.openai.com/t/the-model-picker-disappeared/1389766) (forum signal), [TechRadar](https://www.techradar.com/ai-platforms-assistants/chatgpt/chatgpt-might-not-be-using-the-model-you-think-and-its-also-hiding-others-in-settings) |
| Gemini | Not verified. A "+" on the left of the bar and an empty pill-shaped bar are described by one teardown (secondary) | not verified | Web: a **dropdown in the bottom-right corner of the prompt box**; the names are Fast / Thinking / Pro; "@" menu can insert a model. Mobile: a lozenge to the left of the microphone (search summary). Android Authority reported in March 2026 a beta that might move it to the header, so placement varies by version | not verified | [9to5Google, 2026-01-02](https://9to5google.com/2026/01/02/gemini-model-switch/) (news site), [AI UX Playground teardown, updated 2026-07-10](https://aiuxplayground.com/teardowns/compare/design-the-composer) (secondary) |
| Perplexity | Not verified | not verified | Model picker on the bar beside the mic and voice control on the right; mode chips inside the ask bar (teardown, secondary) | not verified | [AI UX Playground teardown](https://aiuxplayground.com/teardowns/compare/design-the-composer) |
| Mistral Le Chat | Not verified. Official help says Le Chat Enterprise runs the latest model and there are no near-term plans to pick a specific model; agents built in Le Chat have no picker. A third-party guide describes a selector on paid tiers | not verified | Official docs: no picker for Enterprise. Product may have been reorganised (help centre mentions "Vibe") | not verified | [Mistral help: Enterprise model choice](https://help.mistral.ai/en/articles/347547-what-models-run-le-chat-enterprise-can-i-pick-a-specific-model) |
| LM Studio | Not verified. The chat docs page read does not describe the input or model picker | not verified | not verified | not verified | [LM Studio chat docs](https://lmstudio.ai/docs/app/basics/chat) |
| Jan | Not verified. Docs say only "select it from the model selector in any chat" | not verified | Location not stated | not verified | [Jan quickstart](https://docs.jan.ai/desktop/quickstart) |
| Msty | Not verified (docs read earlier list features, not layout) | | | | [Msty main chat](https://docs.msty.ai/studio/conversations/main-chat) |

Other facts from the sources:
- Composer width against the reading column: none of the sources read states it (Cloudscape's width guidance covers chat bubbles, not the composer). Not verified for any product.
- Common shape across the sources that describe it (Open WebUI source, Atlas): the field and its action buttons form one visual unit, with the buttons in a row at the bottom, the send action at the right end. Atlas notes the buttons stay separate elements in the markup.
- Send state: empty = disabled (Open WebUI, PatternFly summary); stop = same position as send (Open WebUI; Carbon says stop is in the input field). A community send-button component note says a distinct "filled dark square" for stop (secondary, [21st.dev](https://21st.dev/@aadixc0de/components/send-button)).
- Where model choice sits is split: inside the composer's bottom row (Open WebUI, Claude.ai, Gemini web, Perplexity per teardown) versus the header (ChatGPT per secondhand sources, and the current page).
- Touch target: the Open WebUI send button is about 30 px by arithmetic; a phone-specific size was not checked. WCAG 2.5.8 needs 24 px, Apple asks for 44 pt (see `research-visual.md` Q4).

What it means for us: in the sources that can be checked, the send button is part of the field's visual unit (a row at the bottom of the box, send at the right end, circle or labelled button), the empty state is disabled, and stop takes the same place. Today's page has Send as a separate button outside the field, which none of those sources do. The model picker is split between composer row and header; both have real products behind them.

Unchecked: send-button geometry, field start height and max height for ChatGPT, Claude.ai, Gemini, Le Chat, Perplexity, LM Studio, Jan, Msty, Fluent 2, Carbon, SAP, PatternFly, Material (no official page found or page blocked); Cloudscape's action-button placement and stop state; the outer container of Open WebUI's box; composer width against the message column in all of them.

## Q2: Model picker

### How the apps present model choice

| App | Control | What it shows | Source |
| --- | --- | --- | --- |
| Claude.ai | Model name as a button next to Send; opens a menu; "More models"; "Effort" option inside | Model names; the help page does not mention descriptions | [Claude help](https://support.claude.com/en/articles/8664678-change-the-model-effort-and-thinking-settings) |
| Gemini | Dropdown in the prompt box (web); modes Fast / Thinking / Pro | Short descriptions per mode in news coverage ("Answers quickly" for Fast; "Thinks through complex topics" for Thinking with 3 Pro, as of the Dec 2025 article), outcome-style labels rather than model names | [9to5Google redesign, 2025-10-23](https://9to5google.com/2025/10/23/gemini-model-switcher-redesign/) (search summary), [AI UX Playground](https://aiuxplayground.com/teardowns/compare/design-the-composer) |
| ChatGPT | Tier menu opened from a header label (secondhand) | Outcome labels, a "Configure" section for extra models (secondhand) | [TechRadar](https://www.techradar.com/ai-platforms-assistants/chatgpt/chatgpt-might-not-be-using-the-model-you-think-and-its-also-hiding-others-in-settings) |
| Open WebUI | Own selector component in the composer's right group; typing `/model` opens the picker with a search box focused on desktop; also available on the new-chat screen | Names, search | [Open WebUI chat features](https://docs.openwebui.com/features/chat-conversations/chat-features/), [MessageInput.svelte](https://raw.githubusercontent.com/open-webui/open-webui/main/src/lib/components/chat/MessageInput.svelte) |
| Jan | "Model selector in any chat" | not verified | [Jan quickstart](https://docs.jan.ai/desktop/quickstart) |

Common to the ones that could be verified: a button that shows the current choice and opens a popup list. None uses an unstyled native `<select>` in the sources read. (Absence in the sources, not proof about the products.)

What the gateway can supply today: `GET /v1/models` returns only `{ id, default }` per model (`ModelInfo` in `src/api/schemas.ts`). A picker with descriptions would need more data from the gateway; names alone need nothing.

### Accessible patterns for a custom picker (WAI-ARIA Authoring Practices)

| Pattern | Roles and attributes | Keyboard (from APG) | Notes | Source |
| --- | --- | --- | --- | --- |
| Select-only combobox (the APG's closest match to a native select) | Trigger `role="combobox"` with `aria-controls`, `aria-expanded`, `aria-labelledby`; popup `role="listbox"` with `role="option"` items; `aria-activedescendant` points at the active option (DOM focus stays on the trigger); `aria-selected="true"` on the active option | Closed: Down Arrow, Alt+Down, Enter, Space open without changing the value; Up Arrow opens on the first option; Home/End open on first/last; printable keys open and jump (typing quickly matches the string, repeating one letter cycles). Open: Up/Down move one option; Home/End first/last; Page Up/Down move 10; Enter or Space sets the value, closes, returns focus; Alt+Up sets and closes; **Tab sets the value, closes and moves on (unlike a native select)**; Escape closes and keeps the value | Script must scroll the active option into view (browsers do not for `aria-activedescendant`), which matters for zoomed users. The page states the example is illustrative and needs thorough assistive-technology testing before production | [APG select-only combobox](https://www.w3.org/WAI/ARIA/apg/patterns/combobox/examples/combobox-select-only/) |
| Menu button + menu with `menuitemradio` | Button `aria-haspopup="menu"`, `aria-expanded`, optional `aria-controls`; container `role="menu"`; items `role="menuitemradio"` with `aria-checked="true"` on the current one; separators recommended between groups | Button: Enter or Space opens and focuses the first item; Down Arrow (optional) opens on first; Up Arrow (optional) opens on last. In the menu: Up/Down move (optional wrap); Home/End first/last; type-ahead (optional); Enter activates the item and closes; Space (optional) checks without closing; Escape closes and returns focus to the button; Tab leaves and closes | Menu is meant for actions; choosing a value from a list is the listbox/combobox job. The menu-button page itself does not discuss menu versus listbox (not stated) | [APG menu button](https://www.w3.org/WAI/ARIA/apg/patterns/menu-button/), [APG menubar (menu keys)](https://www.w3.org/WAI/ARIA/apg/patterns/menubar/) |
| Single-select listbox (always visible list) | `role="listbox"` with `role="option"`; `aria-selected` or `aria-checked` (not both); needs a visible label or `aria-label` unless inside another widget | Up/Down move focus (selection may follow); Home/End recommended for more than five options; type-ahead recommended (especially more than seven options) | A collapsible dropdown is covered by the combobox pattern, not this page | [APG listbox](https://www.w3.org/WAI/ARIA/apg/patterns/listbox/) |

### Customizable native select (`appearance: base-select`, `::picker(select)`)

| Browser | Status per Can I Use (page read 2026-12-06) | Source |
| --- | --- | --- |
| Chrome desktop | Supported from 135 (listed through 161); 4-134 not supported | [Can I Use](https://caniuse.com/mdn-css_properties_appearance_base-select_single_dropdown) |
| Edge | Supported from 135 | same |
| Chrome for Android | 158 listed as supported | same |
| Samsung Internet | Supported from 29 | same |
| Safari desktop | Supported from 27 (27-27.3 and Technology Preview); 3.1-26.6 not supported | same; WebKit: ["Customizable select is coming to Safari 27"](https://webkit.org/blog/18117/the-golden-rule-of-customizable-select/) |
| Safari on iOS | Supported from 27.0 (27.0-27.2 listed); 3.2-26.7 not supported | same |
| Firefox | **Not supported; "disabled by default" 149-164** (a Mozilla preference exists, `layout.css.appearance-base-select.enabled`; no ship date found) | same; [Mozilla bug 1974787](https://bugzilla.mozilla.org/show_bug.cgi?id=1974787); [Intent to Prototype, Jan 2026](https://groups.google.com/a/mozilla.org/g/dev-platform/c/B-oaFdvbrCI) |

Other facts:
- MDN labels it "Limited availability", not Baseline, because it does not work in some of the most widely used browsers. It is described as progressive enhancement: non-supporting browsers show the "classic" select; non-text content in `<option>` is stripped to plain text, and the control still works. Detect with `@supports (appearance: base-select)` or `CSS.supports("appearance", "base-select")`. [MDN Customizable select](https://developer.mozilla.org/en-US/docs/Learn_web_development/Extensions/Forms/Customizable_select), [Chrome guide](https://developer.chrome.com/docs/modern-web-guidance/guides/forms/branded-select-styling).
- You opt in on both `select` and `::picker(select)` (the picker cannot be opted in alone). Options can hold rich content (images, spans) in supporting browsers; `<selectedcontent>` mirrors the chosen option into the closed button; `::picker-icon` styles the arrow; `option::checkmark` the check. [MDN](https://developer.mozilla.org/en-US/docs/Learn_web_development/Extensions/Forms/Customizable_select), [WWDC26 session 315](https://developer.apple.com/fr/videos/play/wwdc2026/315/).
- The browser keeps focus handling and accessibility bindings; keep a `<label>`; the Chrome guide says keep text contrast at least 3:1 against custom backgrounds. Arbitrary content in the button "can alter the accessible value exposed to assistive technology"; extra picker content beyond options "is not recommended"; `::checkmark` and `::picker-icon` are not in the accessibility tree. WebKit's rule: always provide text for options; icon-only options are inaccessible and break in non-supporting browsers. [MDN](https://developer.mozilla.org/en-US/docs/Learn_web_development/Extensions/Forms/Customizable_select), [WebKit](https://webkit.org/blog/18117/the-golden-rule-of-customizable-select/).
- Cost noted by Chrome's guide: opting in "opts out of native mobile UI controls" (for example the iOS scroll wheel), and base-select removes the default sizing to the longest option, so a width is needed. [Chrome guide](https://developer.chrome.com/docs/modern-web-guidance/guides/forms/branded-select-styling).
- Some JavaScript frameworks block these features or fail hydration with SSR (MDN). Whether React 19 on this page is affected was not tested.
- The page's CSP (`style-src 'self'`) allows styles from the stylesheet; `::picker(select)` is CSS, so no inline style is needed. Not tested in a browser.

### What each option costs (facts, not a pick)

| Option | Looks | Works in | Costs |
| --- | --- | --- | --- |
| Keep native `<select>`, restyle the closed control only (today) | Closed state is ours; the opened list is the operating system's menu; no descriptions | Everywhere, including phones with the OS picker | Open list cannot match the theme beyond `color-scheme` (native, not verified per OS) |
| Native `<select>` plus `appearance: base-select` behind `@supports` | Styled closed button and styled popup in Chrome/Edge/Android Chrome 135+/158+, Safari 27+ desktop and iOS; classic select elsewhere (Firefox, older Safari/iOS 26 and earlier) | Same element and keyboard model everywhere; the browser owns accessibility | Two looks to test; descriptions inside options show only where supported (plain text elsewhere); gives up the native iOS picker on supporting iOS (Chrome guide); needs a width |
| Custom select-only combobox (APG) | Fully ours, same in every browser, can show names plus short descriptions | Everywhere | We own the keyboard rules in the table above, scrolling, outside-click and Escape handling, touch targets (44 px), forced-colors borders, and VoiceOver/TalkBack testing (APG states the example needs AT testing); no native iOS picker; more code than any other option; no UI library is allowed |
| Custom menu button with `menuitemradio` | Ours, a familiar "model name button opens a menu" look | Everywhere | Same ownership costs; the APG frames menus as action lists, and Tab/typing rules differ from a select; screen readers announce "menu radio button" |

What it means for us: the apps that could be checked show the current model on a button that opens a list; none was verified to use an unstyled native select. Customizable select is usable with a fallback to the normal select (Chrome 135+, Safari 27 on Mac and iOS 27, not Firefox; iOS 26 and earlier keep the classic select), but the gateway's model list today carries only ids, so descriptions would first need data the API does not return.

Unchecked: the share of users on iOS 27 / Safari 27 / Chrome 135+ (no usage data read); behaviour of an opted-in select on a real iPhone (whether the OS picker is replaced); how the opened picker looks under `forced-colors` and `prefers-contrast: more`; the Popover API as a base for a custom picker (not researched); React interaction with `<selectedcontent>` and `<button>` children of `<select>`; Claude.ai's and ChatGPT's actual menu content (not visible without the products).

## Q3: A non-green accent on the warm neutrals

### What calm reading and chat products use (signals, not a standard)

| Direction | Evidence | Source |
| --- | --- | --- |
| Inverted ink (near-black on light, near-white on dark) for the main button | Open WebUI's send button is `bg-base-1000 text-base-0` when enabled, a black/white inversion with no hue | [MessageInput.svelte](https://raw.githubusercontent.com/open-webui/open-webui/main/src/lib/components/chat/MessageInput.svelte) |
| Warm clay / terracotta against warm paper neutrals | The clay-orange of Anthropic's identity appears with at least three different hex codes in unofficial sources (`#d97757`, `#cc785c`, `#c96442`), so they are reverse-engineered, not official; one unofficial list also gives a neutral set of `#141413`, `#faf9f5`, `#e8e6dc`. Geist Studio is credited with the identity (secondhand) | [Skill-wiki palette note](https://skill-wiki.github.io/atom/frontend-design/fact-anthropic-brand-palette) (community list, provenance unclear), [Abduzeedo write-up](https://abduzeedo.com/node/88673), [DesignRush](https://www.designrush.com/best-designs/logo/claude-logo-design-the-ai-mark-built-to-look-none-of-its-rivals) |
| Brand colour kept to accents and badges, system colours for text and dividers | OpenAI Apps SDK UI guidelines: "Use brand colors on accents and badges"; do not tint text-area backgrounds | [OpenAI UI guidelines](https://developers.openai.com/apps-sdk/concepts/ui-guidelines) |
| Blue and indigo | Common in enterprise systems (Cloudscape, Atlas, Carbon use a blue action colour); no source read states a calming effect. Not verified for each | none read |

No source read measures that any hue feels "calmer" or more "trustworthy"; those are design judgments for the owner.

### Four candidate sets

Tokens that change in each set: `--color-accent`, `--color-accent-hover`, `--color-on-accent`, `--color-user`, `--color-selected`. Everything that follows the accent (focus ring, selected bar, status dot, checked theme option, info banner bar, primary button) changes with it. All other tokens stay as in `tokens.css`, including danger `#9e2f27` / `#ec8f86`, warn `#85500a` / `#e8b65f` and warn-bg `#fbefd9` / `#3a2e1a`.

| Set | Token | Light | Dark |
| --- | --- | --- | --- |
| **A. Ink** (warm near-black; neutral tints) | accent | `#26231f` | `#e8e3d8` |
| | accent-hover | `#433f38` | `#f6f2e9` |
| | on-accent | `#ffffff` | `#1a1916` |
| | user | `#efe9dc` | `#2e2b26` |
| | selected | `#fffefa` (the surface colour: the open row "lifts" to white) | `#3a3731` |
| **B. Clay** (warm terracotta; sand user block, clay-tinted open row) | accent | `#a64d22` | `#e08a62` |
| | accent-hover | `#8f3f19` | `#eba07c` |
| | on-accent | `#ffffff` | `#1a1916` |
| | user | `#efe9dc` | `#2e2b26` |
| | selected | `#f1e0d5` | `#402f27` |
| **C. Slate blue** (cool blue; blue-grey tints) | accent | `#2b5d8f` | `#8fb4e3` |
| | accent-hover | `#234b78` | `#a9c6ec` |
| | on-accent | `#ffffff` | `#101a26` |
| | user | `#e6edf5` | `#232d3b` |
| | selected | `#dae5f2` | `#2a3a50` |
| **D. Indigo** (blue-violet; lilac-grey tints) | accent | `#4a3f9f` | `#aaa3f0` |
| | accent-hover | `#3b3282` | `#bdb8f6` |
| | on-accent | `#ffffff` | `#15122b` |
| | user | `#ece9f6` | `#2b2840` |
| | selected | `#e3e0f3` | `#38345a` |

Hue angles (HSV hue from RGB, hand-computed) for the "distinct from danger and warn" check: danger light `#9e2f27` about 4 deg, danger dark `#ec8f86` about 5 deg; warn text light `#85500a` about 34 deg, dark `#e8b65f` about 38 deg; warn-bg `#fbefd9` about 39 deg. Clay light `#a64d22` about 19.5 deg and dark `#e08a62` about 19 deg: **only about 15 deg from danger and 15-19 deg from warn, in both themes**. Slate blue about 210 deg and indigo about 247 deg are far from both. Ink has no hue. Sand user `#efe9dc` has a hue near 41 deg at low saturation, the same hue family as warn-bg (more saturated), so in sets A and B the info banner (user colour) and problem banner (warn-bg) are both pale warm fills, told apart by the 4 px bar (accent vs amber) and role text.

### Relative luminance (L) of every new colour

| Colour | L | Colour | L |
| --- | --- | --- | --- |
| A light accent `#26231f` | 0.0172 | A dark accent `#e8e3d8` | 0.7707 |
| A light hover `#433f38` | 0.0503 | A dark hover `#f6f2e9` | 0.8898 |
| user `#efe9dc` (A, B light) | 0.8178 | A/B dark user `#2e2b26` | 0.0245 |
| A light selected `#fffefa` | 0.9905 (design 1.2) | A dark selected `#3a3731` | 0.0385 |
| B light accent `#a64d22` | 0.1353 | B dark accent `#e08a62` | 0.3490 |
| B light hover `#8f3f19` | 0.0947 | B dark hover `#eba07c` | 0.4425 |
| B light selected `#f1e0d5` | 0.7680 | B dark selected `#402f27` | 0.0327 |
| C light accent `#2b5d8f` | 0.1033 | C dark accent `#8fb4e3` | 0.4402 |
| C light hover `#234b78` | 0.0675 | C dark hover `#a9c6ec` | 0.5487 |
| C light user `#e6edf5` | 0.8399 | C dark user `#232d3b` | 0.0255 |
| C light selected `#dae5f2` | 0.7735 | C dark selected `#2a3a50` | 0.0410 |
| C dark on-accent `#101a26` | 0.0099 | | |
| D light accent `#4a3f9f` | 0.0751 | D dark accent `#aaa3f0` | 0.4102 |
| D light hover `#3b3282` | 0.0482 | D dark hover `#bdb8f6` | 0.5173 |
| D light user `#ece9f6` | 0.8275 | D dark user `#2b2840` | 0.0240 |
| D light selected `#e3e0f3` | 0.7610 | D dark selected `#38345a` | 0.0403 |
| D dark on-accent `#15122b` | 0.0077 | | |

Fixed inputs from `design.md` 1.2: light page 0.9393, surface 0.9905, sidebar 0.8556, code 0.8326, warn-bg 0.8725, text 0.0131, muted 0.1078, white 1.0; dark page 0.0097 (also on-accent `#1a1916`), surface 0.0214, sidebar 0.0146, code 0.0177, warn-bg 0.0293, text 0.8087, muted 0.4205.

### Contrast ratios (needs: on-accent text 4.5; accent against fills 3; text and muted on tints 4.5)

**Light**

| Pair | A Ink | B Clay | C Slate blue | D Indigo |
| --- | --- | --- | --- | --- |
| on-accent on accent (>=4.5) | 15.64 | 5.67 | 6.85 | 8.39 |
| on-accent on accent-hover (>=4.5) | 10.47 | 7.26 | 8.94 | 10.69 |
| accent vs page (>=3; >=4.5 if text) | 14.73 | 5.34 | 6.46 | 7.91 |
| accent vs surface | 15.50 | 5.61 | 6.79 | 8.32 |
| accent vs sidebar | 13.49 | 4.89 | 5.91 | 7.24 |
| accent vs user | 12.92 | 4.68 | 5.81 | 7.01 |
| accent vs selected | 15.50 | 4.41 | 5.37 | 6.48 |
| accent vs code | 13.14 | 4.76 | 5.76 | 7.05 |
| accent vs warn-bg | 13.74 | 4.98 | 6.02 | 7.37 |
| text `#201e1a` on user (>=4.5) | 13.75 | 13.75 | 14.10 | 13.91 |
| text on selected | 16.49 | 12.96 | 13.05 | 12.85 |
| muted `#605c54` on user (>=4.5) | 5.50 | 5.50 | 5.64 | 5.56 |
| muted on selected | 6.59 | 5.18 | 5.22 | 5.14 |

**Dark**

| Pair | A Ink | B Clay | C Slate blue | D Indigo |
| --- | --- | --- | --- | --- |
| on-accent on accent (>=4.5) | 13.75 | 6.68 | 8.18 | 7.98 |
| on-accent on accent-hover (>=4.5) | 15.74 | 8.25 | 9.99 | 9.84 |
| accent vs page (>=3; >=4.5 if text) | 13.75 | 6.68 | 8.21 | 7.71 |
| accent vs surface | 11.49 | 5.59 | 6.87 | 6.45 |
| accent vs sidebar | 12.70 | 6.18 | 7.59 | 7.12 |
| accent vs user | 11.02 | 5.36 | 6.49 | 6.22 |
| accent vs selected | 9.27 | 4.83 | 5.39 | 5.10 |
| accent vs code | 12.12 | 5.89 | 7.24 | 6.80 |
| accent vs warn-bg | 10.35 | 5.03 | 6.18 | 5.80 |
| text `#ece8df` on user (>=4.5) | 11.53 | 11.53 | 11.37 | 11.60 |
| text on selected | 9.70 | 10.38 | 9.44 | 9.51 |
| muted `#b3ada1` on user (>=4.5) | 6.32 | 6.32 | 6.23 | 6.36 |
| muted on selected | 5.31 | 5.69 | 5.17 | 5.21 |

Worked example (set B light, so the manager can spot-check): accent `#a64d22`: R 166 -> c 0.6510 -> linear 0.3814; G 77 -> 0.3020 -> 0.0742; B 34 -> 0.1333 -> 0.0160; L = 0.2126 x 0.3814 + 0.7152 x 0.0742 + 0.0722 x 0.0160 = 0.1353. White on it: 1.05 / 0.1853 = 5.67.

Flags:
- **Within 0.15 of a threshold: none.** The thinnest margins are all above 0.35: B light accent vs selected 4.41 (threshold 3, margin 1.41, but note it would miss 4.5 if the accent were ever used as text on the open row); muted on selected D light 5.14, C dark 5.17, B light 5.18 (threshold 4.5, margin 0.64 or more); B light accent vs sidebar 4.89 (margin 0.39 if ever used as text on the sidebar).
- All four accents also clear 4.5 against page and surface in light and dark, so each could be used as text there (design 1.3 keeps it "reserved").
- Under `prefers-contrast: more` the muted override is darker in light and lighter in dark (`#45413b` / `#d2cdc3`), so muted on the new tints rises; not recomputed. Forced colours replace all of these.
- Dark selected fills sit at L 0.033-0.041, against hover `#322f2a` at 0.0288: the open row differs from a hovered row mostly in hue (B, C, D) or by a small lightness step (A). The bar, bold weight and `aria-current` still carry the state, as in `design.md` 4.3. Light: selected is `#fffefa` (A), or about the same lightness as hover 0.7553 (B 0.768, C 0.774, D 0.761), differing in hue only. Not measured as a visual difference on screen.
- Sets A and B share the sand user tint, whose lightness (0.8178) is close to code `#efebe2` (0.8326): a your-message block and a code block would be near-identical fills in these two sets. Sets C and D use a hue to separate them.
- Clay's closeness to danger and warn hue is the main constraint; every place danger or warn colours appear is also carried by words and icons per `design.md`.
- In set A the accent equals the text colour in practice (light `#26231f` vs text `#201e1a`; dark `#e8e3d8` vs text `#ece8df`): primary buttons, the focus ring and the selected bar become the same ink as text; contrast is high but the accent no longer carries a separate colour signal.
- Set C and D tints are cool on a warm page; whether that reads as a clash is a visual judgment not tested here (no browser in this role).

What it means for us: all four sets pass every requested pair with room to spare, so contrast does not choose between them. What differs is the hue risk (clay near danger and warn), the loss of a separate accent signal (ink), and cool tints on a warm page (blue, indigo). The shared sand tint (A, B) is close to the code fill in lightness.

Unchecked: on-screen appearance of any set (no render); contrast under `prefers-contrast: more` for the new tints; colour-vision-deficiency simulation of clay against danger and warn (not run); exact brand colours of any product (only unofficial hex lists found); whether the hover-on-ink primary button (lighter in light theme, lighter in dark theme) feels right.

## Summary for the product and architect roles
- Composer: in the sources that can be verified (Open WebUI source, Microsoft Atlas), the send button is part of the field's visual unit, in a row at the bottom with send at the right end, a circle (Open WebUI, about 30 px by arithmetic) or a labelled button (Atlas); empty means disabled and stop takes the same spot. Today's page puts Send outside the field. Field heights, growth limits and widths for ChatGPT, Claude.ai, Gemini, Le Chat, Perplexity, LM Studio, Jan, Msty and most design systems could not be verified (Cloudscape `maxRows` defaults to 3; SAP Joule grows to six lines via a search summary only).
- Model picker location is split: composer row (Claude.ai "next to the send button", Gemini web bottom right, Open WebUI right group, Perplexity per teardown) versus header (ChatGPT per secondhand sources, and today's page). The gateway's `/v1/models` returns only `{ id, default }`, so descriptions would need new API data.
- Customizable select per Can I Use: Chrome/Edge 135+, Safari 27+ on Mac and iOS 27.0+, Samsung 29+; Firefox disabled by default through 164; iOS 26 and earlier unsupported. It falls back to the normal select; it gives up the native iOS picker on supporting iOS (Chrome guide) and rich option content shows only where supported. A fully custom picker means owning the APG select-only combobox rules (Tab commits the value, Escape keeps it, Alt+Down, type-ahead) and the APG says its example needs real assistive-technology testing.
- Accent: four non-green sets (ink, clay, slate blue, indigo) with tints, all computed (by hand) to pass every requested pair, none within 0.15 of a threshold. Clay's hue sits only about 15 deg from danger and 15-19 deg from warn; ink makes the accent the same as the text colour; sand tints in A and B are near the code fill; blue and indigo add cool tints to a warm page.
- Re-run the Q3 numbers with the script before the build (hand arithmetic, no tool in this role).

## Sources
- [Open WebUI MessageInput.svelte (raw, main)](https://raw.githubusercontent.com/open-webui/open-webui/main/src/lib/components/chat/MessageInput.svelte): send/stop button classes, bottom control row, model selector placement
- [Open WebUI chat features](https://docs.openwebui.com/features/chat-conversations/chat-features/): + button, expand button, `/model` picker
- [Microsoft Atlas chat pattern](https://microsoft.github.io/atlas-design/patterns/chat.html): textarea-form, footer buttons, rows, aria labels
- [BotFramework-WebChat #5149](https://www.github.com/microsoft/BotFramework-WebChat/issues/5149): Copilot disables Send when empty (proposal thread)
- [Cloudscape prompt input props](https://raw.githubusercontent.com/cloudscape-design/components/main/src/prompt-input/interfaces.ts), [Cloudscape chat pattern](https://cloudscape.design/patterns/genai/generative-AI-chat/): maxRows default 3, slots, pinned composer, placeholder
- [SAP Joule input field](https://www.sap.com/design-system/fiori-design-ios/v26-4/joule/components/joule-input-field), [SAP AI prompt](https://www.sap.com/design-system/btp/patterns/generative-ai/ai-prompt/usage), [PatternFly chatbot](https://patternfly.org/patternfly-ai/chatbot/overview/design-guidelines): six-line growth and disabled-until-text, from search result text only (pages blocked)
- [Carbon AI chat docs](https://chat.carbondesignsystem.com/tag/latest/docs/documents/Server_communication.html), [Carbon chatbot usage](https://carbondesignsystem.com/community/patterns/chatbot/usage): stop button in the input (search result text)
- [Claude help: model, effort, thinking](https://support.claude.com/en/articles/8664678-change-the-model-effort-and-thinking-settings): model name next to send
- [9to5Google, Gemini model switch (2026-01-02)](https://9to5google.com/2026/01/02/gemini-model-switch/), [9to5Google redesign (2025-10-23)](https://9to5google.com/2025/10/23/gemini-model-switcher-redesign/): Gemini placement and modes
- [OpenAI community: model picker disappeared](https://community.openai.com/t/the-model-picker-disappeared/1389766), [TechRadar](https://www.techradar.com/ai-platforms-assistants/chatgpt/chatgpt-might-not-be-using-the-model-you-think-and-its-also-hiding-others-in-settings): ChatGPT picker (secondhand)
- [AI UX Playground composer teardown (2026-07-10)](https://aiuxplayground.com/teardowns/compare/design-the-composer): secondary signal for Claude, Perplexity, Gemini
- [Mistral help: Enterprise model choice](https://help.mistral.ai/en/articles/347547-what-models-run-le-chat-enterprise-can-i-pick-a-specific-model), [LM Studio chat docs](https://lmstudio.ai/docs/app/basics/chat), [Jan quickstart](https://docs.jan.ai/desktop/quickstart), [Msty main chat](https://docs.msty.ai/studio/conversations/main-chat): what these say (little)
- [APG select-only combobox](https://www.w3.org/WAI/ARIA/apg/patterns/combobox/examples/combobox-select-only/), [APG menu button](https://www.w3.org/WAI/ARIA/apg/patterns/menu-button/), [APG menubar](https://www.w3.org/WAI/ARIA/apg/patterns/menubar/), [APG listbox](https://www.w3.org/WAI/ARIA/apg/patterns/listbox/): roles and keyboard rules
- [Can I Use: base-select single dropdown](https://caniuse.com/mdn-css_properties_appearance_base-select_single_dropdown): browser support table
- [MDN Customizable select](https://developer.mozilla.org/en-US/docs/Learn_web_development/Extensions/Forms/Customizable_select), [Chrome branded select styling](https://developer.chrome.com/docs/modern-web-guidance/guides/forms/branded-select-styling), [WebKit: golden rule of customizable select](https://webkit.org/blog/18117/the-golden-rule-of-customizable-select/), [WWDC26 session 315](https://developer.apple.com/fr/videos/play/wwdc2026/315/): fallback, accessibility notes, costs
- [Mozilla bug 1974787](https://bugzilla.mozilla.org/show_bug.cgi?id=1974787), [Mozilla Intent to Prototype](https://groups.google.com/a/mozilla.org/g/dev-platform/c/B-oaFdvbrCI): Firefox status (search result text)
- [OpenAI Apps SDK UI guidelines](https://developers.openai.com/apps-sdk/concepts/ui-guidelines), [Skill-wiki Anthropic palette note](https://skill-wiki.github.io/atom/frontend-design/fact-anthropic-brand-palette), [Abduzeedo](https://abduzeedo.com/node/88673), [DesignRush](https://www.designrush.com/best-designs/logo/claude-logo-design-the-ai-mark-built-to-look-none-of-its-rivals): accent direction signals (the last three are unofficial)
- Repo: `docs/specs/web-design-refresh/design.md` (1.1-1.3, 4.6, 4.11), `web/src/styles/tokens.css`, `docs/specs/web-design-refresh/research-visual.md`, `src/api/schemas.ts` (`ModelInfo`), `web/src/ChatView.tsx` (current `<select>`)

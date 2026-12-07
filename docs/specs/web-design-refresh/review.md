# Review: web-design-refresh (round 1, 2026-12-07)

Reviewer subagent, base `f125bd1`, working tree. Gateway code (`src/`), `docs/openapi.json` and
the contract test are unchanged. `quality-gates.sh verify`: all PASS; unit WARN = two renamed
tests (same assertions; documented in build notes T7, T8). Not re-run by the reviewer:
`scripts/e2e.sh`, `npm run pack:smoke` (builder: 196/0, pass).

## Findings

| # | Severity | Where | Finding | Fix (round 1) |
| --- | --- | --- | --- | --- |
| 1 | major | `chat-status.ts` `sendOutcome`, `App.tsx` send | Stop pressed before the 200 was `stopped`; the text was not put back, but the gateway saves nothing before the provider opens (`conversation.service.ts`), so the question was lost | see "Fixes" |
| 2 | major | `App.tsx` `announce` | `announce(null)` (refused, failed) left the pending "Waiting for the answer." timer, so a fast refusal was followed by "Waiting…" | see "Fixes" |
| 3 | major | `App.tsx` reload after a send | the reload `open(id)` jumped back to the answering conversation although the person had picked another one, keeping that view's draft and rename form (Enter could send B's text into A) | see "Fixes" |
| 4 | minor | `App.tsx` `open()` | closed the drawer on every reload, dropping focus to `<body>` on a phone | see "Fixes" |
| 5 | minor | `App.tsx` retry loop | a new send within ~2 s of Stop could show the new question twice | see "Fixes" |
| 6 | minor | retry loop + `RATE_LIMIT_MAX` | page GETs count against the per-key limit (default 20/min); browser checks ran at 1000 | noted; older issue outside scope |
| 7 | minor | `ChatView.tsx` hint | `aria-describedby` on the hint also on touch devices (hidden by CSS but still read) | see "Fixes" |
| 8 | minor | `scripts/e2e.sh` phone section | the phone fetching a font over the Wi-Fi address was not checked end to end | see "Fixes" |
| 9 | nit | `CHANGELOG.md` | "Literata for answers" (answers are Atkinson) | fixed |
| 10 | nit | `App.tsx`, others | unnamed numbers (100 ms, 4 tries, 500 ms); nested ternaries | numbers named; ternaries left |
| 11 | nit | `spikes/web-design-refresh/*.png`, `results.json` | throwaway images not ignored | ignored |

Checked and fine (reviewer): CSP (no inline code or style attributes; boot script first; preload
`crossorigin`), model output still React elements only, receipt wording claims nothing new,
phone access (fonts and boot script under `/assets/*`), sign-in, dependencies (two Fontsource
packages pinned), viewKey, Devices dialog, scroll follow.

Not checked by the reviewer: real-browser hand checks (Safari, iPhone, VoiceOver, forced
colours, Increase contrast, zoom), server mode by hand, the default rate limit. These are T14
hand checks for the owner.

## Fixes (round 1, builder)

1. `sendOutcome`: Stop before the gateway accepted the message is `refused` (nothing saved):
   the text goes back with "Not sent. Your message is back in the box." (existing words, no new
   wording). The test expectation changed by design; `opened && aborted` stays `stopped`. A
   tiny window remains where the gateway saved the question just as Stop was pressed; the
   person would then see it after a reload and could send it twice.
2. `createAnnouncer` in `chat-status.ts` (tested with fake timers): every call clears the
   pending words and empties the region, `null` included. App uses it.
3. After an answer the page reloads that conversation only if it is still the open one (and no
   newer send started); otherwise only the list. Seen, not changed (older): the running
   answer's bubble still shows under another conversation the person opened meanwhile.
4. `open()` no longer closes the drawer; `pick` does.
5. The saved-part retry stops when another conversation is open or a newer send started
   (`sendCount`). Named constants `SAVED_PART_RETRY_MS`, `SAVED_PART_RETRIES`,
   `ANNOUNCE_DELAY_MS`.
6. Not changed (older, outside scope): page GETs count against `RATE_LIMIT_MAX`. Worth an
   issue for the owner.
7. The keyboard hint and its `aria-describedby` are rendered only where
   `(hover: hover) and (pointer: fine)` matches (`useMediaQuery.ts`), as the plan says.
8. `scripts/e2e.sh` phone section fetches a font over the Wi-Fi address (font/woff2).
9. CHANGELOG: Literata for headings and titles, Atkinson for answers.
10. Numbers named; nested ternaries left as they are (nit).
11. `.gitignore`: `spikes/web-design-refresh/*.png`, `results.json`, `look/`.

Checks after the fixes: `quality-gates.sh verify` all PASS (unit 294; WARN = the same two
renamed tests); `scripts/e2e.sh` 197 passed, 0 failed (new: the phone gets the fonts); browser
checks status 17/17, focus 24/24, scroll 13/13, states 22/22 (new: 7 Stop before the start
gives the text back; 8 picking another chat during an answer keeps you there with its draft).

## Round 2 (reviewer, 2026-12-07)

All round-1 findings handled (#6 left open on purpose, #10 partly, #1 with the documented timing
window). No blockers or majors. New:

- **N1 (minor), fixed:** a late `open()` result could show one conversation while another was
  selected. `open()` now applies the result only if `activeRef.current === id`. Browser checks
  after the fix: focus 24/24, states 22/22, status 17/17; full verify below.
- **N2 (minor), known issue for the owner:** Stop before the start in a new chat (now "Not
  sent") leaves an empty conversation in the list, like the older refused case, because the
  page creates the conversation before sending. Follow-up: create it only once the send is
  accepted.
- Open for the owner: page GETs count against `RATE_LIMIT_MAX` (round-1 #6); a Stop in the few
  milliseconds after the gateway opened the model can save the question while the page says
  "Not sent" (round-1 #1 window, a candidate for session-recovery).

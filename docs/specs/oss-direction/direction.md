# Direction: an open-source project, without interviews

Date: 2026-12-05. Status: **approved** (owner, 2026-12-05). Evidence: `research.md` (summary)
and the three `research-*.md` files beside it.

**Decided (owner, 2026-12-05): a free, open-source tool only.** No paid tier, no hosted
version, no buyer to find. Success means people install it and it helps them, not revenue.
Wedge B as a paying segment (CA firms) is dropped; small offices remain one audience among
others.

## The honest answer: is it really helpful?

**As a general "private ChatGPT on your Mac": no, not more than what exists.** Open WebUI,
AnythingLLM and LM Studio are free, bigger, ship document chat, MCP tools, voice, installers
and phone apps, and release often. Someone who wants that should use them, and our README
should say so.

**As the trustworthy layer in front of Ollama: yes, and nobody else does it.** Of nine tools
checked, none ships a per-answer receipt, a tested backup and restore, a diagnostics command
that works with the server down, or an API contract tested against real responses. This
project already has all four. Together they say one thing: *you can check what it did, and
you won't lose your data.*

**The weak point:** nobody is loudly asking for that today (no high-reaction issue asks for a
receipt). This is a bet on a niche, not a proven demand. For an open-source project that
costs little to list, it is a reasonable bet. As a free tool it needs no business case:
the engineering (contracts, migrations in two dialects, receipts, recovery) is the
backend/system-design learning this project exists for.

## Positioning (one sentence for the README)

> A local AI server for Ollama that shows its work: every answer comes with a receipt of
> where it ran and what was sent, your chats are backed up and restorable, and `llm doctor`
> tells you what's wrong even when nothing is running.

Not "private ChatGPT". Not "for CA firms". The wedge gate (roadmap 1a) is retired: wedges
A-D become audiences we write examples for, not a decision that blocks work.

## What to build, in order

Each item is sized for one `/feature` run (except F0). Roles listed are the ones worth
paying for; facts already researched are not researched again.

| # | Feature (`/feature` name) | Why | Size | Roles |
|---|---|---|---|---|
| F0 | **Release-ready** (no `/feature`; docs and release) | Your strongest differentiator (0.4.0) is built but not on npm. README is 1,883 lines with no picture; a visitor can't tell what it is. | 1-2 days | Manager only; owner runs `npm publish` |
| F1 | `native-chat-api` | Closes a known limitation (can't set context size); context confusion is a documented recurring pain elsewhere. Unlocks structured output, tools, thinking models and the assistant gallery. | Small-medium, backend | architect, reviewer |
| F2 | `session-recovery` | A crash mid-answer loses text today. With tested backups, this makes "you won't lose your data" true. Competitors don't recover across a crash. | Medium | product, designer (small), architect, reviewer |
| F3 | `receipts-for-every-app` | `/v1/chat/completions` is a raw passthrough with no receipt. Make it first-class: other apps (editors, launchers, note apps) use the gateway with their own key and get a receipt each time. This is the gateway's natural job. | Medium | researcher (narrow: which clients to test), product, designer, architect, reviewer |
| F4 | `privacy-center` | A page of receipts: who asked, from which device or app, where it ran, filters, export. Turns the unique feature into something you can see. Roadmap 2.6. | Medium | product, designer, architect, reviewer |
| F5 | `mcp-server` (decide after F3) | Nothing found exposes a keyed, receipted gateway as an MCP server, so Claude Desktop or an editor could send private work to the local model. Demand unproven; the SDK pulls in express and hono. | Unknown | researcher first |

F0 in detail (`docs/specs/oss-direction/` is enough; no team):
- README down to about 150 lines: positioning sentence, one screenshot or GIF of the
  receipt, quickstart, "use Open WebUI instead if...", links to `docs/how-local-llms-work.md`
  (which already holds the explainer README duplicates).
- `CONTRIBUTING.md` with a scope statement, issue templates (bug, feature), `SECURITY.md`.
- CHANGELOG: date 0.4.0. Owner runs `npm publish`.
- Then a PR to Ollama's "Community Integrations" list (the one listing with no entry bar).

## Deferred, with the reason

| Item | Why not now | Revisit when |
|---|---|---|
| Mac installer (1b) | Needs Apple's $99/yr Developer ID and notarization; notarizing a Node bundle with `better-sqlite3` is unchecked. Open WebUI already has a desktop installer. | Users ask for it, or the owner chooses to pay |
| Document search with citations | Months of work (eval set, scanned PDFs, tables); no evidence 7-8B models cite pages reliably; competitors ship the generic version. | After F0, if issues ask for it |
| MCP client (Phase 5) | Four competitors already ship it. | Not planned |
| Voice | Hindi weak in every local option; Ollama's TTS is new. | Phase 3 as planned |
| Assistant gallery | Useful, not differentiating; needs F1. | After F1 |
| Native phone app | The loudest ask elsewhere, but conflicts with "local web app first"; an installable web page (phone v2) is cheaper. | Phone v2 |

## Decisions for the owner

1. Adopt the positioning and retire the interview/wedge gate? *Recommended: yes.* (Free and
   open source only: decided above.)
2. F0 first? *Recommended: yes; it ships work already done.*
3. First `/feature` after F0? *Recommended: F1 `native-chat-api`, the smallest, backend-only,
   and it unblocks others.*
4. Mac installer: defer, or pay Apple's $99/yr out of pocket for a free tool?
   *Recommended: defer; npm already installs without Gatekeeper trouble.*

After approval: update `docs/product-roadmap-3.md` (wedge section, Next up) and the
"Product direction" section of `CLAUDE.md` to match.

## Decisions (owner, 2026-12-05)

- Free, open-source tool only: no paid tier, no hosted version.
- Positioning adopted ("a local AI server for Ollama that shows its work"); the
  interview/wedge gate is retired.
- Order: F0 release-ready, then F1 `native-chat-api`, F2 `session-recovery`,
  F3 `receipts-for-every-app`, F4 `privacy-center`; F5 `mcp-server` decided after F3.
- Mac installer deferred; revisit if users ask.

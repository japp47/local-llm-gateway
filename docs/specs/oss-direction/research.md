# Research: oss-direction (summary)

Date: 2026-12-05. Status: research done; direction awaiting the owner (see `direction.md`).

Why this exists: the owner cannot run user interviews, so the roadmap's wedge gate ("five
interviews decide the wedge before Phase 1b") can never be passed. The owner has decided the
project is open source, to be listed publicly so people can use it if it helps. The question
changes from "will a CA firm pay?" (unanswerable without interviews) to "why would anyone
install this instead of Open WebUI, and what is worth building?" (answerable from public
evidence).

Detail, with sources, in three files:
- `research-competitors.md`: nine tools, the gap check, recurring unmet asks, honest downside.
- `research-distribution.md`: install channel, macOS signing, adoptable repos, license,
  discovery, maintainer load.
- `research-stack-gaps.md`: Ollama API surface, crash recovery, document search, MCP,
  speech, traps.

## Summary

**Not unique any more** (`docs/research/usp.md`, 2026-11-24, is out of date on these):
- Phone access: LM Studio has an iPhone app over an encrypted Tailscale-based link
  (2026-06); AnythingLLM pairs an Android app by QR.
- One-click install: Open WebUI ships a no-Docker desktop installer (2026-11).
- Per-device revocation: Open WebUI has a list-and-revoke sessions API (no device screen
  found in its UI; unchecked).

**Not found in any of nine tools** (docs and some source checked, not full source trees;
"not found" is not "proven absent"):
1. A per-answer provenance receipt (where it ran, model digest, what was sent, who asked).
2. A tested backup and restore (Open WebUI documents manual copies; its restore empties the
   volume first; no verification).
3. A diagnostics command that works with the server down.
4. A published API contract tested against real responses.
5. A model auto-picked from RAM (Jan and LM Studio show fit, then ask the user to choose).

**Demand for those five is weak or unmeasured.** No high-reaction issue asks for a receipt.
Loudest unmet asks found: a native phone app (Open WebUI #8414, 52 reactions), fine-grained
access control (AnythingLLM #1787, 59), "don't clutter my home dir" (Ollama #228, 194),
`/metrics` (Ollama #3144, 144). Trust-that-it's-local appears only as forum signal.

**Where most people should go instead:** Open WebUI and AnythingLLM win on document chat,
SSO/RBAC, tools and MCP, voice, other operating systems, installers and release cadence.

**Technical facts that change the plan:**
- Ollama's native `/api/chat` has `num_ctx`, JSON-schema output, tools, `think`, `/api/embed`
  (all by v0.9.0, 2025-05); the OpenAI-compatible path still cannot set `num_ctx`. The
  planned move to native `/api/chat` is still the right fix. Ollama's default context now
  depends on VRAM and its own docs disagree; `/api/ps` reports what actually loaded.
- No resume for a cut-off Ollama stream: recovery must be gateway checkpoints plus
  Retry/Continue, as the roadmap planned. Competitors checked don't recover across a crash.
- Document search needs no vector DB, but it is months of work (eval set, scanned PDFs,
  tables); no evidence on page-citation accuracy for 7-8B models. Competitors already ship
  the generic version.
- MCP clients are already shipped by LM Studio, Jan, Open WebUI and AnythingLLM; Phase 5 is
  behind the market. Nothing found exposes a keyed, receipted gateway as an MCP server.
  The official TypeScript SDK pulls in express and hono (a dependency to weigh).
- Ollama (0.40.11+, Apple Silicon) now serves text-to-speech; Hindi speech is weak everywhere.

**Distribution facts:**
- A no-terminal Mac app needs Apple's $99/yr Developer ID and notarization; unsigned apps are
  blocked on Apple silicon. npm and Homebrew-formula installs avoid Gatekeeper (inferred).
- Homebrew core wants ~225 stars and a stable tag; awesome-selfhosted wants a release older
  than 4 months; Ollama's "Community Integrations" list takes a PR.
- MIT matches Ollama, AnythingLLM, LibreChat; Jan left AGPL; Open WebUI's branding clause
  drew objections. Keep MIT.
- Adoption evidence is correlational: usability and docs beat popularity; READMEs with images
  and contribution guidelines correlate with popularity. 61% of unpaid maintainers are solo.

**Found in this repo (manager, 2026-12-05):**
- npm `local-llm-gateway` is published at 0.3.0 (2026-11-27); 0.4.0 (privacy receipt) is
  built but unreleased.
- README is 1,883 lines, no images; sections 1-44 duplicate `docs/how-local-llms-work.md`.
- `.github/` holds only `ci.yml` (no CONTRIBUTING, templates, SECURITY.md).
- `/v1/chat/completions` (`src/routes/chat.ts`) is a deprecated raw passthrough: no
  provider layer, no generation row, no receipt.

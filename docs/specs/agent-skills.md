# Agent skills and an agent team for this repo (spec, 2026-12-05)

Status: **built 2026-12-05** (see section 9, build notes).

Two deliverables:

- **A. `backend-production` skill, adapted to this stack.** The source is
  `~/Downloads/backend-production.skill`, written for Python + Postgres microservices.
  `~/Downloads/SKILL.md` is the same file as the `SKILL.md` inside that bundle, so there is
  one skill to adapt, not two.
- **B. An agent team.** A manager runs role agents (research, product, design, architecture,
  review). Each role produces a file that the next role reads. It follows the spec-kit flow
  this repo already uses: specify, clarify, plan with research, tasks, analyze, then build.

## 1. Why

- Features here already follow spec-kit by hand: `docs/specs/*.md` with research, design,
  tasks, analyze and done-when. The team makes that flow repeatable, and the backend skill
  makes the "done" bar repeatable.
- A single chat doing every role drifts. Role agents with their own context and a fixed
  output file stay focused. It is also a system-design learning exercise for the owner,
  covering orchestration, handoff contracts and gates.

## 2. Research (what others do, and what we take)

| Source | What it shows | What we take |
| --- | --- | --- |
| Claude Code docs: [subagents](https://code.claude.com/docs/en/sub-agents.md), [skills](https://code.claude.com/docs/en/skills.md) | Project agents go in `.claude/agents/<name>.md` (frontmatter `name`, `description`, `tools`, `model`, `effort`, `skills`, `memory`, `isolation`, `color`; the body is the system prompt). Project skills go in `.claude/skills/<name>/SKILL.md`. Keep SKILL.md under 500 lines; references load on demand; scripts run without their source being read. `context: fork` runs a skill as one subagent. Up to 3 levels of nesting. | The native format. Descriptions stay short because they load every session. Tools are limited per role. The backend skill is preloaded into the builder through `skills:`. |
| Google Antigravity: [launch](https://developers.googleblog.com/en/build-with-google-antigravity-our-new-agentic-development-platform/), [skills codelab](https://codelabs.developers.google.com/getting-started-with-antigravity-skills) | An Agent Manager runs many agents in parallel. Skills live in `.agents/skills/<name>/SKILL.md`, with `scripts/`, `references/` and `assets/`. Rules are always on, skills load on demand, workflows chain skills. Scripts report by exit code; examples beat long rule lists. | The same SKILL.md format works in both tools, so a later mirror into `.agents/skills` is cheap. Gate scripts use exit codes (0 pass, 1 fail). |
| [Community Antigravity agent-manager skill](https://raw.githubusercontent.com/sickn33/antigravity-awesome-skills/main/skills/antigravity-agent-manager/SKILL.md) | Never let two agents edit the same file at once. Give each agent a folder scope. Folder prompts are not locks; use worktrees. | One writer at a time. Read-only roles can run in parallel. |
| Neon: [agent skills in 2026](https://neon.com/blog/agent-skills-in-2026) | One consolidated skill beats many small ones. SKILL.md is a short map, `reference/` holds depth, and docs stay the source of truth because copied facts go stale. | The skill points at `CLAUDE.md` and the specs for facts and does not copy them. One backend skill, not five. |
| BMAD method ([Claude Code port](https://aj-geddes.github.io/claude-code-bmad-skills/subagent-patterns)) | Roles: analyst, PM, UX, architect, then stories. Each phase writes a file (product brief, PRD, UX, `architecture.md`, `readiness-report.md`). A readiness gate runs before build. Planning fans out in parallel; building happens elsewhere. Misalignment is about 10 times cheaper to fix in planning than mid-build. | Phase files and a readiness gate (our "analyze"). We skip story sharding and wave plans: a single owner with features of one to three days doesn't need them. |
| [freeCodeCamp "software factory"](https://www.freecodecamp.org/news/how-to-build-software-factory-with-claude-code/) | Researcher → story → **approval** → spec → **approval** → builders → verifier → validator → **human review**. Read-only agents run in parallel, writers in sequence. Reported failures: the orchestrator skips an approval, an agent summarises away work, a builder invents an endpoint. Start with about 3 roles; prompts aren't enforcement, so use hooks and CI. | Human gates are mandatory steps in the manager. The validator never fixes, it only reports. Real checks are scripts, not prose. Start small. |

**Common to all sources:** files are the handoff contract between agents (not chat history),
there are few roles, writers run in sequence, and gates are checks that actually run. One
process framework per repo: we keep spec-kit and don't add BMAD on top.

## 3. Design A: `backend-production` for this stack

The workflow (Phase 0-4: understand, baseline, implement, verify, report) and the
principles carry over. The Python-specific parts are replaced:

| In the Python skill | In ours |
| --- | --- |
| pydantic-settings, `SecretStr` | zod config in `src/config.ts`, read once; `.env.example`; never print `.env` values |
| FastAPI layers | Fastify `routes/` → `services/` → `storage/ports.ts` → adapters; composition root `buildApp` |
| SQLAlchemy + Alembic | Drizzle, **two schemas that change together** (Postgres + SQLite), `npm run db:generate`, migration upgrade test, never edit an applied migration, `sql` + `toISOString()::timestamptz` |
| pytest, ruff, mypy | vitest (unit, `test:int` on Postgres **and** `test:int:sqlite`), `tsc` typecheck (the repo has no linter, and none is added) |
| `app.openapi()` diff | zod schemas → `npm run openapi`; the contract test fails on a stale document; strict responses; camelCase; `{ error: { code, message, hint? } }` |
| microservices.md (outbox, sagas, Kafka) | **Dropped**: this is one gateway with no queues. Replaced by `api-contract.md`: REST, SSE (`start → delta* → meta → done \| error`), CLI compatibility, npm package, both run modes |
| Celery workers | Streaming, `Semaphore` admission, conversation leases, partial saves, `AbortSignal` |
| R15 LLM provider | `LLMProvider`, `ProviderError` codes in `ollama-errors.ts`, the `FakeProvider` in tests, keeping a reference to the `Response` (the undici GC bug) |
| (none) | Repo rules: privacy receipt claims only checked facts; never send a saved key to another gateway; no auth bypass for "local"; web CSP (no inline, no HTML from the model); no new infrastructure |

Files (`.claude/skills/backend-production/`):

- `SKILL.md`: under about 300 lines. Workflow, principles, anti-patterns, checklist; points to
  CLAUDE.md for commands.
- `references/typescript-patterns.md`: config, errors, logging (pino), fetch with timeouts
  and `AbortSignal`, streams, shutdown.
- `references/data.md`: Drizzle in both dialects, transactions, keyset paging, indexes,
  migration safety (Postgres rules plus SQLite limits).
- `references/api-contract.md`: REST, SSE, OpenAPI, CLI and package compatibility.
- `references/regression-matrix.md`: R0-R15, rewritten for this stack, plus R16 "both run
  modes" and R17 "privacy and keys".
- `scripts/quality-gates.sh`: `baseline` and `verify`. Runs typecheck, root and `cli/` unit
  tests, both integration suites (marked SKIPPED if Postgres or Redis is down, never
  falsely PASS), a stale-OpenAPI check, a drizzle drift check and a Prettier format check
  (added 2026-12-05), and compares failing test names with the baseline (vitest
  `--reporter=json`, compared with node; no new dependency).
- `scripts/diff-guard.mjs`: scans only added lines. Rules: `sql.raw(` with interpolation, a JS
  `Date` inside `sql\``, `fetch(` with no `signal`, `console.log` in `src/`, `.only`/`.skip`
  in tests, `@ts-ignore` or `as any` with no reason, an edited applied migration, a schema
  changed for one dialect only, `dangerouslySetInnerHTML`, secrets, an empty `catch {}`.
  Suppress a finding with `// guard: ignore[rule] reason`.

Built in the spec-kit way: each script gets a fixture test (a small fake repo with known
bad lines). Then the skill is tried on one real small change before it is called done.

## 4. Design B: the agent team

**Manager = a skill in the main session** (`/feature <idea>`), not a subagent. Only the main
session can talk to the owner, ask the decisions and stop at gates, and the build needs the
conversation context. The manager routes work, passes each role only its input files,
checks each output exists and is complete, and **never skips a gate**.

Role agents (`.claude/agents/*.md`):

| Agent | Job | Reads | Writes | Tools |
| --- | --- | --- | --- | --- |
| `researcher` | Facts with sources: competitors, APIs, library versions, platform limits. Never recommends past the evidence. Several can run in parallel on separate questions. | the question, roadmap | `research.md` (one table per question, every claim linked) | Read, Grep, Glob, WebSearch, WebFetch |
| `product` | Who and why: user stories, wedge fit (A-D), what's unique compared with existing tools, scope and non-goals, success measures, decisions for the owner | roadmap, `docs/research/`, `research.md` | `spec.md` (product half) | Read, Grep, Glob, Write (feature folder only) |
| `designer` | For everyday, non-technical users: flows, every state (empty, loading, error, phone), plain-language copy, accessibility, privacy cues | `spec.md`, `web/src` | `design.md` | Read, Grep, Glob, Write (feature folder only) |
| `architect` | How: layers, ports, both run modes, schema and migrations, API and SSE contract, risks, tasks with tests, rollback | spec, design, code | `plan.md` (design, tasks, analyze) | Read, Grep, Glob, Write (feature folder only) |
| `reviewer` | QA and security after the build: runs the gates and diff guard, checks the build against spec and tasks, reports by severity. **Never fixes.** | everything + diff | `review.md` | Read, Grep, Glob, Bash (read-only commands and the gate script) |

The builder is the main session, with `backend-production` preloaded. There is one writer
and no file conflicts.

Flow and gates (H = the owner decides):

```
/feature idea
  → researcher ×N (parallel)           research.md
  → product                            spec.md         → H1: approve scope + answer decisions
  → designer  (if there is UI)         design.md
  → architect                          plan.md         → H2: approve plan (analyze passed)
  → build (main session + backend-production skill, tasks in order)
  → reviewer                           review.md       → fix loop, at most 2 rounds
  → report: files changed, how to test by hand, commit message → H3: owner commits
```

Rules for every agent (in each agent's prompt and in the manager):

- No git writes: the owner commits and pushes. No `npm publish`. Never read or print `.env`.
- Facts come from `CLAUDE.md`, the specs and the code. Don't copy them into prompts, where
  they go stale.
- Every claim about the outside world has a link; the researcher marks anything unchecked.
- No new infrastructure unless the current phase has a feature that needs it.
- An agent that can't finish says what is missing and stops. It doesn't guess.

Handoff files go in a folder per feature: `docs/specs/<feature>/{research,spec,design,plan,review}.md`
(see decision 2). Earlier single-file specs stay as they are.

Cost: every role is a fresh context, so `/feature` uses noticeably more tokens than a single
chat. The manager skips roles that don't apply (no designer for a backend-only change; a
small fix needs no team at all).

## 5. Tasks

**A. Backend skill**
- A1 Write SKILL.md and the four references (adapted, under the line budgets).
- A2 `diff-guard.mjs` + fixture tests (one bad and one good line per rule).
- A3 `quality-gates.sh` baseline/verify + test-name comparison; honest SKIPPED reports.
- A4 Try it on one real small change; fix what was unclear.

**B. Agent team**
- B1 Five agent files (role, inputs, output template, tools, rules).
- B2 `/feature` manager skill: routing, gates, completeness checks, skip rules.
- B3 Output templates (`references/templates/*.md`) based on the existing specs, so new
  specs look like `privacy-receipt.md`.
- B4 Dry run on the next real roadmap item, planning only (no build), to check the files and
  gates.
- B5 Short "How we work" section in CLAUDE.md (pointer only).

## 6. Analyze (checks before building)

- Matches the project rules: spec-kit order kept; the owner commits; spikes and experiments
  stay in the repo; no new dependencies (bash + node only).
- Not over-built: 5 agents plus 1 manager. The sources advise starting with about 3. We
  have 5 because the owner asked for product, design and research roles, but the manager
  skips roles that aren't needed. No story sharding, wave plans or worktrees: one writer.
- Gates are real: H1, H2 and H3 are hard stops in the manager. Quality gates are scripts
  with exit codes. The reviewer can't edit (no Write or Edit tools).
- Risk: agent descriptions load every session. Keep each under about 2 lines.
- Risk: the skill goes stale as the stack changes. It points at CLAUDE.md instead of
  copying commands.

## 7. Decisions (owner, 2026-12-05)

1. Team shape: **the lean five plus the manager**. The main session builds; there is no
   `engineer` subagent.
2. Handoff layout: **a folder per feature**, `docs/specs/<feature>/`.
3. Tools: **Claude Code only** (`.claude/skills`, `.claude/agents`). Antigravity can be
   mirrored later if needed.
4. Backend skill scripts: **port them** (`quality-gates.sh`, `diff-guard.mjs`, with fixture
   tests).

## 8. Done when

- `/feature` on a real idea produces research, spec, design and plan files that read like
  `docs/specs/privacy-receipt.md` and stops at H1 and H2.
- On a real change, `quality-gates.sh verify` passes or reports honestly, and `diff-guard`
  catches a planted bad line for every rule (fixture tests green).
- Typecheck and both test suites still pass (the skill files don't touch product code).

## 9. Build notes (2026-12-05)

What exists:

```
.claude/skills/backend-production/
  SKILL.md                         workflow, principles, anti-patterns, checklist
  references/typescript-patterns.md, data.md, api-contract.md, regression-matrix.md (R0-R18)
  scripts/quality-gates.sh         baseline | verify (QG_FAST=1, QG_SKIP=...)
  scripts/diff-guard.mjs           added-lines scanner, 43 rules
  scripts/compare-results.mjs      vitest JSON before/after comparison
.claude/skills/feature/SKILL.md    /feature manager (owner-triggered only)
.claude/skills/feature/templates/  research, spec, design, plan, review
.claude/agents/                    researcher, product, designer, architect, reviewer
test/skills/                       diff-guard and compare-results tests (in npm test, so CI runs them)
```

Added later (web-design-refresh, 2026-12-06): `.claude/skills/frontend-production/` for
anything a person sees on the web page (SKILL.md, `references/hand-checks.md`,
`scripts/check-styles.mjs` and `scripts/check-built-page.mjs`, tested in `test/skills/`). Its
built-page check runs as the `page` gate of `quality-gates.sh verify` (a Vite build into a
temp folder) and as a CI step after the build.

Differences from the plan, and why:
- The reviewer has no Write tool. It returns its report and the manager saves `review.md`,
  so the reviewer cannot change anything, files included. Its Bash use is limited by its
  prompt only (prompts are not enforcement; the gates and CI are).
- `researcher` runs on `model: sonnet` (search and summarising, many calls); the others
  inherit the session's model.
- The quality-gate baseline is taken at step 4 of `/feature` (before the build), not at the
  start, because steps 1-4 only write docs.
- R18 (web page) added to the regression matrix: the CSP, effects and plain-HTTP rules
  caused real bugs in 0.3.0.
- The drift gate runs `drizzle-kit generate` against a temporary copy of the migration
  folders, so it never writes into the repo.
- Running the diff guard over the whole project history gave 1 error, the deliberate
  `updated_at` precision change in `drizzle/0002`, and no false positives after two regex
  fixes. It also found that `.env.example` lacks `CLOUD_MODELS`, `PHONE_ACCESS`, `WEB_HOSTS` and `DATA_DIR`.

Not done yet: B4, a dry run of `/feature` on a real roadmap item, and A4, using the skill
on a real change. Both happen on the next feature.

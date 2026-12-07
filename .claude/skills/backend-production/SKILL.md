---
name: backend-production
description: Production standards and a regression-safe workflow for this repo's TypeScript backend (Fastify 5, zod 4, Drizzle on Postgres + SQLite, vitest, the llm CLI). Use whenever you write, change, refactor, debug or review gateway or CLI code (routes, services, storage adapters, schema or migrations, providers, SSE, config, auth, web-session code), even for a "small fix". Requires a baseline before editing and the quality gates before calling work done.
---

# Production backend work in local-llm-gateway

People rely on this gateway for private answers; a regression means a lost answer, a broken
phone pairing, a receipt that claims something false, or a database that won't open after
an upgrade. The goal of every change:

> **The smallest correct change that works in both run modes, keeps every contract, is safe
> to upgrade and roll back, fails in plain language, and is proven not to break what worked.**

Guard against both failure modes:
- **Sloppy:** no timeout, swallowed errors, one dialect's schema changed, stale OpenAPI, happy-path-only tests.
- **Overbuilt:** layers, options and abstractions nothing uses yet; new infrastructure without
  a feature in the current phase that needs it.

Facts about the repo (commands, layers, contracts, phase) live in `CLAUDE.md` and
`docs/specs/`. Read them; this skill does not repeat them, so it does not go stale.

| Read | When |
|---|---|
| `references/typescript-patterns.md` | config, errors, logging, outbound fetch, streams and abort, shutdown, tests |
| `references/data.md` | Drizzle queries, transactions, paging, indexes, **any schema change or migration** |
| `references/api-contract.md` | a route, request/response shape, error code, SSE event, CLI output, package contents |
| `references/regression-matrix.md` | Phase 1 and Phase 3: the checks for each type of change |

Scripts (run from the repo root):

| Command | Does |
|---|---|
| `bash .claude/skills/backend-production/scripts/quality-gates.sh baseline` | before editing: record typecheck errors and test results |
| `bash .claude/skills/backend-production/scripts/quality-gates.sh verify` | after editing: typecheck, unit (root + `cli/`), integration on Postgres and SQLite, OpenAPI freshness, Drizzle drift, the built web page, diff guard, comparison with the baseline |
| `node .claude/skills/backend-production/scripts/diff-guard.mjs` | scan only the added lines for risky patterns |

`QG_FAST=1` runs typecheck, unit tests, the format check and the diff guard only (while
iterating). `npm run format` fixes what the format gate finds. A gate that
cannot run prints `SKIPPED` with the reason; report it as skipped, never as passed.

---

# Part A: Workflow

## Phase 0: Understand (no code yet)

1. **Read before editing:** the code you will change, its callers, its tests, and one
   neighbouring module of the same kind (copy the house style).
2. **Know which layer you are in.** Routes parse, authenticate and map; services hold the
   rules; storage adapters talk to Drizzle. Routes, services and tests never touch Drizzle.
3. **The repo's conventions win.** If an existing convention is unsafe, follow it in your
   change and flag it in the report; don't rewrite it as part of an unrelated task.
4. **No new dependencies** unless the stack truly can't do it; then say why and check the
   package and version exist (npm registry), licence, maintenance.
5. **Restate the acceptance criteria** in 1-3 lines. Anything that changes stored data, a
   public contract, privacy claims or auth: ask, don't guess.
6. **Plan non-trivial changes** (new endpoint, schema change, provider change, auth or
   network rules): files, data and migration plan, contract changes, both run modes, failure
   modes, tests, rollback. A new feature follows spec-kit first (`docs/specs/`).

## Phase 1: Baseline (before the first edit)

1. Run `quality-gates.sh baseline`. Pre-existing failures are recorded, so you neither blame
   yourself for them nor hide them.
2. **Blast radius:** grep every name you will touch: functions, routes, schema columns, env
   vars, error codes, SSE fields, CLI flags, metric names. Include `web/src`, `cli/src`,
   `test/`, `scripts/` (e2e, pack-smoke), `docs/openapi.json`, `README.md`.
3. **Pin behaviour** that has no tests with characterization tests that pass on the
   unchanged code.
4. **Bug fixes start red:** a test that fails, then the fix.
5. Pick your rows in `references/regression-matrix.md` (usually 2-4, plus R0, R16, R17).

## Phase 2: Implement

Apply Part B. Keep the diff focused: no drive-by renames, reformatting or dependency bumps.
Note unrelated problems in the report instead.

Prefer additive changes: optional request fields, new response fields, new nullable or
defaulted columns, new error codes alongside old ones. Older `llm` CLIs, phone pages that
are still open, and existing databases all meet the new code.

## Phase 3: Verify

1. `quality-gates.sh verify`. Fix and re-run until clean.
2. Walk your regression-matrix rows.
3. Run `bash scripts/e2e.sh` for anything end to end (real Ollama), and check by hand in
   both modes when behaviour is user-visible (`npm run dev:single` and server mode).
4. Self-review the whole diff (`git diff` + untracked files) as a sceptical reviewer: real
   data, two tabs at once, the connection dropping mid-answer, an old CLI, an upgrade from
   the oldest database, a phone on the network.

**Never make a check pass by weakening it**: no deleting or skipping tests, no loosening
assertions, no `as any` or `@ts-ignore` to silence a real error, no empty `catch`. If an
expectation changed by design, say so in the report.

## Phase 4: Report

```
## Summary
What changed and why (1-3 lines).

## Changes
- path/file.ts: what and why

## Contract / data impact
API, SSE, CLI output, schema/migrations (both dialects), config/env. Backward compatible?
Upgrade-safe from the oldest database? Rollback-safe?

## Verification
- Baseline vs after: unit X/Y, cli X/Y, int pg X/Y, int sqlite X/Y; new failures: none | list
- typecheck / openapi / drizzle drift / diff guard: PASS | FAIL | SKIPPED (reason)
- e2e and manual checks done, in which mode

## How to test by hand
Steps the owner can follow.

## Risks & follow-ups
Things not verified, unrelated issues noticed, docs to update (README, CHANGELOG, CLAUDE.md).
```

Do not commit or push: the owner does. Suggest a Conventional commit message.

---

# Part B: Principles

## 1. Simple first
- Build what the acceptance criteria need. Duplicate once; extract at the third use.
- An interface earns its place at a boundary that tests replace (storage ports,
  `LLMProvider`, a clock, the network). One implementation and no test benefit: no interface.
- Functions over classes when there is no state. Pure functions for rules (they get unit
  tests: `model-picker.ts`, `receipt.ts`, `context-builder.ts` are the model).
- Precise types: string-literal unions over `string`, `readonly` where it helps, no `any`.

## 2. Layers and coupling
- `routes/` (zod parse, auth, map errors) → `services/` (rules; no Fastify `request`/`reply`)
  → `storage/ports.ts` → `storage/postgres/` and `storage/sqlite/`.
- Wiring happens once, in `buildApp` (`src/app.ts`). No module-level clients or mutable
  singletons that tests can't replace; pass them in.
- `openStorage(config)` is the only place that picks a backend. Never branch on the mode
  inside a service when an adapter can hide the difference.
- Shapes crossing a boundary are zod schemas (`src/api/schemas.ts`), never Drizzle rows.

## 3. Configuration
- Read env only in `src/config.ts`, validated with zod at startup (fail fast with a sentence
  the user can act on). Everything else receives values.
- New setting: a safe default that keeps today's behaviour, `.env.example`, README if users
  set it, and a test for its parsing. Empty string counts as unset (`optionalString`).
- Named constants for limits and timeouts; no magic numbers in logic.
- Never print `.env` values or keys. The mode is chosen by config, never by asking.

## 4. Data (details: `references/data.md`)
- Postgres and SQLite schemas change **together**; `npm run db:generate` writes both
  migrations. Never edit an applied migration.
- Parameterized queries only (Drizzle builders or `sql` template values). Raw SQL never
  receives a JS `Date`: pass `date.toISOString()` with `::timestamptz` on Postgres.
- Short transactions; never hold one across a provider call or other network I/O.
- Invariants in the schema (`NOT NULL`, unique, foreign keys). Check-then-insert races;
  a unique constraint + conflict handling doesn't.
- Every list is bounded and paged (keyset on `(updated_at, id)` style, opaque cursor).

## 5. Security and privacy
- zod at every boundary: body, params, query, headers, Ollama responses, files read back.
- Auth before any read or write, and object-level checks (the conversation belongs to this
  user). Wrong owner returns the same 404 as missing.
- No auth bypass for "local". Cookie requests pass the Host check and, when they change
  state, the Origin check. Forwarded headers are trusted only from loopback.
- Keys: stored as SHA-256 only; a saved key is never sent to a gateway it wasn't saved for.
- Model output is rendered as React elements, never HTML; the page CSP allows no inline code.
- Privacy receipt: claim only what the code checked. Cloud models are refused unless allowed.

## 6. Reliability
- Every outbound call has a timeout or an `AbortSignal` tied to the request
  (`AbortSignal.timeout`, `AbortSignal.any`). Keep a reference to a `fetch` `Response`
  while reading its body (Node cancels the body of a garbage-collected Response).
- Admission control (`Semaphore`) and leases bound the work; never bypass them.
- A client that disconnects mid-answer: save what arrived as `partial`, release the lease,
  free the semaphore. Test it.
- Degrade, don't crash: startup checks warn (`doctor.ts`), they don't exit.

## 7. Errors
- Throw `AppError(status, code, message, { hint })` (`src/lib/errors.ts`); the error handler
  in `app.ts` maps it. Provider failures are `ProviderError` codes, classified in
  `providers/ollama-errors.ts` and mapped in `services/provider-errors.ts`.
- `code` is stable for programs, `message` is plain language for people, `hint` says what to
  do. Same shape in SSE `error` events.
- Catch specific errors; never turn a failure into an empty success. Log once, where handled.
- 4xx = the caller's problem, 5xx = ours. Never leak stack traces or internal messages.

## 8. Observability
- Fastify's logger (`req.log`, `app.log`), structured fields, request id on every line. No
  `console.log` in `src/` (CLI output and pre-logger startup messages are the exceptions).
- Never log message content, keys, cookies or full prompts.
- Metric names and labels are a contract; labels stay low-cardinality (no user ids).
- The `generations` row is the per-request record (TTFT, queue wait, tokens, status);
  keep it accurate when changing the flow.

## 9. Performance
- Measure before optimizing (`npm run bench`, `EXPLAIN` on Postgres).
- No per-item queries in loops (N+1); batch lookups (`forMessages(userId, ids)` style).
- Streams stay streams: don't buffer a whole answer to send it.
- Target hardware is a 16 GB MacBook Air: memory matters more than CPU.

## 10. Testing
- Unit tests for pure rules; integration tests (`*.int.test.ts`) through `app.inject` on
  **both** backends (`test:int`, `test:int:sqlite`); adapter divergence cases go in
  `test/storage-contract.int.test.ts`.
- `FakeProvider` at the provider boundary; never call real Ollama in unit or int tests.
- Unhappy paths: invalid body (400), no auth (401), revoked key, wrong owner (404), busy
  conversation (409), queue full, provider refused at open, disconnect mid-stream.
- Deterministic: fixed clocks and ids where it matters; each test creates its own data.

## 11. Readability and style

Code is read far more often than it is written; the owner reviews every diff by eye. Aim for
code a reader understands top to bottom on the first pass.

**Formatting is not a choice.** Prettier owns layout (`.prettierrc.json`: single quotes,
semicolons, 100 columns). Write, then run `npm run format`; never hand-align or argue with it.
If Prettier produces something hard to read, the code is too dense: restructure it (name a
value, extract a function), don't fight the formatter.

**Constants**
- Named constants for every limit, timeout, name and user-facing string; no magic values.
- In the CLI, constants live in `cli/src/utils/constants.ts`. In the gateway, values a user
  can set belong in `src/config.ts`; the rest go at the top of the module that owns them.
- Never declare a constant in the middle of a file or inside a function body.

**Names**
- Full words that say what a thing is or does: `readPackageVersion`, not `rpv` or `getData`.
- Functions are verbs, values are nouns, booleans read as a question (`isLocal`, `hasKey`).
- A name a reader has to look up is the wrong name.

**Functions**
- One job per function. If you need "and" to describe it, split it.
- Small, named helpers over clever expressions: no nested ternaries, no chains a reader
  has to evaluate in their head. Name the intermediate value instead.
- Return early for the unusual case; keep the main path unindented.
- Exported functions have an explicit return type.

**Comments** say *why* (a trade-off, a trap, a link to the spec), never *what* the next line
does. Each module opens with a short comment on its job.

**Tests read like a spec**
- The test name is the behaviour in plain words: `says unknown for a broken file`.
- One behaviour per `it`; arrange, act, assert, separated by blank lines.
- Name fixture paths and helpers (`TSX`, `writeJson`) instead of inlining long expressions.

---

# Part C: Anti-patterns to catch in your own diff

1. Importing a package that isn't in `package.json` (or the wrong one: root vs `cli/`).
2. Changing one dialect's schema, or hand-writing a migration instead of `db:generate`.
3. Editing a migration that has already shipped.
4. A JS `Date` passed into raw `sql`; string-built SQL; `sql.raw` with user input.
5. `fetch` without a timeout or signal; dropping the `Response` while streaming its body.
6. A response field renamed or removed; a new shape not in `schemas.ts`; stale `docs/openapi.json`.
7. Branching on run mode in a route or service instead of the adapter.
8. `catch {}` or a catch that returns `[]`/`null` and hides the failure.
9. Logging message text, keys or cookies; `console.log` in `src/`.
10. An endpoint reachable from the network that wasn't before (check the single-user
    network guard in `app.ts` and the Host/Origin rules).
11. Tests that only cover the happy path, or `.only`/`.skip` left in.
12. A new abstraction, option or config knob with a single caller and no need.
13. Unrelated edits mixed into the change.
14. Claiming checks passed without running them in this session.
15. Unformatted code, or a constant declared mid-file or inside a function.
16. Dense code: nested ternaries, unnamed intermediate values, a function doing two jobs.

---

# Part D: Checklist before "done"

**Regression**
- [ ] Baseline taken; verify compared; no new failures, no disappeared tests.
- [ ] Blast radius searched (src, cli, web, test, scripts, docs); every consumer handled.
- [ ] Bug fixes have a test that failed before the fix.
- [ ] Regression-matrix rows walked, including R16 (both modes) and R17 (privacy and keys).

**Contracts and data**
- [ ] `schemas.ts` + `endpoints.ts` updated and `npm run openapi` run, if any shape changed.
- [ ] Both schemas and both migrations, upgrade from the oldest database still works.
- [ ] Old CLI / open web page / existing data still work (additive change or handled).

**Safety**
- [ ] Inputs validated with zod; ownership checked; no new network exposure.
- [ ] Timeouts or signals on outbound calls; errors are `AppError`/`ProviderError` with a plain message.
- [ ] Nothing sensitive logged or returned.

**Gates**
- [ ] `quality-gates.sh verify` run; each gate PASS or honestly reported SKIPPED/FAIL.
- [ ] `diff-guard` findings fixed or justified with `// guard: ignore[rule] reason`.
- [ ] Format gate PASS; constants in their file; names, functions and tests follow section 11.
- [ ] Files changed and how to test by hand listed; commit message suggested, not committed.

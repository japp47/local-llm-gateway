# Regression matrix

A regression is anything that worked before and doesn't after: an older CLI that breaks, a
phone page that stops rendering, a migration that fails on an old database, an answer saved
as complete when it was cut, a receipt that claims too much. Tests catch some of these. This
matrix says **what to check for each type of change**, beyond "tests pass".

How to use it: tick every row that applies (most changes hit 2-4, plus R0, R16, R17), do the
"Before" checks before editing and the "After" checks before reporting, and list what you
checked in the report.

## Contents
- R0 Universal
- R1 HTTP API (route, request/response shape)
- R2 Schema / migration
- R3 Query / transaction
- R4 SSE stream / generation flow
- R5 Configuration / env var
- R6 Dependency add or upgrade
- R7 Refactor (no behaviour change)
- R8 Bug fix
- R9 Auth, sessions, network access
- R10 Errors and status codes
- R11 Logs and metrics
- R12 Startup, shutdown, lock, backup/restore
- R13 Performance-sensitive path
- R14 CLI change
- R15 Provider / Ollama integration
- R16 Both run modes
- R17 Privacy and keys
- R18 Web page
- Rollback (always last)

---

## R0 Universal

Before:
- [ ] `quality-gates.sh baseline`; note pre-existing failures.
- [ ] `git status`: know which files were already modified.
- [ ] Grep every name you will touch across `src cli/src web/src test scripts docs README.md`.

After:
- [ ] `quality-gates.sh verify`: no new failures, no disappeared tests, typecheck clean.
- [ ] Diff guard findings fixed or justified.
- [ ] Re-read the diff: no debug leftovers, no commented-out code, no unrelated edits.
- [ ] Every consumer found in "Before" still works.

## R1 HTTP API

Before:
- [ ] Find clients: `cli/src/api/`, `web/src/`, `scripts/e2e.sh`, `scripts/pack-smoke.sh`, README examples.

After:
- [ ] `schemas.ts` + `endpoints.ts` updated; `npm run openapi`; `git diff docs/openapi.json`
      shows only intended, additive changes.
- [ ] An old-style request (no new fields) returns exactly what it did before; test it.
- [ ] Status codes and error codes for existing failures unchanged.
- [ ] Paging defaults and order unchanged.
- [ ] Tests: success, 400, 401, wrong owner (404), and 409/429 where relevant; both backends.
- [ ] Reachability from the network decided and tested (R9).

## R2 Schema / migration

Before:
- [ ] Read `data.md` sections 7-10.

After:
- [ ] Both schemas and both generated migrations; no shipped migration edited.
- [ ] Drift check clean (in `verify`).
- [ ] `test/migrations.int.test.ts` passes on both backends; seed extended if the migration
      changes existing data or constraints.
- [ ] Previous release still works against the new schema, or the break is called out.
- [ ] Single-user: a database from the previous npm version opens and migrates on start.

## R3 Query / transaction

After:
- [ ] Same results for the same inputs on both backends (ordering, nulls, ties, other users' rows).
- [ ] Still scoped by `userId`; still bounded; still parameterized.
- [ ] No new query per item in a loop.
- [ ] Nothing awaits network I/O inside a transaction; SQLite transaction callbacks are synchronous.
- [ ] Divergence-prone cases added to `test/storage-contract.int.test.ts`.

## R4 SSE stream / generation flow

After:
- [ ] Event order `start → delta* → meta → done | error` unchanged; fields only added.
- [ ] Refusal at open: HTTP error, nothing saved, lease and semaphore released.
- [ ] Disconnect mid-answer: assistant saved as `partial`, lease and semaphore released.
- [ ] One `generations` row per started request with correct status, tokens, TTFT.
- [ ] A complete answer is never cut short and saved as `complete` (Response kept alive).
- [ ] CLI (`cli/src/api/stream.ts`) and web page still parse the stream.
- [ ] `bash scripts/e2e.sh` with real Ollama.

## R5 Configuration / env var

After:
- [ ] Parsed in `src/config.ts` with zod; default keeps today's behaviour; empty string = unset.
- [ ] `.env.example` and README updated; parsing tested, including a bad value.
- [ ] A typo'd value fails at startup with a sentence naming the variable.
- [ ] Mode selection unchanged (`DATABASE_URL` → server, else single; `REDIS_URL` → Redis limiter).
- [ ] No secret printed at startup.

## R6 Dependency add or upgrade

Before:
- [ ] Package exists, version exists, licence fits (MIT-compatible), maintained; changelog read.

After:
- [ ] In the right `package.json` (root vs `cli/`); lockfile updated by npm, not by hand.
- [ ] Full suites pass (root, `cli/`, both integration modes); typecheck clean.
- [ ] `npm run pack:smoke` if it is a runtime dependency (the installed package must work).
- [ ] Upgrade in its own change, not mixed with a feature.

## R7 Refactor

Before:
- [ ] Behaviour pinned by tests; characterization tests written on unchanged code if thin.

After:
- [ ] Same tests pass with no assertion edits (an edited assertion means behaviour changed).
- [ ] Exported names, routes, error codes, log messages, metric names unchanged.

## R8 Bug fix

Before:
- [ ] A failing test reproduces it (kept as a regression test).
- [ ] Root cause found; same pattern searched elsewhere.

After:
- [ ] The test passes, and fails if the fix is reverted.
- [ ] Data already damaged by the bug (e.g. answers saved as complete when cut): flagged.

## R9 Auth, sessions, network access

After:
- [ ] 401 without credentials, 401 for revoked key or session, 404 for another user's object.
- [ ] Host check and Origin check still apply to cookie requests; forwarded headers trusted
      from loopback only.
- [ ] Network-reachable routes in single-user mode unchanged unless intended (test with
      `inject({ remoteAddress: PHONE_IP })`).
- [ ] Phone sessions can't create pairing codes or remove other devices.
- [ ] Nothing new reachable without auth; no "local means trusted" shortcut.

## R10 Errors and status codes

After:
- [ ] Existing failures keep their status and `code`.
- [ ] New failures: `AppError` with a plain `message` and a `hint` when the user can act.
- [ ] No catch that turns a failure into success or an empty list.
- [ ] Unknown errors: 500 `internal_error`, logged once, no internals in the body.

## R11 Logs and metrics

After:
- [ ] Metric names and labels unchanged (Prometheus config in `prometheus.yml` and any
      dashboards rely on them); no high-cardinality labels.
- [ ] No message text, keys or cookies in logs.
- [ ] Startup warnings still read as plain sentences.

## R12 Startup, shutdown, lock, backup/restore

After:
- [ ] Single-user first run still creates the local user and `local-credentials.json` (0600).
- [ ] `gateway.lock`: a second gateway on the same data folder refuses; a dead owner's lock is taken over.
- [ ] `llm backup` then `npm run restore -- <file>` round-trips (backup tests pass).
- [ ] `app.close()` releases storage and the lock.
- [ ] `llm doctor` still reports every check, with the gateway up and down.

## R13 Performance-sensitive path

After:
- [ ] Generation path: no extra awaits before the first delta (TTFT), no buffering of the stream.
- [ ] Query count per request not increased; indexes used on growing tables.
- [ ] Memory: nothing unbounded in memory (caches have a size or TTL; transcripts paged).
- [ ] `npm run bench` compared if the hot path changed.

## R14 CLI change

After:
- [ ] `cd cli && npm run typecheck && npm test`; build; global install still works.
- [ ] Works against an older gateway (missing fields, 404 on new endpoints explained).
- [ ] Profiles and precedence unchanged (env > profile > legacy keys).
- [ ] Key handling: no key in argv without a warning; saved key never sent elsewhere.
- [ ] `npm run pack:smoke` if commands used by the package changed (`start`, `doctor`, `backup`, `restore`).

## R15 Provider / Ollama integration

After:
- [ ] Timeouts or signals on every call; the `Response` kept alive while streaming.
- [ ] Ollama responses parsed defensively; new failures classified in `ollama-errors.ts` with
      plain wording, status mapped in `provider-errors.ts`.
- [ ] Tests use `FakeProvider` or the fake Ollama in `test/upstream.int.test.ts`; no real network.
- [ ] Cloud models still refused unless `CLOUD_MODELS=allow`.
- [ ] e2e against real Ollama for anything user-visible.

## R16 Both run modes

After:
- [ ] `npm run test:int` (Postgres) and `npm run test:int:sqlite` both pass.
- [ ] Mode-specific features tested only in their mode; shared features in both.
- [ ] User-visible behaviour checked by hand with `npm run dev:single` and in server mode.
- [ ] No mode branch in routes/services that an adapter could hide.

## R17 Privacy and keys

After:
- [ ] The privacy receipt still claims only what the code checked (`where`, host, digest,
      what was sent, who asked); new code paths that answer messages record it.
- [ ] Nothing sends message content anywhere new (no telemetry, no remote calls).
- [ ] Keys stored hashed; raw key shown once; never logged or returned.
- [ ] `.env` never read into output; no secret in tests or fixtures.

## R18 Web page

After:
- [ ] CSP intact (no inline scripts or styles, no `dangerouslySetInnerHTML`); model output
      rendered by `web/src/markdown.tsx` as React elements.
- [ ] React effects use block bodies (an implicit return of a Promise crashes in Chrome 158;
      `web/src/effects.test.ts` guards it).
- [ ] Works on a phone over plain HTTP (no secure-context-only APIs without a fallback).
- [ ] `npm run build:web`; `index.html` still served with `no-cache`.

---

## Rollback (always last)

In one or two lines of the report: if the owner installs the previous npm version (or a
server rolls back) right after this ships, does it still work with the new schema, data
written by the new version, and new config values? If not, what makes it safe (additive
schema, backup first, a CHANGELOG note)?

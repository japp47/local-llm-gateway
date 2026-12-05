# Contributing

Thanks for looking. This is a free, open-source, one-person project, maintained on a
best-effort basis: replies may take a while, and not every idea will fit.

## What this project is, and isn't

It is **a local AI server for Ollama that shows its work**: answers made on your own machine,
a receipt under each one, checked backups, `llm doctor`, and a tested API contract. Changes
that make those more trustworthy, more correct or easier to use are very welcome.

Out of scope for now (other projects do these well; see the README):

- Chat over documents (RAG), SSO and team permissions, voice, a plugin system.
- A desktop installer or a native phone app (the chat page works in a phone's browser).
- New infrastructure (a vector database, a job queue, a search cluster, an orchestration
  framework) without a feature that needs it.
- Hosted or paid versions. It stays free and local.

**Open an issue before a large pull request**, so we can agree on the approach first. Small
fixes (typos, clear bugs, a missing test) can go straight to a pull request.

## Set up

You need Node.js 22+, Ollama on port 11434, and (for server mode only) Docker.

```bash
npm ci
npm run dev:single        # single-user mode: SQLite, no Docker
# or, server mode:
docker compose up -d redis postgres && cp .env.example .env && npm run dev
```

The CLI is a separate package in `cli/`: `cd cli && npm ci && npm run build`.

## Before you open a pull request

Run all of these, in the root and in `cli/`:

```bash
npm run format              # Prettier: formats everything to .prettierrc.json
npm run typecheck
npm test                    # unit tests
npm run test:int:sqlite     # shared API suite on SQLite, no services needed
npm run test:int            # the same suite on Postgres + Redis (see below)
(cd cli && npm run typecheck && npm test)
```

`npm run test:int` **empties its tables**: point `TEST_DATABASE_URL` only at a throwaway
database (default `postgres://llmgw:llmgw@127.0.0.1:5432/llmgw_test`). For anything end to
end, `bash scripts/e2e.sh` runs against a real Ollama.

## How the code is organized

`src/app.ts` builds the app. Requests go `routes/` → `services/` → storage ports
(`storage/ports.ts`) → adapters (`storage/sqlite/`, `storage/postgres/`). Routes, services and
tests never touch the database library directly. There is one app with two run modes:
single-user (SQLite) and server (Postgres + Redis), chosen only by configuration. Every
feature has to work in both.

## Rules that keep it trustworthy

- **Validate every boundary** with zod. All request and response shapes live in
  `src/api/schemas.ts`, endpoints in `src/api/endpoints.ts`.
- **Changed an endpoint?** Update both files and run `npm run openapi`. The contract test
  fails if `docs/openapi.json` is stale or a route is undocumented.
- **Changed the schema?** Both dialects change together: `npm run db:generate` writes the
  Postgres and SQLite migrations. Never edit an applied migration.
- **Errors** are `{ error: { code, message, hint? } }`: `code` stable for programs, `message`
  in plain language, `hint` says what to do.
- **The receipt claims only what the code checks.** Never add wording that promises more.
- **Never log or return a raw API key.** Keys are stored as hashes only.
- ESM with `.js` import suffixes; TypeScript strict.
- **Readable first.** Prettier owns formatting. Named constants (in the CLI, in
  `cli/src/utils/constants.ts`), full-word names, one job per function, no nested ternaries,
  comments that say why. Tests read like a spec: the name is the behaviour, one behaviour
  per test.

## Commits and pull requests

- Conventional commit messages: `feat: ...`, `fix: ...`, `test: ...`, `docs: ...`.
- One change per pull request, with tests. Say how you tested it, in which run mode.
- User-visible changes get a line in `CHANGELOG.md`.

## Reporting bugs

Use the bug template and include the output of `llm doctor`. **Remove any API key** before
posting. Security problems go through [SECURITY.md](SECURITY.md), never a public issue.

By contributing, you agree your contribution is licensed under the MIT License.

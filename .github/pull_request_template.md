## What and why

<!-- One change per pull request. Link the issue if there is one. -->

## How I tested it

<!-- Which run mode(s): single-user (SQLite), server (Postgres + Redis). By hand and/or tests. -->

## Checklist

- [ ] `npm run format` run (no formatting changes left)
- [ ] `npm run typecheck` and `npm test` pass, in the root and in `cli/`
- [ ] `npm run test:int:sqlite` passes (and `npm run test:int` if it touches storage)
- [ ] Changed an endpoint: updated `src/api/schemas.ts` and `src/api/endpoints.ts`, ran `npm run openapi`
- [ ] Changed the schema: ran `npm run db:generate` (Postgres and SQLite migrations together)
- [ ] User-visible change: added a line to `CHANGELOG.md`
- [ ] No API keys, `.env` or private conversation text in the diff

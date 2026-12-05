# Data: Drizzle on Postgres and SQLite

Read before touching queries, transactions, the schema or **any migration**. This repo has
two adapters behind one port: Postgres (server mode, postgres-js) and SQLite (single-user
mode, better-sqlite3). The rules below are about keeping both correct.

## Contents
1. The two-adapter rule
2. Query rules
3. Transactions and concurrency
4. Paging
5. Indexes and EXPLAIN
6. Types and invariants
7. Migrations: how to make one
8. Migration safety (Postgres and SQLite)
9. Upgrade test and rollback
10. Migration review checklist

---

## 1. The two-adapter rule

- A storage change touches: `storage/ports.ts` (and `types.ts`), `storage/postgres/*`,
  `storage/sqlite/*`, both `schema.ts`, both migration folders, tests.
- Behaviour must match across adapters: ordering, `null` vs missing, timestamps
  (millisecond precision), case sensitivity, conflict handling. Put cases where they tend
  to diverge in `test/storage-contract.int.test.ts`, which runs on both.
- Run `npm run test:int` **and** `npm run test:int:sqlite`.
- Never let a route or service see a Drizzle type; adapters return domain types.

## 2. Query rules

- Parameterized only. Drizzle builders and `sql` template values bind parameters:
  ```ts
  .where(and(eq(conversations.userId, userId), eq(conversations.id, id)))   // scoped by owner
  sql`coalesce(${conversations.title}, ${titleCandidate})`                   // bound value
  ```
  Never `sql.raw()` with anything derived from input; dynamic column choices come from an
  allow-list of column objects.
- **Raw SQL never receives a JS `Date`.** On Postgres pass `date.toISOString()` and cast
  with `::timestamptz`. Drizzle column builders handle `Date` themselves.
- Every user-owned query is scoped by `userId` (object-level authorization lives in the
  query; a wrong owner looks exactly like "not found").
- Select the columns you need on hot paths; batch lookups (`WHERE id IN (...)` via
  `inArray`) instead of one query per message (see `generations.forMessages`).
- Every list is bounded with `limit`.

## 3. Transactions and concurrency

- Postgres: `this.db.transaction(async (tx) => { ... })`. SQLite (better-sqlite3) is
  synchronous: its transaction callback must not `await` anything.
- Never hold a transaction across a provider call, `fetch`, or a timer.
- Read-modify-write is a race. Use a conditional update and check the affected rows:
  the conversation lease is the model
  ```ts
  .set({ leaseUntil: sql`now() + make_interval(secs => ${seconds})` })
  .where(and(eq(conversations.id, id), or(isNull(conversations.leaseUntil), lt(conversations.leaseUntil, sql`now()`))))
  ```
- `messages.seq` orders a transcript: `bigserial` on Postgres, the AUTOINCREMENT primary key
  on SQLite (strictly increasing, never reused). Never compute it in app code from a prior read.
- Unique constraint + conflict handling beats check-then-insert, in both dialects
  (`onConflictDoNothing` / `onConflictDoUpdate` exist for both).

## 4. Paging

- Conversation list: keyset on `(updated_at, id)` descending, opaque cursor
  (`lib/cursor.ts`), `limit + 1` to know if there is more. `updated_at` is millisecond
  precision so the cursor is exact; keep it that way in both dialects.
- Transcript: `after=<seq>&limit=`; returns `messageCount` and `nextAfter`.
- New list endpoints follow one of these two; no OFFSET paging; a max page size constant.

## 5. Indexes and EXPLAIN

- An index for each new filter / join / sort on a table that grows (messages, generations,
  conversations). Postgres does not index foreign keys by itself.
- Composite order: equality columns first, then sort columns (`(user_id, updated_at, id)`).
- Declare indexes in both `schema.ts` files so both migrations get them.
- Check plans on Postgres with `EXPLAIN (ANALYZE, BUFFERS)` against the dev database with
  realistic rows; `ANALYZE` executes the statement, so wrap writes in `BEGIN … ROLLBACK`.
  SQLite: `EXPLAIN QUERY PLAN`.
- Don't add speculative or duplicate indexes.

## 6. Types and invariants

| Need | Postgres | SQLite |
|---|---|---|
| Timestamps | `timestamptz` (`precision: 3` where cursors depend on it) | `integer` with `mode: 'timestamp_ms'` |
| Ids | `uuid` with `defaultRandom()` | `text` UUID made in app code (`randomUUID()`) |
| Status values | `text` + the domain union in `types.ts` (`complete \| partial \| error`) | `text` |
| Booleans | `boolean` | integer 0/1 (Drizzle `mode: 'boolean'`) |
| JSON | `jsonb` only for genuinely schemaless data | text JSON |

- Invariants in the schema: `NOT NULL`, unique, foreign keys with a deliberate `onDelete`.
- New columns on existing tables: nullable or with a constant default, so old rows and old
  code keep working (the receipt columns are the model: nullable, and `null` means
  "recorded before receipts existed").

## 7. Migrations: how to make one

1. Change `src/storage/postgres/schema.ts` **and** `src/storage/sqlite/schema.ts`.
2. `npm run db:generate` (writes `drizzle/NNNN_*.sql` and `drizzle/sqlite/NNNN_*.sql` with
   snapshots and journal entries). Read both generated files.
3. If drizzle-kit asks whether a column was renamed: a rename breaks old code and loses data
   if answered wrong. Prefer add-new + copy + stop-using-old over a rename.
4. Startup migrates automatically in single-user mode; server mode runs `npm run db:migrate`.
5. `quality-gates.sh verify` runs a drift check: the schema and the migrations must agree.

**Never edit, rename or delete a migration that has shipped** (anything on `main` or in a
published npm version). Write a new one. Users' databases have the old one applied.

## 8. Migration safety

Old code meets the new schema (a user downgrades the npm package; a server rolls back), and
new code meets the oldest database (a user upgrades from 0.1.x). So:

| Operation | Postgres | SQLite | Safe approach |
|---|---|---|---|
| Add nullable column | metadata only | `ALTER TABLE ADD COLUMN`, fine | default choice |
| Add column with constant default | fine (PG 11+) | fine | ok |
| Add `NOT NULL` column without default | fails on non-empty tables | fails | nullable first, backfill, then enforce (new migration) |
| Add index | `CREATE INDEX` blocks writes while building; small tables here, acceptable; big tables: `CONCURRENTLY` (needs its own non-transactional migration) | fine | note table size in the report |
| Drop / rename column | breaks old code | SQLite rebuilds the table (drizzle-kit generates copy + drop + rename) | stop using it in one release, drop in a later one; check the generated rebuild keeps all rows |
| Change column type | rewrite + breaks old code | table rebuild | new column + copy + switch |
| Add foreign key | scans + locks | needs table rebuild | check the generated SQL; existing rows must satisfy it |
| Big data update | long lock | long write lock on the whole file | batched, separate step |

- One risky operation per migration; don't mix schema changes with large data updates.
- SQLite table rebuilds: confirm the generated SQL copies every column and recreates every
  index, and that `PRAGMA foreign_keys` handling matches what drizzle-kit emitted before.
- Single-user databases are personal data: a migration that can lose rows is a release
  blocker. Backups (`llm backup`) exist but aren't an excuse.

## 9. Upgrade test and rollback

- `test/migrations.int.test.ts` builds a database at the **oldest** migration, fills it with
  data written for that schema, upgrades to the latest and reads it back through today's
  code, on both backends. A new migration that changes existing data or constraints: extend
  the seed so the test covers it.
- Rollback: Drizzle has no down migrations. State in the report whether the previous
  release still works against the new schema (additive changes: yes). If not, it is a
  breaking release: say so and document the backup/restore path (`llm backup`,
  `npm run restore`, `pg_dump`).

## 10. Migration review checklist

- [ ] Both schemas changed; both migrations generated by `db:generate` and read.
- [ ] No shipped migration edited; journal entries only appended.
- [ ] New columns nullable or constant-defaulted; no data-losing rebuild.
- [ ] Indexes for new query patterns, in both dialects.
- [ ] Upgrade test still passes on both backends (extended if needed).
- [ ] Previous release works against the new schema, or the break is called out.
- [ ] Drift check clean (`quality-gates.sh verify`).

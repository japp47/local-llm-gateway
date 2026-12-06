# Plan: native-chat-api

Spec: `spec.md` (approved 2026-12-06; its "Decisions (owner, 2026-12-06)" section overrides
earlier recommendations). Design: none (designer skipped: no screen changes). Research:
`docs/specs/oss-direction/research-stack-gaps.md` Q1, Q2 and Q6 "Traps".
Base for review: `0b33183` on `main`. Quality baseline there (2026-12-06): typecheck 0 errors,
unit 138, cli 106, int Postgres 97 + 1 skipped, int SQLite 94 + 4 skipped.

**In one paragraph.** `OllamaProvider` stops calling Ollama's OpenAI-compatible
`/v1/chat/completions` and calls the native `/api/chat` instead, with
`options.num_ctx = MODEL_CONTEXT_TOKENS` on every request. The same number already drives the
context builder's budget, the model picker's memory estimate and the doctor's fit check, so
after this change all four agree. Each `generations` row records the size the gateway asked
for (new nullable column `context_window`, both schemas), and `meta` returns it
(`contextWindow`, additive). `llm doctor` says "loaded with N tokens, as asked" or names the
mismatch, and warns (never refuses, never shrinks) when the asked size doesn't fit in memory.
Nothing else changes: same SSE events, same error codes and wording, same receipts.

---

## Design

### Layers

The change sits almost entirely in the provider adapter. That is the point of the
`LLMProvider` port: the transport to Ollama can change without the service, routes or storage
knowing. Only two things cross the port boundary: the new `contextWindow` request field, and
the stored value.

**Provider (`src/providers/`)**
- `types.ts`: `ChatRequest` gains `contextWindow: number` (**required**). Why required: the
  spec says every request carries the size; a required field makes "forgot to send it" a
  compile error instead of a silent fallback to Ollama's own default. Trade-off: three test
  call sites must add the field (`test/ollama-errors.test.ts` x2, `test/ollama-stream-gc.test.ts`).
  `ChatEvent` and `ProviderErrorCode` are unchanged.
- `ollama.ts`: rewritten around the native API, same shape as today.
  - Constant at the top: `CHAT_PATH = '/api/chat'`.
  - Request body: `{ model, messages, stream: true, options: { num_ctx, temperature?, num_predict? } }`
    (`num_predict` from `maxTokens`, kept for parity; `temperature` only when given, so the
    model's own default applies as on today's Ollama). No `think`, `format`, `tools`,
    `keep_alive` (spec Decision 1), unless spike result S2 says `think` is needed for parity.
  - Response: NDJSON (one JSON object per line), not SSE. A pure exported
    `parseChatLine(line): ChatEvent[]` replaces `parseSseLine`. Each line is validated with a
    zod schema `NativeChatChunk` (a loose object: Ollama adds fields often, so unknown keys
    are allowed; the fields we read are typed): `message.content` -> `delta` (non-empty only),
    `message.thinking` ignored (spike S2), `done: true` -> `usage` (`prompt_eval_count`,
    `eval_count`) then `done` (`done_reason`), `error` -> a thrown stream failure.
  - `chat()` keeps the open-before-save contract: it resolves after Ollama's response headers
    (sent after the model is loaded; spike S4 confirms this for `/api/chat`) and rejects with a
    classified `ProviderError` otherwise.
  - `stream(res, signal)` keeps taking the whole `Response`, not just its body (the
    garbage-collection trap fixed in 0.4.0, see Failure modes). The comment stays.
  - Stricter end-of-stream rule (owner question 2): the native stream always ends with a
    `done: true` object (research Q2), so a stream that ends without one is a cut answer
    (`model_stopped`), not a complete one. Today's OpenAI parser yields `done` with a null
    reason in that case and the answer is saved as `complete`.
- `ollama-errors.ts`: classification functions unchanged in behaviour. Native error bodies are
  `{"error":"model 'x' not found"}` (404) and `{"error":"model requires more system memory ..."}`
  (500); the existing regexes already match both shapes, and recorded native samples are added
  as test cases. One new constructor, `unreadableReply(detail)`: code `provider_error`,
  message "Ollama sent a reply the assistant couldn't read.", hint "Update Ollama, then try
  again.", for a line that is not valid JSON or fails `NativeChatChunk`. Why fail instead of
  skipping the line (today's behaviour): a format change in Ollama would otherwise produce an
  empty or truncated answer saved as complete. Trade-off: one odd line now ends the answer
  (saved as `partial`).
- `ollama-models.ts`: unchanged (`/api/ps` `context_length` is already read into
  `LoadedModel.contextLength`).

**Services (`src/services/`)**
- `conversation.service.ts`: one named value per request,
  `const contextWindow = config.MODEL_CONTEXT_TOKENS`, used for `buildContext`'s
  `maxContextTokens`, the `provider.chat(...)` call (via `open()`), `generations.add(...)` and the
  `meta` event (`contextWindow`). Why read it once: "one number, three uses, no drift" becomes
  visible in the code. `ServerEvent['meta']` gains `contextWindow: number`. Nothing else in the
  flow moves (no new awaits before the first delta).
- `model-fit.ts`: `fitWarnings` wording only. The mismatch no longer blames the OpenAI API:
  "`<model>` is loaded with room for `<n>` tokens of conversation, but the gateway asked for
  `<m>` (MODEL_CONTEXT_TOKENS). Another app may have loaded it with a different size, or Ollama
  limited it." Exact text is the builder's, in plain words ("how much of the conversation it can
  keep in mind", not "context window"). `makeFitChecker` unchanged.
- `doctor.ts`:
  - `fitCheck` ok message gains the checked fact when `/api/ps` reports `context_length`:
    "`<model>` is loaded and fully on the GPU, with room for `<n>` tokens of conversation, as the
    gateway asked." Without `context_length` (older Ollama) the message stays as today: claim
    only what was checked.
  - New `contextCheck(models, model, contextTokens, ollamaUrl): Promise<Check | null>`, id
    `context` (Decision 5). Returns a `warn` only when the asked size makes the model's memory
    estimate exceed the budget, naming a size that fits; returns `null` otherwise, so a healthy
    doctor output is unchanged. Skipped (null) when Ollama is not on this computer
    (`classifyHost` from `receipt.ts`), because the gateway can't see another machine's memory.
    `gatewayChecks` calls it right after `fitCheck`, for the same model name. `server.ts` logs it
    at startup with no change (it already logs every check).
- `model-picker.ts`: new pure `contextThatFits(model: InstalledModel, budgetBytes: number): number`
  (largest size, rounded down to `CONTEXT_STEP_TOKENS = 1024`, whose estimate fits; 0 if none).
  Constants at the top of the module next to `OVERHEAD_BYTES`. Reuses `kvCacheBytes` and
  `estimateNeedBytes` (both linear in tokens), so no new memory model.
- `models.service.ts`: new `memoryFit(model)`: finds the installed model (existing `find`),
  returns `{ needBytes, budgetBytes, fitsTokens }` or `undefined` if unknown. Why here: the
  service already owns `totalMemoryBytes` and `contextTokens`; passing them into the doctor
  again would make two places that know the machine's memory.
- `receipt.ts`: unchanged. The size is not part of the receipt in v1 (Decision 4).
- `provider-errors.ts`: unchanged (same five codes, same statuses).

**Storage ports (`src/storage/`)**
- `types.ts`: `Generation.contextWindow: number | null` (null on rows from before this
  feature). `NewGeneration` derives from it, so the one writer (`conversation.service.ts`) must
  pass it: compile-time enforcement again.
- `ports.ts`: no change (`add`, `listByUser`, `forMessages` already return whole rows).

**Adapters**
- `storage/postgres/schema.ts` and `storage/sqlite/schema.ts`:
  `contextWindow: integer('context_window')` (nullable) on `generations`, placed after
  `clientName`. Adapters `storage/postgres/generations.ts` and `storage/sqlite/generations.ts`:
  no code change (`insert(...).values(v)` and `select()` pick the column up from the schema).

**Routes (`src/routes/`)**: no change. `conversations.ts` streams whatever `meta` the service
emits; `doctor.ts` returns `gatewayChecks`. `chat.ts` (legacy passthrough) is out of scope and
untouched (F3).

**Clients**: no change. `cli/src/api/stream.ts` reads named `meta` fields and ignores unknown
ones; `web/src/api.ts` casts `meta` to the `MetaEvent` type from `schemas.ts` (one more field it
doesn't use). `llm doctor` prints any check id.

**New files**
- `spikes/native-chat-api/probe.mjs` (T1, a throwaway probe kept in the repo per house rule).
- `docs/specs/native-chat-api/spike.md` (T1 results) and `measurements.md` (T2/T8 numbers).
- `test/fixtures/ollama-native/*.ndjson|json` (recorded native responses from T1).
- `scripts/prompt-set.ts` + `scripts/prompt-set.json` (the fixed prompt set; spec success
  measures and roadmap section 6a). A script and a file, not infrastructure.
- `test/prompt-set.test.ts` (its pure summary math).

### Data

- **Schema, both dialects, together:** `generations.context_window integer NULL` in
  `src/storage/postgres/schema.ts` and `src/storage/sqlite/schema.ts`.
- **Migrations:** `npm run db:generate` writes `drizzle/0006_<name>.sql`
  (`ALTER TABLE "generations" ADD COLUMN "context_window" integer;`) and
  `drizzle/sqlite/0004_<name>.sql` (`ALTER TABLE \`generations\` ADD \`context_window\` integer;`)
  plus snapshots and journal entries. Read both; neither may be a table rebuild. No shipped
  migration is edited. Why nullable with no default: an add-nullable-column is metadata-only on
  Postgres and a plain `ALTER TABLE ADD` on SQLite (data.md section 8), and null honestly means
  "not recorded" for older answers. A default of 4096 would claim a fact about old rows that the
  gateway never checked.
- **Indexes:** none. Nothing filters or sorts by it; it is read with the whole row.
- **Upgrade test (`test/migrations.int.test.ts`):** extend `expectSeedSurvived` so the seeded
  0000-era generation reads back with `contextWindow: null`, on both backends. The migration
  doesn't touch existing data, so the seed itself needs no new rows.
- **Write path:** `conversation.service.ts` sets it on every row it writes, including `partial`
  and `error` rows (the size was asked for even if the answer broke). Refusals at open still
  write no row (unchanged).
- **Rollback:** Drizzle has no down migrations; none needed. The previous version (0.4.1)
  ignores the extra nullable column (its `select()` lists its own columns, its inserts leave it
  null). Single-user: its doctor shows the existing "database was updated by a newer version"
  warning (applied 5 > available 4); everything else works. Rows written while downgraded get
  null. No backup step required, but the CHANGELOG notes the new migration.
- **Package:** `drizzle` is already in `package.json` `files`, so the new migrations ship.
  `npm run pack:smoke` in T7 proves an installed package migrates.

### Contracts

- **`src/api/schemas.ts`:** `MetaEvent` gains
  `contextWindow: z.number().int().describe('How much of the conversation (in tokens) the gateway asked the model to keep in mind: MODEL_CONTEXT_TOKENS, sent to Ollama as num_ctx. What Ollama actually loaded is checked by GET /v1/doctor.')`.
  Required and non-null in live `meta` (the gateway always knows what it asked). Wording claims
  "asked", not "used": for a cloud model (`CLOUD_MODELS=allow`) the gateway can't check what
  ran. Name: `contextWindow`, next to `contextUsed` and `contextBudget` (owner question 1).
- Not added to `Receipt` (Decision 4) or to transcript messages (Decision 4 says `meta`).
- **`src/api/endpoints.ts`:** no change (no new route; the SSE description already lists
  `meta`).
- **`npm run openapi`:** `docs/openapi.json` diff must be exactly one added property (and its
  `required` entry) under `MetaEvent`. This replaces the spec's "no diff" measure, which
  Decision 4 superseded.
- **Compatibility:** additive. Old `llm` CLIs ignore the field (`parseStreamMeta` reads named
  fields only). The web page is served by the same gateway version. A phone page left open
  from before an upgrade gets one extra field it doesn't read. No request field, status code,
  error code or event changes.
- **SSE:** order `start -> delta* -> meta -> done | error` unchanged. Error events keep
  `{ code, message, hint? }`. The two stricter stream rules (question 2) produce the existing
  `model_stopped` code and message.
- **Error codes:** the five provider codes are produced by the same failures (see Failure
  modes). One new message text under the existing `provider_error` code (`unreadableReply`).
- **Doctor:** one new check id `context` (only when it warns), changed wording of the `fit`
  check. `Check.id` is a free string in the schema; the CLI prints any id.
- **CLI output:** unchanged.
- **Package `files`:** unchanged.

### Both run modes

The provider, service, doctor and both adapters are shared; only the storage adapter and its
migration differ by mode. No mode branch is added anywhere.

| | Single-user (SQLite, `npm run dev:single`) | Server (Postgres + Redis) |
| --- | --- | --- |
| Transport and `num_ctx` | same code | same code |
| Migration | runs on startup (`storage.migrate()`) | `npm run db:migrate` |
| Doctor `context` check | runs when Ollama is on this computer (default) | same rule; skipped when `OLLAMA_URL` points elsewhere |
| Model default | picker (already includes the window in its estimate) | `DEFAULT_MODEL` / fallback: the `context` check is the only memory-with-window warning |
| Automated | `test:int:sqlite`, `test/doctor.test.ts` (single mode), unit | `test:int` (Postgres) |
| Real Ollama | `scripts/e2e.sh` single section | `scripts/e2e.sh` server section |

One shared-model note for server mode (spec user story 3): with one global size, every user's
request asks Ollama for the same `num_ctx`, so the gateway's own traffic never forces a reload.

### Failure modes

| What fails | What the person sees | How we test it |
| --- | --- | --- |
| Ollama not running (connection refused, timeout) | HTTP 503 `ollama_unavailable`, "Ollama isn't running." + hint; nothing saved; retry is clean | `test/ollama-errors.test.ts` (fetch refused, unchanged); `test/upstream.int.test.ts` "says Ollama is not running"; e2e: a gateway with `OLLAMA_URL=http://127.0.0.1:9` (T7) |
| Model not downloaded (native 404 `{"error":"model 'x' not found"}`) | HTTP 400 `model_not_installed`, "Run: ollama pull x"; nothing saved | unit with the recorded native body (T1 fixture); upstream.int `missing` mode now answers in native format; e2e server mode with an allowed but not-pulled model (T7) |
| Model too large (native 500 "more system memory") | HTTP 503 `model_too_large`, same message and hint as today; nothing saved | unit with recorded native body; upstream.int `oom` mode in native format; e2e only if spike S3 shows a fast, clean refusal, else a hand check |
| Asked size doesn't fit in memory (e.g. `MODEL_CONTEXT_TOKENS=32768` on 16 GB) | Startup log and `llm doctor`: `context` warning naming a size that fits; requests still go to Ollama; if Ollama refuses: `model_too_large`; if it spills: existing "not fully on the GPU" warning | `test/model-picker.test.ts` (`contextThatFits` table); `test/doctor.test.ts` (warn with a fitting size; no `context` check by default) |
| Connection drops mid-answer (Ollama crashes) | SSE `error` `model_stopped` "The model stopped unexpectedly."; text so far saved as `partial` | upstream.int `drop` mode (NDJSON then socket destroyed), assertions unchanged |
| Ollama sends an `{"error":...}` line mid-answer | same as above: `model_stopped`, `partial`; Ollama's text goes to the log only | unit (`parseChatLine` / stream); upstream.int new `midError` mode |
| Stream ends cleanly without `done: true` | `model_stopped`, `partial` (today: saved as `complete`) | unit; upstream.int new `noDone` mode (failing first) |
| A line Ollama sends can't be read (format drift) | SSE `error` `provider_error` "Ollama sent a reply the assistant couldn't read."; `partial` if text arrived | unit with a malformed line and a wrong-shape line |
| Node's fetch garbage-collects the `Response` mid-answer (0.4.0 trap: the body is cancelled and simply ends) | nothing: the whole answer arrives. With the new end-of-stream rule, even a regression would now show as `model_stopped`/`partial`, never as a short `complete` | `test/ollama-stream-gc.test.ts`, fake server switched to NDJSON on `/api/chat`, assertion unchanged |
| Client disconnects | assistant saved `partial`, `errorCode` `aborted`, slot and lease freed, upstream request closed | upstream.int "cancels upstream generation..." (`slow` mode in NDJSON), assertions unchanged |
| Any other Ollama HTTP error (e.g. runner terminated) | HTTP 502 `provider_error`, details only in the log | upstream.int `error` mode (native body), unchanged assertions |
| Another app loads the same model with a different size | next answer slower (Ollama reloads, if spike S1 confirms); first-answer guard and doctor name the mismatch | spike S1 measures it; `test/ollama-errors.test.ts` fit-warning wording; README known limits |
| Ollama caps `num_ctx` (above the model's maximum) | doctor/guard show "loaded with N, asked for M" | spike S7 if time allows; same wording test |
| Old Ollama without `context_length` in `/api/ps` | doctor `fit` ok message without the "as asked" claim | `test/doctor.test.ts` |
| A very long answer runs past the window | unchanged from today: Ollama shifts context silently | measured by the prompt set (overflow count), not prevented in v1 (spec risk) |

---

## Tasks (in order; each ends with green suites)

"Green" means `npm run typecheck`, `npm test`, `cd cli && npm test`, `npm run test:int` and
`npm run test:int:sqlite` all pass with no new failures against the baseline
(`quality-gates.sh verify`; `QG_FAST=1` while iterating). Behaviour changes start with a failing
test.

- **T0 Baseline and blast radius** (no code). Re-run
  `bash .claude/skills/backend-production/scripts/quality-gates.sh baseline` if `main` moved from
  `0b33183`. Grep `src cli/src web/src test scripts docs README.md` for: `parseSseLine`,
  `/v1/chat/completions`, `ChatRequest`, `MetaEvent`, `contextBudget`, `fitWarnings`,
  `fitCheck`, `fully on the GPU`, `MODEL_CONTEXT_TOKENS`, `generations` inserts. Known hits are
  listed in Layers; record any others.

- **T1 Spike against real Ollama (time-box 2 hours; no product code).** Files:
  `spikes/native-chat-api/probe.mjs`, output `docs/specs/native-chat-api/spike.md` and recorded
  samples in `test/fixtures/ollama-native/`. Use `llama3.2:3b` and `qwen3:8b` (or `qwen3:4b`) on
  the M4 16 GB; record the Ollama version. Answer:
  - S1 Reload: a native request with `num_ctx` different from what is loaded: does Ollama
    reload (`load_duration`, `/api/ps` `expires_at`)? And a request with no size (the legacy
    path, `ollama run`) after ours, with Ollama started with `OLLAMA_CONTEXT_LENGTH=8192`?
  - S2 Thinking: with `qwen3`, what today's OpenAI path streams (reasoning in `delta.content`,
    `<think>` tags, or a separate `delta.reasoning` that our parser drops) versus native with no
    `think` (`message.thinking` vs `message.content`). Record both raw streams.
  - S3 Errors: native bodies and statuses for a missing model and for a memory refusal (try a
    large `num_ctx` on `qwen3:8b`; stop if the Mac starts swapping); what a mid-answer runner
    kill (`pkill -f "ollama runner"`) looks like on the native stream (error line or dropped
    connection).
  - S4 Header timing: on a cold model, does `/api/chat` send response headers only after the
    model is loaded (time to headers vs time to first line)?
  - S5 Usage: `prompt_eval_count` on a warm second turn (full prompt or only new tokens), and
    the OpenAI path's `prompt_tokens` for the same request (parity).
  - S6 `/api/ps` `context_length` after `num_ctx` 4096 and 8192, and with Ollama started with
    `OLLAMA_CONTEXT_LENGTH=2048` (does ours win?). Note `OLLAMA_NUM_PARALLEL` if set.
  - S7 (if time) `num_ctx` above the model's maximum: capped, and does `/api/ps` show it?

  Decisions the spike feeds (write them at the top of `spike.md`):

  | Result | Then |
  | --- | --- |
  | S2: today hides reasoning, native puts it in `message.thinking` | T3 ignores `thinking`, sends no `think` (planned default) |
  | S2: native puts reasoning into `content` while today hides it | T3 sends `think: true` only for models whose `/api/show` capabilities include `thinking` (extend `ModelsService.describe` with capabilities; one extra unit test); confirm with the owner before building |
  | S2: today already shows reasoning in the answer | stop; the owner decides (parity would mean keeping it visible) |
  | S4: headers before load | T3's `chat()` reads until the first NDJSON line before resolving, so refusals stay clean HTTP errors; upstream.int refusal tests cover it |
  | S1: reload confirmed | README known-limits note in T7 with the measured reload time |
  | S3: memory refusal is fast and clean | add a `model_too_large` e2e check in T7; else hand check only |
  | S6: `context_length` is not equal to `num_ctx` (e.g. multiplied by parallel slots) | T5 compares against the value the spike shows Ollama reports; record why in `model-fit.ts` |

  Done when every question has an answer or "unknown, assumed X" and the fixtures exist.
  Tests: none (no product code). Suites stay green trivially.

- **T2 Fixed prompt set and the "before" numbers (on unchanged code).** Files:
  `scripts/prompt-set.ts`, `scripts/prompt-set.json` (about 10 prompts: short and long
  single-turn, one multi-turn chat that reaches the budget so messages get dropped, two for
  `qwen3`), npm script `prompt-set`, `test/prompt-set.test.ts`. The script talks to a running
  gateway through the public API (`POST /v1/conversations`, `/messages`), reads `meta`, and reads
  Ollama `/api/ps` after each run; "cold" runs unload the model first
  (`POST /api/generate {model, keep_alive: 0}`). Per prompt it records `ttftMs`, `generationMs`,
  completion tokens per second, `promptTokens` (provider) vs `contextUsed` (estimate),
  `contextBudget`, `contextWindow` (missing before T4: tolerated), `droppedMessages`, overflow
  (`promptTokens + completionTokens > window`), and `/api/ps` `size` and `context_length`. Pure
  helpers `summarize()` and `compare()` (medians, percent change) are exported and unit-tested.
  Run it now at 4096 on the M4 16 GB (`llama3.2:3b`, then `qwen3`) and save the output under
  `docs/specs/native-chat-api/measurements.md` as "before". Why before the switch: the
  regression measure needs numbers from the OpenAI path, which disappears in T3.
  Tests: `test/prompt-set.test.ts` (median of even/odd counts, percent change, overflow flag).

- **T3 Switch the provider to native `/api/chat` with `num_ctx` (bug-fix style).** Files:
  `src/providers/types.ts`, `src/providers/ollama.ts`, `src/providers/ollama-errors.ts`,
  `src/services/conversation.service.ts` (the `contextWindow` value passed to `buildContext` and
  `chat`). Failing tests first, then the change:
  - `test/ollama-parse.test.ts`: rewritten for `parseChatLine` with T1's recorded lines
    (delta, thinking-only chunk ignored, final chunk -> usage + done, blank line ignored,
    malformed or wrong-shape line -> `provider_error`). `parseSseLine` is deleted with its tests,
    by design (no other caller; the legacy route forwards bytes without parsing).
  - `test/ollama-errors.test.ts`: recorded native 404 and memory bodies classified as today;
    the request `OllamaProvider` sends has `options.num_ctx` and goes to `/api/chat`; an
    `{"error"}` line mid-stream -> `model_stopped` with the text only in `detail`; a stream
    without `done: true` -> `model_stopped`. Existing OpenAI-shaped cases stay.
  - `test/ollama-stream-gc.test.ts`: the local server speaks NDJSON on `/api/chat`; the
    assertion is unchanged.
  - `test/upstream.int.test.ts`: `FakeOllama` answers `/api/chat` in NDJSON and keeps
    `/v1/chat/completions` in SSE for the legacy route; `missing`/`oom`/`error` use native
    bodies on `/api/chat`; new modes `midError` and `noDone`. The first test also asserts
    `options: { num_ctx: 4096 }`. The legacy `it(...)` block is not edited.
  - `test/conversations.int.test.ts`: `provider.calls[0].contextWindow` is 4096 by default and
    follows `MODEL_CONTEXT_TOKENS` (the existing "context window" `describe`).
  Tests named above; both int backends.

- **T4 Store the asked size and return it in `meta` (Decision 4).** Files:
  `src/storage/postgres/schema.ts`, `src/storage/sqlite/schema.ts`, generated
  `drizzle/0006_*.sql` + `drizzle/sqlite/0004_*.sql` (+ meta), `src/storage/types.ts`,
  `src/services/conversation.service.ts` (row + `meta`), `src/api/schemas.ts`, then
  `npm run openapi` -> `docs/openapi.json`. Failing tests first:
  - `test/conversations.int.test.ts`: `meta.contextWindow` equals `MODEL_CONTEXT_TOKENS`
    (4096, and 120 in the existing small-window test); the `generations` row has the same value,
    for a `complete` and for a `partial` answer.
  - `test/contract.int.test.ts`: passes only once `schemas.ts` and `docs/openapi.json` declare the
    field (strict `MetaEvent`).
  - `test/migrations.int.test.ts`: old seeded row reads back with `contextWindow: null`.
  - `test/storage-contract.int.test.ts`: a row added with `contextWindow: null` and one with
    `8192` read back identically through `listByUser` and `forMessages` on both backends.
  Check `git diff docs/openapi.json` shows only the new property. Both int backends.

- **T5 Doctor and first-answer guard say "as asked" or name the mismatch.** Files:
  `src/services/model-fit.ts`, `src/services/doctor.ts`. Failing tests first:
  - `test/ollama-errors.test.ts` ("fit warnings from /api/ps"): mismatch text names both
    numbers and no longer mentions the OpenAI API; no warning when equal.
  - `test/doctor.test.ts`: loaded with matching `context_length` -> `fit` ok "... room for 4096
    tokens of conversation, as the gateway asked"; mismatch -> `warn`; missing `context_length`
    -> today's ok message. The existing "all good" `toEqual` stays unedited (nothing loaded there).
  Unit suites; int unaffected.

- **T6 Warn when the asked size doesn't fit in memory (Decision 5).** Files:
  `src/services/model-picker.ts` (`contextThatFits`, `CONTEXT_STEP_TOKENS`, a minimum below
  which the hint says "choose a smaller model" instead), `src/services/models.service.ts`
  (`memoryFit`), `src/services/doctor.ts` (`contextCheck`, wired into `gatewayChecks`).
  Failing tests first:
  - `test/model-picker.test.ts`: table for `contextThatFits` (llama3.2:3b on 16 GB at several
    budgets; unknown architecture uses the existing quarter-size rule; nothing fits -> 0).
  - `test/doctor.test.ts`: `DEFAULT_MODEL=llama3.2:3b` with `MODEL_CONTEXT_TOKENS=131072` on 16 GB
    -> `context` warn naming `MODEL_CONTEXT_TOKENS` and a size that fits; default settings -> no
    `context` check; `OLLAMA_URL` on another host -> no `context` check.
  - `test/models.test.ts`: `memoryFit` for a known model, `undefined` for an unknown one.
  Unit suites.

- **T7 End to end, docs.** Files: `scripts/e2e.sh`, `README.md`, `CHANGELOG.md`,
  `.env.example` (comment: "sent to Ollama as num_ctx on every answer"). e2e additions, in
  `shared_features` (both modes): `meta.contextWindow == 4096`; `meta.usageSource == "provider"`;
  Ollama `/api/ps` `context_length` for `$MODEL` equals 4096 after the chat; the gateway log has
  no mismatch warning; `llm doctor --json` `fit` check is ok and says "as the gateway asked".
  Server section: an allowed but not-pulled model sent as a per-message override -> 400
  `model_not_installed` with the pull hint; a second gateway on another port with
  `OLLAMA_URL=http://127.0.0.1:9` -> 503 `ollama_unavailable`; `model_too_large` only per T1 S3.
  README "known limits": apps that load the same model with another size (Ollama app,
  `ollama run`, Open WebUI, our own legacy `/v1/chat/completions`) can force a reload (if S1
  confirms), until F3. CHANGELOG (unreleased): the memory-size setting now reaches Ollama;
  `meta.contextWindow`; doctor wording; new migration. CLAUDE.md: the builder drafts the edits
  for "Known limitations" (remove the `num_ctx` line), "Providers" and the generation flow, and
  the owner approves them at the commit gate. Run `bash scripts/e2e.sh` and
  `npm run pack:smoke` (new migrations in the installed package).

- **T8 After numbers and final verify.** Run `npm run prompt-set` again at 4096
  (`llama3.2:3b`, `qwen3`) and at 8192 (Decision 3 input), plus the `OLLAMA_CONTEXT_LENGTH=2048`
  hand check; append "after" and the comparison to `measurements.md`. Then
  `quality-gates.sh verify`, walk the regression rows below, and write the backend-production
  report. If a speed measure fails (more than 10% worse median TTFT or generation speed, or a
  different loaded size at 4096), stop and bring the numbers to the owner before commit.

---

## Regression rows

R0, R1, R2, R4, R8, R10, R11, R12, R13, R15, R16, R17, and Rollback.

- **R1** `meta` gains one field; old-style requests return exactly what they did plus that
  field; statuses and codes unchanged; legacy route untouched. Network reachability unchanged
  (no new route).
- **R2** both schemas, both generated migrations, upgrade test extended, drift clean; previous
  release works against the new schema; a 0.4.1 single-user database opens and migrates (hand
  test step 1).
- **R4** event order unchanged; refusal at open saves nothing; disconnect -> `partial`; one
  `generations` row per started request, now with `context_window`; GC test green; CLI and web
  parse the stream; e2e.
- **R8** the "ended without `done`" and mid-stream `error` cases are fixes: tests fail on the old
  provider, pass on the new one. Already damaged data: answers cut this way before were saved
  as `complete`; they can't be identified afterwards (no flag stored). Noted, not repaired.
- **R10** the five provider codes keep their status, message and hint; the new message is under
  the existing `provider_error`.
- **R11** metric names and labels unchanged (`rejected` reasons are the same codes); the fit
  warning's log text changes (it is a sentence, not a parsed value); no message content logged
  (Ollama's error text goes to `detail` only).
- **R12** `llm doctor` with the gateway up and down; startup still warns, never exits.
- **R13** no extra await before the first delta; no buffering; one more integer per insert.
- **R15** every outbound call keeps its timeout or signal; the `Response` is held while
  streaming; Ollama lines parsed with zod; classified in `ollama-errors.ts`; tests use
  `FakeProvider` and `FakeOllama`; cloud models still refused unless allowed; e2e.
- **R16** both int suites; e2e and hand checks in both modes.
- **R17** same messages to the same `OLLAMA_URL`, nothing new leaves the machine; the receipt is
  unchanged and claims nothing about the window.
- **Not applicable:** R5 (no new setting), R6 (no dependency), R9 (no auth or network change),
  R14 (no CLI change; an old CLI is still checked against the new `meta` in hand test step 11),
  R18 (no web change; the `web` typecheck still runs).
- **Rollback:** going back to 0.4.1 on the new database works: the nullable column is ignored,
  the doctor warns that the database is newer. No backup required; the CHANGELOG mentions the
  migration.

---

## Analyze (consistency check before building)

**Every user story has tasks and tests**

| Story | Tasks | Tests / checks |
| --- | --- | --- |
| 1 Everyday: never forgets the start without saying so | T3 (Ollama gets the gateway's size), T5 (guard), T2/T8 (prompt set: real prompt tokens vs estimate, dropped only via `droppedMessages`) | upstream.int `num_ctx`; conversations.int `contextWindow`; e2e `/api/ps` = 4096; `measurements.md` |
| 2 Power user: 8,000 means 8,000 | T3, T4, T8 | conversations.int with a non-default size; T8 run at 8192 with `/api/ps` check; hand test step 4 |
| 3 Office admin: the gateway decides memory | T3, T5, T6 | doctor.test `context` and `fit`; server-mode hand test; spike S1/S6 |
| 4 Doctor: loaded size vs asked | T5 | doctor.test (as asked, mismatch, unknown); e2e `llm doctor --json` |
| 5 Developer: JSON output, thinking separately (after v1) | T3 lays the native transport only | none in v1 by design; S2 records how thinking arrives, for that later feature |

**Every success measure has a check**

| Measure (spec) | Where |
| --- | --- |
| Window is what we asked, 4096 and 8192, both modes | e2e (4096, both modes, T7); T8 run at 8192; hand test steps 3-4 and 10 |
| Gateway's number wins over `OLLAMA_CONTEXT_LENGTH=2048` | spike S6; T8; hand test step 9 |
| No mismatch warning on a default install | e2e log grep and doctor `fit` ok (T7) |
| No silent cut | prompt set (T2/T8): `promptTokens` within the window; estimate error recorded |
| No contract change | superseded by Decision 4: the only OpenAPI diff is `MetaEvent.contextWindow` (T4); contract test and shared suite green; legacy tests untouched (T3) |
| Error parity, five codes | unit with recorded native bodies (T3); upstream.int modes; e2e unavailable + missing (+ too large per S3) |
| No partial saved as complete | GC test on the new path; `noDone` and `midError` tests (T3) |
| Real token counts | e2e `usageSource == provider` (T7) |
| No speed regression (10%) and same loaded memory at 4096 | T2 before / T8 after comparison |
| Thinking models unchanged | spike S2; T8 `qwen3` prompts: no reasoning text in answers, same as "before"; hand test step 6 |

**Project rules respected**
- Layers: transport change in the adapter behind `LLMProvider`; the service only passes a
  number; no Drizzle outside adapters; storage picked only by `openStorage`.
- Both schemas change together; migrations from `db:generate`; upgrade test extended.
- zod at the boundary: Ollama's NDJSON lines (`NativeChatChunk`); response shape in
  `schemas.ts`; `npm run openapi`.
- Startup warns, never exits (Decision 5 is a doctor warning).
- The receipt claims only checked facts: the window is not added to it; the doctor says "as
  asked" only when `/api/ps` reported it.
- Named constants at the top of their modules (`CHAT_PATH`, `CONTEXT_STEP_TOKENS` and the
  minimum); no new config knob; `MODEL_CONTEXT_TOKENS` stays in `config.ts`.
- No `profiles` table, no key handling changes, no `.env` reads outside `config.ts`.

**No new infrastructure or dependencies.** zod, Drizzle and Node's `fetch` are already used. The
prompt set is a script and a JSON file run by hand, not a benchmark service.

**Risks**
- **Model reloads** (spec risk). If S1 confirms, any app using the same model with another size
  costs a reload (seconds) on our next answer, including our own legacy passthrough, which sends
  no size until F3. Handled: one global size (Decision 2), README note; TTFT in `generations`
  already includes load time, so it shows up in `/v1/stats`. Measured: S1 reload time.
- **Thinking models** (spec risk). How reasoning arrives differs by Ollama version and API.
  Handled: S2 decides before T3 is built; the default plan (ignore `message.thinking`) keeps
  answers identical if today's path also drops reasoning. Measured: T8 `qwen3` prompts.
  Also: reasoning tokens use the window and the 800-token reserve; a long reasoning can fill it.
- **Answers running past the window** (spec risk). Unchanged behaviour in v1 (Ollama shifts).
  Measured: overflow count per prompt in `measurements.md`. The product choice (stop and mark
  cut, or shift) is left for later, on these numbers.
- **The gateway's token estimate is a heuristic.** If it undercounts, Ollama can still cut the
  start of a prompt silently even with matching windows. Measured: estimate vs provider count in
  the prompt set. Follow-up if material: warn in the log when provider prompt tokens approach the
  window.
- **Ollama caps or adjusts the size** (spec risk). S7; the doctor and guard show the mismatch
  with the new wording.
- **Native response shape drift** (spec risk). zod at the boundary, recorded samples in
  `test/fixtures/ollama-native/`, an unreadable line fails loudly as `provider_error`.
- **Sampler defaults on older Ollama.** Before v0.40.14 the OpenAI path overrode the model's
  packaged sampler defaults (research Q1); native uses the model's own. On an old Ollama, answers
  may read slightly differently. The Ollama version is recorded in `spike.md`.
- **Memory check uses this computer's RAM.** If Ollama runs elsewhere the `context` check is
  skipped (we can't see that machine). Docker setups where Ollama is reached as
  `host.docker.internal` count as this computer; the estimate is then the container's view.
- **Flaky Postgres hooks.** The 2026-12-06 baseline had 9 transient "Hook timed out" failures in
  `test/storage-contract.int.test.ts` on Postgres that did not reproduce (file alone 11/11, full
  suite 97/97); cause unknown. T4 adds a case to that file. If timeouts recur, re-run the file
  alone and the full suite, record both, and call them pre-existing only if they also occur on
  the base commit; never skip or loosen the test.
- **A complete answer without a `done` line** would now be saved as `partial`. Real Ollama
  always sends `done: true` (documented, research Q2; confirmed by the S3/S4 samples), so this
  only fires on a real cut.

**Not covered on purpose**
- The legacy `POST /v1/chat/completions` passthrough (F3), and `scripts/bench.ts` (it measures
  that route; the prompt set measures the real one).
- Structured output (`format`), thinking as a separate stream (`think`), tools, `keep_alive`,
  load time split out of TTFT (spec "Not in v1").
- A size per assistant or per conversation (personas, roadmap 2.1); a user-facing memory
  control; raising the default (Decision 3 keeps 4096; T8 records 8192 numbers for later).
- The window in the privacy receipt and on transcript messages (Decision 4).
- Changing the `model_too_large` hint to name `MODEL_CONTEXT_TOKENS` (spec scope keeps messages
  and hints identical; owner question 3).
- Adding the window to the picker's "none fit" hint: the picker already counts the window in
  its estimate; the doctor's `context` check covers the default model.
- Repairing past answers that were cut and saved as `complete` (not identifiable).

---

## Open questions for the owner (plan gate)

1. **Name of the new field:** `meta.contextWindow` / column `generations.context_window`,
   next to `contextUsed` and `contextBudget`. Cheap to change now, a breaking rename later.
2. **Stricter stream reading (changes the stored status in a rare case):** a native stream that
   ends without `done: true`, or carries an `{"error"}` line, is saved as `partial` with
   `model_stopped`; an unreadable line ends the answer as `provider_error`. Today the
   equivalents are saved as `complete` (or the line is skipped). Recommended: yes; it is what
   "no partial saved as complete" asks.
3. **`model_too_large` hint:** keep it identical (recommended, spec scope "same messages and
   hints"), or add "or lower MODEL_CONTEXT_TOKENS" when the size is above the default (the
   Decision 5 option text mentioned it; the decision itself did not).

Spike-dependent: if S2 shows that native would put `qwen3`'s reasoning into the answer text,
T3 needs `think` sent for thinking-capable models; the builder stops and confirms with the
owner before doing that.

---

## Done when

- T1-T8 complete; `spike.md` answers S1-S6 (S7 if time) and the decision table was applied.
- `quality-gates.sh verify`: typecheck 0 errors; unit, cli, int Postgres and int SQLite each at
  baseline plus the new tests, no new failures, none skipped that ran before; OpenAPI fresh;
  Drizzle drift clean; diff guard clean or justified; format clean.
- `git diff docs/openapi.json` shows only `MetaEvent.contextWindow`.
- Both generated migrations read and are plain `ADD COLUMN`; upgrade test green on both backends.
- `bash scripts/e2e.sh` passes in both modes, including the new window, usage and error checks.
- `npm run pack:smoke` passes.
- `measurements.md`: before/after at 4096 within 10% on median TTFT and generation speed, same
  loaded size; 8192 run recorded; overflow count and estimate error recorded; `qwen3` answers
  show no reasoning text, as before.
- README known limits, CHANGELOG and `.env.example` updated; CLAUDE.md edits drafted for the
  owner.

## How to test by hand

Before you start: Ollama running with `llama3.2:3b` (and `qwen3:8b` for step 6),
`npm run build && (cd cli && npm run build)`.

**Single-user mode**
1. Upgrade from the previous version: run 0.4.1 (the npm package if it is published, otherwise
   a build of commit `0b33183` in a separate folder) with a throwaway `DATA_DIR`, ask one
   question, stop it. Start this build with the same folder (`DATA_DIR=<dir> npm run dev:single`):
   it starts, the old chat is there, `llm doctor` says the database is up to date.
2. `llm chat "Say hello in five words"`: the answer and receipt look as before.
3. `curl -s http://127.0.0.1:11434/api/ps | jq '.models[] | {name, context_length}'`: the model
   shows `context_length` 4096. `llm doctor`: the fit line says it is loaded with room for 4096
   tokens, as the gateway asked. The gateway log has no "asked for" mismatch warning.
4. Stop, restart with `MODEL_CONTEXT_TOKENS=8192 npm run dev:single`, ask again: `/api/ps` shows
   8192; `curl -N` a message and look at `meta`: `"contextWindow":8192`.
5. Restart with `MODEL_CONTEXT_TOKENS=131072`: the startup log and `llm doctor` warn that this
   size doesn't fit in memory and name one that does; the gateway still starts. (Don't send a
   message at this size on a 16 GB Mac unless you want to see the memory error.)
6. Thinking model: `llm chat -m qwen3:8b "What is 17 * 23?"`: the answer shows no reasoning
   text, same as on 0.4.1.
7. Cut an answer: ask for "Count from 1 to 300", press Ctrl+C after a few lines; `llm show latest`
   shows the answer marked as cut short (partial).
8. Quit Ollama, send a message: "Ollama isn't running." with the hint; nothing saved
   (`llm show latest` has no new message). Start Ollama again; the next message works.
9. Ollama's own setting loses to ours: quit the Ollama app, run
   `OLLAMA_CONTEXT_LENGTH=2048 ollama serve`, ask a question, check `/api/ps` shows 4096.

**Server mode** (`docker compose up -d redis postgres`, `npm run db:migrate`, `npm run dev`)
10. `npm run db:migrate` applies one new migration; repeat steps 2-4 with a key from
    `npm run key:create`.
11. Old CLI: with an `llm` built from `0b33183`, `llm chat "hi"` still prints the answer and the
    meta line (the extra `contextWindow` field is ignored).
12. Set `ALLOWED_MODELS=llama3.2:3b,not-pulled:1b`, send a message with
    `"model":"not-pulled:1b"`: 400, "The model not-pulled:1b isn't downloaded yet.",
    "Run: ollama pull not-pulled:1b".
13. In psql: `select model, status, context_window from generations order by created_at desc limit 5;`
    new rows have the size, rows from before have null.

## Approval (owner, 2026-12-06)

Plan approved at the plan gate (H2). Build starts only when the owner says so.

1. Field name: `meta.contextWindow` / `generations.context_window` (as proposed).
2. Stricter stream reading: yes. A native stream that ends without `done: true` or sends an
   error line is saved as `partial` with `model_stopped`; an unreadable line ends the answer
   as `provider_error`.
3. `model_too_large` hint: unchanged.

Sequencing (owner, 2026-12-06): `web-design-refresh` is specified and planned after
native-chat-api is built, not in parallel.


## Build notes (2026-12-06)

Status: T0-T8 done. Numbers in `measurements.md`; spike answers in `spike.md`.

Deviations from the plan, and why:
- **Thinking model**: the prompt set uses `qwen3:1.7b`, not `qwen3:4b`/`8b` (the one installed;
  same model family and `thinking` capability).
- **Prompt set layout**: `scripts/prompt-set/{prompts.json,stats.ts,run.ts}` instead of one
  `scripts/prompt-set.ts` + `.json`: the pure statistics are unit-tested
  (`test/prompt-set.test.ts`) apart from the runner, which needs real Ollama. The long chat has
  9 turns (6 planned) so that it reaches the window at 4096 and drops happen.
- **Fixtures trimmed**: the recorded thinking streams were 172-356 KB; the fixtures keep
  representative lines only. Fixtures and raw spike reports are in `.prettierignore` (recorded
  bytes, not code).
- **`chat()` resolves on headers** (spike S4: Ollama sends them after the model loads), so the
  "read until the first line" fallback was not needed.
- **`contextCheck` minimum**: below `MIN_USEFUL_CONTEXT_TOKENS = 2048` the hint suggests a
  smaller model instead of a size; otherwise it names the largest size that fits, in steps of
  `CONTEXT_STEP_TOKENS = 1024`.
- **Native error tests**: the memory refusal body is written in the native shape by hand (the
  spike could not trigger a real one on 16 GB without risk); the missing-model and runner-died
  bodies are recorded.
- **Tests that disappeared, by design**: the three `parseSseLine` tests (function deleted; the
  legacy route forwards bytes without parsing) and "warns when Ollama chose a different
  context" (renamed and reworded: it no longer blames the OpenAI API), and the upstream test
  "survives SSE frames split" (renamed "survives stream lines split": the stream is NDJSON now).
- **e2e**: both modes now set `MODEL_CONTEXT_TOKENS=4096` explicitly, so the checks don't
  depend on `.env`.

Found while building, not changed (owner's file): starting the gateway with
`node --env-file-if-exists=.env` on Node 26.10 fails with `LEASE_SECONDS` = NaN, so
`bash scripts/e2e.sh` fails at the first start. The `.env` was not opened; e2e passed with
`LEASE_SECONDS=180` set in the shell (shell values win over the env file). Likely an inline
comment or unit on that line that this Node version no longer strips.

Baseline flake (T0): on `main`, one run had 9 Postgres "Hook timed out" failures in
`test/storage-contract.int.test.ts`; not reproduced (file 11/11, suite 97/97), baseline retaken.

### Review fix round 1 (2026-12-06)

- Single-user mode with no `DEFAULT_MODEL` and an oversized `MODEL_CONTEXT_TOKENS`: the picker
  finds no model that fits, so there was no `context` check and the hint said to download a
  (bigger) model. The `model` check and the chat refusal (`503 no_model_fits`) now name the size
  as the cause and a size that fits (`contextSizeHint` in `models.service.ts`, shared with the
  doctor). Chats are still refused in that case, as before this feature (owner call whether to
  send them to Ollama anyway).
- An unreadable stream line no longer puts line text in the log: `detail` has the length and
  the wrong fields only. `unreadableReply` has the planned hint "Update Ollama, then try again."
- A connection that breaks after Ollama's final line keeps the answer complete.
- `FakeOllama` has a `badLine` mode: a bad line mid-answer gives SSE `provider_error` and a
  `partial` answer.
- `OLLAMA_NUM_PARALLEL=2` (private Ollama, port 11435): `/api/ps` still reports 4096 (per slot),
  so no false mismatch; memory 3.09 GB instead of 2.55 GB. Noted in `model-fit.ts`.
- CHANGELOG: server mode needs `npm run db:migrate`; sampler defaults on Ollama before 0.40.14.
  README names the legacy `/v1/chat/completions` passthrough among apps that force a reload.
- CLAUDE.md edits drafted in `claude-md-draft.md` for the owner; not applied.
- e2e: the unreachable-Ollama block sets its own `ALLOWED_MODELS`/`DEFAULT_MODEL`.
- Prompt-set stats sort loaded sizes numerically.

Hand tests not done by the builder (owner's hand check): plan steps 1 (upgrade a real 0.4.1
database), 5-7, 10-13, and 8192 in server mode. Covered automatically instead: upgrade
(`migrations.int`), refusals and partial saves (`upstream.int`, e2e), size per mode (e2e at 4096).

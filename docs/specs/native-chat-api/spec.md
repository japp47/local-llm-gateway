# Spec: native-chat-api

Status: approved (owner, 2026-12-06). Decisions recorded at the end.
Roadmap: `docs/product-roadmap-3.md` Phase 1 "Next up", item F1 `native-chat-api` (set by
`docs/specs/oss-direction/direction.md`, approved 2026-12-05). First planned in section 2.1
Personas ("Fix the drift: the context window lives in the persona and the gateway's context
budget must use the same number") and in "Known limitations".

Conflicts with decisions already made: none. One note. The roadmap paired this move with
personas (Phase 2). The approved direction moves the transport change ahead of personas. This
spec does only the transport and one global window. A window per assistant stays with
personas (2.1).

## Why
The gateway talks to Ollama through Ollama's OpenAI-compatible endpoint
(`/v1/chat/completions`). That endpoint cannot set the context size ("the OpenAI API does not
have a way of setting the context size for a model", Ollama docs; research Q1). So two
parts of the system decide how much of a conversation the model can keep in mind, and they
don't talk to each other:

- **The gateway** trims old messages to fit `MODEL_CONTEXT_TOKENS` (default 4096, minus 800
  reserved for the answer). It tells the user: `droppedMessages` in `meta` and in the
  privacy receipt.
- **Ollama** picks its own size: tiered by GPU memory (4k under 24 GiB, 32k from 24 to 48
  GiB, 256k above), or `OLLAMA_CONTEXT_LENGTH`, or a Modelfile's `num_ctx`. Its own docs
  disagree on the default (2048, 4096, or tiered; research Q1 and Traps). When it cuts a
  prompt, it does so silently: a server log line, no field in the response (research Q1;
  research-competitors Q3 "Context-window confusion").

Today the gateway only notices afterwards. After the first answer per model it reads
`/api/ps` and logs a warning on a mismatch (`services/model-fit.ts`). What goes wrong:

1. **Silent forgetting.** If Ollama's size is smaller than the gateway's (someone set
   `MODEL_CONTEXT_TOKENS=8192`, or Ollama runs with a 2048 setting), Ollama cuts the
   conversation without telling anyone. The receipt then says "0 messages left out" when
   the model in fact never saw the start. That is a false statement on our most important
   screen.
2. **Wasted memory.** On a 24-48 GiB Mac, Ollama loads a 32k window while the gateway never
   sends more than about 4k. By the model picker's own formula (not measured), that is
   about 4.5 GB of cache for `qwen3:8b` instead of about 0.6 GB.
3. **The setting doesn't work.** A power user who raises `MODEL_CONTEXT_TOKENS` gets a
   warning in the log, not a bigger window.

Ollama's native `/api/chat` accepts `options.num_ctx` per request (Ollama chat API docs;
research Q1). A pull request to add it to the OpenAI path has been open since 2026-07-27
(#17423). The native API is the route Ollama's docs support today.

**Why now.** It is F1 in the approved order: small, backend only, closes a known limitation,
and fits the positioning ("a local AI server for Ollama that shows its work"). It also
unblocks later work that needs the native API: structured output, thinking models, tool
calls, the assistant gallery (personas need a window per assistant). And it makes F2
`session-recovery` simpler: a native stream ends with an explicit `done: true` object
(research Q2), so an unfinished stream is easy to detect.

## Who uses it
This is plumbing. Everyday users should notice nothing, except that the receipt's "left out"
count becomes the whole truth. It favours **C**, the people who set the number themselves.
It blocks no wedge.

- Wedge A (personal workspace): long chats are remembered exactly as far as the receipt
  says. Later, a "remember more" choice can actually work (Quality/Speed, roadmap 2.6).
- Wedge B (private AI box for a small office): one shared machine, several staff. Memory use
  is set by the gateway, not by whichever app loaded the model first. The office admin can
  plan for it and `llm doctor` confirms it.
- Wedge C (hybrid routing for developers): `MODEL_CONTEXT_TOKENS` finally does what it
  says. The native API is also the base for JSON-schema output and tool calls, which
  developers ask for (later features).
- Wedge D (family records): long papers (policies, property records) need a bigger window
  than 4k. v1 does not raise the default, but it makes raising it possible and honest.
  Document search is a separate, deferred feature.

## User stories
1. (Everyday) "If the assistant can't keep my whole chat in mind, it tells me what it left
   out. It never forgets the start without saying so."
2. (Power user) "I set the memory size to 8,000 tokens and the model really gets 8,000,
   not whatever Ollama picked on its own."
3. (Office admin) "On our shared Mac I know how much memory the assistant will take,
   because the gateway decides it, every time."
4. (Anyone running `llm doctor`) "Doctor tells me the size the model was actually loaded
   with, and whether that is what the gateway asked for."
5. (Developer, after v1) "I want answers as JSON that match my schema, and I want to use a
   thinking model without its reasoning mixed into the answer." Not in v1; this feature is
   the ground it stands on.

## What exists today (and what's different in ours)
| | Existing tools | Ours |
| --- | --- | --- |
| Setting the size on the OpenAI-compatible path | Not possible. Workaround: a Modelfile with `PARAMETER num_ctx`, `ollama create`, use that name ([Ollama OpenAI compatibility](https://docs.ollama.com/api/openai-compatibility)). Fix PR #17423 open, unmerged (research Q1) | Native `/api/chat` with `num_ctx` on every request. No Modelfile, no `ollama create` |
| Ollama's default | Tiered by GPU memory since early 2026 ([context length](https://docs.ollama.com/context-length), commit 0334ffa6); FAQ says 4096, Modelfile reference 2048 (research Q1, Traps) | We don't rely on the default. The gateway states its number |
| Where the setting lives | Open WebUI: an optional per-request `num_ctx` control; turning it on pre-fills 2048; too small truncates prompts ([Open WebUI + Ollama](https://docs.openwebui.com/getting-started/quick-start/connect-a-provider/starting-with-ollama.md), research-competitors Q3) | One number drives both the gateway's trimming and Ollama's window, so they can't drift |
| When the prompt is cut | Silent: a server log line, no response field ([particula.tech, signal](https://particula.tech/blog/ollama-num-ctx-silent-prompt-truncation); [infiniflow discussion, signal](https://github.com/orgs/infiniflow/discussions/10500)) | The gateway is the only place that cuts, and it already reports what it cut (`droppedMessages`, receipt) |
| Checking it took effect | `ollama ps` / `/api/ps` shows `context_length` ([Ollama ps](https://docs.ollama.com/api/ps)); the user runs it by hand | `llm doctor` compares what Ollama loaded with what the gateway asked for |

**Unique in ours:** the context window is a fact the gateway sets and then checks against
Ollama's own report. Combined with the receipt, the "left out" count is complete. That is
"shows its work" applied to memory.

## Scope
In v1:
- The gateway's chat answers (`POST /v1/conversations/:id/messages` and everything built on
  it: web page, phone, `llm chat`, `llm ask`) go to Ollama's native `/api/chat` instead of
  the OpenAI-compatible endpoint.
- Every request carries the context size. The same number drives the gateway's trimming,
  the model picker's memory estimate, and the doctor's fit check. One number, three uses,
  no drift.
- Behaviour stays the same: same settings sent as today (temperature), same streamed text,
  provider-reported token counts, same receipts, same model-load wait before the reply
  (clean errors, as today).
- The five provider error codes (`ollama_unavailable`, `model_not_installed`,
  `model_too_large`, `model_stopped`, `provider_error`) come from the same failures, with
  the same plain-language messages and hints.
- The answer-cut-short protection survives (the provider keeps the whole Response, so a
  garbage collection can't end an answer early: `test/ollama-stream-gc.test.ts`).
- The `/api/ps` check after the first answer stays as a guard. Its wording stops blaming
  the OpenAI API: a mismatch now means another app loaded the model differently, or Ollama
  capped the size.
- `llm doctor` reports the loaded size against the asked size (details in Decision 4).
- Unchanged shapes: SSE contract (`start` -> `delta`* -> `meta` -> `done` | `error`),
  `meta` fields, error bodies, OpenAPI document, stored conversations and messages. Old
  conversations need nothing.
- Both modes (single-user and server), same code. Only the provider adapter changes.

Not in v1 (and why):
- **The legacy `POST /v1/chat/completions` passthrough** (`src/routes/chat.ts`). It still
  calls Ollama's OpenAI endpoint directly. Making it first-class is F3
  `receipts-for-every-app`. Side effect noted under Risks.
- **Structured output (`format` with a JSON schema).** Needs a new request field in our API,
  rules for how the web page shows JSON, and a receipt story. Its own feature, after F3 (it
  matters most for other apps calling the gateway).
- **Thinking models' reasoning as a separate stream (`think`).** Needs a new SSE event or
  field, which changes the contract, and a design for showing or hiding it. v1 only
  promises that thinking models behave as they do today (see Risks).
- **Tool calls (`tools`).** Phase 5 requires permission prompts and an audit log first.
- **A window per assistant or per conversation.** Belongs to personas (2.1), where the
  roadmap already puts it. Per conversation also makes Ollama reload the model whenever two
  chats differ (Risks).
- **A user-facing "memory" control** (Quality/Speed slider, roadmap 2.6). Needs measured
  numbers for 16 GB first. v1 produces them.
- **Raising the default window.** A separate, measured step (Decision 3).
- **Load time split out of TTFT.** The native API reports `load_duration` separately, which
  would let "why was it slow?" say "loading the model took 3 s". Useful, but it adds a new
  field. A good follow-up for F4 `privacy-center` or stats.
- **`keep_alive` control.** Ollama's default (5 minutes) stays.

## Success measures
All checkable without users. "Real Ollama" means `scripts/e2e.sh` or a hand check on the
MacBook Air M4 16 GB.
- **The window is what we asked for.** On real Ollama, after an answer, `/api/ps`
  `context_length` for the model equals `MODEL_CONTEXT_TOKENS`. Checked at 4096 and 8192,
  in both modes.
- **The gateway's number wins.** Same check with Ollama started with
  `OLLAMA_CONTEXT_LENGTH=2048`: the loaded size is still the gateway's.
- **No mismatch warning** in the startup log, the first-answer check or `llm doctor` on a
  default install (today the check exists only to warn about this drift).
- **No silent cut.** For every prompt in a small fixed prompt set (below), Ollama's
  reported prompt tokens fit within the window. The only messages left out are the ones in
  `droppedMessages`.
- **No contract change.** `npm run openapi` produces no diff. The contract test and the
  shared suite pass unchanged on Postgres and SQLite. The legacy passthrough's tests pass
  untouched.
- **Error parity.** Each of the five error codes is produced by the same failure as before:
  Ollama stopped, model missing, model too large, stream dropped mid-answer, anything else.
  Unit tests use recorded native responses; e2e covers the first three.
- **No partial saved as complete.** The garbage-collection test passes on the new path.
- **Real token counts.** On real Ollama, `meta.usageSource` is `provider`, not `estimated`.
- **No speed regression on the target Mac.** A fixed set of about 10 prompts (short and
  long, cold and warm model), run before and after on the M4 16 GB at 4096. Median TTFT and
  generation speed are no more than 10% worse. Loaded memory (`/api/ps` size) is unchanged.
  The same run at 8192 records memory and TTFT as input for Decision 3. This set is the
  first instance of the roadmap's "fixed set of prompts" standard (section 6a). It is a
  script and a file, not new infrastructure.
- **Thinking models unchanged.** With `qwen3` (the picker's suggestion for 16 GB), what the
  user sees in an answer is the same before and after.

## Decisions for the owner
1. **v1 scope.** Options:
   - A (recommended): switch the transport and set the window. Nothing new is exposed.
     Smallest change, can be tested by "nothing changed except the window". Each of the
     three new capabilities needs product work of its own (API shape, display, safety).
   - B: A plus structured output in our API. Useful for developers and other apps, but it
     belongs with F3 (apps calling the gateway) and it adds an API field to design.
   - C: A plus thinking as a separate stream. Changes the SSE contract and needs a design.
     Tool calls are excluded in every option (Phase 5 safety work first).
2. **Who chooses the window size.** Options:
   - A (recommended): one gateway setting, `MODEL_CONTEXT_TOKENS`, always sent to Ollama.
     One number for the budget, the picker and Ollama. Fits server mode, where many users
     share one loaded model. Simple to verify. Per-assistant sizes come with personas.
   - B: automatic from memory. The gateway picks the largest window that fits next to the
     chosen model (the picker already estimates the cache). Attractive for everyday users,
     but there is no measured data yet on 16 GB, and a bigger window also slows the first
     reply on long chats. Revisit after v1's measurements.
   - C: follow Ollama. Send nothing; read `/api/ps` and budget to whatever loaded. Needs no
     new API, but the first answer is budgeted blind, it keeps the 32k memory waste on
     bigger Macs, and the gateway's behaviour depends on another app's settings.
   - D: per model or per conversation now. Per model duplicates personas (2.1). Per
     conversation makes Ollama reload the model whenever two chats differ.
3. **Default window in v1.** Options:
   - A (recommended): keep 4096. Same as today and the same as Ollama's tier under 24 GiB,
     so a 16 GB Mac sees no change in memory or speed. Raise it later on measured numbers.
   - B: raise to 8192. About twice the room for a conversation (roughly 5,500 words instead
     of 2,500 after the answer reserve). By the picker's formula (not measured), about
     0.6 GB more cache for `qwen3:8b`, still inside the 8 GB budget on 16 GB. But it mixes
     a behaviour change into a "nothing else changes" release and makes the TTFT
     comparison less clean.
4. **What the user sees about the window.** Claim only what the code checks: the gateway
   knows what it asked for on every answer. It knows what Ollama loaded only from `/api/ps`,
   read once per model and by `llm doctor`. Options:
   - A (recommended): no new fields. `meta.contextBudget` already exists and becomes a true
     statement, because the same number now reaches Ollama. `llm doctor` / `GET /v1/doctor`
     report "loaded with N tokens, as asked" (ok) or the mismatch (warn), in plain words
     ("how much of the conversation it can keep in mind", not "context window"). No
     migration, no contract change. Storing the window per answer becomes worth it when it
     varies per answer (personas).
   - B: A plus record the window on each generation and add it to `meta` (additive, a
     migration in both schemas). Better history for F4, but with one global setting every
     row holds the same number.
   - C: B plus show it in the privacy receipt and Copy receipt. The receipt is about where
     data went. The window explains "left out", but it adds a line to the screen everyday
     users read.
5. **When the asked window doesn't fit in memory** (for example 32k on a 16 GB Mac).
   Options:
   - A (recommended): never shrink it silently. Startup and `llm doctor` estimate the
     memory with the window (the picker already can) and warn in plain words with a size
     that fits. Requests still go to Ollama. If Ollama refuses, the existing
     `model_too_large` error comes back with a hint naming the setting. If it spills to the
     CPU, the existing "not fully on the GPU" warning shows. Matches the rule that startup
     warns and never exits.
   - B: shrink to what fits and say so in doctor and the log. Friendlier, but the gateway
     then quietly overrides a setting the user chose.
   - C: refuse to start. Clear, but it breaks the "startup warns, never exits" rule
     (`CLAUDE.md`, health checks).

## Risks and open questions
- **Model reloads.** Ollama is expected to reload a model when a request asks for a
  different window than the one loaded. To be verified in the plan; the research did not
  check it. If true, anything else that uses the same model with another size forces a
  reload and a slow next answer (several seconds): the Ollama app, Open WebUI, `ollama run`,
  and our own legacy `/v1/chat/completions` passthrough, which still sends no size. One
  global value (Decision 2 A) keeps our own traffic consistent. The passthrough gap closes
  with F3. Document it in the README's "known limits".
- **Thinking models.** On the native API, thinking-capable models can return reasoning in
  a separate field (Ollama thinking docs; research Q1). What today's OpenAI path does with
  `qwen3`'s reasoning has not been checked. The plan must measure it and keep v1 identical.
  Exposing reasoning is a later feature.
- **Answers that run past the window.** The gateway reserves 800 tokens for the answer but
  does not cap answer length, and its token count is an estimate. A very long answer can
  fill the window. Ollama then shifts context silently (the native API has a `shift` field;
  a blog reading of the source, research Q1). Recommendation: keep today's behaviour in v1
  and record how often it happens in the fixed prompt set. Choosing between "stop and mark
  cut short" and "let it shift" is a product decision for later.
- **Ollama caps or adjusts the size.** Unknown whether Ollama lowers a `num_ctx` above the
  model's maximum. If it does, the `/api/ps` guard and the doctor show the mismatch. To be
  verified.
- **How Ollama counts GPU memory on Apple's shared memory** is unchecked (research Q1). It
  matters less once we always set the size, which is one reason to choose Decision 2 A.
- **Native response shape drift.** Ollama changes often (v0.40.x). Validate its responses
  with zod at the boundary (section 6a) and keep recorded samples in the tests.
- **The guard sees one moment.** `/api/ps` is read once per model per process, and by
  doctor. If another app reloads the model later with another size, the gateway won't know
  until the next doctor run. We say "loaded with" only when we checked.
- **Learning note for the owner.** The design choice here is "tell, then verify" (push the
  setting, then read Ollama's state) versus "ask and follow" (Decision 2 C). The first
  keeps one source of truth inside the gateway. The second avoids a new dependency on the
  native API but lets an outside process change our behaviour.

## Decisions (owner, 2026-12-06)

1. **Scope:** switch to the native `/api/chat` and set the context size only. Nothing new
   exposed; structured output, thinking as a separate stream and tools stay "not in v1".
2. **Who chooses the size:** one gateway setting, `MODEL_CONTEXT_TOKENS`, sent on every request.
3. **Default:** keep 4096. Raise it later on numbers measured in v1.
4. **What the user sees: store it per answer** (differs from the recommendation). Each
   generation records the context size the gateway asked for, and `meta` returns it. This
   needs a migration in both schemas (Postgres and SQLite), a new `meta` field in
   `src/api/schemas.ts` with `npm run openapi`, the migration upgrade test, and the contract
   test. It is additive: older rows keep a null value, older clients ignore the field. It is
   not shown in the privacy receipt in v1. `llm doctor` also reports "loaded with N tokens,
   as asked" or the mismatch, as recommended.
5. **When the size doesn't fit in memory:** warn in plain words at startup and in
   `llm doctor`, with a size that fits; never shrink silently; never refuse to start.


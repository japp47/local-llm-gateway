# Draft CLAUDE.md edits (for the owner to approve at the commit gate)

Applied to CLAUDE.md on 2026-12-06 (owner approved). Kept as the record of what changed.

## 1. Architecture, Providers

Current:

> `chat` returns `Promise<AsyncIterable<delta | usage | done>>`: it resolves once the
> provider accepted the request (Ollama's headers come after the model loads) and rejects

Proposed:

> `OllamaProvider` uses Ollama's native `/api/chat` (NDJSON) and sends
> `options.num_ctx` = `ChatRequest.contextWindow` on every request; the legacy
> `/v1/chat/completions` route still forwards to Ollama's OpenAI-compatible API unchanged.
> `chat` returns `Promise<AsyncIterable<delta | usage | done>>`: it resolves once the
> provider accepted the request (Ollama's headers come after the model loads) and rejects

And after the error-code sentence, add:

> An answer counts as finished only after Ollama's final line (`done: true`); a stream that
> ends without it, or sends an `{"error"}` line, is `model_stopped` (saved as `partial`); a line
> that can't be read is `provider_error`. Logged details never contain the line text.

## 2. Architecture, Generation flow

Current:

> context builder (token budget, drops oldest)

Proposed:

> context builder (token budget, drops oldest; one `contextWindow` = `MODEL_CONTEXT_TOKENS`
> is the builder's limit, Ollama's `num_ctx`, the `generations.context_window` value and
> `meta.contextWindow`)

Current:

> After the first complete answer per model, `/api/ps` is checked once
> and a warning is logged if the model spilled to the CPU or Ollama's context differs.

Proposed:

> After the first complete answer per model, `/api/ps` is checked once
> and a warning is logged if the model spilled to the CPU or was loaded with another size
> than asked (another app loaded it, or Ollama limited it).

## 3. Health checks

Add after "Health checks (`services/doctor.ts`): ...":

> `fit` says "as the gateway asked" when `/api/ps` reports the asked size; `context` warns
> (never refuses, never shrinks) when `MODEL_CONTEXT_TOKENS` makes the model need more than
> the memory budget, naming a size that fits (`contextThatFits` in `model-picker.ts`); skipped
> when Ollama is on another computer.

## 4. SSE contract

Current:

> `meta` carries
> provider, model, token counts, timings, `contextUsed`, `contextBudget`, `droppedMessages`.

Proposed:

> `meta` carries
> provider, model, token counts, timings, `contextUsed`, `contextBudget`, `droppedMessages`,
> `contextWindow`.

## 5. Data

Current:

> `generations`.

Proposed:

> `generations` (`context_window`: the size asked, null on rows from before 0.5).

## 6. Known limitations today

Remove:

> - The gateway can't set Ollama's context size (the OpenAI-compatible API has no `num_ctx`);
>   it only warns on a mismatch. Fix planned with personas (Phase 2, native `/api/chat`).

Add:

> - Another app loading the same model with another size makes Ollama reload it (~1.3 s for
>   llama3.2:3b), including the gateway's own legacy `/v1/chat/completions` passthrough.

## 7. Phases

Current:

> Next (2026-12-05, in order): F0 release-ready
> (publish 0.4.0, short README, repo files), F1 `native-chat-api`, F2 `session-recovery`,

Proposed:

> Next (2026-12-05, in order): F0 release-ready
> (publish 0.4.0, short README, repo files), F1 `native-chat-api` (built 2026-12-06,
> `docs/specs/native-chat-api/`), F2 `session-recovery`,

## 8. Commands

Add after the `npm run openapi` line:

> - `npm run prompt-set -- --context 4096 --out a.json` runs the fixed prompt set against real
>   Ollama (throwaway gateway from `dist/`); `npm run prompt-set -- compare a.json b.json`.

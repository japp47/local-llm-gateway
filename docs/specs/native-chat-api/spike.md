# Spike: native-chat-api (plan task T1)

Date: 2026-12-06. Ollama **0.35.1** on a MacBook Air M4, 16 GiB. Models: `llama3.2:3b`, and
`qwen3:1.7b` for the thinking questions (the plan named `qwen3:4b` or `8b`; the 1.7b model
streams reasoning the same way and is a smaller download). Probe:
`spikes/native-chat-api/probe.mjs`; raw report: `spikes/native-chat-api/results.json`;
recorded replies: `test/fixtures/ollama-native/` (thinking streams trimmed to their first
lines plus the final line).

## Decisions applied (the plan's decision table)

| Result | Then |
| --- | --- |
| S2: today's path already hides reasoning (it arrives in a separate `delta.reasoning` that our parser drops); native puts it in `message.thinking` | T3 ignores `message.thinking` and sends no `think` (the planned default). Answers stay the same. |
| S4: `/api/chat` sends headers only after the model is loaded | T3 keeps resolving `chat()` on the headers, as today. |
| S1: a different `num_ctx` reloads the model (about 1.3 s here) | T7 adds a README known-limits note with the measured time. |
| S6: `/api/ps` `context_length` equals `num_ctx` exactly | T5 compares the two directly. |
| S3: memory refusal not tried (see S3c) | No `model_too_large` e2e check; hand check only, as the plan allows. |

## Answers

**S1, reload.** Yes. With `llama3.2:3b` loaded at 4096, a request with `num_ctx: 8192` took
`load_duration` 1,339 ms; the same request again took 7 ms. A request on the OpenAI path (no
size) right after reloaded it back to 4096 (headers after 1,259 ms). So any app that loads the
same model with another size costs the next answer about 1.3 s with this model; larger models
take longer. Our own legacy `/v1/chat/completions` passthrough is one such app until F3.

**S2, thinking.** `qwen3:1.7b`, "What is 17 * 23?":
- Today (OpenAI path): reasoning arrives in `choices[0].delta.reasoning` (3,402 characters),
  `content` holds only the answer, no `<think>` tags. The current parser reads only
  `delta.content`, so users never see reasoning.
- Native, no `think`: reasoning arrives in `message.thinking` (2,998 characters), `content` holds
  only the answer, no tags.
- Parity: ignore `message.thinking`. Reasoning still costs time (17.9 s total here) and tokens,
  same as today.

**S3a, missing model.** Native: HTTP 404, `{"error":"model 'x' not found"}`. OpenAI path:
HTTP 404, `{"error":{"message":"model 'x' not found",...}}`. Same status, same words, so the
existing "not found" rule in `ollama-errors.ts` applies to both.

**S3b, runner killed mid-answer.** The native stream does not drop the connection: after the
lines already sent it sends one line, `{"error":"an error was encountered while running the
model: unexpected EOF"}`, and ends normally (no `done: true`). So the "error line mid-stream"
rule in T3 is the one that catches a crash; the fixture is `chat-runner-killed.ndjson`.

**S3c, memory refusal.** Not tried: on 16 GiB, a `num_ctx` large enough to be refused would
first push the machine into swap (the plan says stop if it starts swapping). Unknown; assumed
the native body uses the same "more system memory" wording, which the existing rule matches.
Hand check only.

**S4, header timing.** Cold `llama3.2:3b`: headers after 1,918 ms, first line 1 ms later,
`load_duration` 1,833 ms. Headers come after the load. Content type `application/x-ndjson`.

**S5, usage.** Second turn: native `prompt_eval_count` 54, OpenAI path `prompt_tokens` 54 for
the same messages. It counts the whole prompt (also reported: `prompt_eval_cached_count`). Parity.

**S6, loaded size.** `/api/ps` `context_length` was 4096 after asking 4096 and 8192 after asking
8192 (memory size 2.55 GB vs 3.03 GB). With a private Ollama started with
`OLLAMA_CONTEXT_LENGTH=2048`: no `num_ctx` -> 2048; `num_ctx: 4096` -> 4096. The request wins.
`OLLAMA_NUM_PARALLEL` is not set.

**S7, size above the model's maximum.** Not tried (same memory reason as S3c).

## Other notes

- Ollama 0.35.1 is older than 0.40.14, where the OpenAI path stopped overriding the model's own
  sampler defaults (research Q1). On this version, native answers may read slightly differently
  from today's for the same prompt. Not a contract change; noted for the before/after numbers.
- The native final line carries `total_duration`, `load_duration`, `prompt_eval_count`,
  `prompt_eval_cached_count`, `prompt_eval_duration`, `eval_count`, `eval_duration`.

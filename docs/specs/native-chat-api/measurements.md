# Measurements: native-chat-api (plan tasks T2 and T8)

Fixed prompt set: `scripts/prompt-set/prompts.json` (9 prompts, 17 answers, temperature 0),
run with `npm run prompt-set` against a throwaway single-user gateway. MacBook Air M4, 16 GiB,
Ollama 0.35.1, `llama3.2:3b` (chat) and `qwen3:1.7b` (thinking). Raw reports:
`spikes/native-chat-api/*.json`.

How to read it: "warm" = the model was already loaded; "cold" = unloaded first (includes the
load). Speed = completion tokens per second during generation. "Estimate error" = how far the
gateway's own token count (`contextUsed`) is from Ollama's real prompt count, median.

## Before: OpenAI-compatible path, `MODEL_CONTEXT_TOKENS=4096` (2026-12-06)

| Measure | Value |
| --- | --- |
| Warm time to first token, median | 111 ms |
| Generation speed, median | 41.5 tokens/s |
| Loaded size in `/api/ps` | 4096 (Ollama's own default on this machine; the gateway sent no size) |
| Memory, largest loaded model | 2.55 GB (`llama3.2:3b`) |
| Answers past the window (overflow) | 0 |
| Messages dropped by the gateway | 6 (long chat, turns 8 and 9) |
| Estimate error, median | +24% (the gateway overestimates) |
| Answers containing `<think>` | 0 |

Per prompt (time to first token, ms):

| Prompt | TTFT | Tokens | Note |
| --- | --- | --- | --- |
| greeting (cold) | 926 | 7 | |
| short-fact | 97 | 38 | |
| explain | 98 | 169 | |
| list | 111 | 183 | |
| letter | 105 | 296 | |
| summarize | 537 | 123 | long prompt |
| long-chat, 9 turns | 105, 100, 102, 103, 115, 126, 148, **7,187**, **9,010** | 208 (last) | first drops at turn 8 |
| math (thinking, cold) | 25,985 | 1,849 | reasoning hidden, counted in TTFT |
| train (thinking) | 51,681 | 2,849 | same |

Findings from "before":
- **The estimate errs on the safe side in long chats.** On turn 9 the gateway counted 3,050
  tokens where Ollama counted 2,465, so it drops messages earlier than strictly needed; it
  never sent more than the window. On one-line prompts it undercounts slightly (30 vs 44),
  which is harmless far below the window.
- **Dropping messages costs a full prompt re-read.** Turns 8 and 9 take 7-9 s to the first
  token instead of about 0.1 s: once the oldest messages are left out, the start of the
  prompt changes and Ollama can't reuse what it already processed. Unchanged by this feature;
  noted for later work on the context builder.
- **Thinking models**: reasoning is hidden today and its time counts as time to first token
  (26-52 s here).

## After: native `/api/chat` with `num_ctx` (2026-12-06)

Same machine, same Ollama, same prompt set. Raw reports: `after-4096.json`, `after-8192.json`.

| Measure | Before, 4096 | After, 4096 | After, 8192 |
| --- | --- | --- | --- |
| Warm time to first token, median | 111 ms | 99 ms | 141 ms |
| Generation speed, median | 41.5 tokens/s | 43.1 tokens/s | 40.3 tokens/s |
| Loaded size in `/api/ps` | 4096 (Ollama's choice) | 4096 (asked) | 8192 (asked) |
| Memory, largest loaded model | 2.55 GB | 2.55 GB | 3.09 GB |
| Answers past the window (overflow) | 0 | 0 | 0 |
| Messages dropped by the gateway | 6 | 6 | 0 |
| Estimate error, median | +24% | +24% | +29% |
| Answers containing `<think>` | 0 | 0 | 0 |

Comparison at 4096 (`npm run prompt-set -- compare before-4096.json after-4096.json`): warm time
to first token -10.8%, generation speed +3.9%, loaded memory 0%. Within the 10% gate, in the
good direction; differences this small are run-to-run noise on one machine.

Per prompt, after (time to first token, ms):

| Prompt | 4096 | 8192 | Tokens (4096 / 8192) |
| --- | --- | --- | --- |
| greeting (cold) | 924 | 932 | 7 / 7 |
| short-fact | 90 | 93 | 38 / 38 |
| explain | 93 | 101 | 169 / 169 |
| list | 95 | 139 | 183 / 183 |
| letter | 91 | 130 | 296 / 296 |
| summarize | 494 | 764 | 123 / 123 |
| long-chat, 9 turns | 99, 90, 96, 98, 102, 106, 110, **5,372**, **6,306** | 138, 126, 131, 141, 141, 151, 165, 166, 1,040 | 208 / 209 |
| math (thinking, cold) | 20,610 | 24,159 | 1,849 / 1,849 |
| train (thinking) | 41,930 | 48,677 | 2,849 / 2,849 |

Findings from "after":
- **Same answers.** At temperature 0 every answer at 4096 has the same length as before, and
  no answer contains reasoning text: the thinking model behaves as on the OpenAI path.
- **The setting now works.** At 8192 Ollama loads 8192 (before, the gateway could not ask),
  the long chat keeps all its messages, and turns 8-9 no longer pay the 5-9 s re-read. Cost:
  +0.55 GB of memory and about 40 ms more to the first token on short prompts.
- **The gateway's size beats Ollama's own setting.** Hand check: a separate Ollama started with
  `OLLAMA_CONTEXT_LENGTH=2048`, gateway at 4096: `/api/ps` showed 4096, `meta.contextWindow`
  4096, no mismatch warning, and `llm doctor` said "with room for 4096 tokens of conversation,
  as the gateway asked".

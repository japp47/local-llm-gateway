# Changelog

## Unreleased

- **A calmer, easier-to-read chat page.** New fonts (Literata for headings and titles,
  Atkinson Hyperlegible Next for answers and everything else), bundled with the assistant so the page
  still loads nothing from the internet. Answers sit in one reading column; the message box
  is one box with the model picker and a round Send inside it.
- **Light, Dark or System**, from three icons in the sidebar. The choice is kept in that
  browser only; System follows the device.
- **You can tell it's working.** Under a new answer: "Waiting for the answer to start…",
  a seconds counter from 3 s, a hint from 10 s that a first answer can take longer, then
  "Writing…".
- **Reading earlier messages while an answer arrives** no longer pulls you to the bottom;
  "Jump to latest" takes you back.
- **The receipt line** has an icon for where the answer was made (no lock emoji: the
  receipt does not check encryption), its own row with "Branch from here" always visible
  (under answers), and a "Privacy receipt" card.
- **Accessibility:** a skip link to the message box; screen readers hear an answer once,
  when it is ready, not word by word; the phone drawer and the Phones & devices dialog keep
  focus inside and return it; real headings in answers; code blocks reachable by keyboard;
  stronger borders with Increase contrast; no motion with Reduce motion; 44px targets on
  phones.
- **Fixed:** a connection that dropped in the middle of an answer was treated as "not sent",
  so the text went back in the box and sending it again saved the question twice. Now the
  page says the assistant can't be reached and leaves the text out.
- **Fixed:** after Stop, the part of the answer saved by the assistant now shows at once
  (it used to appear only after reopening the chat). The first message of a new chat no
  longer loses focus or the status line.
- Clearer words: loading, empty and failed states for the list, "Opening…", notes under
  cut-off or failed answers that say what to do, and a signed-out page that says where to
  sign in.
- For contributors: a `frontend-production` skill with two checks (`check-styles.mjs`:
  colour contrast, tokens, font sizes; `check-built-page.mjs`: no outside URLs or inline
  code, font budget, licences), run as a new `page` gate in `quality-gates.sh verify` and
  in CI.

## 0.5.0 (2026-12-06)

- **The memory-size setting now reaches Ollama.** The assistant talks to Ollama's own chat
  API and sends `MODEL_CONTEXT_TOKENS` with every answer, so Ollama loads the model with
  the same room the assistant fits the conversation into. Before, Ollama picked its own size,
  and a larger setting could be cut short without a word.
- The `meta` event has `contextWindow`: the size the answer was asked with. It is saved with
  each answer. One new database migration: single-user mode applies it on start; server mode
  needs `npm run db:migrate` before starting the new version.
- `llm doctor` says "loaded with room for N tokens of conversation, as the gateway asked",
  or names both sizes when another app loaded the model differently. It warns when the size
  needs more memory than the computer can spare, and names a size that fits.
- On Ollama versions before 0.40.14, answers sent without a `temperature` now use the model's
  own sampling settings (Ollama's OpenAI-compatible API used to replace them), so they may
  read a little differently for the same question.
- An answer that ends without Ollama's final line, or with an error line, is saved as
  partial and reported as "The model stopped unexpectedly", never as complete.
- For contributors: `npm run prompt-set` runs a fixed set of prompts against real Ollama and
  compares speed, memory and context numbers between two runs.

## 0.4.1 (2026-12-05)

- Fixed: `llm --version` printed `0.1.0` whatever was installed. It now prints the installed
  package's version, read from its `package.json`, and `unknown` for a CLI copied on its own.
- The README opens with a screenshot of a real answer and its receipt (`npm run screenshot`
  takes it again, from a throwaway data folder).
- For contributors: the code is formatted with Prettier (`npm run format`), and
  `CONTRIBUTING.md` lists the readability rules.

## 0.4.0 (2026-12-05)

- **Privacy receipt under every answer.** "🔒 On this computer · llama3.2:3b"; tap it for
  where the answer was made, the exact model file, what was sent (this question and earlier
  messages from the same chat, nothing else), which device or key asked, and where it is
  saved. **Copy receipt** gives it as text. `llm chat` prints it after each answer; the API
  returns it in `meta` and on transcript messages.
- **Ollama cloud models are blocked by default.** Models like `gemma4:cloud` send the
  message to ollama.com through the local Ollama. They are now hidden and refused, with a
  plain explanation; `CLOUD_MODELS=allow` turns them on, and their receipts say so.
- `llm doctor` has a privacy check: where messages are answered, blocked cloud models.
- Fixed: an answer could stop early and be saved as complete. Node's fetch cancels the body
  of a Response once it is garbage-collected; the Ollama provider kept only the body.
- The README is now a short guide: what this is, who it's for (and when another tool fits
  better), and how to start. The explainer on how local LLMs work moved to
  `docs/how-local-llms-work.md`. New: `CONTRIBUTING.md` (with what's in and out of scope),
  `SECURITY.md` (report privately), issue and pull request templates.

## 0.3.0 (2026-11-25)

- **Use it from your phone, no app.** `llm phone` (or **Phones & devices** in the page on
  the computer) shows a QR code; the phone scans it and opens the same chat, signed in. Two
  ways to connect: the same Wi-Fi (`llm start --phone`; not encrypted, home only) or
  Tailscale (`tailscale serve --bg 3000`; encrypted, anywhere).
- **See and remove devices.** `llm devices` and the page list every signed-in browser and
  phone; removing one signs it out at once. Only the computer running the assistant can
  pair phones or remove other devices: a phone can never add more phones.
- An `llm open` link now works only on the computer itself, so a leaked link is useless.
- From the network, single-user mode serves only the page, sign-in and the API;
  `/metrics`, `/readyz` and `/openapi.json` stay on the computer.
- Phone-friendly page: the conversation list becomes a drawer, room for the home bar.
- `llm phone` draws a QR code phones can read in macOS Terminal (no font characters when
  the window is big enough); `llm phone --browser` shows it on the web page instead.
- Fixed: chats didn't show in Chrome (Android phones). Fixed: the page was cached for a
  year, so browsers could keep an old version after an update.

## 0.2.0 (2026-11-24)

- **Web chat.** `llm open` opens the assistant in your browser at `http://localhost:3000`,
  already signed in: conversations, streaming answers with Stop, rename, delete, a model
  picker, a Back up button, and "Branch from here" on any message. Problems show as a plain
  banner with what to do. Light and dark mode.
- Browser sign-in is a one-time link (60 seconds, works once) exchanged for an HttpOnly,
  SameSite=Strict session cookie. Other websites can't use it: the gateway checks the Host
  and Origin of every cookie request, and the page runs under a strict Content-Security-
  Policy. Model answers are shown as text, never as HTML. API keys work as before.
- The gateway waits up to a second for Redis at startup, so rate limits apply from the
  first request (server mode).

## 0.1.1 (2026-11-20)

- `npx local-llm-gateway` now starts the assistant (0.1.0 said "could not determine
  executable to run"). Installing also adds a `local-llm-gateway` command, the same as
  `llm-gateway`.
- `llm` commands typed into the chat (for example `llm profile use local`) are no longer
  sent to the assistant; the chat says to type `/exit` first.
- Messages about a rejected key name the mode in plain words ("the single-user assistant")
  instead of developer commands.
- Metrics use `@prometheus-io/client`, the new name of `prom-client`, so installing no longer
  prints a deprecation warning. Metric names and output are unchanged.
- Built commands stay executable after a clean build (affected development links only).

## 0.1.0 (2026-11-20)

First release: the gateway and the `llm` terminal app in one package. `llm start` runs the
assistant with no setup (single-user mode, SQLite); `llm chat`, `llm doctor`, `llm backup`,
`llm restore`. Server mode (Postgres, Redis) by environment variables.

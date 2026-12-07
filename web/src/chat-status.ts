// What the page says while an answer is on its way, and once it ends (design 4.8). Pure, so it
// is unit-tested. It says only what the page knows: the message was sent, text has (or has not)
// arrived, Stop was pressed, the gateway reported an error, or the answer finished. It never
// says "loading the model": the page cannot know that.
import { plainText } from './markdown';

/** Waiting: sent, no text yet. Writing: text is arriving. */
export type StreamPhase = 'waiting' | 'writing';

const COUNTER_FROM_MS = 3_000;
const HINT_FROM_MS = 10_000;

export function statusText(
  phase: StreamPhase,
  elapsedMs: number,
): { line: string; hint: string | null } {
  if (phase === 'writing') return { line: 'Writing…', hint: null };
  const waiting = 'Waiting for the answer to start…';
  return {
    line: elapsedMs < COUNTER_FROM_MS ? waiting : `${waiting} ${Math.floor(elapsedMs / 1000)} s`,
    // A general fact about Ollama (models are unloaded after a while), phrased as "can".
    hint:
      elapsedMs < HINT_FROM_MS
        ? null
        : 'The first answer after a break, or with a different model, can take longer to start.',
  };
}

/**
 * done: finished. stopped: the person pressed Stop after the gateway accepted the message (the
 * question, and any text that arrived, are saved). refused: nothing was saved, so the text goes
 * back in the box: an error before the gateway accepted the message, or Stop pressed before it
 * did (the gateway saves the question only once the model has started). failed: an error after
 * it accepted (reported by the gateway, or the connection broke); the question and any text
 * that arrived are saved, so the text is not put back.
 */
export type SendOutcome = 'done' | 'stopped' | 'refused' | 'failed';

export function sendOutcome(s: {
  /** The gateway answered 200 (api.send's onOpen). */
  opened: boolean;
  aborted: boolean;
  /** The gateway sent an SSE `error` event. */
  failedInStream: boolean;
  /** api.send rejected with something other than an AbortError. */
  error: boolean;
}): SendOutcome {
  if (s.aborted) return s.opened ? 'stopped' : 'refused';
  if (s.failedInStream) return 'failed';
  if (s.error) return s.opened ? 'failed' : 'refused';
  return 'done';
}

export const NOT_SENT = 'Not sent. Your message is back in the box.';

/**
 * The text for the page's one polite status region, or null when something else speaks: the
 * banner's alert for errors, the "Not sent" line (its own status element) for a refusal.
 */
export function announcementFor(event: 'sent' | SendOutcome, answer = ''): string | null {
  switch (event) {
    case 'sent':
      return 'Waiting for the answer.';
    case 'done': {
      const text = plainText(answer).trim();
      return text ? `Answer ready. ${text}` : 'Answer ready.';
    }
    case 'stopped':
      return 'Stopped.';
    case 'failed':
    case 'refused':
      return null;
  }
}

/**
 * After Stop, or an error mid-answer, the gateway saves what arrived a moment after the page
 * hears the end, so the first reload can miss it. True while the reload should be repeated:
 * text arrived (the gateway saves an answer only then) and the transcript still ends with the
 * question.
 */
export function answerStillSaving(
  outcome: SendOutcome,
  answer: string,
  messages: ReadonlyArray<{ role: string }>,
): boolean {
  if (outcome !== 'stopped' && outcome !== 'failed') return false;
  return answer !== '' && messages.at(-1)?.role !== 'assistant';
}

/**
 * The note under a saved answer that did not finish. `partial` covers both Stop and a dropped
 * connection: the saved record does not tell them apart, so the note does not either.
 */
export function noteFor(status: 'complete' | 'partial' | 'error'): string | undefined {
  if (status === 'partial') return 'This answer was cut off before the end.';
  if (status === 'error') return 'This answer failed. You can send your message again.';
  return undefined;
}

/** How long the status region stays empty before new words, so a repeat is read again. */
export const ANNOUNCE_DELAY_MS = 100;

/**
 * The page's one polite status region: empties it, then sets the words a moment later. Nothing
 * to say (null) still empties it and cancels words waiting to be said, so a quick refusal is not
 * followed by "Waiting for the answer.".
 */
export function createAnnouncer(
  set: (text: string) => void,
  delayMs = ANNOUNCE_DELAY_MS,
): (text: string | null) => void {
  let timer: ReturnType<typeof setTimeout> | undefined;
  return (text) => {
    clearTimeout(timer);
    set('');
    if (text === null) return;
    timer = setTimeout(() => set(text), delayMs);
  };
}

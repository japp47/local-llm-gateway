import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  announcementFor,
  answerStillSaving,
  createAnnouncer,
  noteFor,
  sendOutcome,
  statusText,
  NOT_SENT,
} from './chat-status';

const HINT = 'The first answer after a break, or with a different model, can take longer to start.';

describe('status line (design 4.8)', () => {
  it('says only what the page knows: waiting, then a counter from 3 s, a hint from 10 s', () => {
    expect(statusText('waiting', 0)).toEqual({
      line: 'Waiting for the answer to start…',
      hint: null,
    });
    expect(statusText('waiting', 2_900)).toEqual({
      line: 'Waiting for the answer to start…',
      hint: null,
    });
    expect(statusText('waiting', 3_000)).toEqual({
      line: 'Waiting for the answer to start… 3 s',
      hint: null,
    });
    expect(statusText('waiting', 7_400)).toEqual({
      line: 'Waiting for the answer to start… 7 s',
      hint: null,
    });
    expect(statusText('waiting', 9_999).hint).toBeNull();
    expect(statusText('waiting', 10_000)).toEqual({
      line: 'Waiting for the answer to start… 10 s',
      hint: HINT,
    });
  });

  it('once text arrives: "Writing…", no counter, no hint', () => {
    expect(statusText('writing', 0)).toEqual({ line: 'Writing…', hint: null });
    expect(statusText('writing', 60_000)).toEqual({ line: 'Writing…', hint: null });
  });

  it('never claims a model is loading', () => {
    for (const ms of [0, 3_000, 10_000, 120_000]) {
      const { line, hint } = statusText('waiting', ms);
      expect(`${line} ${hint ?? ''}`).not.toMatch(/loading/i);
    }
  });
});

describe('send outcome', () => {
  const base = { opened: false, aborted: false, failedInStream: false, error: false };

  it('done: the stream opened and ended without an error', () => {
    expect(sendOutcome({ ...base, opened: true })).toBe('done');
  });

  it('stopped: the person pressed Stop after the gateway accepted the message', () => {
    expect(sendOutcome({ ...base, opened: true, aborted: true })).toBe('stopped');
  });

  // Review round 1: the gateway saves the question only once the model has started (after the
  // 200), so Stop while still waiting saved nothing; calling it "stopped" lost the text.
  it('Stop before the answer started: nothing was saved, so it counts as not sent', () => {
    expect(sendOutcome({ ...base, aborted: true })).toBe('refused');
  });

  it('refused: an error before the gateway accepted the message (nothing was saved)', () => {
    expect(sendOutcome({ ...base, error: true })).toBe('refused');
  });

  it('failed: the gateway reported an error mid-answer', () => {
    expect(sendOutcome({ ...base, opened: true, failedInStream: true })).toBe('failed');
  });

  // The bug fixed here: a dropped connection after the 200 was treated as a refusal, so the
  // text went back in the box although the gateway had saved the question.
  it('failed, not refused: the connection broke after the answer started', () => {
    expect(sendOutcome({ ...base, opened: true, error: true })).toBe('failed');
  });
});

describe('announcements (one polite status region)', () => {
  it('at send', () => {
    expect(announcementFor('sent')).toBe('Waiting for the answer.');
  });

  it('done: "Answer ready." then the answer as plain text, once', () => {
    expect(announcementFor('done', '# Tea\n\nUse **fresh** water.\n\n- Boil\n- Steep')).toBe(
      'Answer ready. Tea\nUse fresh water.\nBoil\nSteep',
    );
    expect(announcementFor('done', '')).toBe('Answer ready.');
  });

  it('stopped: only what the page knows', () => {
    expect(announcementFor('stopped', 'half an answ')).toBe('Stopped.');
  });

  it('failed and refused say nothing here: the banner alert and the "Not sent" line speak', () => {
    expect(announcementFor('failed', 'part')).toBeNull();
    expect(announcementFor('refused')).toBeNull();
    expect(NOT_SENT).toBe('Not sent. Your message is back in the box.');
  });
});

// Found in the T9 browser check (owner: fix it, 2026-12-06): after Stop the gateway saves what
// arrived a moment after the page hears the end, so the first reload can miss it.
describe('answer still being saved after Stop or a mid-answer failure', () => {
  const asked = [{ role: 'user' as const }];
  const answered = [{ role: 'user' as const }, { role: 'assistant' as const }];

  it('waits when text arrived and the reload ends with the question', () => {
    expect(answerStillSaving('stopped', 'The lighthouse', asked)).toBe(true);
    expect(answerStillSaving('failed', 'The lighthouse', asked)).toBe(true);
  });

  it('done once the reload has the answer', () => {
    expect(answerStillSaving('stopped', 'The lighthouse', answered)).toBe(false);
  });

  it('nothing to wait for: no text arrived (the gateway saves no answer then)', () => {
    expect(answerStillSaving('stopped', '', asked)).toBe(false);
  });

  it('nothing to wait for after a finished answer or a refusal', () => {
    expect(answerStillSaving('done', 'Hello', asked)).toBe(false);
    expect(answerStillSaving('refused', '', asked)).toBe(false);
  });
});

describe('notes under saved answers (design 4.7)', () => {
  it('says what happened and, for a failure, what to do', () => {
    expect(noteFor('partial')).toBe('This answer was cut off before the end.');
    expect(noteFor('error')).toBe('This answer failed. You can send your message again.');
  });

  it('no note for a complete answer', () => {
    expect(noteFor('complete')).toBeUndefined();
  });
});

describe('the status region (one announcer)', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('empties the region, then says the words a moment later (so repeats are read again)', () => {
    vi.useFakeTimers();
    const said: string[] = [];
    const announce = createAnnouncer((t) => said.push(t), 100);
    announce('Stopped.');
    expect(said).toEqual(['']);
    vi.advanceTimersByTime(100);
    expect(said).toEqual(['', 'Stopped.']);
  });

  // Review round 1: a refusal faster than the delay was followed by "Waiting for the answer."
  it('nothing to say (refused, failed) cancels a pending announcement and empties the region', () => {
    vi.useFakeTimers();
    const said: string[] = [];
    const announce = createAnnouncer((t) => said.push(t), 100);
    announce('Waiting for the answer.');
    announce(null);
    vi.advanceTimersByTime(1_000);
    expect(said).toEqual(['', '']);
  });
});

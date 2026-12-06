import { describe, expect, it } from 'vitest';
import {
  compare,
  estimateErrorPercent,
  isOverflow,
  median,
  percentChange,
  summarize,
  tokensPerSecond,
  type TurnResult,
} from '../scripts/prompt-set/stats.js';

function turn(overrides: Partial<TurnResult> = {}): TurnResult {
  return {
    promptId: 'p',
    turn: 1,
    model: 'llama3.2:3b',
    cold: false,
    status: 'complete',
    ttftMs: 100,
    generationMs: 1000,
    promptTokens: 50,
    completionTokens: 40,
    usageSource: 'provider',
    contextUsed: 55,
    contextBudget: 3296,
    contextWindow: 4096,
    droppedMessages: 0,
    loadedContext: 4096,
    loadedBytes: 2_500_000_000,
    answerHasThinkTag: false,
    ...overrides,
  };
}

describe('median', () => {
  it('takes the middle value of an odd count', () => {
    expect(median([5, 1, 3])).toBe(3);
  });

  it('averages the two middle values of an even count', () => {
    expect(median([4, 1, 3, 2])).toBe(2.5);
  });

  it('is null for no values', () => {
    expect(median([])).toBeNull();
  });
});

describe('percentChange', () => {
  it('is positive when the value grew', () => {
    expect(percentChange(200, 220)).toBe(10);
  });

  it('is null when there is nothing to compare', () => {
    expect(percentChange(null, 5)).toBeNull();
    expect(percentChange(0, 5)).toBeNull();
  });
});

describe('one answer', () => {
  it('measures generation speed in tokens per second', () => {
    expect(tokensPerSecond(turn({ completionTokens: 40, generationMs: 2000 }))).toBe(20);
  });

  it('has no speed when nothing was generated', () => {
    expect(tokensPerSecond(turn({ completionTokens: 0 }))).toBeNull();
  });

  it('overflows when prompt and answer together pass the window', () => {
    expect(isOverflow(turn({ promptTokens: 4000, completionTokens: 200 }), 4096)).toBe(true);
    expect(isOverflow(turn({ promptTokens: 3000, completionTokens: 200 }), 4096)).toBe(false);
  });

  it('uses the asked window when the answer predates contextWindow', () => {
    const old = turn({ contextWindow: null, promptTokens: 3000, completionTokens: 200 });

    expect(isOverflow(old, 2048)).toBe(true);
  });

  it("compares the gateway's estimate with Ollama's real prompt count", () => {
    expect(estimateErrorPercent(turn({ promptTokens: 50, contextUsed: 55 }))).toBe(10);
  });

  it('has no estimate error when the provider gave no real count', () => {
    expect(estimateErrorPercent(turn({ usageSource: 'estimated' }))).toBeNull();
  });
});

describe('summarize and compare', () => {
  const before = [
    turn({ cold: true, ttftMs: 2000 }),
    turn({ ttftMs: 100 }),
    turn({ ttftMs: 120 }),
    turn({ status: 'partial', ttftMs: 9999 }),
  ];

  it('keeps cold and warm answers apart and ignores answers that did not complete', () => {
    const summary = summarize(before, 4096);

    expect(summary.coldTtftMs).toBe(2000);
    expect(summary.warmTtftMs).toBe(110);
    expect(summary.answers).toBe(4);
  });

  it('reports each size Ollama loaded, and the largest memory use', () => {
    const results = [turn({ loadedContext: 8192, loadedBytes: 3 }), turn({ loadedBytes: 2 })];

    const summary = summarize(results, 4096);

    expect(summary.loadedContexts).toEqual([4096, 8192]);
    expect(summary.maxLoadedBytes).toBe(3);
  });

  it('lists loaded sizes in numeric order', () => {
    const results = [turn({ loadedContext: 16384 }), turn({ loadedContext: 4096 })];

    expect(summarize(results, 4096).loadedContexts).toEqual([4096, 16384]);
  });

  it('gives the percent change between two runs', () => {
    const after = before.map((result) => ({ ...result, ttftMs: (result.ttftMs ?? 0) * 1.1 }));

    const change = compare(summarize(before, 4096), summarize(after, 4096));

    expect(change.warmTtftPercent).toBeCloseTo(10);
    expect(change.tokensPerSecondPercent).toBe(0);
  });
});

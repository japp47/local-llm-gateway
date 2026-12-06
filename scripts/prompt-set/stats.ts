// Pure summary math for the fixed prompt set (scripts/prompt-set/run.ts). No I/O here, so the
// numbers the regression decision rests on are unit-tested (test/prompt-set.test.ts).

/** One answer from the prompt set: what `meta` said, plus what Ollama's /api/ps showed after. */
export interface TurnResult {
  promptId: string;
  turn: number;
  model: string;
  cold: boolean;
  status: string;
  ttftMs: number | null;
  generationMs: number;
  promptTokens: number;
  completionTokens: number;
  usageSource: string;
  contextUsed: number;
  contextBudget: number;
  /** `meta.contextWindow`; null on versions from before native-chat-api. */
  contextWindow: number | null;
  droppedMessages: number;
  loadedContext: number | null;
  loadedBytes: number | null;
  answerHasThinkTag: boolean;
}

export interface Summary {
  answers: number;
  coldTtftMs: number | null;
  warmTtftMs: number | null;
  tokensPerSecond: number | null;
  loadedContexts: number[];
  maxLoadedBytes: number | null;
  overflows: number;
  droppedMessages: number;
  estimateErrorPercent: number | null;
  thinkTagAnswers: number;
}

export interface Comparison {
  warmTtftPercent: number | null;
  tokensPerSecondPercent: number | null;
  loadedBytesPercent: number | null;
}

const PERCENT = 100;
const MS_PER_SECOND = 1000;

export function median(values: number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[middle]! : (sorted[middle - 1]! + sorted[middle]!) / 2;
}

export function percentChange(before: number | null, after: number | null): number | null {
  if (before === null || after === null || before === 0) return null;
  return ((after - before) / before) * PERCENT;
}

export function tokensPerSecond(result: TurnResult): number | null {
  if (result.generationMs <= 0 || result.completionTokens === 0) return null;
  return result.completionTokens / (result.generationMs / MS_PER_SECOND);
}

/** The answer ran past the window: Ollama had to drop older text to keep generating. */
export function isOverflow(result: TurnResult, askedWindow: number): boolean {
  const window = result.contextWindow ?? askedWindow;
  return result.promptTokens + result.completionTokens > window;
}

/** How far the gateway's token estimate was from Ollama's real count, in percent. */
export function estimateErrorPercent(result: TurnResult): number | null {
  if (result.usageSource !== 'provider' || result.promptTokens === 0) return null;
  return percentChange(result.promptTokens, result.contextUsed);
}

const present = (values: Array<number | null>): number[] =>
  values.filter((value): value is number => value !== null);

export function summarize(results: TurnResult[], askedWindow: number): Summary {
  const complete = results.filter((result) => result.status === 'complete');
  const warm = complete.filter((result) => !result.cold);
  const loadedBytes = present(complete.map((result) => result.loadedBytes));

  return {
    answers: results.length,
    coldTtftMs: median(present(complete.filter((r) => r.cold).map((r) => r.ttftMs))),
    warmTtftMs: median(present(warm.map((result) => result.ttftMs))),
    tokensPerSecond: median(present(warm.map(tokensPerSecond))),
    loadedContexts: [...new Set(present(complete.map((r) => r.loadedContext)))].sort(
      (a, b) => a - b,
    ),
    maxLoadedBytes: loadedBytes.length > 0 ? Math.max(...loadedBytes) : null,
    overflows: complete.filter((result) => isOverflow(result, askedWindow)).length,
    droppedMessages: complete.reduce((sum, result) => sum + result.droppedMessages, 0),
    estimateErrorPercent: median(present(complete.map(estimateErrorPercent))),
    thinkTagAnswers: complete.filter((result) => result.answerHasThinkTag).length,
  };
}

export function compare(before: Summary, after: Summary): Comparison {
  return {
    warmTtftPercent: percentChange(before.warmTtftMs, after.warmTtftMs),
    tokensPerSecondPercent: percentChange(before.tokensPerSecond, after.tokensPerSecond),
    loadedBytesPercent: percentChange(before.maxLoadedBytes, after.maxLoadedBytes),
  };
}

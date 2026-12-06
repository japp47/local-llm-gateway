// Parsing one line of Ollama's native /api/chat stream (NDJSON: one JSON object per line).
// The lines come from real Ollama 0.35.1 replies recorded by the native-chat-api spike.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parseChatLine } from '../src/providers/ollama.js';
import { ProviderError } from '../src/providers/types.js';

const FIXTURES = new URL('./fixtures/ollama-native/', import.meta.url);

function recordedLines(name: string): string[] {
  return readFileSync(new URL(name, FIXTURES), 'utf8').split('\n').filter(Boolean);
}

function parseError(line: string): ProviderError {
  try {
    parseChatLine(line);
  } catch (error) {
    if (error instanceof ProviderError) return error;
    throw error;
  }
  throw new Error(`Expected parseChatLine to throw for: ${line}`);
}

describe('parseChatLine', () => {
  const stream = recordedLines('chat-stream.ndjson');

  it('turns answer text into a delta', () => {
    expect(parseChatLine(stream[0]!)).toEqual([{ type: 'delta', text: 'Hello' }]);
  });

  it('turns the final line into the real token counts, then done', () => {
    expect(parseChatLine(stream.at(-1)!)).toEqual([
      { type: 'usage', promptTokens: 31, completionTokens: 7 },
      { type: 'done', finishReason: 'stop' },
    ]);
  });

  it("ignores a thinking model's reasoning, as the OpenAI path did", () => {
    const [thinkingLine] = recordedLines('chat-thinking.ndjson');

    expect(parseChatLine(thinkingLine!)).toEqual([]);
  });

  it('ignores blank lines', () => {
    expect(parseChatLine('')).toEqual([]);
    expect(parseChatLine('   ')).toEqual([]);
  });

  it('says the model stopped when Ollama sends an error line mid-answer', () => {
    const errorLine = recordedLines('chat-runner-killed.ndjson').at(-1)!;

    const error = parseError(errorLine);

    expect(error.code).toBe('model_stopped');
    expect(error.message).toBe('The model stopped unexpectedly.');
    expect(error.detail).toContain('unexpected EOF'); // for the log only
  });

  it('keeps answer text out of the logged detail of an unreadable line', () => {
    const wrongShape = '{"message":{"content":"my private answer"},"done":"yes"}';
    const notJson = '{"message":{"content":"my private answer"}';

    const shapeError = parseError(wrongShape);
    const jsonError = parseError(notJson);

    expect(shapeError.detail).not.toContain('private');
    expect(shapeError.detail).toContain('done'); // which field was wrong, for the log
    expect(jsonError.detail).not.toContain('private');
  });

  it("fails loudly on a line it can't read, instead of skipping it", () => {
    expect(parseError('{not json').code).toBe('provider_error');
    expect(parseError('{"message": 5}').code).toBe('provider_error');
    expect(parseError('{not json').message).toBe(
      "Ollama sent a reply the assistant couldn't read.",
    );
  });
});

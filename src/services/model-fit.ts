// After a model answers for the first time, ask Ollama how it was actually loaded
// (/api/ps) and warn about the two things that silently hurt: part of the model running on
// the CPU (roughly 10x slower answers), and a context size different from what the gateway
// plans for. Facts from Ollama, not guesses.
import type { LoadedModel } from '../providers/ollama-models.js';
import { normalizeName } from './model-picker.js';

export function fitWarnings(loaded: LoadedModel | undefined, expectedContext: number): string[] {
  if (!loaded) return [];
  const out: string[] = [];
  if (loaded.sizeBytes > 0 && loaded.vramBytes < loaded.sizeBytes) {
    const pct = Math.round((loaded.vramBytes / loaded.sizeBytes) * 100);
    out.push(
      `${loaded.name} doesn't fully fit in GPU memory (${pct}% on the GPU), so answers will be slow. A smaller model would be faster (see: llm models).`,
    );
  }
  if (loaded.contextLength && loaded.contextLength !== expectedContext) {
    // The gateway sends its size (num_ctx) with every answer, and Ollama 0.35 reports exactly
    // that number in /api/ps (spike S6), also with OLLAMA_NUM_PARALLEL=2 (per-slot size; the
    // memory doubles instead). A difference means another app loaded the model with its own
    // size since, or Ollama limited it.
    out.push(
      `${loaded.name} is loaded with room for ${loaded.contextLength} tokens of conversation, but the gateway asked for ${expectedContext} (MODEL_CONTEXT_TOKENS). Another app may have loaded it with a different size, or Ollama limited it.`,
    );
  }
  return out;
}

/** Returns a callback that checks each model once per process, in the background. */
export function makeFitChecker(
  source: { loaded(): Promise<LoadedModel[]> },
  expectedContext: number,
  warn: (msg: string) => void,
): (model: string) => void {
  const checked = new Set<string>();
  return (model) => {
    const key = normalizeName(model);
    if (checked.has(key)) return;
    checked.add(key);
    source
      .loaded()
      .then((all) => {
        for (const msg of fitWarnings(
          all.find((m) => normalizeName(m.name) === key),
          expectedContext,
        ))
          warn(msg);
      })
      .catch(() => checked.delete(key)); // try again next time
  };
}

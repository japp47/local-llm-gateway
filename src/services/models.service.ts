import { AppError } from '../lib/errors.js';
import { modelNotInstalled } from '../providers/ollama-errors.js';
import type { InstalledModel } from '../providers/ollama-models.js';
import { ProviderError } from '../providers/types.js';
import {
  canChat,
  contextThatFits,
  estimateNeedBytes,
  gb,
  memoryBudgetBytes,
  MIN_USEFUL_CONTEXT_TOKENS,
  normalizeName,
  pickModel,
  type PickResult,
} from './model-picker.js';
import { fromProviderError } from './provider-errors.js';
import { isCloudModel } from './receipt.js';

export interface ModelInfo {
  id: string;
  default: boolean;
}

export interface ModelSource {
  installed(): Promise<InstalledModel[]>;
}

/** How one model fits this computer's memory at the configured context size. */
export interface MemoryFit {
  needBytes: number;
  budgetBytes: number;
  /** The largest context size that fits the budget; 0 if none. */
  fitsTokens: number;
}

/** What to do when MODEL_CONTEXT_TOKENS is too big: a smaller size if a useful one fits, else a smaller model. */
export function contextSizeHint(fitsTokens: number): string {
  if (fitsTokens < MIN_USEFUL_CONTEXT_TOKENS) return 'Choose a smaller model (see: llm models).';
  return `Set MODEL_CONTEXT_TOKENS to ${fitsTokens} or less, or choose a smaller model (see: llm models).`;
}

/** True when a smaller MODEL_CONTEXT_TOKENS alone would make the model fit. */
export const sizeIsTheCause = (fit: MemoryFit | undefined): fit is MemoryFit =>
  fit !== undefined && fit.fitsTokens >= MIN_USEFUL_CONTEXT_TOKENS;

export interface ModelsOptions {
  /** ALLOWED_MODELS. Unset: whatever chat models Ollama has installed. */
  allowed?: string[];
  /** DEFAULT_MODEL. Unset: picked to fit this machine (model-picker.ts). */
  defaultModel?: string;
  /** CLOUD_MODELS=allow. Otherwise Ollama cloud models are hidden and refused. */
  allowCloud?: boolean;
  /** Needed when either setting is unset; also gives each model's digest for receipts. */
  source?: ModelSource;
  totalMemoryBytes: number;
  contextTokens: number;
  /** How long the installed list is reused. A miss always re-checks, so `ollama pull` works at once. */
  cacheMs?: number;
  now?: () => number;
}

/**
 * Which models may be used, and which one is the default.
 * - Both settings given (server mode, tests): a fixed list, exactly as configured.
 * - Otherwise (single-user mode): asks Ollama what is installed, and settings still win.
 */
export class ModelsService {
  private cache?: { at: number; models: Promise<InstalledModel[]> };

  constructor(private readonly o: ModelsOptions) {
    if (!this.fixed && !o.source)
      throw new Error('ModelsService: a model source is needed to discover models');
  }

  /** Nothing to discover: the configuration lists the models and names the default. */
  get fixed(): boolean {
    return this.o.allowed !== undefined && this.o.defaultModel !== undefined;
  }

  async list(): Promise<ModelInfo[]> {
    const ids = this.fixed
      ? this.o.allowed!.filter((id) => this.o.allowCloud || !isCloudModel(id))
      : (await this.usable()).map((m) => m.name);
    const def = await this.defaultId().catch(() => null);
    return ids.map((id) => ({ id, default: id === def }));
  }

  async getDefault(): Promise<ModelInfo> {
    return { id: await this.defaultId(), default: true };
  }

  /** Throws a plain-language AppError when `model` can't be used on this gateway. */
  async check(model: string): Promise<void> {
    if (!this.o.allowCloud && isCloudModel(model)) throw cloudBlocked(model); // even if ALLOWED_MODELS lists it
    if (this.o.allowed && !this.o.allowed.includes(model)) {
      throw new AppError(400, 'model_not_allowed', `model not allowed: ${model}`);
    }
    if (this.fixed) return; // the configured list is the contract; the provider reports the rest

    const found = (await this.find(model)) ?? (await this.find(model, true)); // just pulled? look again
    if (!found) throw fromProviderError(modelNotInstalled(model));
    if (!this.o.allowCloud && isCloudModel(found.name, found.remoteHost)) throw cloudBlocked(model);
    if (!canChat(found)) {
      throw new AppError(
        400,
        'model_cannot_chat',
        `The model ${model} can't chat (it only makes embeddings).`,
        {
          hint: 'Choose a chat model (see: llm models).',
        },
      );
    }
  }

  /**
   * What Ollama says about one model, for its privacy receipt: digest, and remote host for a
   * cloud model. Best effort: unknown when Ollama can't be asked (e.g. tests).
   */
  async describe(model: string): Promise<{ digest?: string; remoteHost?: string }> {
    if (!this.o.source) return {};
    try {
      const found = await this.find(model);
      return found ? { digest: found.digest, remoteHost: found.remoteHost } : {};
    } catch {
      return {};
    }
  }

  /** Cloud models Ollama has installed (for the doctor's privacy check). */
  async cloudModels(): Promise<string[]> {
    if (!this.o.source) return [];
    return (await this.installed())
      .filter((m) => isCloudModel(m.name, m.remoteHost))
      .map((m) => m.name);
  }

  get allowsCloud(): boolean {
    return this.o.allowCloud ?? false;
  }

  /**
   * Memory estimate for one installed model at MODEL_CONTEXT_TOKENS, for the doctor's
   * `context` check. Here because this service already knows the machine's memory and the size.
   */
  async memoryFit(model: string): Promise<MemoryFit | undefined> {
    if (!this.o.source) return undefined;
    const found = await this.find(model);
    if (!found) return undefined;
    const budgetBytes = memoryBudgetBytes(this.o.totalMemoryBytes);
    return {
      needBytes: estimateNeedBytes(found, this.o.contextTokens),
      budgetBytes,
      fitsTokens: contextThatFits(found, budgetBytes),
    };
  }

  /** How the default is chosen right now. For the startup log and diagnostics. */
  async describePick(): Promise<PickResult> {
    return pickModel({
      installed: await this.usable(),
      totalMemoryBytes: this.o.totalMemoryBytes,
      contextTokens: this.o.contextTokens,
    });
  }

  private async defaultId(): Promise<string> {
    if (this.o.defaultModel) return this.o.defaultModel;
    const pick = await this.describePick();
    if (pick.kind === 'picked') return pick.model;
    if (pick.kind === 'none_installed') {
      throw new AppError(503, 'no_model_installed', 'No chat model is downloaded yet.', {
        hint: `Run: ollama pull ${pick.suggestion}`,
      });
    }
    const fit = await this.memoryFit(pick.smallest.model);
    const need = `${pick.smallest.model} needs about ${gb(pick.smallest.needBytes)} GB; the limit is ${gb(pick.budgetBytes)} GB`;
    if (sizeIsTheCause(fit)) {
      throw new AppError(
        503,
        'no_model_fits',
        `With MODEL_CONTEXT_TOKENS=${this.o.contextTokens}, the downloaded models need more memory than this machine can spare (${need}).`,
        { hint: contextSizeHint(fit.fitsTokens) },
      );
    }
    throw new AppError(
      503,
      'no_model_fits',
      `The downloaded models need more memory than this machine can spare (${need}).`,
      { hint: `Download a smaller one: ollama pull ${pick.suggestion}` },
    );
  }

  /** Installed chat models, limited to ALLOWED_MODELS when that is set; no cloud models unless allowed. */
  private async usable(): Promise<InstalledModel[]> {
    const allowed = this.o.allowed && new Set(this.o.allowed.map(normalizeName));
    return (await this.installed()).filter(
      (m) =>
        canChat(m) &&
        (!allowed || allowed.has(normalizeName(m.name))) &&
        (this.o.allowCloud || !isCloudModel(m.name, m.remoteHost)),
    );
  }

  private async find(model: string, fresh = false): Promise<InstalledModel | undefined> {
    const want = normalizeName(model);
    return (await this.installed(fresh)).find((m) => normalizeName(m.name) === want);
  }

  private async installed(fresh = false): Promise<InstalledModel[]> {
    const now = this.o.now?.() ?? Date.now();
    if (fresh || !this.cache || now - this.cache.at > (this.o.cacheMs ?? 30_000)) {
      const models = this.o.source!.installed();
      this.cache = { at: now, models };
      models.catch(() => {
        if (this.cache?.models === models) this.cache = undefined; // never keep a failure
      });
    }
    try {
      return await this.cache.models;
    } catch (err) {
      throw err instanceof ProviderError ? fromProviderError(err) : err;
    }
  }
}

function cloudBlocked(model: string): AppError {
  return new AppError(
    403,
    'cloud_model_blocked',
    `The model ${model} runs on Ollama's servers (ollama.com), not on this computer.`,
    {
      hint: 'Pick a model on this computer (see: llm models). To use cloud models anyway, start the assistant with CLOUD_MODELS=allow.',
    },
  );
}

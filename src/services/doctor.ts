// Health checks shared by startup (logged) and `GET /v1/doctor` (shown by `llm doctor`).
// Each check says what is wrong in plain words and what to do. Nothing here throws:
// a failing dependency is a result, not an error.
import type { InstalledModel, LoadedModel } from '../providers/ollama-models.js';
import { ProviderError } from '../providers/types.js';
import { fitWarnings } from './model-fit.js';
import { gb, normalizeName, type PickResult } from './model-picker.js';
import { contextSizeHint, sizeIsTheCause, type ModelsService } from './models.service.js';
import { classifyHost } from './receipt.js';
import { readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

export type CheckStatus = 'ok' | 'warn' | 'fail';

export interface Check {
  id: string;
  status: CheckStatus;
  message: string;
  hint?: string;
}

export interface OllamaInfo {
  version(): Promise<string>;
  installed(): Promise<InstalledModel[]>;
  loaded(): Promise<LoadedModel[]>;
}

const fromError = (id: string, err: unknown): Check => {
  if (err instanceof ProviderError)
    return { id, status: 'fail', message: err.message, ...(err.hint ? { hint: err.hint } : {}) };
  return { id, status: 'fail', message: `Unexpected problem: ${(err as Error).message}` };
};

export async function ollamaCheck(ollama: OllamaInfo): Promise<Check> {
  try {
    return { id: 'ollama', status: 'ok', message: `Ollama ${await ollama.version()} is running.` };
  } catch (err) {
    return fromError('ollama', err);
  }
}

/** Is there a chat model to answer with, and does it fit? Assumes Ollama answered. */
export async function modelCheck(
  models: ModelsService,
  ollama: OllamaInfo,
  defaultModel: string | undefined,
  contextTokens: number,
): Promise<Check> {
  const id = 'model';
  try {
    if (defaultModel) {
      const installed = await ollama.installed();
      return installed.some((m) => normalizeName(m.name) === normalizeName(defaultModel))
        ? {
            id,
            status: 'ok',
            message: `Model ${defaultModel} is downloaded (set by DEFAULT_MODEL).`,
          }
        : {
            id,
            status: 'fail',
            message: `The default model ${defaultModel} isn't downloaded yet.`,
            hint: `Run: ollama pull ${defaultModel}`,
          };
    }
    const pick = await models.describePick();
    switch (pick.kind) {
      case 'picked':
        return {
          id,
          status: 'ok',
          message: `Model ${pick.model} is ready: needs about ${gb(pick.needBytes)} of ${gb(pick.budgetBytes)} GB${pick.why === 'largest_that_fits' ? ' (the largest that fits)' : ''}.`,
        };
      case 'none_installed':
        return {
          id,
          status: 'fail',
          message: 'No chat model is downloaded yet.',
          hint: `Run: ollama pull ${pick.suggestion}`,
        };
      case 'none_fit':
        return noModelFits(models, pick, contextTokens);
    }
  } catch (err) {
    return fromError(id, err);
  }
}

/**
 * No downloaded model fits. When the smallest one would fit with a smaller MODEL_CONTEXT_TOKENS,
 * the size is the cause: say so and name a size that fits, instead of suggesting a download.
 */
async function noModelFits(
  models: ModelsService,
  pick: Extract<PickResult, { kind: 'none_fit' }>,
  contextTokens: number,
): Promise<Check> {
  const need = `${pick.smallest.model} needs about ${gb(pick.smallest.needBytes)} of ${gb(pick.budgetBytes)} GB`;
  const fit = await models.memoryFit(pick.smallest.model);
  if (sizeIsTheCause(fit)) {
    return {
      id: 'model',
      status: 'fail',
      message: `With MODEL_CONTEXT_TOKENS=${contextTokens}, the downloaded models need more memory than this computer can spare (${need}).`,
      hint: contextSizeHint(fit.fitsTokens),
    };
  }
  return {
    id: 'model',
    status: 'fail',
    message: `The downloaded models need more memory than this computer can spare (${need}).`,
    hint: `Download a smaller one: ollama pull ${pick.suggestion}`,
  };
}

/** Claims the size only when Ollama reported it (older versions don't), since it was checked. */
function fitOkMessage(model: string, loadedContext: number | undefined): string {
  if (!loadedContext) return `${model} is loaded and fully on the GPU.`;
  return `${model} is loaded and fully on the GPU, with room for ${loadedContext} tokens of conversation, as the gateway asked.`;
}

/** Only says something once the model has been loaded (after a first answer). */
export async function fitCheck(
  ollama: OllamaInfo,
  model: string,
  expectedContext: number,
): Promise<Check | null> {
  try {
    const loaded = (await ollama.loaded()).find(
      (m) => normalizeName(m.name) === normalizeName(model),
    );
    const warnings = fitWarnings(loaded, expectedContext);
    if (!loaded) return null;
    if (warnings.length > 0) return { id: 'fit', status: 'warn', message: warnings.join(' ') };
    return { id: 'fit', status: 'ok', message: fitOkMessage(model, loaded.contextLength) };
  } catch {
    return null;
  }
}

/**
 * Warns when MODEL_CONTEXT_TOKENS makes the model need more memory than this computer can
 * spare. Never refuses and never shrinks the size (the owner's choice wins); says nothing when
 * it fits, so a healthy doctor output is unchanged. Skipped when Ollama runs on another
 * computer, because this one can't see that machine's memory.
 */
export async function contextCheck(
  models: ModelsService,
  model: string,
  contextTokens: number,
  ollamaUrl: string,
): Promise<Check | null> {
  if (classifyHost(new URL(ollamaUrl).hostname) !== 'this_computer') return null;
  try {
    const fit = await models.memoryFit(model);
    if (!fit || fit.needBytes <= fit.budgetBytes) return null;
    return {
      id: 'context',
      status: 'warn',
      message: `With MODEL_CONTEXT_TOKENS=${contextTokens}, ${model} needs about ${gb(fit.needBytes)} GB, more than the ${gb(fit.budgetBytes)} GB this computer can spare. Answers may be slow, or the model may not load.`,
      hint: contextSizeHint(fit.fitsTokens),
    };
  } catch {
    return null;
  }
}

/**
 * Ollama's own cloud switch (docs.ollama.com/faq): `"disable_ollama_cloud": true` in
 * ~/.ollama/server.json. Best effort: only meaningful when Ollama runs here as this user, and
 * OLLAMA_NO_CLOUD set on the Ollama process can't be seen from here.
 */
export function readOllamaCloudSwitch(
  path = join(homedir(), '.ollama', 'server.json'),
): boolean | undefined {
  try {
    const json = JSON.parse(readFileSync(path, 'utf8')) as { disable_ollama_cloud?: unknown };
    return json.disable_ollama_cloud === true ? true : undefined;
  } catch {
    return undefined;
  }
}

/** Where messages are answered, and whether anything could leave: the facts behind receipts. */
export async function privacyCheck(d: {
  models: ModelsService;
  ollamaUrl: string;
  cloudSwitchedOff?: () => boolean | undefined;
}): Promise<Check> {
  const id = 'privacy';
  const host = new URL(d.ollamaUrl).hostname.replace(/^\[|\]$/g, '');
  const where = classifyHost(host);
  if (where === 'internet') {
    return {
      id,
      status: 'warn',
      message: `Ollama is at ${host}, on the internet: messages leave this network.`,
      hint: 'Point OLLAMA_URL at Ollama on this computer or your own network.',
    };
  }
  if (d.models.allowsCloud) {
    return {
      id,
      status: 'warn',
      message:
        "Cloud models are allowed (CLOUD_MODELS=allow): answers from them are sent to Ollama's servers (ollama.com).",
      hint: 'To keep every message on your own computers, remove CLOUD_MODELS=allow and restart the assistant.',
    };
  }
  const parts = [
    where === 'this_computer'
      ? 'Messages are answered on this computer.'
      : `Messages are answered by Ollama on ${host}, a computer on your network.`,
  ];
  const cloud = await d.models.cloudModels().catch(() => []);
  if (cloud.length > 0)
    parts.push(
      `${cloud.length} cloud model${cloud.length > 1 ? 's' : ''} in Ollama (${cloud.join(', ')}) ${cloud.length > 1 ? 'are' : 'is'} blocked.`,
    );
  if (where === 'this_computer' && (d.cloudSwitchedOff ?? readOllamaCloudSwitch)())
    parts.push("Ollama's own cloud features are switched off too.");
  return { id, status: 'ok', message: parts.join(' ') };
}

export async function databaseCheck(
  storage: {
    ping(): Promise<boolean>;
    migrationStatus(): Promise<{ applied: number; available: number }>;
  },
  mode: 'single' | 'server',
): Promise<Check> {
  const id = 'database';
  const kind = mode === 'single' ? 'SQLite' : 'Postgres';
  if (!(await storage.ping())) {
    return {
      id,
      status: 'fail',
      message: `The database (${kind}) isn't answering.`,
      hint:
        mode === 'server'
          ? 'Check that Postgres is running: docker compose up -d postgres'
          : 'Restart the assistant.',
    };
  }
  try {
    const { applied, available } = await storage.migrationStatus();
    if (applied < available) {
      return {
        id,
        status: 'fail',
        message: `The database needs an update (${applied} of ${available} changes applied).`,
        hint:
          mode === 'server'
            ? 'Run: npm run db:migrate'
            : 'Restart the assistant; it updates the database when it starts.',
      };
    }
    if (applied > available) {
      return {
        id,
        status: 'warn',
        message: 'The database was updated by a newer version of the assistant.',
        hint: 'Update the assistant to the latest version.',
      };
    }
    return { id, status: 'ok', message: `The database (${kind}) is up to date.` };
  } catch (err) {
    return fromError(id, err);
  }
}

/** Everything the gateway can check about itself. */
export async function gatewayChecks(d: {
  mode: 'single' | 'server';
  models: ModelsService;
  ollama: OllamaInfo;
  defaultModel: string | undefined;
  contextTokens: number;
  storage: Parameters<typeof databaseCheck>[0];
  ollamaUrl: string;
  cloudSwitchedOff?: () => boolean | undefined;
}): Promise<Check[]> {
  const checks: Check[] = [await ollamaCheck(d.ollama)];
  if (checks[0]!.status === 'ok') {
    const model = await modelCheck(d.models, d.ollama, d.defaultModel, d.contextTokens);
    checks.push(model);
    const name =
      d.defaultModel ??
      (model.status === 'ok' ? (await d.models.getDefault().catch(() => null))?.id : undefined);
    const fit = name ? await fitCheck(d.ollama, name, d.contextTokens) : null;
    if (fit) checks.push(fit);
    const context = name ? await contextCheck(d.models, name, d.contextTokens, d.ollamaUrl) : null;
    if (context) checks.push(context);
    checks.push(await privacyCheck(d));
  }
  checks.push(await databaseCheck(d.storage, d.mode));
  return checks;
}

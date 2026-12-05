// Where the gateway lives relative to this CLI. In the repo and in the npm package the layout
// is the same: `cli/dist/` sits next to `dist/` (the built gateway), so one relative path
// works in both. A CLI copied somewhere on its own has no gateway next to it.
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { GATEWAY_PACKAGE_NAME, UNKNOWN_VERSION } from './utils/constants.js';

const fromRoot = (rel: string) => fileURLToPath(new URL(`../../${rel}`, import.meta.url)); // this file: cli/dist/gateway-files.js

export const gatewayEntry = () => {
  const p = fromRoot('dist/src/server.js');
  return existsSync(p) ? p : null;
};

export const restoreEntry = () => {
  const p = fromRoot('dist/scripts/restore.js');
  return existsSync(p) ? p : null;
};

/** The command that starts the assistant, for messages: `llm start` when it can. */
export const startHint = () => (gatewayEntry() ? 'llm start' : 'npm start (in the gateway folder)');

type GatewayPackageJson = { name: typeof GATEWAY_PACKAGE_NAME; version: string };

/** Parsed JSON, or undefined when the file is missing (a CLI copied on its own) or broken. */
function readJsonFile(path: string): unknown {
  try {
    return JSON.parse(readFileSync(path, 'utf8'));
  } catch {
    return undefined;
  }
}

function isGatewayPackageJson(value: unknown): value is GatewayPackageJson {
  if (typeof value !== 'object' || value === null) return false;
  const { name, version } = value as Record<string, unknown>;
  return name === GATEWAY_PACKAGE_NAME && typeof version === 'string';
}

/**
 * The version in a local-llm-gateway package.json, or 'unknown'. It runs on every `llm` start,
 * so a missing or broken file must never stop the CLI: `--version` just can't say.
 */
export function readPackageVersion(path: string): string {
  const pkg = readJsonFile(path);
  return isGatewayPackageJson(pkg) ? pkg.version : UNKNOWN_VERSION;
}

/** `llm --version`: the installed package's version, from the package.json at its root. */
export const packageVersion = (): string => readPackageVersion(fromRoot('package.json'));

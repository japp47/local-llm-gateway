import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, describe, expect, it } from 'vitest';
import { readPackageVersion } from '../src/gateway-files.js';

const CLI_DIR = fileURLToPath(new URL('..', import.meta.url));
const TSX = join(CLI_DIR, 'node_modules', '.bin', 'tsx');
const ROOT_PACKAGE_JSON = join(CLI_DIR, '..', 'package.json');

function rootPackageVersion(): string {
  const pkg = JSON.parse(readFileSync(ROOT_PACKAGE_JSON, 'utf8')) as { version: string };
  return pkg.version;
}

describe('llm --version', () => {
  it('prints the version of the installed local-llm-gateway package', () => {
    const output = execFileSync(TSX, ['src/index.ts', '--version'], {
      cwd: CLI_DIR,
      encoding: 'utf8',
    });

    expect(output.trim()).toBe(rootPackageVersion());
  });
});

describe('readPackageVersion', () => {
  const dir = mkdtempSync(join(tmpdir(), 'llm-version-'));
  afterAll(() => rmSync(dir, { recursive: true, force: true }));

  function writeFile(name: string, content: string): string {
    const path = join(dir, name);
    writeFileSync(path, content);
    return path;
  }
  const writeJson = (name: string, value: unknown) => writeFile(name, JSON.stringify(value));

  it('reads the version of the local-llm-gateway package', () => {
    const path = writeJson('ok.json', { name: 'local-llm-gateway', version: '9.8.7' });

    expect(readPackageVersion(path)).toBe('9.8.7');
  });

  it('says unknown for a CLI copied somewhere on its own (no package.json)', () => {
    const path = join(dir, 'missing.json');

    expect(readPackageVersion(path)).toBe('unknown');
  });

  it("says unknown for another package's file, never its version", () => {
    const path = writeJson('other.json', { name: 'something-else', version: '1.0.0' });

    expect(readPackageVersion(path)).toBe('unknown');
  });

  it('says unknown for a broken file', () => {
    const path = writeFile('broken.json', '{ not json');

    expect(readPackageVersion(path)).toBe('unknown');
  });

  it('says unknown when the version is not a string', () => {
    const path = writeJson('number.json', { name: 'local-llm-gateway', version: 4 });

    expect(readPackageVersion(path)).toBe('unknown');
  });
});

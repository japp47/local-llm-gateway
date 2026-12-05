// guard: ignore-file fixtures: this test writes the bad lines the diff guard must catch
// The diff guard (.claude/skills/backend-production/scripts/diff-guard.mjs) run against a
// throwaway git repository: every rule must fire on its bad line and stay quiet on the
// matching good line.
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

const GUARD = resolve('.claude/skills/backend-production/scripts/diff-guard.mjs');

interface Finding {
  severity: 'error' | 'warn';
  rule: string;
  path: string;
  line: number;
  snippet: string;
}

let repo: string;
let findings: Finding[];
let exitCode: number | null;

function write(files: Record<string, string>) {
  for (const [path, text] of Object.entries(files)) {
    mkdirSync(dirname(join(repo, path)), { recursive: true });
    writeFileSync(join(repo, path), text);
  }
}
const git = (...args: string[]) => execFileSync('git', args, { cwd: repo, stdio: 'pipe' });

/** Lines in `path` (1-based) where `rule` fired. */
const firedAt = (rule: string, path: string) =>
  findings.filter((f) => f.rule === rule && f.path === path).map((f) => f.line);
const fired = (rule: string, path?: string) =>
  findings.some((f) => f.rule === rule && (!path || f.path === path));

beforeAll(() => {
  repo = mkdtempSync(join(tmpdir(), 'diff-guard-'));
  git('init', '-q', '-b', 'main');
  git('config', 'user.email', 'test@example.com');
  git('config', 'user.name', 'test');
  // ---- the "before" state
  write({
    'src/storage/postgres/schema.ts': 'export const a = 1;\n',
    'src/storage/sqlite/schema.ts': 'export const a = 1;\n',
    'drizzle/0000_init.sql': 'CREATE TABLE "t" ("id" uuid PRIMARY KEY);\n',
    'drizzle/sqlite/0000_init.sql': 'CREATE TABLE `t` (`id` text PRIMARY KEY);\n',
    'drizzle/meta/_journal.json':
      '{\n  "entries": [\n    {\n      "idx": 0,\n      "tag": "0000_init"\n    }\n  ]\n}\n',
    'test/old.test.ts':
      "it('a', () => {\n  expect(1).toBe(1);\n  expect(2).toBe(2);\n});\nit('b', () => {});\n",
    'test/gone.test.ts': "it('c', () => {});\n",
    'src/api/schemas.ts': 'export const S = 1;\n',
  });
  git('add', '-A');
  git('commit', '-qm', 'base');

  // ---- the change
  write({
    'src/storage/postgres/schema.ts': 'export const a = 2;\n', // sqlite schema left alone
    'drizzle/0000_init.sql': 'CREATE TABLE "t" ("id" uuid PRIMARY KEY, "x" text);\n', // shipped migration edited
    'drizzle/0001_next.sql':
      [
        'ALTER TABLE "t" DROP COLUMN "old";',
        'ALTER TABLE "t" RENAME COLUMN "a" TO "b";',
        'ALTER TABLE "t" ADD COLUMN "n" text NOT NULL;',
        'ALTER TABLE "t" ADD COLUMN "ok" text DEFAULT \'x\' NOT NULL;',
        'ALTER TABLE "t" ALTER COLUMN "c" SET DATA TYPE bigint;',
        'CREATE INDEX "t_idx" ON "t" ("ok");',
        '-- DROP COLUMN in a comment is fine',
      ].join('\n') + '\n',
    'src/services/bad.ts':
      [
        /* 1 */ "import { thing } from './thing';",
        /* 2 */ "import { other } from './other.js';",
        /* 3 */ 'await db.execute(sql.raw(userInput));',
        /* 4 */ "await db.execute(sql.raw('now()'));",
        /* 5 */ 'await db.execute(`SELECT id FROM t WHERE id = ${id}`);',
        /* 6 */ 'await db.execute(sql`SELECT id FROM t WHERE id = ${id}`);',
        /* 7 */ 'await db.execute(sql`UPDATE t SET at = ${new Date()}`);',
        /* 8 */ 'await db.execute(sql`UPDATE t SET at = ${d.toISOString()}::timestamptz`);',
        /* 9 */ 'const r = await fetch(url, {',
        /* 10 */ "  method: 'POST',",
        /* 11 */ '});',
        /* 12 */ 'const s = await fetch(url, {',
        /* 13 */ '  signal: AbortSignal.timeout(2000),',
        /* 14 */ '});',
        /* 15 */ 'try { go(); } catch {}',
        /* 16 */ 'try { go(); } catch {',
        /* 17 */ '}',
        /* 18 */ 'try { go(); } catch {',
        /* 19 */ '  // nothing to clean up: the file may not exist yet',
        /* 20 */ '}',
        /* 21 */ '// @ts-ignore',
        /* 22 */ 'const v = x as any;',
        /* 23 */ "console.log('hi');",
        /* 24 */ "console.log('ready'); // guard: ignore[console-log] printed before the logger exists",
        /* 25 */ "console.log('nope'); // guard: ignore[console-log]",
        /* 26 */ 'const port = process.env.PORT;',
        /* 27 */ "const apiKey = 'sk_live_abcdefghijklmnop';",
        /* 28 */ 'eval(code);',
        /* 29 */ 'execSync(`rm -rf ${dir}`);',
        /* 30 */ "execFileSync('rm', ['-rf', dir]);",
        /* 31 */ "req.log.info({ content: message.content }, 'got message');",
        /* 32 */ 'try { go(); } catch { return []; }',
        /* 33 */ '// guard: ignore[eval] the code comes from this repo, never from a request',
        /* 34 */ 'eval(trusted);',
      ].join('\n') + '\n',
    'web/src/Bad.tsx':
      [
        /* 1 */ 'useEffect(() => el.scrollIntoView(), [x]);',
        /* 2 */ 'useEffect(() => {',
        /* 3 */ '  el.scrollIntoView();',
        /* 4 */ '}, [x]);',
        /* 5 */ '<div dangerouslySetInnerHTML={{ __html: html }} />',
        /* 6 */ "const r = await fetch('/v1/me');",
        /* 7 */ "import { tone } from './receipt';",
      ].join('\n') + '\n',
    'test/new.test.ts':
      [
        /* 1 */ "it.only('focused', () => {});",
        /* 2 */ "it.skip('skipped', () => {});",
        /* 3 */ "it.skipIf(!pgUp)('needs postgres', () => {});",
        /* 4 */ 'const r = await fetch(url);',
      ].join('\n') + '\n',
    'test/old.test.ts': "it('a', () => {\n  expect(1).toBe(1);\n});\n", // one test and one expect fewer
    'src/api/schemas.ts': 'export const S = 2;\n', // docs/openapi.json not regenerated
  });
  rmSync(join(repo, 'test/gone.test.ts'));

  const run = spawnSync(process.execPath, [GUARD, '--base', 'HEAD', '--json'], {
    cwd: repo,
    encoding: 'utf8',
  });
  exitCode = run.status;
  findings = JSON.parse(run.stdout).findings;
});

afterAll(() => rmSync(repo, { recursive: true, force: true }));

describe('diff-guard', () => {
  it('exits 1 when there are errors', () => {
    expect(exitCode).toBe(1);
  });

  it('SQL: raw input, string-built SQL and Dates in raw sql are caught; bound values are not', () => {
    expect(firedAt('sql-raw-input', 'src/services/bad.ts')).toEqual([3]);
    expect(firedAt('sql-string-built', 'src/services/bad.ts')).toEqual([5]);
    expect(firedAt('date-in-raw-sql', 'src/services/bad.ts')).toEqual([7]);
  });

  it('fetch without a signal is caught across lines; with one it is not; tests and the web page are exempt', () => {
    expect(firedAt('fetch-no-signal', 'src/services/bad.ts')).toEqual([9]);
    expect(fired('fetch-no-signal', 'web/src/Bad.tsx')).toBe(false);
    expect(fired('fetch-no-signal', 'test/new.test.ts')).toBe(false);
  });

  it('empty catches (one line and two lines) are errors; a catch with a reason inside is fine', () => {
    expect(firedAt('empty-catch', 'src/services/bad.ts')).toEqual([15, 16]);
    expect(firedAt('catch-returns-empty', 'src/services/bad.ts')).toEqual([32]);
  });

  it('types and imports: @ts-ignore, any, missing .js suffix (not in web code)', () => {
    expect(firedAt('ts-ignore', 'src/services/bad.ts')).toEqual([21]);
    expect(firedAt('any-type', 'src/services/bad.ts')).toEqual([22]);
    expect(firedAt('missing-js-suffix', 'src/services/bad.ts')).toEqual([1]);
    expect(fired('missing-js-suffix', 'web/src/Bad.tsx')).toBe(false);
  });

  it("suppression needs a reason; a comment line above counts, another line's trailing comment does not", () => {
    expect(firedAt('console-log', 'src/services/bad.ts')).toEqual([23, 25]);
    expect(firedAt('eval', 'src/services/bad.ts')).toEqual([28]); // 34 is suppressed by the comment on 33
  });

  it('config, secrets, logs and dangerous calls', () => {
    expect(firedAt('env-outside-config', 'src/services/bad.ts')).toEqual([26]);
    expect(firedAt('hardcoded-secret', 'src/services/bad.ts')).toEqual([27]);
    expect(firedAt('eval', 'src/services/bad.ts')).toEqual([28]);
    expect(firedAt('shell-interpolation', 'src/services/bad.ts')).toEqual([29]);
    expect(firedAt('secret-in-log', 'src/services/bad.ts')).toEqual([31]);
  });

  it('web page: implicit-return effects and HTML injection', () => {
    expect(firedAt('effect-implicit-return', 'web/src/Bad.tsx')).toEqual([1]);
    expect(firedAt('inner-html', 'web/src/Bad.tsx')).toEqual([5]);
  });

  it('tests: .only and .skip are errors, skipIf is fine; lost tests and assertions are warned', () => {
    expect(firedAt('test-only', 'test/new.test.ts')).toEqual([1]);
    expect(firedAt('test-skip-added', 'test/new.test.ts')).toEqual([2]);
    expect(fired('tests-removed', 'test/old.test.ts')).toBe(true);
    expect(fired('assertions-removed', 'test/old.test.ts')).toBe(true);
    expect(fired('test-file-deleted', 'test/gone.test.ts')).toBe(true);
  });

  it('migrations: edits to shipped ones, destructive statements, one dialect only', () => {
    expect(fired('migration-edited', 'drizzle/0000_init.sql')).toBe(true);
    expect(firedAt('migration-drop-column', 'drizzle/0001_next.sql')).toEqual([1]);
    expect(firedAt('migration-rename', 'drizzle/0001_next.sql')).toEqual([2]);
    expect(firedAt('migration-add-not-null-no-default', 'drizzle/0001_next.sql')).toEqual([3]);
    expect(firedAt('migration-alter-type', 'drizzle/0001_next.sql')).toEqual([5]);
    expect(firedAt('migration-index', 'drizzle/0001_next.sql')).toEqual([6]);
    expect(fired('migration-one-dialect')).toBe(true);
    expect(fired('schema-one-dialect', 'src/storage/postgres/schema.ts')).toBe(true);
  });

  it('API shapes changed without regenerating docs/openapi.json', () => {
    expect(fired('openapi-not-regenerated', 'src/api/schemas.ts')).toBe(true);
  });

  it('a clean change has no findings and exits 0', () => {
    const clean = mkdtempSync(join(tmpdir(), 'diff-guard-clean-'));
    try {
      const g = (...args: string[]) => execFileSync('git', args, { cwd: clean, stdio: 'pipe' });
      g('init', '-q', '-b', 'main');
      g('config', 'user.email', 'test@example.com');
      g('config', 'user.name', 'test');
      writeFileSync(join(clean, 'a.ts'), 'export const a = 1;\n');
      g('add', '-A');
      g('commit', '-qm', 'base');
      mkdirSync(join(clean, 'src'));
      writeFileSync(
        join(clean, 'src/b.ts'),
        "import { a } from '../a.js';\nexport const b = a + 1;\n",
      );
      const run = spawnSync(process.execPath, [GUARD, '--base', 'HEAD', '--json'], {
        cwd: clean,
        encoding: 'utf8',
      });
      expect(run.status).toBe(0);
      expect(JSON.parse(run.stdout).findings).toEqual([]);
    } finally {
      rmSync(clean, { recursive: true, force: true });
    }
  });
});

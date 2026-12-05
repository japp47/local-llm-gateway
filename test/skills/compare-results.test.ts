// compare-results (.claude/skills/backend-production/scripts/compare-results.mjs): the
// quality gates use it to tell new failures from failures that were already there.
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';

const SCRIPT = resolve('.claude/skills/backend-production/scripts/compare-results.mjs');
const dir = mkdtempSync(join(tmpdir(), 'compare-results-'));
afterAll(() => rmSync(dir, { recursive: true, force: true }));

type Status = 'passed' | 'failed' | 'skipped';
/** A vitest JSON report with one file and the given tests. */
function report(
  name: string,
  tests: Record<string, Status>,
  fileStatus: Status = 'passed',
): string {
  const path = join(dir, `${name}.json`);
  writeFileSync(
    path,
    JSON.stringify({
      testResults: [
        {
          name: resolve('test/x.test.ts'),
          status: fileStatus,
          assertionResults: Object.entries(tests).map(([fullName, status]) => ({
            fullName,
            status,
          })),
        },
      ],
    }),
  );
  return path;
}
const compare = (a: string, b: string) =>
  spawnSync(process.execPath, [SCRIPT, a, b, 'unit'], { encoding: 'utf8' });

describe('compare-results', () => {
  it('0 when nothing got worse, even with a failure that was already there', () => {
    const r = compare(
      report('a1', { one: 'passed', two: 'failed' }),
      report('b1', { one: 'passed', two: 'failed', three: 'passed' }),
    );
    expect(r.status).toBe(0);
    expect(r.stdout).toContain('still failing (pre-existing)');
  });

  it('1 on a new failure, and names it', () => {
    const r = compare(report('a2', { one: 'passed' }), report('b2', { one: 'failed' }));
    expect(r.status).toBe(1);
    expect(r.stdout).toMatch(/NEW FAILURES \(1\):\n\s+- test\/x\.test\.ts > one/);
  });

  it('3 when a test disappeared or became skipped', () => {
    expect(
      compare(report('a3', { one: 'passed', two: 'passed' }), report('b3', { one: 'passed' }))
        .status,
    ).toBe(3);
    expect(compare(report('a4', { one: 'passed' }), report('b4', { one: 'skipped' })).status).toBe(
      3,
    );
  });

  it('a file that fails to load counts as a new failure', () => {
    const r = compare(report('a5', { one: 'passed' }), report('b5', {}, 'failed'));
    expect(r.status).toBe(1);
    expect(r.stdout).toContain('(file failed to load)');
  });

  it('2 when a report cannot be read', () => {
    expect(compare(join(dir, 'missing.json'), join(dir, 'missing.json')).status).toBe(2);
  });
});

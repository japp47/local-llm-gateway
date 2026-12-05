#!/usr/bin/env node
/**
 * compare-results: compare two vitest JSON reports (`vitest run --reporter=json
 * --outputFile=x.json`) taken before and after a change.
 *
 * Usage: node compare-results.mjs <baseline.json> <after.json> [label]
 *
 * Reports tests that newly fail, tests that were fixed, tests that disappeared, and tests
 * that became skipped. Test identity = file path (relative to the repo) + full name.
 *
 * Exit codes: 0 no new failures, 1 new failures, 3 no new failures but tests disappeared or
 * became skipped (justify in the report), 2 could not read the reports.
 */
import { readFileSync } from 'node:fs';
import { relative } from 'node:path';

const PASSED = 'passed';
const FAILED = 'failed';

/** Map of "file > full name" -> status ('passed' | 'failed' | 'skipped' | 'pending' | 'todo'). */
export function loadResults(path) {
  const report = JSON.parse(readFileSync(path, 'utf8'));
  const out = new Map();
  for (const file of report.testResults ?? []) {
    const rel = relative(process.cwd(), file.name ?? '');
    const assertions = file.assertionResults ?? [];
    // A file that failed to load (syntax error, import error) has no assertions: count it as one failure.
    if (!assertions.length && file.status === FAILED)
      out.set(`${rel} > (file failed to load)`, FAILED);
    for (const a of assertions) out.set(`${rel} > ${a.fullName ?? a.title}`, a.status);
  }
  return out;
}

export function compare(before, after) {
  const newFailures = [];
  const fixed = [];
  const disappeared = [];
  const newlySkipped = [];
  for (const [id, status] of after) {
    const was = before.get(id);
    if (status === FAILED && was !== FAILED) newFailures.push(id);
    if (status === PASSED && was === FAILED) fixed.push(id);
    if (status !== PASSED && status !== FAILED && was === PASSED) newlySkipped.push(id);
  }
  for (const id of before.keys()) if (!after.has(id)) disappeared.push(id);
  const stillFailing = [...after]
    .filter(([id, s]) => s === FAILED && before.get(id) === FAILED)
    .map(([id]) => id);
  return { newFailures, fixed, disappeared, newlySkipped, stillFailing };
}

function main([basePath, afterPath, label = 'tests']) {
  if (!basePath || !afterPath) {
    console.error('usage: compare-results.mjs <baseline.json> <after.json> [label]');
    return 2;
  }
  let before;
  let after;
  try {
    before = loadResults(basePath);
    after = loadResults(afterPath);
  } catch (err) {
    console.error(`compare-results: could not read reports: ${err.message}`);
    return 2;
  }
  const r = compare(before, after);
  const count = (m, s) => [...m.values()].filter((v) => v === s).length;
  console.log(
    `   ${label}: before ${count(before, PASSED)} passed / ${count(before, FAILED)} failed; after ${count(after, PASSED)} passed / ${count(after, FAILED)} failed`,
  );
  const list = (title, ids) => {
    if (!ids.length) return;
    console.log(`   ${title} (${ids.length}):`);
    for (const id of ids.slice(0, 30)) console.log(`     - ${id}`);
    if (ids.length > 30) console.log(`     … ${ids.length - 30} more`);
  };
  list('NEW FAILURES', r.newFailures);
  list('disappeared (renamed or deleted?)', r.disappeared);
  list('newly skipped', r.newlySkipped);
  list('fixed', r.fixed);
  list('still failing (pre-existing)', r.stillFailing);
  if (r.newFailures.length) return 1;
  if (r.disappeared.length || r.newlySkipped.length) return 3;
  return 0;
}

if (import.meta.url === `file://${process.argv[1]}`) process.exitCode = main(process.argv.slice(2));

#!/usr/bin/env node
// guard: ignore-file this file holds the patterns it looks for
/**
 * diff-guard: scan ONLY the lines added by the current change for risky patterns in this
 * repo (TypeScript, Fastify, Drizzle on Postgres + SQLite, React web page, llm CLI).
 * Scanning the diff, not the whole repo, means every finding is about this change.
 * Node built-ins only; run from inside the repository.
 *
 * Usage:
 *   node diff-guard.mjs                      # vs the merge-base with the default branch,
 *                                            # including uncommitted and untracked files
 *   node diff-guard.mjs --base HEAD          # only uncommitted changes
 *   node diff-guard.mjs --json               # machine-readable
 *   node diff-guard.mjs --allow console-log  # skip a rule (repeatable)
 *
 * Suppress one finding with a reason, on the line itself or the line above:
 *   doThing(); // guard: ignore[rule-id] why this is safe
 * Skip a whole file (fixtures): `guard: ignore-file <reason>` in its first 5 lines.
 *
 * Exit codes: 0 no errors (warnings allowed), 1 at least one error, 2 could not run.
 */
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';

const ERROR = 'error';
const WARN = 'warn';

const CODE_RE = /\.(ts|tsx|mts|js|mjs|cjs|jsx)$/;
const TEST_RE = /(^|\/)(test|tests)\/|\.test\.(ts|tsx|mts|js|mjs)$|(^|\/)cli\/test\//;
const MIGRATION_SQL_RE = /^drizzle\/(sqlite\/)?\d{4}_[^/]+\.sql$/;
const MIGRATION_META_RE = /^drizzle\/(sqlite\/)?meta\/\d{4}_snapshot\.json$/;
const JOURNAL_RE = /^drizzle\/(sqlite\/)?meta\/_journal\.json$/;
const SUPPRESS_RE = /guard:\s*ignore\[([\w\-, ]+)\]\s*(\S.*)?$/;
const IGNORE_FILE_RE = /guard:\s*ignore-file\b/;
const SKIPPED_DIRS = [/^node_modules\//, /^dist\//, /(^|\/)dist\//, /^\.claude\//, /^spikes\//];

// ------------------------------------------------------------------------------------------
// git
// ------------------------------------------------------------------------------------------

function git(args, { check = true } = {}) {
  try {
    return execFileSync('git', args, {
      encoding: 'utf8',
      maxBuffer: 64 * 1024 * 1024,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
  } catch (err) {
    if (check)
      throw new Error(`git ${args.join(' ')} failed: ${String(err.stderr ?? err.message).trim()}`);
    return '';
  }
}

function resolveBase(explicit) {
  if (explicit) return explicit;
  const candidates = [];
  const originHead = git(['symbolic-ref', '--quiet', 'refs/remotes/origin/HEAD'], {
    check: false,
  }).trim();
  if (originHead) candidates.push(originHead);
  candidates.push('origin/main', 'origin/master', 'main', 'master');
  for (const ref of candidates) {
    const mb = git(['merge-base', 'HEAD', ref], { check: false }).trim();
    if (mb) return mb;
  }
  return 'HEAD';
}

/** path -> { path, status: A|M|D|R|U, added: [{n, text}], removed: [text] } */
function collectChanges(base) {
  const changes = new Map();
  for (const line of git(['diff', '--name-status', '--find-renames', base, '--']).split('\n')) {
    if (!line.trim()) continue;
    const parts = line.split('\t');
    const path = parts.at(-1);
    changes.set(path, { path, status: parts[0][0], added: [], removed: [] });
  }
  let current = null;
  let n = 0;
  for (const raw of git(['diff', '-U0', '--no-color', '--find-renames', base, '--']).split('\n')) {
    if (raw.startsWith('+++ ')) {
      const target = raw.slice(4);
      current = target === '/dev/null' ? null : (changes.get(target.replace(/^b\//, '')) ?? null);
      continue;
    }
    if (raw.startsWith('--- ')) {
      const source = raw.slice(4).replace(/^a\//, '');
      // A deleted file has no "+++" target; keep its removed lines for the test checks.
      current = changes.get(source)?.status === 'D' ? changes.get(source) : current;
      continue;
    }
    if (raw.startsWith('@@')) {
      const m = /@@ -\d+(?:,\d+)? \+(\d+)(?:,\d+)? @@/.exec(raw);
      n = m ? Number(m[1]) : 0;
      continue;
    }
    if (!current) continue;
    if (raw.startsWith('+')) current.added.push({ n: n++, text: raw.slice(1) });
    else if (raw.startsWith('-')) current.removed.push(raw.slice(1));
  }
  for (const path of git(['ls-files', '--others', '--exclude-standard']).split('\n')) {
    if (!path || !(CODE_RE.test(path) || path.endsWith('.sql') || path.endsWith('.json'))) continue;
    let lines;
    try {
      lines = readFileSync(path, 'utf8').split('\n');
    } catch {
      continue; // unreadable or a directory: nothing to scan
    }
    changes.set(path, {
      path,
      status: 'U',
      added: lines.map((text, i) => ({ n: i + 1, text })),
      removed: [],
    });
  }
  return changes;
}

// ------------------------------------------------------------------------------------------
// rules
// ------------------------------------------------------------------------------------------

const kinds = {
  code: (p) => CODE_RE.test(p),
  prodCode: (p) => CODE_RE.test(p) && !TEST_RE.test(p),
  gateway: (p) => /^src\//.test(p) && CODE_RE.test(p),
  nodeCode: (p) => /^(src|cli\/src|scripts|test|cli\/test)\//.test(p) && /\.(ts|mts)$/.test(p),
  web: (p) => /^web\//.test(p) && CODE_RE.test(p),
  test: (p) => TEST_RE.test(p) && CODE_RE.test(p),
  migrationSql: (p) => MIGRATION_SQL_RE.test(p),
  pgMigrationSql: (p) => MIGRATION_SQL_RE.test(p) && !p.startsWith('drizzle/sqlite/'),
};

/**
 * Line rules: { id, severity, re, msg, applies: kind, unlessInCall?: RegExp (checked in the
 * full call starting on that line, read from the working tree), exceptPath?: RegExp }
 */
const LINE_RULES = [
  // ---- SQL and data
  {
    id: 'sql-raw-input',
    severity: ERROR,
    applies: 'code',
    re: /\bsql\.raw\s*\(\s*(?!(['"])[^'"$]*\1\s*\))/,
    msg: 'sql.raw() with something other than a fixed string: SQL injection risk. Use sql`...${value}` (bound) or an allow-listed column object.',
  },
  {
    id: 'sql-string-built',
    severity: ERROR,
    applies: 'code',
    re: /(execute|exec|prepare|run|all)\s*\(\s*(`[^`]*\b(SELECT|INSERT|UPDATE|DELETE|WITH)\b[^`]*\$\{|['"][^'"]*\b(SELECT|INSERT|UPDATE|DELETE)\b[^'"]*['"]\s*\+)/i,
    msg: 'SQL built from a string: use Drizzle builders or the sql`` tag so values are bound.',
  },
  {
    id: 'date-in-raw-sql',
    severity: ERROR,
    applies: 'code',
    re: /sql`[^`]*\$\{\s*new Date\b/,
    msg: 'A JS Date inside raw sql``: pass date.toISOString() with ::timestamptz (CLAUDE.md).',
  },
  {
    id: 'maybe-date-in-raw-sql',
    severity: WARN,
    applies: 'code',
    re: /sql`[^`]*\$\{\s*[\w.]*(At|Date|date|Time|time|until|Until)\s*\}/,
    msg: 'Possible JS Date inside raw sql``: if it is a Date, pass toISOString() with ::timestamptz.',
  },
  {
    id: 'select-star',
    severity: WARN,
    applies: 'code',
    re: /['"`][^'"`]*\bSELECT\s+\*\s+FROM\b/i,
    msg: "SELECT * in code: select the columns you need (and adding a column won't change results).",
  },
  // ---- outbound calls
  {
    id: 'fetch-no-signal',
    severity: ERROR,
    applies: 'prodCode',
    re: /(^|[^\w.])fetch\s*\(/,
    unlessInCall: /\bsignal\b/,
    exceptPath: /^web\//, // the browser page cancels with the tab; its own AbortControllers are checked by hand
    msg: "fetch() without a timeout or AbortSignal: pass { signal: AbortSignal.timeout(ms) } or the request's signal.",
  },
  {
    id: 'tls-disabled',
    severity: ERROR,
    applies: 'code',
    re: /rejectUnauthorized\s*:\s*false|NODE_TLS_REJECT_UNAUTHORIZED/,
    msg: 'TLS verification turned off.',
  },
  // ---- errors
  {
    id: 'empty-catch',
    severity: ERROR,
    applies: 'prodCode',
    re: /catch\s*(\([^)]*\))?\s*\{\s*\}/,
    msg: 'Empty catch hides failures. Handle it, rethrow with context, or explain with a comment inside.',
  },
  {
    id: 'catch-returns-empty',
    severity: WARN,
    applies: 'prodCode',
    re: /catch\s*(\([^)]*\))?\s*\{\s*return\s*(\[\]|null|undefined|\{\s*\})\s*;?\s*\}/,
    msg: 'A catch that returns an empty result turns a failure into "nothing found". Is that really intended?',
  },
  // ---- types
  {
    id: 'ts-ignore',
    severity: ERROR,
    applies: 'code',
    re: /@ts-ignore|@ts-nocheck/,
    msg: '@ts-ignore/@ts-nocheck silences real errors. Fix the type, or @ts-expect-error with a reason in tests.',
  },
  {
    id: 'ts-expect-error-no-reason',
    severity: WARN,
    applies: 'code',
    re: /@ts-expect-error\s*$/,
    msg: '@ts-expect-error without a reason after it.',
  },
  {
    id: 'any-type',
    severity: WARN,
    applies: 'prodCode',
    re: /\bas any\b|:\s*any\b(?!\w)|<any>/,
    msg: '`any` turns off checking. Use `unknown` and narrow, or a precise type.',
  },
  {
    id: 'missing-js-suffix',
    severity: ERROR,
    applies: 'nodeCode',
    re: /(from\s+|import\s*\(\s*)['"](\.{1,2}\/[^'"]*?)(?<!\.js|\.json|\.mjs|\.cjs)['"]/,
    msg: 'Relative import without the .js suffix (ESM rule in CLAUDE.md).',
  },
  // ---- logging and config
  {
    id: 'console-log',
    severity: WARN,
    applies: 'gateway',
    re: /\bconsole\.(log|info|debug)\s*\(/,
    msg: 'console.log in the gateway: use req.log / app.log (structured, with the request id).',
  },
  {
    id: 'env-outside-config',
    severity: WARN,
    applies: 'gateway',
    re: /\bprocess\.env\b/,
    exceptPath: /^src\/config\.ts$/,
    msg: 'process.env read outside src/config.ts: add it to the zod config and pass the value in.',
  },
  {
    id: 'secret-in-log',
    severity: WARN,
    applies: 'prodCode',
    re: /\b(log|logger)\.(trace|debug|info|warn|error|fatal)\s*\(.*\b(apiKey|rawKey|password|secret|token|cookie|authorization|content|prompt)\b/i,
    msg: 'A log line that may contain a key, cookie or message content. Log ids, not content.',
  },
  // ---- secrets
  {
    id: 'hardcoded-secret',
    severity: ERROR,
    applies: 'prodCode',
    re: /\b(api[_-]?key|secret|password|passwd|token|private[_-]?key)\b\s*[:=]\s*['"`][^'"`\s]{12,}['"`]/i,
    msg: 'Looks like a hard-coded secret. Read it from config; never commit real keys.',
  },
  {
    id: 'dsn-with-password',
    severity: WARN,
    applies: 'prodCode',
    re: /(postgres(ql)?|redis|mysql):\/\/[^\s'"`:/]+:[^\s'"`@]+@/,
    msg: 'Connection string with a password in code. Fine for the local dev default; never for a real server.',
  },
  // ---- dangerous APIs
  {
    id: 'eval',
    severity: ERROR,
    applies: 'code',
    re: /(^|[^\w.])eval\s*\(|new Function\s*\(/,
    msg: 'eval / new Function runs arbitrary code.',
  },
  {
    id: 'shell-interpolation',
    severity: ERROR,
    applies: 'code',
    re: /\bshell\s*:\s*true\b|\bexec(Sync)?\s*\(\s*`[^`]*\$\{/,
    msg: 'A shell command built from values: use execFile/spawn with an argument array.',
  },
  // ---- web page
  {
    id: 'inner-html',
    severity: ERROR,
    applies: 'web',
    re: /dangerouslySetInnerHTML|\.innerHTML\s*=|\.outerHTML\s*=|insertAdjacentHTML/,
    msg: 'HTML injection on the page: render as React elements (web/src/markdown.tsx); the CSP forbids inline code.',
  },
  {
    id: 'effect-implicit-return',
    severity: ERROR,
    applies: 'web',
    re: /use(Layout)?Effect\s*\(\s*\(\s*\)\s*=>(?!\s*\{)/,
    msg: 'Effect with an expression body: its return value becomes the cleanup (a Promise crashed Chrome 158). Use a block body.',
  },
  // ---- tests
  {
    id: 'test-only',
    severity: ERROR,
    applies: 'test',
    re: /\b(it|test|describe)\.only\s*\(|\bf(it|describe)\s*\(/,
    msg: '.only left in a test: the rest of the suite would not run.',
  },
  {
    id: 'test-skip-added',
    severity: ERROR,
    applies: 'test',
    re: /\b(it|test|describe)\.(skip|todo)\s*\(|\bx(it|describe)\s*\(/,
    msg: 'A skipped test. Fix it, or use skipIf/runIf with the real condition and say why in the report.',
  },
  // ---- migrations (generated SQL)
  {
    id: 'migration-drop-column',
    severity: ERROR,
    applies: 'migrationSql',
    re: /DROP\s+COLUMN\b/i,
    msg: 'Dropping a column: older versions still read it, and the data is gone. Stop using it first, drop in a later release.',
  },
  {
    id: 'migration-rename',
    severity: ERROR,
    applies: 'migrationSql',
    re: /RENAME\s+COLUMN\b/i,
    msg: 'Renaming a column breaks the previous release instantly. Add new + copy + stop using old.',
  },
  {
    id: 'migration-rename-table',
    severity: WARN,
    applies: 'migrationSql',
    re: /ALTER\s+TABLE\s+\S+\s+RENAME\s+TO\b/i,
    msg: 'Table rename (SQLite rebuilds do this): confirm every column and row is copied and indexes recreated.',
  },
  {
    id: 'migration-drop-table',
    severity: WARN,
    applies: 'migrationSql',
    re: /DROP\s+TABLE\b/i,
    msg: 'DROP TABLE: a SQLite rebuild (check the INSERT … SELECT copies every column) or real data loss.',
  },
  {
    id: 'migration-alter-type',
    severity: ERROR,
    applies: 'pgMigrationSql',
    re: /ALTER\s+COLUMN\s+\S+\s+(SET\s+DATA\s+)?TYPE\b/i,
    msg: 'Changing a column type rewrites the table and breaks old code. New column + copy + switch.',
  },
  {
    id: 'migration-add-not-null-no-default',
    severity: ERROR,
    applies: 'migrationSql',
    re: /^(?![^;]*\bDEFAULT\b)[^;]*\bADD\s+(COLUMN\s+)?\S+\s+[^;]*\bNOT\s+NULL\b/i,
    msg: 'New NOT NULL column without a default fails on existing rows and breaks older inserts.',
  },
  {
    id: 'migration-set-not-null',
    severity: WARN,
    applies: 'pgMigrationSql',
    re: /SET\s+NOT\s+NULL\b/i,
    msg: 'SET NOT NULL scans the table under a lock and fails if old rows have nulls: backfill first.',
  },
  {
    id: 'migration-index',
    severity: WARN,
    applies: 'pgMigrationSql',
    re: /CREATE\s+(UNIQUE\s+)?INDEX\s+(?!CONCURRENTLY)/i,
    msg: 'CREATE INDEX blocks writes while it builds. Fine for small tables here; say the table size in the report.',
  },
  {
    id: 'migration-data-change',
    severity: WARN,
    applies: 'migrationSql',
    re: /^\s*(UPDATE\s+\S+\s+SET|DELETE\s+FROM)\b/i,
    msg: 'Data change inside a migration: bounded? safe to run on a big personal database?',
  },
];

function suppressed(rule, text, prevText) {
  // The line above counts only when it is a comment by itself, not another line's trailing comment.
  const above = prevText && /^\s*(\/\/|\/\*|\*|--|#)/.test(prevText) ? prevText : undefined;
  for (const t of [text, above]) {
    const m = t ? SUPPRESS_RE.exec(t) : null;
    if (
      m &&
      m[1]
        .split(',')
        .map((s) => s.trim())
        .includes(rule) &&
      m[2]?.trim()
    )
      return true;
  }
  return false;
}

/** The text of a call that starts on line `n` (1-based) of `lines`, up to its closing paren. */
function callSpan(lines, n, maxLines = 15) {
  let depth = 0;
  let seen = false;
  const out = [];
  for (let i = n - 1; i < Math.min(lines.length, n - 1 + maxLines); i++) {
    out.push(lines[i]);
    for (const ch of lines[i]) {
      if (ch === '(') {
        depth++;
        seen = true;
      } else if (ch === ')') depth--;
    }
    if (seen && depth <= 0) break;
  }
  return out.join('\n');
}

function scan(changes, allow) {
  const findings = [];
  const add = (severity, rule, path, line, message, snippet = '') => {
    if (!allow.has(rule))
      findings.push({ severity, rule, path, line, message, snippet: snippet.trim().slice(0, 160) });
  };

  for (const ch of changes.values()) {
    if (SKIPPED_DIRS.some((re) => re.test(ch.path))) continue;
    const onDisk =
      ch.status !== 'D' && existsSync(ch.path) ? readFileSync(ch.path, 'utf8').split('\n') : [];
    if (onDisk.slice(0, 5).some((l) => IGNORE_FILE_RE.test(l))) continue;

    // ---- line rules
    for (const rule of LINE_RULES) {
      if (!kinds[rule.applies](ch.path)) continue;
      if (rule.exceptPath?.test(ch.path)) continue;
      for (const { n, text } of ch.added) {
        if (
          /^\s*(\/\/|\*|\/\*)/.test(text) &&
          !/@ts-|guard:/.test(text) &&
          rule.applies !== 'migrationSql'
        )
          continue; // comments
        if (/^\s*--/.test(text) && rule.applies.includes('igration')) continue; // SQL comments
        if (!rule.re.test(text)) continue;
        if (rule.unlessInCall && rule.unlessInCall.test(onDisk.length ? callSpan(onDisk, n) : text))
          continue;
        if (suppressed(rule.id, text, onDisk[n - 2])) continue;
        add(rule.severity, rule.id, ch.path, n, rule.msg, text);
      }
    }

    // ---- multi-line empty catch: `catch (e) {` then `}` with nothing between
    if (kinds.prodCode(ch.path)) {
      for (let i = 0; i + 1 < ch.added.length; i++) {
        const a = ch.added[i];
        const b = ch.added[i + 1];
        if (
          b.n === a.n + 1 &&
          /catch\s*(\([^)]*\))?\s*\{\s*$/.test(a.text) &&
          /^\s*\}/.test(b.text) &&
          !suppressed('empty-catch', a.text, onDisk[a.n - 2])
        ) {
          add(
            ERROR,
            'empty-catch',
            ch.path,
            a.n,
            'Empty catch hides failures. Handle it, rethrow, or explain with a comment inside.',
            a.text,
          );
        }
      }
    }

    // ---- shipped migrations are immutable
    if (
      (MIGRATION_SQL_RE.test(ch.path) || MIGRATION_META_RE.test(ch.path)) &&
      ['M', 'D', 'R'].includes(ch.status)
    ) {
      add(
        ERROR,
        'migration-edited',
        ch.path,
        0,
        'An existing migration was changed, renamed or deleted. Users already applied it: write a new migration instead.',
      );
    }
    if (JOURNAL_RE.test(ch.path) && ch.removed.some((l) => /"(tag|idx|when)"/.test(l))) {
      add(
        ERROR,
        'migration-journal-rewritten',
        ch.path,
        0,
        'Existing journal entries changed. Only appending (npm run db:generate) is safe.',
      );
    }

    // ---- test integrity
    if (kinds.test(ch.path)) {
      const count = (lines, re) =>
        lines.filter((l) => re.test(typeof l === 'string' ? l : l.text)).length;
      const testRe = /\b(it|test)(\.\w+)?\s*\(\s*['"`]/;
      const expectRe = /\bexpect\s*\(/;
      if (ch.status === 'D')
        add(
          ERROR,
          'test-file-deleted',
          ch.path,
          0,
          'A test file was deleted. Say why in the report (moved? behaviour removed on purpose?).',
        );
      else {
        const lostTests = count(ch.removed, testRe) - count(ch.added, testRe);
        if (lostTests > 0)
          add(
            WARN,
            'tests-removed',
            ch.path,
            0,
            `${lostTests} test(s) fewer than before. Intended? Say so in the report.`,
          );
        const lostExpects = count(ch.removed, expectRe) - count(ch.added, expectRe);
        if (lostExpects > 0)
          add(
            WARN,
            'assertions-removed',
            ch.path,
            0,
            `${lostExpects} expect() fewer than before. Make sure no check was weakened.`,
          );
      }
    }
  }

  // ---- cross-file rules
  const changed = (p) => changes.has(p);
  const pgSchema = 'src/storage/postgres/schema.ts';
  const sqSchema = 'src/storage/sqlite/schema.ts';
  if (changed(pgSchema) !== changed(sqSchema)) {
    add(
      ERROR,
      'schema-one-dialect',
      changed(pgSchema) ? pgSchema : sqSchema,
      0,
      'Only one schema changed. Postgres and SQLite schemas change together (CLAUDE.md), then npm run db:generate.',
    );
  }
  const newSql = [...changes.values()].filter(
    (c) => MIGRATION_SQL_RE.test(c.path) && ['A', 'U'].includes(c.status),
  );
  const pgNew = newSql.some((c) => !c.path.startsWith('drizzle/sqlite/'));
  const sqNew = newSql.some((c) => c.path.startsWith('drizzle/sqlite/'));
  if (pgNew !== sqNew) {
    add(
      ERROR,
      'migration-one-dialect',
      (newSql[0] ?? { path: 'drizzle/' }).path,
      0,
      'A new migration for only one database. npm run db:generate writes both.',
    );
  }
  if ((changed(pgSchema) || changed(sqSchema)) && !pgNew && !sqNew) {
    add(
      WARN,
      'schema-without-migration',
      changed(pgSchema) ? pgSchema : sqSchema,
      0,
      'Schema changed but no new migration. Run npm run db:generate (unless the change has no SQL effect).',
    );
  }
  if (
    (changed('src/api/schemas.ts') || changed('src/api/endpoints.ts')) &&
    !changed('docs/openapi.json')
  ) {
    add(
      WARN,
      'openapi-not-regenerated',
      changed('src/api/schemas.ts') ? 'src/api/schemas.ts' : 'src/api/endpoints.ts',
      0,
      'API shapes changed but docs/openapi.json did not. Run npm run openapi (the contract test fails otherwise).',
    );
  }
  const cfg = changes.get('src/config.ts');
  if (
    cfg &&
    cfg.added.some((l) => /^\s+[A-Z][A-Z0-9_]+\s*:\s*z\./.test(l.text)) &&
    !changed('.env.example')
  ) {
    add(
      WARN,
      'env-not-documented',
      'src/config.ts',
      0,
      'A new env setting but .env.example did not change. Document it (and in README if users set it).',
    );
  }
  return findings;
}

// ------------------------------------------------------------------------------------------
// main
// ------------------------------------------------------------------------------------------

function main(argv) {
  const args = { base: undefined, json: false, allow: new Set() };
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--base') args.base = argv[++i];
    else if (argv[i] === '--json') args.json = true;
    else if (argv[i] === '--allow') args.allow.add(argv[++i]);
    else if (argv[i] === '-h' || argv[i] === '--help') {
      console.log(
        readFileSync(new URL(import.meta.url), 'utf8')
          .split('\n')
          .slice(2, 21)
          .join('\n'),
      );
      return 0;
    } else {
      console.error(`unknown argument: ${argv[i]}`);
      return 2;
    }
  }
  let findings;
  let base;
  try {
    git(['rev-parse', '--is-inside-work-tree']);
    base = resolveBase(args.base);
    findings = scan(collectChanges(base), args.allow);
  } catch (err) {
    console.error(`diff-guard could not run: ${err.message}`);
    return 2;
  }
  findings.sort((a, b) =>
    a.severity === b.severity
      ? a.path.localeCompare(b.path) || a.line - b.line
      : a.severity === ERROR
        ? -1
        : 1,
  );
  const errors = findings.filter((f) => f.severity === ERROR).length;
  const warnings = findings.length - errors;

  if (args.json) {
    console.log(JSON.stringify({ base, errors, warnings, findings }, null, 2));
  } else if (!findings.length) {
    console.log(`diff-guard: no findings in lines added since ${base.slice(0, 12)}.`);
  } else {
    for (const f of findings) {
      const where = f.line ? `${f.path}:${f.line}` : f.path;
      console.log(
        `${f.severity === ERROR ? 'ERROR' : 'warn '} [${f.rule}] ${where}\n      ${f.message}${f.snippet ? `\n      > ${f.snippet}` : ''}`,
      );
    }
    console.log(
      `\ndiff-guard: ${errors} error(s), ${warnings} warning(s). Fix, or justify on the line with // guard: ignore[rule] <reason>.`,
    );
  }
  return errors ? 1 : 0;
}

process.exitCode = main(process.argv.slice(2));

#!/usr/bin/env bash
# quality-gates.sh: regression baseline and verification gates for local-llm-gateway.
#
# Usage (from anywhere inside the repository):
#   quality-gates.sh baseline    # BEFORE editing: record typecheck errors and test results
#   quality-gates.sh verify      # AFTER editing: run every gate, compare with the baseline
#
# Gates: typecheck (root + cli), unit (root), cli (cli/ tests), int (Postgres), sqlite
# (the same suite on SQLite), openapi (docs/openapi.json up to date), drift (Drizzle schema
# vs migrations, both dialects), page (the built web page passes the frontend-production
# check-built-page), format (Prettier, whole repo), diffguard (risky added lines).
#
# Env:
#   QG_FAST=1                 only typecheck, unit, cli, format, diffguard (while iterating)
#   QG_SKIP="int,drift"       skip gates by name
#   QG_BASE=origin/main       base ref for the diff guard
#   TEST_DATABASE_URL         Postgres for the int gate (default postgres://llmgw:llmgw@127.0.0.1:5432/llmgw_test).
#                             The int suite EMPTIES its tables: never point it at real data.
#
# Only NEW failures fail verify; pre-existing ones are recorded in the baseline. A gate that
# cannot run is SKIPPED with the reason: report it as skipped, never as passed.
# Exit codes: 0 all gates pass or skip, 1 at least one gate failed, 2 usage error.

set -uo pipefail
export LC_ALL=C

MODE="${1:-}"
if [[ "$MODE" != "baseline" && "$MODE" != "verify" ]]; then
  sed -n '2,23p' "$0"
  exit 2
fi

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT="$(git rev-parse --show-toplevel 2>/dev/null)" || { echo "not inside a git repository"; exit 2; }
cd "$ROOT" || exit 2
STATE="$(git rev-parse --absolute-git-dir)/regression-baseline"   # inside .git: never committed
mkdir -p "$STATE"

FAST="${QG_FAST:-0}"
export TEST_DATABASE_URL="${TEST_DATABASE_URL:-postgres://llmgw:llmgw@127.0.0.1:5432/llmgw_test}"

declare -a SUMMARY=()
FAILED=0
record() { SUMMARY+=("$(printf '%-10s %-8s %s' "$1" "$2" "${3:-}")"); [[ "$2" == "FAIL" ]] && FAILED=1; return 0; }
skip() { [[ ",${QG_SKIP:-}," == *",$1,"* ]]; }
fast_only() { [[ "$FAST" == "1" ]]; }   # true when slow gates should be skipped

# ---- helpers ------------------------------------------------------------------------------

# Postgres reachable? (host and port from TEST_DATABASE_URL; 2 s timeout; no password printed)
pg_up() {
  node -e '
    const u = new URL(process.env.TEST_DATABASE_URL);
    const s = require("net").connect({ host: u.hostname, port: Number(u.port || 5432) });
    s.setTimeout(2000, () => process.exit(1));
    s.on("connect", () => process.exit(0)); s.on("error", () => process.exit(1));'
}
pg_target() { node -e 'const u = new URL(process.env.TEST_DATABASE_URL); console.log(`${u.hostname}:${u.port || 5432}${u.pathname}`)'; }

# typecheck errors, normalised so a moved line doesn't look like a new error
run_typecheck() {   # $1 = output file
  { npm run --silent typecheck 2>&1; npm --prefix cli run --silent typecheck 2>&1; } \
    | grep -E 'error TS[0-9]+' | sed -E 's/\(([0-9]+),([0-9]+)\)//; s/:[0-9]+:[0-9]+ - / - /' | sort -u >"$1"
}

# vitest with a JSON report; returns vitest's exit code. $1 = name, $2 = json path
run_suite() {
  local name="$1" out="$2"
  case "$name" in
    unit)   npx vitest run --exclude '**/*.int.test.ts' --reporter=json --outputFile="$out" >"$out.log" 2>&1 ;;
    cli)    (cd cli && npx vitest run --reporter=json --outputFile="$out") >"$out.log" 2>&1 ;;
    int)    npx vitest run -c vitest.config.int.ts --reporter=json --outputFile="$out" >"$out.log" 2>&1 ;;
    sqlite) TEST_BACKEND=sqlite npx vitest run -c vitest.config.int.ts --reporter=json --outputFile="$out" >"$out.log" 2>&1 ;;
  esac
}

suite_counts() {   # $1 = json path -> "N passed / M failed"
  node -e 'const j = JSON.parse(require("fs").readFileSync(process.argv[1], "utf8"));
    console.log(`${j.numPassedTests} passed / ${j.numFailedTests} failed / ${j.numPendingTests + (j.numTodoTests || 0)} skipped`)' "$1" 2>/dev/null || echo "no report"
}

suite_available() {   # $1 = name -> 0 if it can run; prints the reason otherwise
  case "$1" in
    cli) [[ -d cli/node_modules ]] || { echo "cli/node_modules missing (cd cli && npm ci)"; return 1; } ;;
    int) pg_up || { echo "Postgres not reachable at $(pg_target) (docker compose up -d postgres)"; return 1; } ;;
  esac
  return 0
}

SUITES=(unit cli int sqlite)
slow_suite() { [[ "$1" == "int" || "$1" == "sqlite" ]]; }

# =========================================================================================
if [[ "$MODE" == "baseline" ]]; then
  echo "== Recording baseline in $STATE"
  rm -f "$STATE"/*
  { git rev-parse HEAD; git status --porcelain; } >"$STATE/git_state.txt" 2>/dev/null
  [[ -n "$(git status --porcelain)" ]] && echo "   note: the working tree already has changes; the baseline includes them"
  [[ "$FAST" == "1" ]] && echo "$FAST" >"$STATE/fast"

  if skip typecheck; then record typecheck SKIPPED "QG_SKIP"
  else run_typecheck "$STATE/typecheck.txt"; record typecheck RECORDED "$(wc -l <"$STATE/typecheck.txt" | tr -d ' ') pre-existing error(s)"; fi

  for s in "${SUITES[@]}"; do
    if skip "$s"; then record "$s" SKIPPED "QG_SKIP"; continue; fi
    if fast_only && slow_suite "$s"; then record "$s" SKIPPED "QG_FAST"; continue; fi
    if ! why="$(suite_available "$s")"; then record "$s" SKIPPED "$why"; continue; fi
    [[ "$s" == "int" ]] && echo "   int suite on $(pg_target) (its tables are emptied)"
    run_suite "$s" "$STATE/$s.json"; rc=$?
    if [[ -f "$STATE/$s.json" ]]; then record "$s" RECORDED "$(suite_counts "$STATE/$s.json") (exit $rc)"
    else record "$s" SKIPPED "could not run (see $STATE/$s.json.log)"; fi
  done

  echo; echo "== Baseline summary"; printf '  %s\n' "${SUMMARY[@]}"
  exit 0
fi

# =========================================================================================
# verify
[[ -f "$STATE/git_state.txt" ]] || echo "!! No baseline found: results are absolute. Run 'quality-gates.sh baseline' before editing next time."

# 1. typecheck: no new errors
if skip typecheck; then record typecheck SKIPPED "QG_SKIP"
else
  run_typecheck "$STATE/typecheck_after.txt"
  [[ -f "$STATE/typecheck.txt" ]] || : >"$STATE/typecheck.txt"
  NEW="$(comm -13 "$STATE/typecheck.txt" "$STATE/typecheck_after.txt")"
  if [[ -n "$NEW" ]]; then record typecheck FAIL "$(grep -c . <<<"$NEW") new error(s)"; echo "== New type errors:"; echo "$NEW" | head -40
  else record typecheck PASS "no new errors ($(wc -l <"$STATE/typecheck_after.txt" | tr -d ' ') total)"; fi
fi

# 2. test suites, compared with the baseline
for s in "${SUITES[@]}"; do
  if skip "$s"; then record "$s" SKIPPED "QG_SKIP"; continue; fi
  if fast_only && slow_suite "$s"; then record "$s" SKIPPED "QG_FAST: run without it before calling the work done"; continue; fi
  if ! why="$(suite_available "$s")"; then record "$s" SKIPPED "$why"; continue; fi
  [[ "$s" == "int" ]] && echo "   int suite on $(pg_target) (its tables are emptied)"
  rm -f "$STATE/${s}_after.json"
  run_suite "$s" "$STATE/${s}_after.json"; rc=$?
  if [[ ! -f "$STATE/${s}_after.json" ]]; then record "$s" FAIL "could not run (exit $rc), see $STATE/${s}_after.json.log"; continue; fi
  if [[ -f "$STATE/$s.json" ]]; then
    echo "== $s vs baseline"
    node "$SCRIPT_DIR/compare-results.mjs" "$STATE/$s.json" "$STATE/${s}_after.json" "$s"; crc=$?
    case $crc in
      0) record "$s" PASS "$(suite_counts "$STATE/${s}_after.json"); no new failures" ;;
      1) record "$s" FAIL "new failures vs baseline" ;;
      3) record "$s" WARN "tests disappeared or became skipped: justify in the report" ;;
      *) record "$s" FAIL "could not compare (see above)" ;;
    esac
  elif [[ $rc -eq 0 ]]; then record "$s" PASS "$(suite_counts "$STATE/${s}_after.json") (no baseline)"
  else record "$s" FAIL "$(suite_counts "$STATE/${s}_after.json") (no baseline to compare)"; fi
done

# 3. OpenAPI document up to date
if skip openapi; then record openapi SKIPPED "QG_SKIP"
elif fast_only; then record openapi SKIPPED "QG_FAST"
else
  OUT="$(npx tsx --eval '
    Promise.all([import("node:fs"), import("./scripts/openapi.ts")]).then(([fs, { render }]) => {
      process.exit(fs.readFileSync("docs/openapi.json", "utf8") === render() ? 0 : 1);
    }).catch((e) => { console.error(e.message); process.exit(2); });' 2>&1)"; orc=$?
  case $orc in
    0) record openapi PASS "docs/openapi.json matches the schemas" ;;
    1) record openapi FAIL "docs/openapi.json is stale: run npm run openapi" ;;
    *) record openapi FAIL "could not build the document: $(tail -n 1 <<<"$OUT")" ;;
  esac
fi

# 4. Drizzle drift: would db:generate write a new migration? (runs on a temporary copy)
if skip drift; then record drift SKIPPED "QG_SKIP"
elif fast_only; then record drift SKIPPED "QG_FAST"
else
  TMP="$(mktemp -d "${TMPDIR:-/tmp}/qg-drift.XXXXXX")"
  REL="$(node -e 'console.log(require("path").relative(process.cwd(), process.argv[1]))' "$TMP")"  # drizzle-kit wants a relative out path
  cp -R drizzle "$TMP/pg"; rm -rf "$TMP/pg/sqlite"; cp -R drizzle/sqlite "$TMP/sq"
  printf "export default { schema: '%s', out: '%s', dialect: 'postgresql' };\n" "$ROOT/src/storage/postgres/schema.ts" "$REL/pg" >"$TMP/pg.config.mjs"
  printf "export default { schema: '%s', out: '%s', dialect: 'sqlite' };\n" "$ROOT/src/storage/sqlite/schema.ts" "$REL/sq" >"$TMP/sq.config.mjs"
  DRIFT=()
  for d in pg sq; do
    before=$(ls "$TMP/$d"/*.sql | wc -l)
    npx drizzle-kit generate --config "$TMP/$d.config.mjs" </dev/null >"$TMP/$d.log" 2>&1; drc=$?
    after=$(ls "$TMP/$d"/*.sql | wc -l)
    if grep -q "No schema changes" "$TMP/$d.log" && [[ $after -eq $before ]]; then :
    elif [[ $after -gt $before ]]; then DRIFT+=("$d: schema has changes with no migration")
    else DRIFT+=("$d: drizzle-kit needs an answer or failed (exit $drc): $(grep -v '^\s*$' "$TMP/$d.log" | tail -n 1)"); fi
  done
  rm -rf "$TMP"
  if (( ${#DRIFT[@]} )); then record drift FAIL "${DRIFT[*]}; run npm run db:generate"
  else record drift PASS "both schemas match their migrations"; fi
fi

# 4b. page: build the web page into a temporary folder and run the frontend-production check
# (nothing from another host, no inline code, theme boot script first, font budget, licences)
if skip page; then record page SKIPPED "QG_SKIP"
elif fast_only; then record page SKIPPED "QG_FAST"
else
  TMP="$(mktemp -d "${TMPDIR:-/tmp}/qg-page.XXXXXX")"
  if ! npx vite build --config web/vite.config.ts --outDir "$TMP/web" --emptyOutDir --logLevel error >"$TMP/build.log" 2>&1; then
    record page FAIL "vite build failed: $(grep -v '^\s*$' "$TMP/build.log" | tail -n 1)"
  else
    echo "== page"
    node .claude/skills/frontend-production/scripts/check-built-page.mjs "$TMP/web"; prc=$?
    case $prc in
      0) record page PASS "built page: nothing from another host, theme boot first, fonts in budget, licences" ;;
      1) record page FAIL "findings listed above" ;;
      *) record page FAIL "check-built-page could not run (exit $prc)" ;;
    esac
  fi
  rm -rf "$TMP"
fi

# 5. format: the repo follows .prettierrc.json; `npm run format` fixes what this finds
if skip format; then record format SKIPPED "QG_SKIP"
elif [[ ! -x node_modules/.bin/prettier ]]; then record format SKIPPED "prettier not installed (npm ci)"
else
  echo "== format"
  node_modules/.bin/prettier --check . --log-level warn; frc=$?
  case $frc in
    0) record format PASS "every file matches .prettierrc.json" ;;
    1) record format FAIL "unformatted files listed above: run npm run format" ;;
    *) record format SKIPPED "prettier could not run (exit $frc)" ;;
  esac
fi

# 6. diff guard
if skip diffguard; then record diffguard SKIPPED "QG_SKIP"
else
  echo "== diff-guard"
  node "$SCRIPT_DIR/diff-guard.mjs" ${QG_BASE:+--base "$QG_BASE"}; grc=$?
  case $grc in
    0) record diffguard PASS "no errors (read any warnings above)" ;;
    1) record diffguard FAIL "errors: fix, or justify on the line" ;;
    *) record diffguard SKIPPED "could not run" ;;
  esac
fi

echo; echo "== Quality gate summary"; printf '  %s\n' "${SUMMARY[@]}"
if [[ $FAILED -ne 0 ]]; then echo "RESULT: FAIL"; exit 1; fi
echo "RESULT: PASS (mention any WARN or SKIPPED lines in your report)"
exit 0

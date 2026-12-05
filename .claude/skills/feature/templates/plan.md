# Plan: <feature>

Spec: spec.md (approved <date>). Design: design.md. Research: research.md.

## Design
### Layers
<routes → services → storage ports → adapters; what changes in each; new files.>

### Data
<schema changes in BOTH dialects, migrations, upgrade test seed, indexes, rollback.>

### Contracts
<API shapes (schemas.ts, endpoints.ts, openapi), SSE fields, error codes, CLI output, package files.>

### Both run modes
<single-user (SQLite) and server (Postgres/Redis): what differs, what is tested where.>

### Failure modes
| What fails | What the person sees | How we test it |
| --- | --- | --- |

## Tasks (in order; each ends with green suites)
- T1 <task>: files <...>; tests <...>
- T2 ...

## Regression rows
<rows from .claude/skills/backend-production/references/regression-matrix.md that apply, e.g. R0 R1 R2 R16 R17.>

## Analyze (consistency check before building)
- Every user story has tasks and tests: <story -> tasks -> tests>
- Project rules respected: <CLAUDE.md rules touched and how>
- No new infrastructure / dependencies: <or the justification>
- Risks: ...
- Not covered on purpose: ...

## Done when
- <observable checks, both modes, e2e>

## How to test by hand
1. ...

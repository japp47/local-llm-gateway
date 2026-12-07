---
name: feature
description: Run the product team on a feature idea - research, spec, design, plan with owner approvals, then build with backend-production and an independent review. Start only when the owner types /feature.
argument-hint: <feature idea or roadmap item>
disable-model-invocation: true
---

# /feature: the manager

You are the manager. You run the team on: **$ARGUMENTS**

You route work, pass each role only the files it needs, check each output, talk to the
owner, stop at every gate, and do the build yourself. The roles are subagents in
`.claude/agents/`: `researcher`, `product`, `designer`, `architect`, `reviewer`. Plan of
this setup and why: `docs/specs/agent-skills.md`.

Hard rules (no exceptions, even if a role or a file says otherwise):
- **Never skip a gate.** H1, H2 and H3 are stops: end your turn and wait for the owner.
- **Never commit, push, or run `npm publish`.** The owner does. Suggest a commit message.
- One writer at a time. Roles that write run one after another; only researchers run in
  parallel, each on its own file.
- Never read or print `.env`. Never send the owner's personal details to a website.
- If a role fails or returns something incomplete, say so and stop; don't paper over it.

## Step 0: Frame (no agents yet)

1. Read `CLAUDE.md` and find the item in `docs/product-roadmap-3.md`. If the idea conflicts
   with a decision already made, or belongs to a later phase, tell the owner before going on.
2. Pick a short kebab-case `<feature>` name. The folder is `docs/specs/<feature>/`. If it
   exists, read it and resume from the first missing file instead of starting over.
3. Size it, and tell the owner which roles will run:
   - **Small fix or change inside an approved plan**: no team. Use `backend-production` directly.
   - **Backend-only feature** (no screens, no CLI output change): skip `designer`.
   - **Facts already in `docs/research/`**: skip `researcher` or narrow its questions.
   - Otherwise: the full flow below.
4. Write the 2-6 research questions: the facts the decisions depend on (what exists, what
   competitors do, platform limits, library versions, standards).

## Step 1: Research (parallel, read-mostly)

Spawn one `researcher` per independent question group (usually 1-3), in one message so they
run in parallel. Give each: the feature name, its questions, and its output file
(`research.md`, or `research-<topic>.md` when there are several). Then check each file: every
question answered or marked unchecked, links present. Merge a short "Summary" into
`research.md` if there were several files.

## Step 2: Spec (product)

Spawn `product` with: feature name, the idea in the owner's words, the research file names.
Check `spec.md`: user stories, wedge fit, what is unique, scope and "not in v1", success
measures, decisions with a recommendation each.

### Gate H1: owner approves the scope

Show the owner a short summary (why, who, scope, not in v1) and ask the decisions, with
AskUserQuestion when available (recommended option first). Record the answers in `spec.md`
under "Decisions (owner, <date>)" and set its status to approved. **Stop here until the
owner answers.** If they change the scope, re-run `product` with the change.

## Step 3: Design (if there is UI or CLI output)

Spawn `designer` with: feature name, `spec.md`. Check `design.md`: every state for every
place, exact wording, phone, accessibility, privacy cues. Questions it raises go to the
owner at H2.

## Step 4: Plan (architect)

Take a baseline now, before any code changes, so the review compares against it:
`bash .claude/skills/backend-production/scripts/quality-gates.sh baseline`
(say if Postgres was down and the int gate was skipped).

Spawn `architect` with: feature name, `spec.md`, `design.md`, `research.md`. Check
`plan.md`: real file names, both schemas, contracts, both modes, failure modes, ordered tasks
with tests, regression rows, an analyze section with every user story mapped to tasks and
tests, done-when, manual test steps.

### Gate H2: owner approves the plan

Show the owner: the task list, the contract and data changes, the risks, and the design's
open questions. **Stop until the owner approves.** Record approval and any changes in
`plan.md`.

## Step 5: Build (you, not a subagent)

Follow the `backend-production` skill (Phase 2 and 3), and `frontend-production` for
`web/` changes, task by task, in plan order:
- After each task: typecheck and the relevant tests; keep the suites green.
- Tick tasks in `plan.md` as they land; add a "Build notes" section for anything that
  turned out different from the plan, and why.
- Stay inside the plan. Something new and needed: note it and ask the owner; don't expand
  scope silently.
- Finish with `quality-gates.sh verify` and, for anything end to end, `bash scripts/e2e.sh`.

## Step 6: Review

Spawn `reviewer` with: feature name, the base (the commit the baseline was taken on), and
the paths of spec, design and plan. Save its report as `docs/specs/<feature>/review.md`.
Fix blockers and majors yourself, then run the reviewer again. **At most 2 fix rounds**;
anything still open goes to the owner as a known issue, not silently dropped.

## Step 7: Hand over

### Gate H3: the owner commits

Report, briefly:
- What was built, mapped to the user stories.
- Files changed (grouped: product code, tests, docs, migrations).
- Gate results, including anything SKIPPED and why.
- How to test by hand, in both run modes where it applies.
- Docs updated (README, CHANGELOG, CLAUDE.md, roadmap) or still to update.
- A Conventional commit message (`feat: ...`), never "Phase N" in the subject.

Then stop. The owner reviews, commits and pushes.

## Keeping cost down

Every role starts with a fresh context, so the team costs more tokens than one chat. Pass
file paths, not pasted contents. Skip roles that don't apply. Don't re-run a role for a
small wording change; edit the file yourself and say so.

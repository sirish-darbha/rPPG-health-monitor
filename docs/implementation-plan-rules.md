# Implementation Plan Generation Rules

## Before You Start

You need: (1) a clear goal, (2) project docs (PRD, architecture, design), (3) current codebase state.
If any are missing or ambiguous, ask — do not assume.

## Output: `implementation-plan.md`

### Header

```
# Implementation Plan: <concise title>

**Goal:** <what this achieves and why, 1-2 sentences>
**Scope:** <in scope / explicitly out of scope>
**Prerequisites:** <what must be true before work begins>
```

### Tasks

Numbered in dependency order. Each task:

```
## Task <N>: <imperative title, ≤72 chars>

**Context:** Why this task exists and how it fits the goal. Sufficient for
someone with zero prior context.

**Depends on:** Task <M> (or "None"). Note parallelizable tasks.

**Changes:**
- <file/component>: <what changes and how>

**Acceptance Criteria:**
- [ ] <Given/When/Then for behavior, or a concrete assertion for state>
- [ ] <One criterion = one testable, binary pass/fail condition>

**Complexity:** Trivial | Low | Medium | High (relative to this plan)
```

### Milestones

Group tasks into milestones. Each milestone is a demo-able checkpoint.

```
### Milestone <M>: <title>

**Completes:** <what capability is now working end-to-end>
**Tasks:** <N> through <N>

**Demo:** <exact steps to demonstrate the milestone — copy-pasteable>
**Caveats:** <known limitations, hardcoded values, or missing pieces at this point>

**Regression Tests:**
- [ ] <test that locks in this milestone's functionality going forward>
- [ ] <each test should survive all future milestones unchanged>
```

### Footer

```
## Verification
- [ ] <End-to-end check that the header goal is fully achieved>

## Open Questions
- <Unresolved ambiguities or deferred decisions>
```

## Task Decomposition Rules

1. **Single responsibility.** One function, one bug, one feature. If you need "and", split it.
2. **Independently testable.** Verifiable without completing later tasks.
3. **Small.** Reviewable in <5 min. Aim for ≤3 files, ≤100 changed lines.
4. **Non-breaking.** Each task leaves the project in a working state.
5. **Concrete.** Name specific files, functions, config keys. Never "update the relevant code."
6. **Risk-first.** Highest uncertainty and critical dependencies go earliest.
7. **No scope creep.** Only what the goal requires. Discovered out-of-scope work goes to Open Questions.

## Acceptance Criteria Rules

1. **Binary.** Every criterion passes or fails — no partial credit, no subjective judgment.
2. **Observable.** Verifiable by running the app, a test, or inspecting output.
3. **Atomic.** One criterion tests one thing.
4. **Include boundaries.** Cover edge cases and error conditions where relevant.

## Plan-Level Rules

1. Task numbers are monotonically increasing, never reused or skipped.
2. A task may depend only on lower-numbered tasks. No cycles.
3. All tasks executed in order must fully achieve the stated goal.
4. Every input requirement maps to at least one acceptance criterion. Deferred requirements are called out explicitly.

## Definition of Done (applies to every task)

- All acceptance criteria pass
- Existing tests still pass
- New/updated tests cover the acceptance criteria
- Self-review for correctness, style, and scope

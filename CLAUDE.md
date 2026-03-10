# CLAUDE.md

Agent guidance for Claude Code when working in this repository.

## Project

Browser-based rPPG heart rate monitor — detects BPM from webcam video of a user's face using green channel signal extraction and FFT. No backend, no install.

## Documentation

| File | Purpose |
|------|---------|
| [`docs/PRD.md`](docs/PRD.md) | Functional requirements, scope, success criteria |
| [`docs/architecture.md`](docs/architecture.md) | Data flow and component architecture |
| [`docs/design.md`](docs/design.md) | High-level design decisions and rationale |
| [`docs/ADR.md`](docs/ADR.md) | Architectural decision records |
| [`docs/implementation-plan-rules.md`](docs/implementation-plan-rules.md) | Rules and format for generating implementation plans |

## Rules

- Read the relevant docs before making changes.
- Record any major architectural or high-level design decisions in [`docs/ADR.md`](docs/ADR.md).
- This is a POC: choose simplicity and speed over complexity and scalability at every decision point and during implementation, build, test, and deployment.
- All tunable values (buffer size, update interval, variance thresholds, frequency band, etc.) must be declared in a single `const CONFIG = { ... }` object at the top of the `<script>` block. This is the single source of truth for all configuration.

## Workflow

### Planning (before any code)
- When creating an implementation plan, follow [`docs/implementation-plan-rules.md`](docs/implementation-plan-rules.md).
- Do NOT write code until a plan is agreed upon.
- Break every task into small, focused changes — one function, one bug, or one feature per step.
- Each step must be independently testable and small enough for human review.
- If a task is ambiguous, ask clarifying questions before proceeding.

### Coding
- Read all relevant existing code before modifying it. Never propose changes to code you haven't read.
- Search the codebase for existing solutions before writing new code.
- Make the minimal change needed. Do not refactor, add features, or "improve" code beyond what was requested.
- Do not add files, abstractions, utilities, or error handling unless explicitly required.
- Do not add comments, docstrings, or type annotations to code you didn't change.

### Self-review loop
- After writing code, review your own changes for correctness, style, and completeness.
- Run any available linters, tests, or validation and fix issues before presenting the result.
- Repeat write → review → fix until the change is correct and complete.

### Testing
- Reproduce bugs with a failing test before fixing them.
- Write or update tests for every functional change.
- Run tests after every change. Do not consider a task done until tests pass.

### Git
- Do NOT commit or push unless explicitly asked.
- Each commit must be a single logical change with a clear message.
- Never use destructive git operations (force push, reset --hard, branch -D) without explicit approval.
- Commit messages must follow this format:
  ```
  <imperative subject: what this commit achieves, ≤72 chars, no period>

  What: <what changed, one sentence per logical change>
  Why: <why it was changed, concisely>

  Tests: <one line per test added or updated, describing what it verifies>
  ```
  Example:
  ```
  Add green channel averaging to reduce noise

  What: Replace per-pixel sampling with a spatial average across the face ROI.
  Why: Per-pixel values were too noisy, causing FFT spikes outside the HR band.

  Tests: green_avg returns a scalar; signal stays within [0, 255] under synthetic input.
  ```

## Boundaries

### Always do
- Read docs and relevant code before changes.
- Ask before proceeding when requirements are unclear.
- Preserve existing code style and conventions.

### Ask first
- Creating new files.
- Deleting or renaming existing files.
- Changing project structure or dependencies.
- Any action visible to others (push, PR, deploy).

### Never do
- Do not make changes outside the scope of the current task.
- Do not delete or overwrite code without understanding what it does.
- Do not introduce new libraries or dependencies without approval.
- Do not guess at requirements — ask.

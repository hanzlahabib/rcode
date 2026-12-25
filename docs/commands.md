# Full Command Reference

All 96 orva commands, grouped by purpose. Each entry includes syntax, examples, and related commands.

---

## Router + Lifecycle (8 commands)

### `/orva-init`
**Purpose:** Initialize orva in a new or existing project.

Initialize orva and set project baseline.

```
/orva-init
```

Detects project state (new / existing / returning), asks for:
- Communication language (English, Urdu, Arabic)
- Model profile (quality, balanced, budget)
- Branching strategy preference

Creates `.orva/config.yaml` and `.orva/JOURNEY.md` (project journey baseline).

**Related:** `/orva-settings`, `/orva-status`

---

### `/orva-do`
**Purpose:** Interactive router — guided discovery of next action.

```
/orva-do
```

Routes you based on current project state:
- Fresh project → suggest new-project or research
- Have a decision to make → suggest council debate
- Have a plan → suggest execute
- Mid-execution → suggest continue, pause, or review

**Related:** `/orva-council`, `/orva-chain`, `/orva-plan`, `/orva-execute`

---

### `/orva-help`
**Purpose:** List all available commands.

```
/orva-help
/orva-help council
```

Shows available commands by category. Optionally filter by keyword.

**Related:** `/orva-do`

---

### `/orva-status`
**Purpose:** View project state formatted (phases, decisions, sessions, blockers).

```
/orva-status
/orva-status --json
```

Displays:
- Current phase and plan
- All completed phases
- Recent council sessions and chains
- Active blockers and decisions
- Workstream status

Add `--json` for machine-readable output.

**Related:** `/orva-stats`, `/orva-health`

---

### `/orva-stats`
**Purpose:** Project statistics (commands run, artifacts created, tokens used).

```
/orva-stats
```

Shows:
- Total commands run
- Council sessions completed
- Plans written
- Phases completed
- Total tokens consumed (by model)

**Related:** `/orva-status`, `/orva-health`

---

### `/orva-health`
**Purpose:** Diagnostic check — detect broken state, orphaned files, stale locks.

```
/orva-health
/orva-health --fix
```

Checks:
- state.json validity
- Orphaned lock files
- Missing referenced artifacts
- Configuration validity

Add `--fix` to auto-correct safe issues.

**Related:** `/orva-status`, `/orva-forensics`

---

### `/orva-forensics`
**Purpose:** Post-mortem investigation for failed commands.

```
/orva-forensics --last
/orva-forensics 2026-04-12
```

Analyzes:
- Last failed command and error
- Logs from a specific date
- State corruption or conflicts
- Orphaned artifacts

**Related:** `/orva-health`, `/orva-correct-course`

---

### `/orva-update`
**Purpose:** Update orva to latest version.

```
/orva-update
/orva-update --dry-run
```

Downloads latest from v2-prototype branch. Add `--dry-run` to preview changes.

**Related:** `/orva-install`

---

## Discovery + Research (7 commands)

### `/orva-new-project`
**Purpose:** Deep discovery for greenfield projects.

```
/orva-new-project build a saas rental platform
```

Spawns a parallel chain:
1. Mariam: Market research + GTM fit
2. Waleed: Technical feasibility + stack
3. Hussain-PM: Scope + feature prioritization

Outputs: MARKET.md, FEASIBILITY.md, SCOPE.md (in `.planning/chains/`).

**Related:** `/orva-chain`, `/orva-plan`

---

### `/orva-map-codebase`
**Purpose:** Analyze and map project structure, dependencies, modules.

```
/orva-map-codebase
/orva-map-codebase --depth 2
```

Outputs codebase topology:
- Module/service structure
- Key files and entry points
- Dependency graph
- Technology stack detected

**Related:** `/orva-scan`, `/orva-explore`, `/orva-document-project`

---

### `/orva-scan`
**Purpose:** Lightweight codebase assessment (faster than map-codebase).

```
/orva-scan
/orva-scan --focus=src/auth
```

Quick snapshot of:
- Top-level structure
- File count and size
- Languages and frameworks
- Obvious gaps or red flags

**Related:** `/orva-map-codebase`, `/orva-explore`

---

### `/orva-explore`
**Purpose:** Guided codebase exploration by topic.

```
/orva-explore authentication
/orva-explore how is state managed?
```

Searches codebase for a topic and produces:
- Relevant file excerpts
- Architecture summary for that area
- Implementation patterns found

**Related:** `/orva-map-codebase`, `/orva-scan`

---

### `/orva-document-project`
**Purpose:** Auto-generate project documentation.

```
/orva-document-project
/orva-document-project --sections=arch,api,install
```

Creates or updates:
- Architecture overview
- API documentation
- Installation guide
- Contributing guide

Outputs to `docs/` or specified directory.

**Related:** `/orva-docs-update`, `/orva-map-codebase`

---

### `/orva-analyze-dependencies`
**Purpose:** Audit and suggest dependency updates.

```
/orva-analyze-dependencies
/orva-analyze-dependencies --security
```

Analyzes:
- Outdated packages
- Security vulnerabilities
- Unused dependencies
- Major version upgrades available

Add `--security` for security-only scan.

**Related:** `/orva-map-codebase`, `/orva-scan`

---

## Planning (7 commands)

### `/orva-plan`
**Purpose:** Write a detailed SPRINT.md with verification.

```
/orva-plan build user authentication module
/orva-plan 02 implement payments
```

Flow:
1. `orva-planner` writes SPRINT.md (tasks, subtasks, success criteria)
2. `orva-sprint-checker` validates plan quality before execution
3. On failure, loops back to the planner with feedback — capped at 1 iteration in yolo/autonomous mode, 3 in guided mode

Outputs: `.planning/phases/{phase-slug}/{phase}-{plan}-SPRINT.md`.

**Related:** `/orva-chain`, `/orva-execute`

---

### `/orva-chain`
**Purpose:** Sequential pipeline — each agent reads previous output.

```
/orva-chain research-plan build rental app in dubai
/orva-chain feasibility migrate to serverless
/orva-chain custom researcher,architect,planner "your topic"
```

Presets:
- `research-plan` — Mariam → Hussain-PM → Planner
- `feasibility` — Waleed → Architect → Plan-Checker
- `gtm-to-build` — Mariam → Waleed → Hussain-PM → Planner
- `full-discovery` — Researcher → Architect → PM → Planner

Or custom: comma-separated agent names + topic.

Outputs: typed artifacts per stage (RESEARCH.md, SCOPE.md, PLAN.md) in `.planning/chains/`.

**Related:** `/orva-council`, `/orva-plan`, `/orva-discuss`

---

### `/orva-create-epics-and-stories`
**Purpose:** Break a phase into epics and user stories.

```
/orva-create-epics-and-stories 02
/orva-create-epics-and-stories "build payment processing"
```

Outputs: structured epics with acceptance criteria and story points.

**Related:** `/orva-create-story`, `/orva-dev-story`, `/orva-sprint-planning`

---

### `/orva-create-story`
**Purpose:** Write a single user story.

```
/orva-create-story .planning/epics/EPIC-01.md [--story <id>]
```

Requires an `<EPIC-file.md>` path argument — errors with "File not found" if the file doesn't exist. If `--story` is omitted, lists the epic's stories and asks which one to extract.

Outputs:
- User story format
- Acceptance criteria
- Definition of done checklist
- Related tasks

**Related:** `/orva-create-epics-and-stories`, `/orva-dev-story`

---

### `/orva-dev-story`
**Purpose:** Convert a user story into a dev task.

```
/orva-dev-story "As a user, I want to reset my password"
```

Outputs:
- Technical breakdown
- Implementation steps
- File/function/method names needed
- Test cases

**Related:** `/orva-create-story`, `/orva-plan`

---

### `/orva-sprint-planning`
**Purpose:** Plan a sprint from a backlog.

```
/orva-sprint-planning [--phase <NN>] [--velocity <points>] [--goal "Sprint goal"]
```

Produces:
- Sprint goals
- Story selection with points
- Capacity check
- Risk assessment

**Related:** `/orva-plan`, `/orva-create-epics-and-stories`

---

### `/orva-brainstorm`
**Purpose:** Open-ended idea generation with the council.

```
/orva-brainstorm features for a social commerce platform
```

All 5 council agents contribute ideas. Outputs: session artifact with ideas grouped by theme.

**Related:** `/orva-council`, `/orva-discuss`

---

## Execution (6 commands)

### `/orva-execute`
**Purpose:** Execute a plan with atomic commits + post-gates.

```
/orva-execute .planning/phases/01/PLAN.md
/orva-execute 02
```

Flow:
1. Load plan tasks
2. Create feature branch (if configured)
3. For each task: spawn executor, commit atomically
4. Run post-execute gates:
   - integration-checker (cross-phase E2E)
   - nyquist-auditor (test coverage)
5. Output: SUMMARY.md + commits

**Related:** `/orva-quick`, `/orva-autonomous`, `/orva-undo`

---

### `/orva-quick`
**Purpose:** Execute a trivial task inline (no ceremony).

```
/orva-quick fix the typo in README
/orva-quick add eslint rule for no-console
```

Shortcut for small changes that don't need a full plan. Single commit, no gates.

**Related:** `/orva-execute`, `/orva-autonomous`

---

### `/orva-autonomous`
**Purpose:** Execute all remaining phases without human input.

```
/orva-autonomous --until=phase-5
/orva-autonomous --token-budget=1M
```

Runs all phases sequentially. Options:
- `--until=NAME` — stop at a phase
- `--token-budget=N` — stop if over N tokens
- `--dry-run` — preview without committing

Requires explicit approval.

**Related:** `/orva-execute`, `/orva-audit-fix`

---

### `/orva-audit-fix`
**Purpose:** Autonomous audit-to-fix pipeline.

```
/orva-audit-fix --focus=src/auth
/orva-audit-fix --issue-type=security
```

Flow:
1. Code-reviewer audits codebase
2. Edge-case-hunter finds gaps
3. Fixer commits fixes with explanations

**Related:** `/orva-execute`, `/orva-review-fix`

---

### `/orva-undo`
**Purpose:** Safely revert last completed phase.

```
/orva-undo
/orva-undo --keep-artifacts
```

Reverts commits from the phase and marks phase incomplete. Keeps artifacts by default; add `--keep-artifacts` to preserve.

**Related:** `/orva-correct-course`, `/orva-pause-work`

---

## Observability + Review (11 commands)

### `/orva-review`
**Purpose:** Review recent code changes.

```
/orva-review HEAD~3..HEAD
/orva-review --branch=feature/auth
```

Produces:
- Code quality assessment
- Risk analysis
- Suggestions for improvement
- Compliance check

**Related:** `/orva-review-fix`, `/orva-review --karpathy`

---

### `/orva-review-fix`
**Purpose:** Auto-fix issues found by code-review.

```
/orva-review-fix HEAD~3..HEAD
```

Runs `/orva-review`, then automatically fixes all flagged issues.

**Related:** `/orva-review`, `/orva-audit-fix`

---

### `/orva-review --attack`
**Purpose:** Stress-test a design or implementation. Folded into `/orva-review` as a flag.

```
/orva-review .planning/phases/01/PLAN.md --attack
/orva-review "our payment flow" --attack
```

Fatima (QA) and Waleed (CTO) pick apart the design, find worst-case scenarios.

**Related:** `/orva-review`, `/orva-review --edge-cases`

---

### `/orva-review --edge-cases`
**Purpose:** Find edge cases and error paths.

```
/orva-review --edge-cases src/payment/process.js
```

Audits code for:
- Uncaught exceptions
- Boundary conditions
- Race conditions
- Input validation gaps

**Related:** `/orva-review`, `/orva-review --attack`

---

### `/orva-review --karpathy`
**Purpose:** Audit code vs Karpathy's 4 coding principles. Folded into `/orva-review` as a flag.

```
/orva-review HEAD~5..HEAD --karpathy
/orva-review 03 --files=src/auth/ --karpathy
```

Checks:
1. Think before coding (clear assumptions stated)
2. Simplicity first (no over-engineering)
3. Surgical changes (minimal, focused edits)
4. Goal-driven execution (verifiable success criteria)

**Related:** `/orva-review`, `/orva-execute`

---

### `/orva-secure-phase`
**Purpose:** Security-focused verification of a phase.

```
/orva-secure-phase 02
/orva-secure-phase .planning/phases/02/PLAN.md
```

Audits:
- Input validation
- Authentication/authorization checks
- Data sensitivity handling
- Third-party integrations

**Related:** `/orva-review`, `/orva-review --attack`

---

### `/orva-show`
**Purpose:** Display artifact by ID (phase, plan, task, session).

```
/orva-show M1
/orva-show 02.01
/orva-show council-2026-04-12-auth
```

Outputs full content of:
- Milestone
- Phase
- Plan
- Task
- Council session
- Chain output

**Related:** `/orva-why`, `/orva-status`

---

### `/orva-why`
**Purpose:** Explain why a specific agent was chosen.

```
/orva-why 02
/orva-why council-2026-04-12
```

Shows:
- Reasoning for agent selection
- Panel scoring breakdown
- Classifier decision (if multilingual)
- Keyword matches

**Related:** `/orva-show`, `/orva-council --explain`

---

### `/orva-rerun`
**Purpose:** Re-execute a previous command/session.

```
/orva-rerun M1
/orva-rerun council-2026-04-12-auth
```

Re-spawns the same agents with the same context. Useful for:
- Testing changes to agent personas
- Re-verifying decisions
- Updating outputs after code changes

**Related:** `/orva-show`, `/orva-correct-course`

---

### `/orva-diff`
**Purpose:** Compare two artifacts or phases.

```
/orva-diff 01 02
/orva-diff PLAN.md PLAN.md.old
/orva-diff council-session-1 council-session-2
```

Shows:
- Changes between versions
- What was added/removed
- Scope creep detection
- Decision evolution

**Related:** `/orva-show`, `/orva-status`

---

## Recovery + Correction (4 commands)

### `/orva-pause-work`
**Purpose:** Save session context and pause.

```
/orva-pause-work
```

Writes:
- `.orva/HANDOFF.json` — machine-readable context
- `.planning/.continue-here.md` — human-readable summary

Captures:
- Current phase and plan
- Blocking decisions
- Last command output
- Unfinished tasks

**Related:** `/orva-resume-work`, `/orva-correct-course`

---

### `/orva-resume-work`
**Purpose:** Resume from a pause.

```
/orva-resume-work
/orva-resume-work --handoff=.orva/HANDOFF.json
```

Loads HANDOFF.json and surfaces:
- Where you left off
- Blocking constraints
- Last artifacts
- Suggested next action

**Related:** `/orva-pause-work`, `/orva-do`

---

### `/orva-correct-course`
**Purpose:** Recover from a failed or derailed phase.

```
/orva-correct-course
/orva-correct-course 02 --reason="stack incompatibility"
```

Analyzes failure and suggests:
- Rollback to previous phase
- Skip current phase and continue
- Pivot to different approach
- Re-plan with new constraints

**Related:** `/orva-undo`, `/orva-pause-work`

---

### `/orva-next`
**Purpose:** Move to the next phase.

```
/orva-next
/orva-next --phase=03
```

Marks current phase complete and advances. Shows:
- Phase transition summary
- Next phase goals
- Suggested first command

**Related:** `/orva-status`, `/orva-do`

---

## Multi-Agent Modes (3 commands)

### `/orva-council`
**Purpose:** Parallel debate — all agents respond simultaneously.

```
/orva-council should we rewrite the auth system?
/orva-council --agents=waleed,fatima,sadiq "our tech debt"
/orva-council --explain "should we migrate to microservices?"
```

Flow:
1. Round 1: All agents answer independently
2. Round 2: Each agent responds to others' points
3. Orchestrator flags sharpest disagreements

Options:
- `--agents=X,Y,Z` — override panel selection
- `--explain` — show panel scoring logic
- `--full` — force all 5 agents

Outputs: `.planning/council-sessions/council-{date}-{slug}.md`.

**Related:** `/orva-chain`, `/orva-discuss`, `/orva-brainstorm`

---

### `/orva-chain`
(See Planning section)

---

### `/orva-discuss`
**Purpose:** Single agent, conversational tone.

```
/orva-discuss waleed can we use redis for caching?
/orva-discuss what's our biggest technical risk?
/orva-discuss fatima is the test coverage adequate?
```

If no agent named, scorer picks top match based on question keywords.

**Related:** `/orva-council`, `/orva-chain`

---

## Configuration + Setup (4 commands)

### `/orva-settings`
**Purpose:** Interactive configuration.

```
/orva-settings
```

Edit:
- User name and project name
- Communication language
- Model profile (quality/balanced/budget)
- Mode (guided/yolo)
- Branching strategy
- Workflow toggles (plan-checker, post-gates)

**Related:** `/orva-init`, `/orva-profile-user`, `/orva-config`

---

### `/orva-install`
**Purpose:** Install specific modules or update installation.

```
/orva-install --module=core
/orva-install --module=execution --force
/orva-install --ide=cursor
```

Modules:
- `core` — 5 council agents, council/discuss/status
- `execution` — executor, planner, verifier + gates
- `discovery` — codebase-mapper, researcher, code-review

**Related:** `/orva-update`, `/orva-init`

---

### `/orva-enable-hooks`
**Purpose:** Install opt-in pre/post-workflow hooks.

```
/orva-enable-hooks
/orva-enable-hooks --hook=pre-edit
```

Installs into `.claude/settings.json`:
1. **pre-edit** — enforces read-before-edit
2. **pre-workflow** — soft intent warnings
3. **post-commit** — blocks AI attribution, validates format

**Related:** `/orva-settings`

---

### `/orva-profile-user`
**Purpose:** Generate your behavioral profile for agent personalization.

```
/orva-profile-user
```

Asks about:
- Decision-making style
- Risk tolerance
- Communication preference
- Technical strengths

Profile guides agent response styles.

**Related:** `/orva-settings`, `/orva-init`

---

### `/orva-config`
**Purpose:** View or edit config directly.

```
/orva-config
/orva-config --set=model_profile=quality
```

Shows current `.orva/config.yaml`. Add `--set=KEY=VALUE` to update single field.

**Related:** `/orva-settings`

---

## Lifecycle + Phases (9 commands)

### `/orva-insert-phase`
**Purpose:** Insert urgent work as a decimal phase mid-cycle.

```
/orva-insert-phase 02 "fix critical bug in auth"
```

Creates phase `02.1` (inserted between 02 and 03). Useful for:
- Emergency fixes
- Discovered blockers
- Regulatory/security requirements

**Related:** `/orva-new-milestone`, `/orva-next`

---

### `/orva-new-milestone`
**Purpose:** Start a new milestone cycle.

```
/orva-new-milestone "M2: Scaling Phase"
```

Marks:
- Previous milestone complete
- New milestone (M2, M3, etc.)
- Resets phase counter (01, 02, etc.)

Outputs: summary of previous milestone.

**Related:** `/orva-complete-milestone`, `/orva-audit-milestone`

---

### `/orva-audit-milestone`
**Purpose:** Audit a milestone's completion.

```
/orva-audit-milestone M1
```

Verifies:
- All phases completed or skipped
- All decisions documented
- Deliverables match scope
- No orphaned tasks

**Related:** `/orva-complete-milestone`, `/orva-milestone-summary`

---

### `/orva-complete-milestone`
**Purpose:** Mark a milestone complete and generate summary.

```
/orva-complete-milestone
/orva-complete-milestone M1
```

Produces:
- Comprehensive summary
- Decision log
- Metrics (phases, hours, tokens)
- Retrospective notes

**Related:** `/orva-new-milestone`, `/orva-milestone-summary`

---

### `/orva-milestone-summary`
**Purpose:** Generate comprehensive milestone report.

```
/orva-milestone-summary M1
```

Outputs:
- Timeline and phases
- Major decisions
- Deliverables
- Blockers encountered
- Lessons learned

**Related:** `/orva-complete-milestone`, `/orva-session-report`

---

### `/orva-new-workspace`
**Purpose:** Create an isolated workspace for parallel tracks.

```
/orva-new-workspace "experimental-auth"
```

Isolates:
- Config
- State
- Artifacts
- Phases

Useful for A/B testing approaches or parallel R&D.

**Related:** `/orva-list-workspaces`, `/orva-remove-workspace`

---

### `/orva-list-workspaces`
**Purpose:** Show all workspaces and which is active.

```
/orva-list-workspaces
```

Displays:
- Workspace names
- Active workspace
- Phase progress in each

**Related:** `/orva-new-workspace`, `/orva-remove-workspace`

---

### `/orva-remove-workspace`
**Purpose:** Delete a workspace.

```
/orva-remove-workspace experimental-auth
```

Removes workspace and all its artifacts. Requires confirmation.

**Related:** `/orva-new-workspace`, `/orva-list-workspaces`

---

### `/orva-workstream`
**Purpose:** Manage work that spans multiple phases.

```
/orva-workstream add --name="Refactor Auth" --phases=02,03,04
/orva-workstream list
/orva-workstream status auth-refactor
```

Tracks work across phases:
- Cross-phase dependencies
- Consolidated progress
- Risk rollup

**Related:** `/orva-plan`, `/orva-status`

---

## Docs + Notes + Reporting (8 commands)

### `/orva-docs-update`
**Purpose:** Auto-update project documentation.

```
/orva-docs-update
/orva-docs-update --section=API
/orva-docs-update --files=src/payment/
```

Updates:
- README (quickstart, features)
- Architecture guide
- API documentation
- Deployment guide

**Related:** `/orva-document-project`, `/orva-note`

---

### `/orva-note`
**Purpose:** Quick zero-friction idea capture.

```
/orva-note discovered edge case in payment retry logic
```

Appends to `.planning/notes/[phase].md`. No ceremony.

**Related:** `/orva-add-todo`, `/orva-docs-update`

---

### `/orva-session-report`
**Purpose:** Generate comprehensive session summary.

```
/orva-session-report
/orva-session-report --since=2026-04-01
```

Includes:
- Commands run
- Artifacts created
- Decisions made
- Token usage
- Time breakdown

**Related:** `/orva-status`, `/orva-stats`

---

### `/orva-add-todo`
**Purpose:** Add task to phase backlog.

```
/orva-add-todo "write database migration tests"
/orva-add-todo --phase=02 "implement payment webhooks"
```

Appends to phase's task list.

**Related:** `/orva-note`, `/orva-plan`

---

### `/orva-import`
**Purpose:** Import external plans or documents.

```
/orva-import ./external-plan.md --as=phase-01
/orva-import --from-confluence --doc-id=123
```

Converts external plan to orva format and integrates with state.

**Related:** `/orva-document-project`, `/orva-plan`

---

### `/orva-inbox`
**Purpose:** Review and process captured notes/todos.

```
/orva-inbox
```

Shows:
- Pending notes
- Pending todos
- Unprocessed ideas

Lets you organize into phases/plans.

**Related:** `/orva-note`, `/orva-add-todo`

---

## UI Design (2 commands)

### `/orva-ui-phase`
**Purpose:** Generate UI design contract for a phase.

```
/orva-ui-phase 02
/orva-ui-phase --component=auth-flow
```

Produces:
- Component list
- Wire frames (ASCII)
- Design system usage
- Accessibility checklist

Outputs: `UI-SPEC.md` and `WIREFRAMES.md` in phase directory.

**Related:** `/orva-ui-review`, `/orva-plan`

---

### `/orva-ui-review`
**Purpose:** Retroactive UI/UX 6-pillar audit.

```
/orva-ui-review src/components/
```

Audits:
1. Visual hierarchy
2. Accessibility
3. Responsive design
4. Interaction model
5. Brand consistency
6. Performance

**Related:** `/orva-ui-phase`, `/orva-review`

---

## Tips

- **Stuck?** Run `/orva-do` — it routes you based on state.
- **Wrong command?** Workflows have **intent guards** (Step 0.5) that redirect with a copy-paste fix.
- **More info?** Run `/orva-help` or see `docs/` directory.
- **Debug mode?** Add `--explain` or `--verbose` to most commands.

See the main README.md for quick examples and 3-mode mental model.

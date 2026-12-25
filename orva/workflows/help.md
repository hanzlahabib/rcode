<purpose>
Display the orva command reference at the requested tier. Output ONLY the tier section. Do NOT add project-specific analysis, git status, next-step suggestions, or any commentary beyond the reference.
</purpose>

## Step 0 — Parse arguments

Read `$ARGUMENTS` and resolve to one of: `basic`, `intermediate`, `advanced`, `all`.

| Input | Tier shown |
|-------|------------|
| (empty) or `basic` or `1` | **TIER 1 — Basic** |
| `intermediate` or `int` or `2` | **TIER 2 — Intermediate** |
| `advanced` or `adv` or `3` | **TIER 3 — Advanced** |
| `all` or `full` | **All three tiers in sequence** |
| `--help` or `-h` | Show usage block, then exit |

Usage block:

```
Usage: /orva-help [basic|intermediate|advanced|all]

  basic         Show the 8 essentials (default)
  intermediate  Show real-project ops (council, review, ship, capture)
  advanced      Show power tools (audits, workspaces, council variants, etc.)
  all           Show everything
```

## Step 1 — Render the requested tier

Output the matching `<tier-N>` block below verbatim. For `all`, output all three blocks separated by `---`.

---

<tier-1>
# orva — Tier 1 (Basic)

> **orva** is council-driven project automation built for solo agentic work in Claude Code.
> Tier 1 is everything you need to ship a small project end-to-end. **8 commands.**

## Not installed yet?

```bash
npx orva install    # install into current project
```

Run this once from your project root. Then open a new Claude Code session and use the commands below.
Need help? See `docs/getting-started.md` or run `/orva-help` after install.

## The loop

```
init → new-project → plan → execute → next → status → ship
```

## Commands

| Command | What it does |
|---------|--------------|
| `/orva-init` | First-time setup in this repo. Detects state, asks config questions, writes `.orva/JOURNEY.md`. Run once per project. |
| `/orva-new-project` | Take an idea to a planned roadmap. Questioning → optional research → REQUIREMENTS → ROADMAP. |
| `/orva-plan <phase>` | Create executable plans for a phase. Produces `SPRINT.md` files. |
| `/orva-execute <phase>` | Run all plans in a phase in dependency waves. Updates STATE on completion. |
| `/orva-next` | Auto-route to the next logical step based on project state. Zero friction. |
| `/orva-status` | Where am I — current phase, plan progress, recent decisions, blockers. |
| `/orva-progress` | Visual progress + intelligent suggestion for next action. |
| `/orva-help [tier]` | This reference. Add `intermediate`, `advanced`, or `all` for more. |

## Minimal happy path

```
/orva-init
/orva-new-project
/orva-plan 1
/orva-execute 1
/orva-next
```

## Files orva creates

```
.planning/
├── PROJECT.md            # vision
├── REQUIREMENTS.md       # scoped requirements
├── ROADMAP.md            # phase breakdown
├── STATE.md              # project memory
└── phases/
    └── 01-foundation/
        ├── 01-1-SPRINT.md   # the plan
        └── 01-01-SUMMARY.md  # what got done
```

**Done with Tier 1?** → `/orva-help intermediate` for council, review, ship, and capture.
</tier-1>

---

<tier-2>
# orva — Tier 2 (Intermediate)

> Real-project ops: strategic input, quality gates, capture, and session continuity.
> Assumes you know Tier 1. **~18 commands.**

## Strategy & input

| Command | When to use |
|---------|-------------|
| `/orva-council <question>` | Strategic decision needing multiple perspectives — 3-5 agents debate in parallel, 2 rounds with cross-talk. |
| `/orva-discuss <agent> <q>` | Quick single-agent sync — fast, conversational, no artifact. |
| `/orva-discuss-phase <n>` | Gather context through adaptive questioning before planning. Produces CONTEXT.md. |
| `/orva-explore <topic>` | Socratic ideation — think through ideas before committing to plans. |
| `/orva-do <description>` | Smart router — natural language in, picks the right `/orva-*` command. |

## Quality & shipping

| Command | When to use |
|---------|-------------|
| `/orva-review` | Adversarial code review of changed files — bugs, security, style. |
| `/orva-code-review` | Review source files for bugs, security issues, and code quality problems. |
| `/orva-checkpoint-preview [branch]` | Human-in-the-loop diff review — summarizes changes, focuses attention where it matters, walks through testing. Use when you say "checkpoint" or "walk me through this". |
| `/orva-review-fix` | Auto-apply fixes from a code-review report. |
| `/orva-verify-phase <n>` | Goal-backward audit — does the codebase deliver what the phase promised? |
| `/orva-verify-work` | Conversational UAT against acceptance criteria. |
| `/orva-ship [phase] [--draft]` | Push feature branch + open PR with auto-generated body (goal, changes, requirements, verification status). Use AFTER `/orva-verify-phase` passes. **Not for npm publish or tagging releases.** |

## Phase & plan management

| Command | When to use |
|---------|-------------|
| `/orva-show <id>` | Print a phase or plan in full with execution status. |
| `/orva-phase <name> [--insert \| --remove]` | **Unified phase CRUD.** Default: append next integer phase. `--insert <parent>` slots a decimal phase. `--remove <id>` deletes an unstarted future phase. |
| `/orva-add-phase <name>` | Alias for `/orva-phase <name>`. |
| `/orva-insert-phase <after> <name>` | Alias for `/orva-phase --insert <after> <name>`. |
| `/orva-remove-phase <n>` | Alias for `/orva-phase --remove <n>`. |
| `/orva-quick [flags]` | Small ad-hoc tasks with orva guarantees but skip optional agents. Flags: `--discuss`, `--research`, `--full`. |

## Capture & session continuity

| Command | When to use |
|---------|-------------|
| `/orva-capture "<text>" [--note \| --seed \| --list]` | **Unified capture.** Default: todo. `--note` for passive observation. `--seed` for forward-looking idea with trigger conditions. `--list` to show pending todos. |
| `/orva-add-todo [desc]` | Alias for `/orva-capture` (default mode). |
| `/orva-note "<text>"` | Alias for `/orva-capture --note`. |
| `/orva-plant-seed "<idea>"` | Alias for `/orva-capture --seed`. |
| `/orva-check-todos [area]` | Alias for `/orva-capture --list`. |
| `/orva-resume-work` | Restore project context after a break. |
| `/orva-pause-work` | Create HANDOFF.json and continue-here.md before stopping mid-phase. |
| `/orva-session-report` | Work summary, decisions, open blockers from this session. |

**Done with Tier 2?** → `/orva-help advanced` for audits, workspaces, milestone ops, and power variants.
</tier-2>

---

<tier-3>
# orva — Tier 3 (Advanced)

> Power tools: milestone ops, parallel workspaces, audits, council variants, and rare ops.
> Assumes Tier 1 + 2. Use these when you know exactly what you need.

## Milestone lifecycle

| Command | Use |
|---------|-----|
| `/orva-new-milestone` | Start the next milestone — initializes ROADMAP, REQUIREMENTS, STATE. |
| `/orva-plan-milestone [--milestone <name>]` | Plan all phases in a milestone in parallel dependency waves — groups phases into waves, spawns planners in parallel. |
| `/orva-execute-milestone [--milestone <name>]` | Execute all phases in the current milestone in dependency order, with verify gates between phases. |
| `/orva-scaffold-milestone --names "A|B|C"` | Bulk-create all phase directories for a milestone from a pipe-separated name list or ROADMAP planned phases. |
| `/orva-complete-milestone <ver>` | Archive milestone → move to `.planning/milestones/`. |
| `/orva-milestone-summary` | Human-readable summary of all phases, decisions, outcomes. |
| `/orva-audit-milestone` | Cross-phase audit — verify completion against original goals. |
| `/orva-plan-milestone-gaps` | Create phases to close gaps from the audit. |
| `/orva-cleanup` | Archive accumulated phase dirs from completed milestones. |

## Workspaces & parallel work

| Command | Use |
|---------|-----|
| `/orva-new-workspace` | Isolated workspace with separate ROADMAP/STATE for parallel work. |
| `/orva-list-workspaces` | List all active workspaces. |
| `/orva-remove-workspace` | Delete a workspace and clean up artifacts. |
| `/orva-workstream` | Manage parallel workstreams (milestone tracks). |

## Audits & specialty review

| Command | Use |
|---------|-----|
| `/orva-audit [plans\|phase\|milestone\|uat\|code\|fix\|lens]` | Central audit dispatcher — asks what to audit and routes to the right subroute. Honours config mode. |
| `/orva-lens-audit [<1-15> \| all]` | Run a focused audit using one of 15 engineered lenses (security, perf, naming, observability, etc.). |
| `/orva-feature-drift [--fix]` | Detect drift between PRD, epics, stories, and code. Severity-tagged report; `--fix` patches trivial items. |
| `/orva-secure-phase <n>` | Retroactively verify threat mitigations exist in code. |
| `/orva-validate-phase <n>` | Audit Nyquist validation gaps for a completed phase. |
| `/orva-add-tests <n>` | Generate unit + E2E tests based on SPRINT/SUMMARY/CONTEXT. |
| `/orva-audit-uat` | Cross-phase audit of all outstanding UAT items. |
| `/orva-audit-fix` | Autonomous audit-to-fix pipeline — find, classify, fix, test, commit. |
| `/orva-review --karpathy` | Audit recent code against Karpathy's 4 LLM coding principles. |
| `/orva-karpathy-audit` | Full Karpathy engineering principles audit across the codebase. |
| `/orva-lazy "<task>"` | Lazy senior-dev lens — force the simplest solution that works (YAGNI, stdlib first) before writing code. |
| `/orva-check-implementation-readiness` | Verify a feature is fully ready to implement before writing code. |
| `/orva-review-edge-case-hunter` | Hunt for edge cases and boundary conditions before execution. |
| `/orva-diagnose-issues` | Triage and diagnose systemic issues before a debug session. |
| `/orva-ui-phase <n>` | Generate UI design contract (UI-SPEC.md) and screen inventory (WIREFRAMES.md) for frontend phases. |
| `/orva-ui-review` | Retroactive 6-pillar visual audit of completed UI work. |
| `/orva-review --attack` | Hostile-perspective report — vulnerabilities, race conditions, abuse. |
| `/orva-review --edge-cases` | Enumerate edge cases by category and severity. |
| `/orva-review` | Cross-AI peer review — invoke external AI CLIs to review plans. |

## Council variants & strategy power tools

| Command | Use |
|---------|-----|
| `/orva-discuss-phase --power` | Bulk question generation with async UI for context-heavy phases. |
| `/orva-discuss-phase-power` | Standalone deep-dive phase discussion with full research + assumptions. |
| `/orva-chain <preset> <topic>` | Sequential agent pipeline (research → scope → build), typed artifacts. |
| `/orva-brainstorm` | Guided brainstorming — pick a method, generate ideas systematically. |
| `/orva-why <decision>` | Explain reasoning behind a decision, classification, or panel pick. |

## Document, scaffold, integrate

| Command | Use |
|---------|-----|
| `/orva-map-codebase` | Brownfield: parallel Explore agents → 7 codebase docs. |
| `/orva-scan` | Rapid codebase assessment — lighter than map-codebase. |
| `/orva-document-project` | Audit missing/stale docs, file SPRINT tasks for each gap. |
| `/orva-docs-update` | Generate or update docs verified against codebase. |
| `/orva-install <module>` | Install a orva capability bundle into the project. |
| `/orva-enable-hooks` | Install optional orva hooks into `.claude/settings.json`. |
| `/orva-scaffold-project` | Scaffold a new project from the official orva template. |
| `/orva-scaffold-skill --role <role>` | Scaffold a new compliant SKILL.md for a orva role — eliminates friction of finding folder, copying, and chasing 5-component compliance. |

## Story-level epics workflow

| Command | Use |
|---------|-----|
| `/orva-prfaq [<idea>]` | Working Backwards challenge — write the press release before building. Stress-tests a product concept, produces PRFAQ document + PRD distillate. |
| `/orva-create-prd` | Create a PRD from scratch through guided facilitation. |
| `/orva-edit-prd` | Update an existing PRD with revisions or clarifications. |
| `/orva-validate-prd` | Validate an existing PRD for completeness and consistency. |
| `/orva-create-epics-and-stories` | Parse a PRD into numbered epic + story files. |
| `/orva-create-story` | Prepare a dev-ready STORY.md with full implementation context. |
| `/orva-dev-story <file>` | Execute an approved STORY by writing tests + code per AC. |
| (internal) `check-implementation-readiness` | Guard called by `/orva-plan` and `/orva-execute` to verify PRD + architecture aligned before build. |
| `/orva-create-architecture` | Write an Architecture Decision Record (ADR). |
| `/orva-correct-course` | Course-correct mid-sprint when major change is discovered. |
| `/orva-sprint-planning` | Compute capacity, prioritize stories, create SPRINT.md. |
| `/orva-sprint-status` | Sprint progress — stories, points, velocity, burndown. |
| `/orva-list-plans` | Table of every SPRINT.md across phases — goal, stories, points, state. |
| `/orva-decisions` | Browse decisions across every orva project (~/.orva/decisions.jsonl). |
| `/orva-replay <slug>` | Re-run a past council session with the same question — fresh panel round. |
| `/orva-export-to-github` | Push phases/stories/decisions to GitHub issues (wraps `orva github-sync`). |
| `/orva-notify-test` | Verify Slack/Discord/MS Teams webhook wiring — posts a test message. |
| `/orva-from-template <type>` | Seed .planning/ from a starter template (saas-b2b, api-backend, mobile-app). |
| `/orva-retrospective` | Run an epic retrospective and produce owned action items. |
| `/orva-new-project-research` | Research subcommand — deep research before new project roadmap creation. |
| `/orva-new-project-roadmap` | Roadmap subcommand — generate phase roadmap from new project research. |

## Memory

| Command | Use |
|---------|-----|
| `/orva-memory-init` | Initialize the memory bank for a project (first-time setup). |
| `/orva-memory-update` | Update a specific memory entry with new information. |
| `/orva-memory-audit` | Audit all memory files for staleness and coverage gaps. |
| `/orva-memory-distill` | Distill verbose memory into concise, LLM-friendly summaries. |

## Operational / rare

| Command | Use |
|---------|-----|
| `/orva-debug "<issue>"` | Systematic debugging with persistent state across `/clear`. |
| `/orva-forensics` | Diagnose incomplete executions — timeline of what broke. |
| `/orva-undo <id>` | Safe git revert for a phase or plan with dependency checks. |
| `/orva-rerun <id>` | Re-execute a phase or plan, resetting state, fresh commits. |
| `/orva-diff <a> <b>` | Show changes to plans and state between commits. |
| `/orva-import <path>` | Ingest external plans with conflict detection against decisions. |
| `/orva-inbox` | Triage incoming issues and PRs against contribution templates. |
| `/orva-pr-branch` | Create clean PR branch — filter out `.planning/` commits. |
| `/orva-autonomous` | Run remaining phases autonomously — plan → execute → verify cycles. |
| `/orva-execute-sprint <sprint-file>` | (Internal) Execute a single sprint's SPRINT.md — wrapper over `/orva-execute` for sprint-specific dispatch. |
| `/orva-research-phase <n>` | Standalone research (usually use `/orva-plan` instead). |
| `/orva-analyze-dependencies` | Suggest "Depends on" entries for ROADMAP.md. |
| `/orva-profile-user` | Classify developer on 4 dimensions, produce profile artifact. |
| `/orva-dashboard` | Start the Diwan view-only dashboard (port 7717). |
| `/orva-health` | 6-point health check of the orva installation. |
| `/orva-stats` | Phases, plans, decisions, council sessions, timeline. |
| `/orva-settings` | Interactive config wizard — model profile, gates, branching. |
| `/orva-config` | View or edit orva configuration directly. |
| `/orva-update` | Update orva to latest version with changelog preview. |
| `/orva-note` | (also Tier 2) Inline note capture. |

## Common compound flows

**New project (full quality):**
```
/orva-new-project → /clear → /orva-plan 1 → /clear → /orva-execute 1 → /orva-verify-phase 1 → /orva-ship
```

**Mid-milestone urgent work:**
```
/orva-insert-phase 5 "Critical security fix" → /orva-plan 5.1 → /orva-execute 5.1
```

**Resume after break:**
```
/orva-resume-work   # or just /orva-next
```

**Debug across context resets:**
```
/orva-debug "form submission fails" → ...investigation... → /clear → /orva-debug   # resumes
```

**Complete + start next milestone:**
```
/orva-audit-milestone → /orva-plan-milestone-gaps → /orva-complete-milestone 1.0.0 → /orva-new-milestone
```

## Configuration reference

`.orva/config.yaml` (read via `node orva-tools.cjs config-get <key>` or `readConfig()`):

```yaml
mode: interactive            # or yolo
commit_docs: true            # false = .planning/ kept local
search_gitignored: false     # true = ripgrep with --no-ignore
```

## Where to find context

- `.planning/PROJECT.md` — vision
- `.planning/STATE.md` — current memory
- `.planning/ROADMAP.md` — phase status
- `.planning/RETROSPECTIVE.md` — living retrospective
- `.planning/codebase/` — brownfield maps (STACK, ARCHITECTURE, etc.)

**End of reference.**
</tier-3>

## Success Criteria

- [ ] Correct tier section is rendered based on `$ARGUMENTS`
- [ ] No extra analysis, commentary, or project state added
- [ ] "Next tier" pointer present at end of Tier 1 and Tier 2
- [ ] `all` renders all three tiers separated by `---`
- [ ] Unknown args fall back to Tier 1 silently (do not error)

## On Error

- If unable to load or render reference: display fallback `See orva/workflows/help.md for full reference`
- Handle missing sections gracefully without breaking output

## Next Up

- `/orva-do` — use any command from the reference you just read

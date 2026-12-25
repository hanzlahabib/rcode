# orva — Daily Use Guide

A practical guide to using orva on your own projects day-to-day.

> **Audience:** Developers who want to replace ad-hoc AI usage with a consistent, state-aware workflow across FE, BE, PM, QA, and Marketing tasks.

---

## Install on a new project

```bash
cd my-project
pnpm dlx orva install
```

That's it. After install you'll have:

- `.orva/` — config, workflows, references, bin (orva infrastructure)
- `.claude/agents/` — 34 subagents (Sadiq, Waleed, Hussain-PM, Fatima, etc.)
- `.claude/commands/orva/` — 87 slash commands
- `.claude/skills/` — 39 phrase-activated skills
- `.planning/` — starter ROADMAP.md, STATE.md, PROJECT.md with Phase 01 scaffolded

Restart Claude Code and type `/` to see all `orva-*` commands.

---

## The Golden Path — your first session

### 1. Know where you are

```
/orva-progress
```

Shows current phase, sprint status, velocity, recent work, and suggests the next action.

### 2. Plan a sprint

Two ways — either works:

**Phrase-activated:**
```
plan a sprint for Phase 01
```

**Slash command:**
```
/orva-sprint-planning --phase 01 --goal "First deliverable"
```

This will:
- Load phase scope from `.planning/ROADMAP.md`
- Ask for your velocity target (first sprint: use 8–13 points)
- Present a story table with points + priorities
- Wait for your confirmation
- Create `.planning/phases/01-*/SPRINT.md`
- Register sprint + stories in `.orva/state.json`
- Start the sprint

### 3. Execute the sprint

```
/orva-execute .planning/phases/01-setup-scaffolding/SPRINT.md
```

orva spawns `orva-executor` to work through stories one by one, committing each, pausing at checkpoints for your input.

### 4. Check progress any time

```
/orva-sprint-status
```

Compact board: stories by status (todo/in_progress/review/done), points done vs remaining, velocity trend.

### 5. Complete the sprint

When all stories are done:

```
/orva-verify-work
```

Runs conversational UAT against sprint acceptance criteria. Auto-completes the sprint and records velocity.

### 6. Auto-advance to whatever's next

```
/orva-next
```

Zero-friction: reads state, applies routing rules (plan → execute → verify → complete → next phase), invokes the right command immediately.

---

## Command Quick Reference

| Scenario | Command |
|----------|---------|
| "Where am I?" | `/orva-progress` |
| "What's next?" | `/orva-next` |
| "Plan a sprint" | `/orva-sprint-planning` (or say "plan a sprint") |
| "Run the sprint" | `/orva-execute <sprint-file>` |
| "How's the sprint going?" | `/orva-sprint-status` |
| "Check the sprint completed properly" | `/orva-verify-work` |
| "Convene the team for a decision" | `/orva-council <question>` |
| "Quick sync with one expert" | `/orva-discuss <agent-name> <question>` |
| "Just pick what I need" | `/orva-do <natural language>` |
| "Run everything end-to-end" | `/orva-autonomous` |

---

## Multi-role usage

orva's 34 agents cover different roles. Spawn them directly or through workflows:

| Role | Go-to agent | Example |
|------|-------------|---------|
| **Frontend** | `orva-haitham-frontend`, `orva-layla-designer` | "review this React component" |
| **Backend** | `orva-yousef-backend`, `orva-waleed-architect` | "design an API for X" |
| **Product/PM** | `orva-hussain-pm`, `orva-sadiq-analyst` | "create a PRD for X" |
| **QA** | `orva-fatima-qa` | "generate e2e tests for feature X" |
| **Marketing** | `orva-mariam-marketing`, `orva-zahra-branding` | "draft launch copy for X" |
| **Writing/Docs** | `orva-noor-writer` | "update the README" |
| **Leadership** | `orva-sadiq-analyst` (strategy), `orva-waleed-architect` (CTO) | "should we build this?" |
| **Orchestration** | `orva-raees-orchestrator` | "route this work to the right specialists" |

---

## Phrase-activated skills (22 total)

Say the phrase — Claude matches the skill automatically:

| Say | Runs |
|-----|------|
| "scaffold a new project" | `orva-scaffold-project` (clones `orva-om/template`) |
| "create a PRD" | `orva-create-prd` |
| "validate this PRD" | `orva-validate-prd` |
| "create epics and stories" | `orva-create-epics-and-stories` |
| "create the next story" | `orva-create-story` |
| "write architecture decision" | `orva-create-architecture` |
| "review this code" | `orva-review` |
| "dev this story" | `orva-dev-story` |
| "run a retrospective" | `orva-retrospective` |
| "generate e2e tests" | `orva-qa-generate-e2e-tests` |
| "clone a website" | `orva-clone-website` |
| "course correct" | `orva-correct-course` |
| "document this project" | `orva-document-project` |

---

## Model profiles

Switch between quality/balanced/budget/inherit:

```bash
pnpm dlx orva set-profile balanced  # default
pnpm dlx orva set-profile quality   # opus for most agents
pnpm dlx orva set-profile budget    # haiku for most agents
pnpm dlx orva set-profile inherit   # follow session model
```

---

## State management

orva tracks everything in `.orva/state.json`:

```bash
# Check state
node .orva/bin/orva-tools.cjs state read

# Sprint management
node .orva/bin/orva-tools.cjs state sprint add --phase 01 --goal "..." --velocity 13
node .orva/bin/orva-tools.cjs state story add --title "..." --points 5
node .orva/bin/orva-tools.cjs state story move --id 01.1.01 --status done
node .orva/bin/orva-tools.cjs state sprint status
node .orva/bin/orva-tools.cjs state sprint complete

# Velocity history
node .orva/bin/orva-tools.cjs state sprint velocity
```

Workflows call these under the hood — you rarely need them directly.

---

## Dashboard (optional)

```bash
pnpm dlx orva dashboard
```

Opens a view-only dashboard at `http://localhost:7717` showing phases, sprints, council sessions, and velocity charts.

---

## Updating orva

```bash
pnpm dlx orva update
```

Refreshes installed agents/commands/workflows without touching your state or planning artifacts. Backs up the previous state to `.orva/backups/update-{ts}.tgz`.

---

## Troubleshooting

### "No state.json yet" error

Shouldn't happen — install auto-creates state. If it does:
```bash
node .orva/bin/orva-tools.cjs state init --project my-project
```

### Sprint creation fails with "Phase not found"

Check phase exists in state:
```bash
node .orva/bin/orva-tools.cjs state read | grep -A2 phases
```

Pass the phase id exactly as shown (e.g. `01`, not `1`).

### Commands don't appear in Claude Code

Restart your Claude Code session after `install`. Commands are loaded at startup.

### Sprint shows wrong velocity

Velocity is recorded only when `sprint complete` runs with all stories `done`. Run:
```bash
node .orva/bin/orva-tools.cjs state sprint complete
```

---

## Philosophy

orva is opinionated on purpose:

- **One workflow** — everyone uses the same commands, reducing AI usage drift across the team
- **State-aware** — every command reads `.orva/state.json` so context persists across sessions
- **Role-aligned** — agents match real team roles, not generic "helpers"
- **Honest scope** — `output-realism.md` enforces batch-and-confirm for large asks
- **Cultural fit** — Arabic-named agents, Majlis council framing, Omani business rhythm

---

## Next steps

1. **Install in one of your projects** and run `/orva-progress`
2. **Plan a sprint** with `/orva-sprint-planning`
3. **Execute** and see `/orva-sprint-status` update as stories complete
4. **Iterate** — each completed sprint builds velocity history for better planning

For skill/command tier breakdown, see [`TIERS.md`](./TIERS.md).
For contributing, see [`STANDARDS.md`](./STANDARDS.md).

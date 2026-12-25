# Getting Started with rcode

A 5-minute guide to installing and running your first command.

---

## Install

In any project directory:

```bash
pnpm dlx @hanzlaa/rcode install
```

That is a **project** install (`.rcode/` + IDE surfaces + `.planning/` stubs). Preview with `--dry-run`; keep size down with `--profile minimal`. A separate **global** write to `~/.claude` only happens if you pass `--global` or run `npm i -g` (postinstall can be skipped via `RCODE_NO_POSTINSTALL=1` — see [install.md](install.md) footprint section).

Restart your IDE (Claude Code, Cursor, VS Code, or Windsurf). All `/rcode-*` commands now appear when you type `/`.

**Codex CLI:** install globally (`pnpm dlx @hanzlaa/rcode install --global --ide codex`), enable `hooks = true` in `~/.codex/config.toml`, then **type** `/rcode-<name>` — a UserPromptSubmit hook injects the command (Codex has no `/` menu, so they won't autocomplete). See the Codex section in [install.md](install.md). **Grok** reads global `~/.claude/`, so a global install surfaces `/rcode-*` directly. Gemini CLI install is not yet implemented.

### Runtimes (Node + Python)

| Runtime | Version | Needed for |
|---------|---------|------------|
| **Node.js** | **18+** (20+ recommended) | CLI, hooks, dashboard, almost every `/rcode-*` path |
| **Python** | **3.10+** as `python3` (fallback `python`) | Optional for pure-Node use. Required when workflows shell `python3 -c …` (`/rcode-do`, health, dashboard path resolve) or skills run `rcode_init.py` / pytest regression gates on a Python project |

Check both with `rcode doctor` (Python missing or `< 3.10` is a **warn**, not a hard fail). On mixed-language repos, activate the project venv before execute/regression gates so `python` resolves to 3.10+.

---

## Step 1: Initialize

```
/rcode-init
```

`/rcode-init` is **the** first command — always run this one, never anything else to start. Answers 3 quick questions:
1. Is this a new or existing project?
2. What's your preferred communication language? (English, Urdu, Arabic)
3. What's your model profile? (quality, balanced, budget)

Creates `.rcode/config.yaml` and `.rcode/JOURNEY.md` as your project baseline, then routes you to the right first action. For a greenfield project it routes into `/rcode-new-project` automatically — that's a sub-path `/rcode-init` calls for you, not a separate command you choose.

---

## Step 2: Pick your first command

### Try the interactive router
```
/rcode-do
```
Shows you options based on your project state. Guides you to plan, council, discussion, or execution.

### Or jump straight to a council debate
```
/rcode-council should we build this feature?
```
5 agents debate in parallel (Round 1), then challenge each other (Round 2). Results land in `.planning/council-sessions/`.

### Or quick-sync with one expert
```
/rcode-discuss waleed what stack for this saas?
```
Single agent, conversational tone, fast.

---

## Step 3: Where things land

All outputs go into `.planning/`:

```
.planning/
├── council-sessions/         # debate artifacts
├── chains/                    # pipeline outputs
├── phases/01-name/PLAN.md     # plans by phase number
└── notes/                     # quick notes
```

Your decisions, phases, and sessions are also tracked in `.rcode/state.json` — view formatted with:

```
/rcode-status
```

---

## Step 4: Next command

After you've run one command, the system knows your state. Run `/rcode-do` again and it suggests the natural next step.

- Just had a council debate? → Go plan the decision
- Just created a plan? → Go execute it
- Stuck mid-execution? → `/rcode-pause-work` (saves context for later resume)

---

## Common first workflows

### Research + plan a feature
```
/rcode-chain research-plan build a rental app for dubai
```
Runs Mariam (research) → Hussain-PM (scope) → Planner (plan). Outputs: RESEARCH.md, SCOPE.md, PLAN.md.

### Get a second opinion on architecture
```
/rcode-council should we use postgres or nosql?
```
Waleed (CTO), Sadiq (strategy), Fatima (QA) debate. Result: single artifact with all perspectives + flagged disagreements.

### Quick code review
```
/rcode-discuss fatima is this release ready?
```
Fatima (QA) reviews recent changes. No mandatory artifact — feels like texting a colleague.

### Execute a plan
```
/rcode-execute .planning/phases/01/PLAN.md
```
Runs the planner, makes atomic commits per task, runs post-execute gates (integration-checker, nyquist-auditor). Outputs: commits + SUMMARY.md.

---

## Key concepts

### 3 modes
- **Council** (`/rcode-council`) — parallel debate, best for decisions
- **Chain** (`/rcode-chain`) — sequential pipeline, best for structured workflows
- **Discuss** (`/rcode-discuss`) — single agent, best for quick questions

### Intent guards
Run the wrong command and you'll get a single-line redirect instead of a confusing output:
```
/rcode-plan should we build this?
⚠ That's a decision question, not a planning input.
Copy-paste this to ask the council instead:
/rcode-council should we build this?
```

### Numeric IDs
- **M1, M2** — milestones
- **01, 02, 02.1** — phases (02.1 is an urgent insert between 02 and 03)
- **01.01, 01.02** — plans within a phase
- **01.01.01, 01.01.02** — tasks within a plan

### State tracking
Every command reads/writes `.rcode/state.json`. View your project's state anytime:
```
/rcode-status
```

---

## What's next

- **Full command reference**: See `docs/commands.md`
- **Understanding the team**: See `docs/agents.md`
- **Numbering system deep-dive**: See `docs/numbering.md`
- **State + recovery**: See `docs/state-and-recovery.md`
- **FAQ**: See `docs/faq.md`

---

## Troubleshooting

### Commands don't appear
Restart the host IDE/CLI after install. Claude Code: Command Palette → Reload Window. Cursor: reload window. Codex: start a new session and **type** `/rcode-<name>` (no autocomplete). Grok: ensure a global `~/.claude` install. Gemini CLI is not wired yet — see [install.md](install.md).

### Not sure which command to use
Run `/rcode-do` — interactive router guides you based on your project state.

### Stuck mid-execution
```
/rcode-pause-work
```
Saves context in `.rcode/HANDOFF.json` and `.planning/.continue-here.md`. Come back later and run:
```
/rcode-resume-work
```
It re-surfaces your blocking constraints and last session context.

### Slash menu / skills listed twice (rcode-* and rihal-*)
Legacy `rihal-*` installs beside `rcode-*` twins double every-turn roster cost (FIXLIST #12). Check with `rcode doctor`, then clean safely:

```bash
rcode migrate-namespace          # dry-run: lists what would be removed
rcode migrate-namespace --yes    # backup under ~/.claude/.rcode-backup/ then delete twins
```

`rcode update` runs the same cleanup automatically after refreshing files.

### Want to customize something
Edit `.rcode/config.yaml` directly, or run:
```
/rcode-settings
```

---

**Done?** You're ready. Start with `/rcode-do` or jump to a command from the full reference in `docs/commands.md`.

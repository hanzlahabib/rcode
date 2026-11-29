# Context-loading trace (token-efficiency audit, prefix TOK)

Date 2026-11-27. Repo working tree = `fix/first-run` (v4.17.0 + 13 commits, "pre-diet"). Comparison column = `origin/main` 219ae600 (v4.19.1, "diet"), read read-only via `git archive` into the scratchpad (no checkout/fetch/worktree).

**Measurement honesty.** Everything below is *measured bytes/chars* (wc / script / actually executing the hook) or an *estimate* (`est tokens = chars/4`, labelled "est"). **No provider token counts were measured**: no LLM call was made, no `.rcode/telemetry/cost.jsonl` exists on this box (TOK-11), and the Claude Code harness system prompt, tool schemas, MCP listings and the skill-listing wrapper text are not visible to any script here and are excluded. Prompt caching (which makes repeated turn-0 context far cheaper than its size suggests) is not modelled.

**Machine facts.** `~/.claude` holds the OLD full install: 121 commands (117 rcode), 133 skill dirs (102 rcode-*), 49 agents. Content check: the installed agents (46/46) and commands (117/117) are byte-identical to origin/main v4.19.1, but installed under the pre-profile `full` selection; the *repo's own `.rcode/` mirror* is stale (pre-diet: no `agent-core.md`, no step files).

Inventory: `PROMPT-INVENTORY.csv` (2,756 rows; script `inventory.py` in the scratchpad). Each file counted once by real path; `~/.claude/skills` entries are symlinks into `~/.agents/skills`.

---

## 1. How loading actually works (what code vs prompt determines it)

| Mechanism | Evidence | Class |
|---|---|---|
| `CLAUDE.md` (global + repo) auto-loaded; `@RTK.md` import | `~/.claude/CLAUDE.md`, `/home/hanzla/development/rihal-code/CLAUDE.md` | (c) external runtime |
| Name+description listing of every skill/agent/command, every turn | frontmatter of `~/.claude/{skills/*/SKILL.md,agents/*.md,commands/*.md}`; measured sum below | (c) external runtime (listing format not visible; I sum name+description chars only) |
| SessionStart hook: 1-line primer + ranked memory | `rcode/bin/rcode-hooks.cjs:1199-1240`, `rcode/bin/lib/memory-select.cjs` (budget `DEFAULT_BUDGET_TOKENS=1500` at line 14; main caps at `SESSION_START_MEMORY_MAX_CHARS=3200` at `memory-select.cjs:25`). Registered in `.claude/settings.json:44-52` | (b) code |
| UserPromptSubmit `prompt-router`: keyword match -> 1 advisory line, 0 bytes otherwise | `rcode-hooks.cjs:929-1070`, data `.rcode/data/intent-table.json` (18 intents), `prompt_nudge: every` in `.rcode/config.yaml`. Registered `.claude/settings.json:33-41` | (b) code |
| PreCompact hook re-injects memory (budget 600 tok) | `rcode-hooks.cjs:572-587` | (b) code; not registered in this repo's settings |
| Slash command = ~700 B wrapper whose `<execution_context>` `@`-includes one workflow | `~/.claude/commands/rcode-plan.md` (690 B), `rcode-execute.md` (710 B), `rcode-council.md` (744 B) | (a) prompt; first-level `@` expansion is a harness behaviour (c) |
| Workflow -> references/other workflows via nested `@path` lines and `${COND ? '@x' : ''}` | `rcode/workflows/execute.md:285-291`, `plan.md:44-53,305,371-375,496` | (a) prompt only. **Unable to verify** that the harness expands `@` inside a file that was itself loaded via `@`/Read; main's step files state "any `@path` below is a plain path, not an auto-include: use the Read tool" (e.g. `workflows/execute.md` router on origin/main), i.e. nested loads are model-discretionary, not guaranteed |
| Subagent = agent file (frontmatter + `@`-include list) + the `Task(prompt=...)` text | `rcode/agents/rcode-executor.md:8-13`, `workflows/execute-waves.md:132-290` | (a)+(c). Whether `@` lines in an agent definition are expanded is **Unable to verify**; counted below as an upper bound ("expanded") |
| Deterministic enforcement (bash-guard, post-commit attribution check, cost-track) | `rcode-hooks.cjs:336-458`, `:286-288`, `:746-775`; template `rcode/templates/settings-hooks.json` | (b) code, but **not registered** in `.claude/settings.json` (hooks at lines 9-52) nor `~/.claude/settings.json` (no `hooks` key) -> inactive here (TOK-10) |

---

## 2. Trace (a): "fix a typo in README"

Task needs: Read `README.md` (18,571 B = 4.6k tok est worst case; usually partial), one Edit, optional commit.

### Stage 0 - session open (before the keystroke), repo cwd, this box

| # | Item entering context | Measured | est tokens | Mandatory? | rcode-attributable? |
|---|---|---:|---:|---|---|
| 1 | `~/.claude/CLAUDE.md` (+ `@RTK.md`) | 9,166 + 964 = 10,130 B | 2,532 | yes (global) | no |
| 2 | repo `CLAUDE.md` (AGENTS.md rules; 8,027 B, AGENTS.md is a separate 7,913 B near-copy that is *not* auto-loaded) | 8,027 B | 2,007 | yes (project) | partly |
| 3 | auto-memory `MEMORY.md` index (`~/.claude/projects/-home-hanzla-development-rihal-code/memory/`) | 5,718 B | 1,430 | yes | no |
| 4 | Skill listing (name+description): 130 parsed skills | 26,899 chars | 6,725 | yes | 102 rcode-* = 15,723 chars |
| 5 | Agent listing: 49 agents | 9,254 chars | 2,314 | yes | 48 rcode-* = 7,472 chars |
| 6 | Command listing: 121 commands | 12,356 chars | 3,089 | yes | 121 = 12,356 chars |
| 7 | SessionStart hook output (primer 68 B + `additionalContext` 6,202 B = one memory distillate, truncated mid-sentence) - **executed here: 6,427 B total JSON** | 6,427 B | 1,607 | yes (hook fires) | yes |
| **Sum (1-7)** | | **78,811 B** | **~19,703** | | rcode listings+hook = 41,978 B (53%) |

Same stage on origin/main with the **minimal** profile (`rcode/profiles.yaml`: 40 commands, 9 skills, 19 agents) and the 3,200-char cap: listing of rcode items 8,146 chars (cmds 4,020 + skills 1,202 + agents 2,924; measured by script over main's frontmatter; 1 of 9 minimal skills not found by my path match) + non-rcode listing unchanged 12,958 chars; SessionStart **measured 2,776 B** (executing main's `rcode-hooks.cjs session-start` in this repo's cwd). Sum = 10,130 + 8,027 + 5,718 + 21,104 + 2,776 = **47,755 B (~11.9k tok est)**; rcode-attributable = 10,922 B. Reduction in rcode-attributable fixed cost: 41,978 -> 10,922 B (-74%) *if* this box were reinstalled with minimal; it is not (TOK-01).

### Stage 1 - user prompt

`prompt-router` run with `{"prompt":"fix a typo in README"}` -> **0 B** (also 0 B for "add a small feature to the dashboard", "plan a small feature and implement it", "raise a PR for this", "review my code"; 298 B for "please debug this failing test"). Cost of the hook = 1 node process start; context cost 0 here.

### Stage 2 - work

Read README (<=18,571 B), Edit. PreToolUse hook `.claude/hooks/block-unregistered-phase-writes.sh` (Edit|Write) and PostToolUse `sync-bin-on-edit.sh` run as shell; they print nothing on the happy path (not verified for output size; no stdout observed in code header). No rcode workflow/agent/reference file is read.

### Stage 3 - commit (if asked)

Commit-message rules live only as prose (CLAUDE.md, ~/.claude/CLAUDE.md). The deterministic check (`rcode-hooks.cjs:286-288` attribution regex, `bash-guard` push/--no-verify block) exists but is not registered here.

**Verdict (a).** Fixed turn-0 context 78.8 KB (~19.7k tok est) vs ~18.6 KB (~4.6k tok est) maximum task-necessary. Framework overhead is therefore ~4:1 for a trivial edit, dominated by the *always-on listing* (48.5k chars, of which 35.6k = 73% is rcode) and the SessionStart memory block, neither of which the task can use. After the diet (minimal profile) it would be ~2.6:1 of which framework-only is 10.9 KB.

---

## 3. Trace (b): "/rcode-plan then /rcode-execute a small feature"

Turn-0 context as in section 2 (78.8 KB). `prompt-router` skips prompts starting `/rcode-` (`rcode-hooks.cjs`, regex `^\/rcode-`), so 0 B. `.rcode/config.yaml` here: `mode: yolo`, `plan_checker: true`, `research_by_default: false`, `post_execute_gates: true`.

### 3.1 `/rcode-plan <description>` - orchestrator context (the main session)

| Stage | What is loaded | Working tree (pre-diet) | origin/main v4.19.1 |
|---|---|---|---|
| command body | `commands/rcode-plan.md` | 690 B | 690 B (identical) |
| workflow | `workflows/plan.md` via `@.rcode/workflows/plan.md` | **62,943 B src / 46,736 B `.rcode/` mirror (the one actually loaded in this repo)** | **router 3,009 B** + step files read on demand (9 files, 66,328 B total) |
| nested refs (unconditional `@` lines) | auto-init-guard 6,245; output-format 14,096; karpathy-guidelines 874 (+ karpathy-guidelines-full 3,978 via nesting); orchestrator contract 4,525; plan-prd-express 3,341; plan-effort-tier 9,873 (src only); plan-research-validation 13,681; plan-spawn-planner 20,966 (`plan.md:44-53,77,305,371-375,496`) | closure script: **135,997 B src (+4,525 contract path not resolved by script = 140,522 B) / 107,601 B mirror (+4,525 = 112,126 B)** = **~28k-35k tok est upper bound** | step 01-03 refs: auto-init-guard 5,499; output-format 14,094; ui-brand 9,974 (conditional: UI phase); contract 4,525; plan-prd-express 3,341; plan-effort-tier 9,873; plan-research-validation 13,681; plan-spawn-planner 20,966; read only as the steps reach them |
| conditional refs | ui-brand 9,974; thinking-models-planning 3,775; plan-gaps-mode 3,870; plan-thinking-partner 817; plan-windows-troubleshooting 1,196 | gated by `${...}` | same, gated |
| Full-run total orchestrator load (all steps reached) | | ~112-140 KB | router 3,009 + steps 66,328 + refs ~71,000 = **~140 KB** (same order; see TOK-05: the split defers, it does not shrink a full run) |

Spawned subagents in `/rcode-plan` (prompt text = paths + inline digest, never file contents):

| Subagent | Spawn site | What the `Task(prompt=...)` embeds | Fixed agent-definition cost (own + `@` includes, "expanded", upper bound) working -> main |
|---|---|---|---|
| rcode-phase-researcher | `plan-research-validation.md:117-119` | `<files_to_read>` list (paths) at `:70-73`. **Skipped here** (`research_by_default: false`) | not computed |
| rcode-planner | `plan-spawn-planner.md:35-41, 94-108, 375-380`; `plan.md:959-961` | `<planning_context>` with phase, mode, scope text; `<files_to_read>` = *paths* (roadmap, requirements, CONTEXT, RESEARCH, UI-SPEC, ...); `<project_state_digest>` = slim JSON from `state-digest` ("do NOT separately Read .rcode/state.json ... 10-20K+ tokens") ; on 1M-context models it additionally instructs reading the 5 most recent phases' CONTEXT+SUMMARY | 35,301 -> **29,509 B** |
| rcode-sprint-checker | `plan.md:837-841`, `<files_to_read>` at `:814-820` | paths + digest | 19,083 -> **16,104 B** |
| plan review panel: rcode-waleed + rcode-fatima | plan step 9.5 (per `profiles.yaml` header comment on main: "not skippable in yolo") | paths | 31,780 + 28,247 = 60,027 -> **19,264 + 15,913 = 35,177 B** |
| revision loop | up to 3 more planner+checker rounds, each re-paying the two rows above | | |

So the planner/checker prompts are *pointers*; the cost is the subagent re-reading ROADMAP/REQUIREMENTS/CONTEXT itself. Prior-wave summaries and STATE are not copied into Task prompts; only the JSON digest is inlined. (Measured by reading the three spawn sites above.)

### 3.2 `/rcode-execute` - orchestrator context

| Stage | What is loaded | Working tree | origin/main |
|---|---|---|---|
| command | `commands/rcode-execute.md` | 710 B | 710 B |
| workflow | `workflows/execute.md` | 54,761 B src / 50,780 B mirror | router 2,317 B; steps 01-07 = 57,482 B total |
| nested required reading (`execute.md:285-291`) | contract 4,525; git-preflight 5,547; execution-protocol 5,360; karpathy 874 (+full 3,978); unless auto-chained from plan: auto-init-guard 6,245 + output-format 14,096 (conditional `${AUTO_CHAINED_FROM_PLAN ? '' : '@...'}` - these two are skipped when chained from `/rcode-plan --auto` *in the same context*) | closure: 70,520 B + contract 4,525 (+20,341 if not chained) = **75,045 B chained / 95,386 B standalone** | step 01: contract 4,525; step 02: auto-init 5,499 + output-format 14,094 + git-preflight 5,547 + karpathy 874 + execution-protocol 5,360; step 03: execute-waves 25,049, interactive-mode 2,036 (cond.); step 05: regression-gates 4,837 + verify-goal 8,697 + close-parent 1,842 (cond.) |
| wave orchestration | `execute-waves.md` via `@rcode/workflows/execute-waves.md` at `execute.md:511` (NOTE `@rcode/`, not `@.rcode/`: resolves only inside this repo, TOK-08) | 25,049 B src / 24,162 B mirror | 25,049 B, plain path from step 03 |
| gates | `execute-regression-gates.md` 4,837 + `execute-verify-phase-goal.md` 8,697 (`execute.md:823-825`) | included | read in step 05 |
| Full-run orchestrator total | | ~115-135 KB | ~134 KB (router 2,317 + steps 57,482 + refs ~31,374 + waves 25,049 + gates 13,534 + contract 4,525) |

Orchestrator-visible, run-time tool output is not counted (git diff, test output, etc. are task-necessary).

Spawned subagents in `/rcode-execute`:

| Subagent | Spawn site | Task prompt content | Fixed definition cost working -> main |
|---|---|---|---|
| rcode-executor (one per plan, per wave, `run_in_background`, `isolation="worktree"` when enabled) | `execute-waves.md:132-290` | **Inline boilerplate measured 7,728 B** (lines 132-290: objective, `#1092` consent line, i18n line, `worktree_branch_check`, `parallel_execution` spin-lock script, done-field protocol, success criteria) + `<execution_context>` `@`-includes `execute-sprint.md` (41,847 B src), `templates/summary.md` (2,179), `references/tdd.md` (7,902), and `checkpoints.md` (30,868 B) when a checkpoint exists or a prior wave failed (`:222-226`) + `<files_to_read>`: plan file, `.planning/PROJECT.md`, `.planning/STATE.md`, `.rcode/config.yaml`, `./CLAUDE.md`, plus "list `.claude/skills/` or `.agents/skills/`, read SKILL.md for each" (`:229-242`; unbounded). On >=500k-context models also `*-CONTEXT.md`, `*-RESEARCH.md`, all prior-wave SUMMARY.md files (`:235-239`) | executor def **26,266 -> 19,860 B**; per-spawn upper bound if everything is read: 7,728 + 41,847 + 2,179 + 7,902 + 19,860..26,266 = **~79-86 KB (~20-21k tok est)** before any project file, repeated per plan |
| rcode-reviewer (code-review gate) | `execute.md:699-723` | ~1,000 B inline: phase dir, goal, severity schema, frontmatter template, `${REVIEWER_SKILLS}`. Reads plans/summaries itself | main: 12,781 B expanded (not present as a same-named file in the working tree: it is `rcode-code-reviewer.md` with `name: rcode-reviewer`) |
| rcode-verifier + falsifier | `execute-verify-phase-goal.md:15-71, 73-` | phase dir, goal, req IDs, `<files_to_read>` paths. The falsifier prompt deliberately forbids reading `*-SUMMARY.md`/`*-VERIFICATION.md` (so it re-derives from code: intentional extra cost) | verifier 21,586 -> 18,565 B |

Prior summaries / STATE: **not copied** into Task prompts (paths only); the executor re-reads PROJECT.md + STATE.md + CLAUDE.md every spawn. On this repo `.rcode/state.json` is 75,358 B; `STATE.md` is not under test here.

### 3.3 Repeated injection points (measured)

| Content | Where it re-enters context | Count in a plan+execute run |
|---|---|---|
| `karpathy-guidelines.md` (874 B) and `-full` (3,978 B) | orchestrator `@` (plan.md:50, execute.md:290), execute-waves, every agent that includes them (31 + 4 agents on working tree) | 3-6x |
| `output-format.md` (14,096 B) | plan.md:45, execute.md:286 (skipped if chained) | 1-2x |
| `auto-init-guard.md` (6,245 B) | plan.md:44, execute.md:285 (skipped if chained), 7 refs total | 1-2x |
| orchestrator contract (4,525 B) | plan.md:77, execute.md:7 | 2x (same context) |
| CLAUDE.md (8,027 B) | turn 0, and again by each executor via `<files_to_read>` | 1 + N spawns |
| memory block | SessionStart; PreCompact (600-tok budget) after every compaction if hook registered (not registered here) | 1-2x |
| `git push`/`add -A`/attribution prose | CLAUDE.md, ~/.claude/CLAUDE.md, `no-unauthorized-git-ops.md` (3,447 B, 16 agents), executor constraints, workflows | see DUPLICATION-REPORT section 4 |

### 3.4 Necessary engineering context vs framework overhead (b)

Necessary: the feature's plan, ROADMAP/REQUIREMENTS slice, touched source, test output, per-story commits. Framework overhead before touching code, at the orchestrator: ~140 KB workflow+references for plan plus ~115-135 KB for execute (both upper bounds, nested loads unverified), plus ~80 KB per executor spawn and ~50 KB per planner+checker pair. The repeated-per-spawn executor boilerplate (7,728 B) is mechanical (lock script, branch check) and could live in a script (DUPLICATION-REPORT section 5).

---

## 4. Mermaid context-flow diagram

```mermaid
flowchart TD
  subgraph T0["Turn 0 (every session) - measured 78,811 B on this box"]
    A1["~/.claude/CLAUDE.md + RTK.md 10,130 B"]
    A2["repo CLAUDE.md 8,027 B"]
    A3["auto-memory MEMORY.md 5,718 B"]
    A4["skill/agent/command listings 48,509 chars (rcode 35,551)"]
    A5["SessionStart hook 6,427 B (main: 2,776 B)"]
  end
  U["user prompt"] --> PR["prompt-router hook: 0 B (298 B on a debug phrase)"]
  T0 --> M["main session"]
  PR --> M
  M -- "/rcode-plan" --> C1["command 690 B"]
  C1 -- "@ include" --> W1["plan.md 47-63 KB (main: router 3 KB + steps)"]
  W1 -- "nested @/Read" --> R1["refs ~60-80 KB: output-format, init-guard, contract, spawn-planner, ..."]
  W1 -- "Task: paths + state digest" --> P["rcode-planner def 29-35 KB expanded"]
  W1 -- "Task: paths" --> K["rcode-sprint-checker 16-19 KB"]
  W1 -- "Task: paths (step 9.5)" --> V["waleed + fatima 35-60 KB"]
  P --> SP["SPRINT.md on disk"]
  SP --> M
  M -- "/rcode-execute" --> C2["command 710 B"]
  C2 -- "@ include" --> W2["execute.md 51-55 KB (main: router 2 KB + steps 57 KB)"]
  W2 -- "nested @/Read" --> R2["refs + execute-waves 25 KB + gates 13.5 KB"]
  W2 -- "Task per plan/wave: 7.7 KB inline + @execute-sprint 41.8 KB + tdd + summary tpl + files_to_read paths" --> E["rcode-executor def 20-26 KB expanded"]
  E -- "reads PROJECT.md, STATE.md, CLAUDE.md, skills dir" --> E
  E --> SUM["SUMMARY.md + commits on disk"]
  W2 -- "Task: phase dir + goal" --> RV["reviewer / verifier / falsifier"]
  SUM -.->|"not copied into prompts"| W2
```

Solid arrows = text/context that enters a context window; the dotted arrow marks that prior summaries/STATE are *not* copied into subagent prompts (verified at `execute-waves.md:229-242`, `plan-spawn-planner.md:35-41,94-108`).

---

## 5. Companion summary to PROMPT-INVENTORY.csv

Measured bytes by (origin, kind). `est tokens = bytes/4` is an ESTIMATE. Origins: `repo-src` = `/home/hanzla/development/rihal-code/rcode/**`; `rcode-mirror` = repo `.rcode/**`; `proj-claude` = repo `.claude/{agents,commands,skills}` (gitignored generated copies); `installed` = `~/.claude/{skills,agents,commands,CLAUDE.md,RTK.md}` counted once by real path; `repo-root` = CLAUDE.md/AGENTS.md/MEMORY_BANK.md; `main-only` = files that exist only on origin/main v4.19.1 (109 files, 528,798 B), not in the working tree.

| origin | kind | files | bytes | est tokens (ESTIMATE) |
|---|---|---:|---:|---:|
| installed | agent | 49 | 137,012 | 34,253 |
| installed | agent-rules (`~/.claude/agents/rules/**`) | 37 | 279,214 | 69,803 |
| installed | claude-md | 2 | 10,130 | 2,532 |
| installed | command | 121 | 51,283 | 12,820 |
| installed | skill-SKILL.md (incl. 34 nested) | 164 | 1,262,374 | 315,593 |
| installed | skill-rules | 155 | 575,578 | 143,894 |
| installed | skill-references | 86 | 802,511 | 200,627 |
| installed | skill-templates | 75 | 122,519 | 30,629 |
| installed | skill-other (data/scripts/assets, non-instruction) | 298 | 2,181,535 | 545,383 |
| proj-claude | agent | 45 | 121,446 | 30,361 |
| proj-claude | agent-rules | 33 | 233,202 | 58,300 |
| proj-claude | command | 116 | 50,641 | 12,660 |
| rcode-mirror | workflow | 130 | 1,234,543 | 308,635 |
| rcode-mirror | reference | 93 | 679,791 | 169,947 |
| rcode-mirror | agent / agent-rules | 12 / 37 | 58,139 / 272,770 | 14,534 / 68,192 |
| rcode-mirror | skill-SKILL.md / other / refs / templates | 37 / 181 / 4 / 8 | 118,319 / 1,146,117 / 16,195 / 20,657 | 29,579 / 286,529 / 4,048 / 5,164 |
| rcode-mirror | template | 18 | 29,295 | 7,323 |
| rcode-mirror | memory (`.rcode/memory/**`) | 10 | 39,545 | 9,886 |
| rcode-mirror | state (state.json + HANDOFF.json) | 2 | 76,153 | 19,038 |
| rcode-mirror | aux (brain/_config/data/decisions/...) | 16 | 156,007 | 39,001 |
| repo-root | claude-md | 1 | 8,027 | 2,006 |
| repo-root | AGENTS.md + MEMORY_BANK.md | 2 | 16,377 | 4,094 |
| repo-src | workflow | 131 | 1,320,989 | 330,247 |
| repo-src | reference | 93 | 704,415 | 176,103 |
| repo-src | agent / agent-rules | 46 / 37 | 131,230 / 279,214 | 32,807 / 69,803 |
| repo-src | command | 117 | 51,617 | 12,904 |
| repo-src | skill-SKILL.md / other / refs / rules / templates | 99 / 238 / 25 / 29 / 37 | 545,304 / 1,434,838 / 230,330 / 128,700 / 65,103 | 136,326 / 358,709 / 57,582 / 32,175 / 16,275 |
| repo-src | template | 37 | 62,160 | 15,540 |
| repo-src | aux (brain/config/data/modules/digests/team.yaml...) | 25 | 63,358 | 15,839 |
| main-only | workflow-step (37 step files) | 37 | 252,539 | 63,134 |
| main-only | reference / agent / template / skills / profiles.yaml | 5 / 2 / 24 / 40 / 1 | 40,044 / 5,376 / 22,334 / 203,139 / 5,366 | ~10,011 / 1,344 / 5,583 / 50,785 / 1,341 |

By loading mechanism (bytes are *whole-file* bytes; for "always-on listing" rows only the name+description line is truly always-on: 26,899 + 9,254 + 12,356 = 48,509 chars on the installed side, 15,850/12,988 chars additionally on `proj-claude` copies, which share names with the installed ones so the harness likely de-duplicates; not verified):

| loading_mechanism | files | bytes (all origins) | meaning |
|---|---:|---:|---|
| always-on listing (CLAUDE.md files) | 3 | 18,157 | whole file injected every session |
| always-on listing (name+description), body on-invoke | 464 | 1,228,050 | listing line always; body only when invoked |
| hook-injected | 10 | 39,545 | `.rcode/memory/**`, ranked, only top files within budget, truncated |
| on-invoke | 124 | 1,145,316 | `.rcode/` files `@`-included by a command or an agent mirror |
| read-on-demand by workflow | 1,015 | 6,458,119 | nested `@`/prose references, skill sub-files, step files; per-run and conditional |
| never auto | 1,140 | 6,356,701 | repo `rcode/` source tree (consumers load the installed mirror), AGENTS.md, unreferenced files, generated copies |

(Exact per-origin splits are in the CSV; the mechanism column is derived from the reference graph built by `inventory.py`: a file is `on-invoke` if a command `@`-includes it, `read-on-demand` if a workflow/agent/reference includes or mentions it, else `never auto`. Unreferenced `workflow` files are flagged in the CSV `relevance_note`.)

---

## Findings

### TOK-01 Always-on listing dominated by rcode full install
- Classification: Fully implemented and tested (profiles); not applied on this machine
- Path(s): `origin/main:rcode/profiles.yaml:1-20`; `origin/main:test/token-budget.test.cjs:26-52`; `~/.claude/{skills,agents,commands}`
- Evidence: installed listing 48,509 chars (skills 26,899 / agents 9,254 / commands 12,356), rcode = 35,551 (73%); minimal profile rcode listing 8,146 chars (-77%); full profile main = commands 12,168 + agents 7,139.
- Test evidence: `test/token-budget.test.cjs` (four tests named at lines 26, 33, 44, 52; only file extracted, not run)
- Maturity / limitations: this box still on the pre-profile full install; 130 vs 133 skill count is my parse (3 skills lack parseable frontmatter).
- Architectural consequence: fixed per-turn cost scales with install breadth, not with the task.
- Confidence: high (measured)

### TOK-02 SessionStart memory block (6,427 B -> 2,776 B)
- Classification: Implemented but insufficiently tested (no test located for the cap)
- Path(s): `rcode/bin/rcode-hooks.cjs:1199-1240`; `rcode/bin/lib/memory-select.cjs:14-25,191-255`
- Evidence: executed hook = 6,427 B (working) vs 2,776 B (main) in the same cwd; selection = 1 distillate (`.rcode/memory/distillates/project.distillate.md`), cut mid-sentence; ranking terms come from the *active phase of state.json + branch + last 5 commits' filenames*, not from the user's prompt, so it cannot be relevant to an unrelated task.
- Test evidence: none found for the cap (not searched beyond the extracted test file)
- Maturity / limitations: fires on every SessionStart event (matcher `""`).
- Architectural consequence: relevance is a heuristic about the project, paid per session even for a typo.
- Confidence: high

### TOK-03 prompt-router is cheap but fires rarely
- Classification: Fully implemented and tested (tests not verified: Implemented; confidence on tests low)
- Path(s): `rcode/bin/rcode-hooks.cjs:929-1070`; `rcode/data/intent-table.json`
- Evidence: 0 B for 5 of 6 prompts tried; 298 B for the debug phrase. 18 intents.
- Test evidence: none located
- Maturity / limitations: `once-per-intent`/`when-stale` modes exist; `.rcode/config.yaml` sets `every`.
- Architectural consequence: negligible context cost; value of the nudge is unmeasured.
- Confidence: high

### TOK-04 Monolithic workflows plus nested `@` closure
- Classification: Documentation or prompt only
- Path(s): `rcode/workflows/plan.md:44-53,305,371-375,496`; `rcode/workflows/execute.md:285-291,511,823-825`
- Evidence: closure sizes in section 3 (plan 112-140 KB, execute 75-95 KB + waves 25 KB + gates 13.5 KB).
- Test evidence: none found
- Maturity / limitations: whether nested `@` expand is harness-dependent (Unable to verify); numbers are upper bounds.
- Architectural consequence: orchestrator context for one phase approaches 250 KB (~60k tok est) of instructions before project data.
- Confidence: medium

### TOK-05 Step-file split defers cost; a full run is not smaller
- Classification: Partially implemented
- Path(s): `origin/main:rcode/workflows/execute.md`, `.../plan.md`, `.../execute/steps/*`, `.../plan/steps/*`
- Evidence: execute: router 2,317 + steps 57,482 = 59,799 B vs 54,761 B monolith (+9%); plan: 3,009 + 66,328 = 69,337 B vs 62,943 B (+10%). Router rule "Re-Read a step file if its content is no longer in context" adds re-reads after compaction. Step files still contain `@` lines that the router tells the model to treat as plain paths (`execute/steps/03` references execute-waves 25,049 B, step 02 references output-format 14,094 B).
- Test evidence: none found for step splitting
- Maturity / limitations: benefit is early-abort and gated-step skipping (`plan` step 08, UI refs), plus lower first-turn cost (-52 KB for execute, -60 KB for plan).
- Architectural consequence: diet reduces *peak up-front* load, not total tokens of a completed run.
- Confidence: high (measured sizes), medium (behavioural claim)

### TOK-06 Subagent prompts are pointer-based but carry heavy fixed payloads
- Classification: Fully implemented
- Path(s): `rcode/workflows/execute-waves.md:132-290`; `plan-spawn-planner.md:35-41,94-108`; `execute.md:699-723`
- Evidence: executor Task prompt inline boilerplate 7,728 B + `@execute-sprint.md` 41,847 B + tdd 7,902 B + summary tpl 2,179 B (+ checkpoints 30,868 B conditionally); STATE/summaries are paths, planner gets a slim digest.
- Test evidence: none found
- Maturity / limitations: `.claude/skills/` enumeration instruction is unbounded.
- Architectural consequence: per-executor fixed ~79-86 KB, multiplied by plans x waves; unchanged on origin/main (`execute-waves.md` identical, 25,049 B).
- Confidence: high

### TOK-07 Agent definitions expand to 20-35 KB each; diet cut ~22%
- Classification: Fully implemented
- Path(s): `rcode/agents/rcode-executor.md:8-13`; `origin/main:rcode/references/agent-core.md`
- Evidence: expanded sizes working -> main: executor 26,266 -> 19,860; planner 35,301 -> 29,509; waleed 31,780 -> 19,264; fatima 28,247 -> 15,913; all 46 agents 949,387 -> 737,158 B (own bytes 131,230 -> 126,797). Shared includes repeated across agents: 492,157 -> 313,328 B.
- Test evidence: none found
- Maturity / limitations: expansion assumed; 46/46 installed agents already equal main's definitions but the repo's `.rcode/references/agent-core.md` is missing (TOK-13).
- Architectural consequence: every council or review panel pays N x ~16-20 KB definitions.
- Confidence: high (sizes), medium (expansion)

### TOK-08 Dangling `@rcode/` includes
- Classification: Partially implemented (fixed on main)
- Path(s): `rcode/workflows/execute.md:511,823,825`; `rcode/agents/rcode-executor.md:12`; `rcode/workflows/autonomous.md:43,44,644`; `new-project.md:945-953`
- Evidence: 21 `@rcode/` refs in working src, 12 in the `.rcode/` mirror, 0 on origin/main. `rcode/` exists only in this repo, so in a consumer project these includes would not resolve (what the harness does with a missing include was not verified).
- Test evidence: none found
- Maturity / limitations: sizes in this audit count them as loaded; real consumers may load less (or silently miss gates).
- Architectural consequence: could be a silent *under*-load, hence a correctness (not cost) risk.
- Confidence: medium

### TOK-09 Council reads the whole state.json
- Classification: Documentation or prompt only
- Path(s): `rcode/workflows/council.md:196-205`
- Evidence: block labelled "Target < 2k tokens output" runs `cat .rcode/state.json` (75,358 B here = ~18.8k tok est). origin/main council.md is byte-identical (32,331 B); `state brief` projections exist (`origin/main:rcode/bin/lib/state-projections.cjs`) and 6 workflows use them, council does not.
- Test evidence: none found
- Maturity / limitations: still open after the diet.
- Architectural consequence: the 9x overshoot of its own budget is paid in the orchestrator and embedded as "Observed context" in every panelist prompt (`council.md:303-330`).
- Confidence: high

### TOK-10 Prompt-only enforcement is active here; deterministic guard is dormant
- Classification: Implemented but insufficiently tested
- Path(s): `rcode/bin/rcode-hooks.cjs:286-288,336-458`; `.claude/settings.json:9-52`; `rcode/templates/settings-hooks.json`
- Evidence: hooks registered in repo settings = block-unregistered-phase-writes, sync-bin, prompt-router, session-start only; global `~/.claude/settings.json` has no `hooks` key.
- Test evidence: none located in this pass
- Maturity / limitations: a user running `/rcode-enable-hooks` would activate them (not done here).
- Architectural consequence: the repeated "never push / never `git add -A` / no attribution" prose is the only guard on this box, so it cannot yet be deleted from prompts.
- Confidence: high

### TOK-11 No measured usage telemetry
- Classification: Not implemented (effectively)
- Path(s): `rcode/bin/rcode-hooks.cjs:739-775`
- Evidence: `cost-track` appends to `.rcode/telemetry/cost.jsonl`; directory absent; hook not in any settings file here. It reads `input.usage` (`:750`); whether any hook event supplies `usage` is Unable to verify.
- Test evidence: none located
- Maturity / limitations: all conclusions in this audit are size-based.
- Architectural consequence: the diet cannot be validated against real token spend.
- Confidence: high

### TOK-12 `~/.claude/agents/rules/**` is 37 non-agent files in the agents directory
- Classification: Unable to verify
- Path(s): `~/.claude/agents/rules/*/*.md` (37 files, 279,214 B; 16 lack YAML frontmatter)
- Evidence: files are rule fragments, not agents; whether Claude Code scans nested dirs for agent definitions is not verifiable here (the 49-agent listing count matches only top-level files).
- Test evidence: none found
- Maturity / limitations: if scanned, they would add 37 bogus listings.
- Architectural consequence: possible listing pollution; low risk observed.
- Confidence: low

### TOK-13 Mixed-version drift: installed agents (v4.19.1) vs repo `.rcode/` mirror (pre-diet)
- Classification: Partially implemented
- Path(s): `~/.claude/agents/rcode-executor.md:8-12` (`@.rcode/references/agent-core.md`); `/home/hanzla/development/rihal-code/.rcode/references/` (no `agent-core.md`); `.rcode/workflows/` (41 of 130 mirror workflows differ from `rcode/workflows/`; no `execute/` or `plan/` step directories)
- Evidence: installed agents 46/46 and commands 117/117 are byte-identical to origin/main; the repo mirror lacks `agent-core.md` (checked with `[ -f ]`), so in this repo the installed executor/planner silently lose that include, while `.rcode/workflows/execute.md` is the monolith (50,780 B).
- Test evidence: none found
- Maturity / limitations: affects dogfood runs in this repo only; consumer installs refresh both.
- Architectural consequence: framework instructions can be partially absent without any error (cost looks lower, behaviour drifts).
- Confidence: high

## Unknowns
- Real provider token counts, cache hit rates, harness system-prompt/tool-schema size, exact listing wrapper text.
- Whether the harness expands `@` inside included files, inside agent definitions and inside `Task(prompt=...)`, and what happens on a missing include.
- Whether `proj-claude` and `installed` same-named agents/commands are de-duplicated in the listing.
- Test coverage of the 3,200-char cap, prompt-router, bash-guard; only `test/token-budget.test.cjs` on main was inspected (named, not run).
- `rcode doctor --tokens` (main, commit c2fb071f) not run; its definition of "fixed per-turn overhead" may differ from the listing sum used here.

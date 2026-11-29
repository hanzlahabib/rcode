# Architecture diagrams (workstream REPO)

All diagrams are derived from files read for `01`, `02`, `03`, `17` (tree: 4.17.0+13 at `c017a1f7`). Node labels cite the source. "LLM" boxes are the host model following Markdown; "CODE" boxes are executable Node/shell that actually enforces something.

## D1. Component diagram (referenced from 02)

```mermaid
flowchart TB
  subgraph EXT["External runtime (not rcode code)"]
    HOST["Claude Code / Cursor / Codex / Gemini / Grok<br/>slash-command loader, Task tool, hook dispatcher"]
    LLM["Host LLM<br/>follows workflow markdown"]
    GIT["git"]
  end

  subgraph SRC["rcode/ (authored source, ~120k md lines)"]
    CMD["commands/*.md (117)<br/>thin wrappers, @-include workflow"]
    WF["workflows/*.md (131)<br/>bash snippets + Task() templates"]
    AG["agents/*.md (46)<br/>subagent system prompts"]
    SK["skills/**/SKILL.md (99)<br/>phrase-activated"]
    REF["references/ (94), templates/ (40), data/intent-table.json"]
  end

  subgraph PROJ["Per-project install (copied by installer)"]
    PCMD[".claude/commands, .claude/agents, .claude/skills"]
    PRC[".rcode/{workflows,references,bin,data,templates,config.yaml,state.json}"]
    PLAN[".planning/{ROADMAP,STATE,MEMLOG}.md + phases/**<br/>PLAN, SPRINT, SUMMARY, VERIFICATION"]
    SET[".claude/settings.json (merged hooks)"]
    GH[".git/hooks/pre-commit (marked block)"]
  end

  subgraph CODE["Executable rcode code"]
    CLI["cli/ (install, update, uninstall, doctor, nuke, ...)<br/>bundled to dist/rcode.js"]
    TOOLS["rcode/bin/rcode-tools.cjs + lib/ (25)<br/>state/phase/roadmap/commit/config/memlog JSON CLI"]
    HOOKS["rcode/bin/rcode-hooks.cjs<br/>13 subcommands; bash-guard is the only blocking one"]
    ROUTER["cli/rcode-slash-router.cjs<br/>Codex / Antigravity prompt hook"]
    DASH["server/dashboard.js :7717 (GET only)<br/>scanner.js read model"]
    ORCH["server/orchestrator.js :7718<br/>PTY launcher, --dangerously-skip-permissions"]
  end

  subgraph HOME["User home"]
    GHOME["~/.claude (global install)<br/>~/.rcode/{decisions.jsonl, logs/, orch-token, orch-history.json}"]
  end

  SRC -- "rcode install (copy + convert)" --> CLI
  CLI --> PCMD
  CLI --> PRC
  CLI --> SET
  CLI --> GH
  CLI -- "--global / postinstall" --> GHOME

  HOST -- "loads" --> PCMD
  PCMD -- "@include" --> PRC
  HOST --- LLM
  LLM -- "Bash: node .rcode/bin/rcode-tools.cjs ..." --> TOOLS
  LLM -- "Task(subagent_type=...)" --> HOST
  HOST -- "hook events (stdin JSON)" --> HOOKS
  SET -. "wires" .-> HOOKS
  HOST -- "UserPromptSubmit (non-Claude)" --> ROUTER
  TOOLS <--> PRC
  TOOLS <--> PLAN
  TOOLS --> GIT
  HOOKS --> PRC
  HOOKS --> PLAN
  GH -- "state sync --from-disk" --> TOOLS
  DASH -- "scan (read-only)" --> PRC
  DASH -- "scan (read-only)" --> PLAN
  DASH -- "fork + token" --> ORCH
  ORCH -- "spawn claude/codex/... in PTY" --> HOST
```

## D2. Sequence: `/rcode-execute 3` end to end (referenced from 03)

```mermaid
sequenceDiagram
  autonumber
  actor U as User
  participant H as Host (Claude Code) [EXT]
  participant HK as rcode-hooks.cjs [CODE]
  participant L as LLM (workflow text) [PROMPT]
  participant T as rcode-tools.cjs [CODE]
  participant S as Subagent (rcode-executor) [PROMPT+EXT]
  participant FS as .rcode/state.json + .planning [DISK]
  participant G as git

  Note over H,HK: SessionStart (earlier)
  H->>HK: session-start (stdin JSON)
  HK->>FS: read state.json, memory chunks
  HK-->>H: systemMessage primer + additionalContext

  U->>H: /rcode-execute 3
  H->>H: resolve .claude/commands/rcode-execute.md, expand @.rcode/workflows/execute.md
  H->>HK: UserPromptSubmit: prompt-router (skips /rcode-*)
  H->>HK: PreToolUse SlashCommand: pre-workflow (warn only)
  H->>L: prompt = command + workflow + references

  L->>H: Bash: rcode-tools init execute 3
  H->>HK: PreToolUse Bash: bash-guard (exit 2 blocks)
  H->>T: spawn node (sync)
  T->>FS: read state, config, phase dir
  T-->>L: JSON {executor_model, plans, phase_dir, ...}
  L->>T: state begin-phase, phase-plan-index, plan check-wave-overlaps, classify-plan
  T->>FS: write state.json (read-modify-write, atomic rename)

  loop per wave (LLM-decided)
    L->>H: Task(rcode-executor, model=...) x N, run_in_background
    H->>S: new subagent context
    S->>T: rcode-tools commit "type(scope): msg" --files ...
    T->>T: validate conventional commit, no AI attribution, no --no-verify
    T->>G: git add <files>; git commit
    H->>HK: PostToolUse Bash: post-commit (warn only)
    S-->>H: result / checkpoint
    H-->>L: completion (or lost: "treat as success via spot-check")
  end

  opt checkpoint
    L-->>U: pause for human verification/decision
    U->>L: answer
  end

  L->>S: spawn rcode-verifier -> writes N-VERIFICATION.md
  S->>FS: write VERIFICATION.md
  L->>L: bash grep status: / falsification: (gate decision is LLM-run)
  alt pass
    L->>T: phase complete 3
    T->>FS: status=complete (no VERIFICATION precheck in code)
    L->>T: state record-execution --plan --tasks --hash
    L->>T: commit "docs(phase-3): complete ..." --files .planning/...
  else missing / unfalsified / fail
    L->>T: phase set-status 3 executed
    L-->>U: STOP, run /rcode-verify-work
  end

  H->>HK: Stop: stop-verify, cost-track, stop
  HK->>FS: append .rcode/telemetry/cost.jsonl, ~/.rcode/logs/token-usage.jsonl
  H->>HK: PreCompact (if compacting): HANDOFF.json + .continue-here.md
  Note over G,FS: user commit touching .planning/ -> git pre-commit -> state sync --from-disk
```

## D3. Phase status state machine (referenced from 03)

```mermaid
stateDiagram-v2
  [*] --> planned: phase add / plan
  planned --> executing: state begin-phase (workflow step)
  executing --> executed: phase set-status executed (verification missing/fail/unfalsified)
  executing --> complete: phase complete (workflow only calls after gate = pass)
  executed --> complete: phase complete after re-verification
  complete --> in_progress: state sync --from-disk, VERIFICATION status != passed
  in_progress --> complete: state sync --from-disk, VERIFICATION status: passed
  planned --> blocked: set-status / add-blocker
  executing --> blocked
  note right of complete
    CODE does not check VERIFICATION.md on
    phase complete or set-status (any enum -> any enum).
    Reconciliation happens only at state sync.
    (phase.cjs:287-345, 445-480; state-lifecycle.cjs:456-520)
  end note
```

## D4. Source-to-runtime file layout (referenced from 01/02)

```mermaid
flowchart LR
  subgraph S["rcode/ (SOURCE, in npm package)"]
    s1["commands/ 117"]
    s2["agents/ 46"]
    s3["workflows/ 131"]
    s4["skills/ 99 SKILL.md"]
    s5["bin/ tools+hooks+lib"]
    s6["references/ templates/ data/ config/"]
  end
  subgraph P["Project install"]
    p1[".claude/commands/rcode-*.md"]
    p2[".claude/agents/rcode-*.md"]
    p3[".claude/skills/rcode-*"]
    p4[".rcode/workflows, references, bin, data, templates"]
    p5[".cursor/rules/rcode/*.mdc"]
    p6[".gemini/rcode, .windsurf/rules/rcode, .antigravity/rcode"]
  end
  subgraph G["Global (~/.claude via postinstall / --global)"]
    g1["commands, skills, workflows, bin"]
    g2["~/.rcode/slash-commands + bin/rcode-slash-router.cjs (Codex/Antigravity)"]
  end
  s1 --> p1
  s2 --> p2
  s4 --> p3
  s3 --> p4
  s5 --> p4
  s6 --> p4
  s1 -. ".md to .mdc" .-> p5
  s2 -. ".md to .mdc" .-> p5
  S --> p6
  S --> g1
  S --> g2
  M["tracked mirror in THIS repo:<br/>.rcode (352 files), .cursor (194)<br/>drifted vs rcode/ (41 workflows differ)"]:::warn
  p4 -.-> M
  classDef warn fill:#fdd,stroke:#c33
```

## D5. Install flow (referenced from 01)

```mermaid
flowchart TD
  A["rcode install [flags] (cli/install.js:354)"] --> B{"--reset w/o --force?"}
  B -- yes --> X1["exit 2"]
  B -- no --> C{"--global?"}
  C -- no --> D["acquire .rcode/.install.lock (wx, PID liveness)"]
  C -- yes --> E
  D -- held --> X3["exit 3"]
  D --> E["wizard / resolveIde / commitPlanning / enableHooks"]
  E --> F["detect existing manifest, upgrade vs refresh message"]
  F --> G["buildInstallPlan (+ --module filter)"]
  G --> H{"--dry-run / --list-files?"}
  H -- yes --> X0["print paths, exit 0"]
  H -- no --> I{"--force-overwrite && !--no-backup?"}
  I -- yes --> J["tar.gz backup of every target file"]
  I -- no --> K
  J --> K{"--force?"}
  K -- yes --> L["sweepStaleInstalledFiles: delete old-manifest files not in plan<br/>(by membership, not hash; .local.* exempt)"]
  K -- no --> M
  L --> M["copyInstallPlanFiles"]
  M --> N{"dest differs?"}
  N -- "same hash" --> N1["skip"]
  N -- "differs, interactive, !nonDestructive" --> N2["buffer conflict, prompt later"]
  N -- "differs, --yes or --force" --> N3["OVERWRITE (no backup unless --force-overwrite)"]
  N -- "differs, --non-destructive, hash != prior manifest" --> N4["preserve + show diff"]
  N1 --> O
  N2 --> O
  N3 --> O
  N4 --> O
  O{"--global?"} -- yes --> P["manifest + skills + native home slash routers, return"]
  O -- no --> Q["dedupe vs ~/.claude/commands"]
  Q --> R["config.yaml / manifest.yaml / state.json"]
  R --> S2["skills + sidebar stub(s), files-manifest.csv (sha256)"]
  S2 --> T["seed .planning/ROADMAP+STATE"]
  T --> U["brain scaffold"]
  U --> V["marked blocks: .gitignore, .git/hooks/pre-commit, CLAUDE.md/AGENTS.md"]
  V --> W["merge hooks into .claude/settings.json (atomic write)"]
  W --> Y["spawn detached: rcode-tools brain pull"]
  Y --> Z["summary + health check"]
```

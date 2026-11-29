# Shared audit brief (all workstream agents)

Repo: /home/hanzla/development/rihal-code (branch fix/first-run, HEAD c017a1f7, dirty tree — DO NOT touch it).
Goal: evidence-driven architecture audit of rcode. Investigation only.

HARD RULES
- READ-ONLY on the repo. Write ONLY the files you own (listed in your task) under docs/audit/rcode-platform/.
- No git add/commit/push/stash/checkout/reset. No pnpm/npm install. No deploys. No network calls except official-docs reading where your task says so. Do not run expensive workloads; running existing `node --test` for a single test file or a `--help`/read-only CLI command is fine.
- Never include secrets/tokens/credentials (do not open ~/.npmrc or .env).
- Gemini CLI hangs on this box: use Read/Grep/Glob/Bash directly.
- Exclude node_modules, dist/, .planning/, temp/ from source metrics unless you are specifically noting them as generated.
- Ground EVERY claim in a file path + line numbers you actually read. If you can't find it, write "Not found / Not implemented" — never assume. Distinguish: (a) what a prompt/markdown instructs an LLM to do, (b) what executable code (cli/, server/, rcode/bin/**) actually enforces, (c) what external runtimes provide, (d) what needs manual intervention, (e) what survives process death.
- Finding format (use this exact block for every material finding):
  ### <PREFIX>-NN <title>
  - Classification: Fully implemented and tested | Implemented but insufficiently tested | Partially implemented | Documentation or prompt only | Experimental | Deprecated | Not implemented | Unable to verify
  - Path(s): file:lineStart-lineEnd
  - Evidence: short excerpt or precise description
  - Test evidence: test file(s) or "none found"
  - Maturity / limitations:
  - Architectural consequence:
  - Confidence: high|medium|low
- Also write a CSV fragment docs/audit/rcode-platform/_fragments/<PREFIX>-capabilities.csv with header: id,capability,classification,path,lines,confidence,notes  (one row per finding).
- Include an "Unknowns" section listing what you could not verify.
- Be concise and dense; no padding. Aim for quality over length.
- Final reply to orchestrator: <=15 lines: files written, top 5 findings, any contradictions/surprises, open unknowns.

---
# Token-efficiency audit addendum (docs/audit/token-efficiency/)
Seed measurements by orchestrator (2026-11-27, bytes; tokens ≈ bytes/4 is an ESTIMATE, label it so):
rcode/agents 83 files 410,444 B; rcode/commands 117 files 51,617 B; rcode/workflows 131 files 1,320,989 B; rcode/references 94 files 705,490 B; rcode/templates 40 files 62,766 B; rcode/skills 437 files 2,486,256 B; .rcode/memory 13 files 40,151 B; CLAUDE.md 8,027 B; AGENTS.md 7,913 B; ~/.claude/CLAUDE.md 9,166 B.
Always-on listings in ~/.claude (name+description only): 133 skills 27,169 chars (102 are rcode-*); 49 agents 9,503 chars; 121 commands 13,004 chars (117 rcode). SessionStart hook `node rcode/bin/rcode-hooks.cjs session-start` emitted 6,427 B; prompt-router emitted 0 B for a trivial prompt. No cost.jsonl exists on this box -> rcode's own cost-track hook has produced NO measured usage here.
Rules: no LLM benchmark runs, no spending tokens on experiments. Measure with wc/scripts only; label measured vs estimated. Write only your owned files. Same finding format/PREFIX rules as above.

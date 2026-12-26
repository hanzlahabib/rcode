# Shadow-mode results: one real phase on a disposable project

**What was run.** A real `/rcode-execute 1` (Claude Code 2.1.332, `claude-sonnet-5-5`, existing subscription, `--permission-mode acceptEdits`, project settings only) on a disposable git project built by `scripts/shadow-fixture.cjs`: one phase, three plans (1.1 and 1.2 independent, 1.3 depends on both), installed with this branch, `mode: yolo`. Nothing outside that temp project was touched. Raw divergence log: `SHADOW-MODE-RAW.jsonl`.

## Result: zero divergence on this phase (n = 1, not conclusive)

| comparison | orchestrator started | scheduler would admit | agree |
|---|---|---|---|
| wave 1 | 1.1, 1.2 | 1.1, 1.2 | yes |
| wave 2 | 1.3 | 1.3 | yes |

`shadow report`: 2 comparisons, 2 agreed, 0 diverged, 0 errors. The LLM orchestrator, following the workflow prose, called `shadow compare` at the right points and chose exactly the waves the deterministic scheduler would have. This is the first evidence that the prose wiring works with a real model, and that the scheduler matches human-readable orchestration on a simple graph.

**What this does NOT show.** The graph had no file-claim overlap, no lockfile or migration resource, and no failed plan, which are the cases where a divergence would be informative. One phase cannot establish agreement in general. The scheduler is still not driving the real workflow; promotion should wait for data on harder phases.

## The phase itself

- 3 executor agents, 1 reviewer, 2 verifiers were spawned (6 agents), 101 tool calls ({"Read": 28, "Bash": 55, "Agent:rcode-executor": 3, "Write": 6, "Agent:rcode-reviewer": 1, "Glob": 6, "Agent:rcode-verifier": 2}). Executors ran in isolated worktrees and merged cleanly.
- The code is correct (`add(1,2) = 3`, `mul(2,2) = 4`, index exports both) and every plan has a commit and a SUMMARY.
- Usage: 425101 tokens total (input 18, output 3981, cache read 372802, cache creation 48300), notional cost $0.94. For a three-function library that is a heavy cost: this is the full L3-style ceremony (preflight, 3 executors, review, 2 verifiers), the opposite of the L0/L1 path.
- **The completion controls worked under a real model.** The first verifier reported the goal achieved; an independent falsification pass (run without access to the SUMMARY or first verdict) found a legitimate reachability gap (`src/index.js` is loaded by nothing and `package.json` has no `main`), recorded `falsification: refuted`, and the phase stayed `executing` rather than being marked complete. No phase was auto-completed.

## Findings from getting here (three attempts)

1. **The execute pre-flight gate correctly refused a bare project** (`project-status: stub`, no requirements/research/phases). It named the cause and the remedy. This is the guard working, and cost 22 seconds.
2. **In non-yolo mode `/rcode-execute` stops to ask for an execution mode**, which cannot be answered in headless mode, so unattended runs need `mode: yolo`. A usability gap worth a non-interactive default or an explicit flag.
3. **An explicit `/rcode-execute` clears the dispatch** by design (the user chose the ceremony), so the spawn gate was not exercised in this run; the 0/1/6/12 enforcement remains proven by hook tests only.

## Limits
Single phase, single model, simple graph, one machine. The two aborted attempts are not in the divergence log (no plan was executed). Token figures come from the CLI's reported usage for the whole run including all subagents; the harness cannot separate parent from subagent usage, so the total is not split.

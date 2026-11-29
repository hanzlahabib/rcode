# Performance roadmap (dependency-ordered)

Date 2026-11-27. Labels: MEASURED / ESTIMATED / PROPOSED as in the audit. Item ids refer to `OPTIMIZATION-BACKLOG.json`. Principle: no change ships with a savings claim until step 0 exists; no step adds agents.

## 1. Dependency order

```
Step 0 measurement:  OPT-00 (A hook payload capture, B doctor --tokens, C authorized pilot)
        |                          |
        v                          v
Release R1 (smallest, below)   OPT-06 usage logger  ->  OPT-13 budget/spawn hook
        |
        v
R2: OPT-03 router enforced, OPT-09 plan tiering, OPT-11 verify run, OPT-07/08 executor payload
        |
        v
R3: OPT-14 context engine (only if exploration cost is measured as material), OPT-15 memory, OPT-18 hooks mux
```

### Step 0: establish measurement (before any claim)
- **A. Live hook payload capture (no model spend beyond one tiny prompt, needs authorization):** confirms whether `usage`, `transcript_path`, Task `tool_response`, PreToolUse-on-Task denial and stderr visibility exist (LAT-16, TOK-11). Output feeds OPT-05/06/13/17 designs.
- **B. `rcode doctor --tokens --json`** for the global and project scope on this box (full profile) and on a minimal reinstall in an isolated HOME. Reconcile with the two static figures already in hand (2,112 vs CHANGELOG 2,113 minimal; 8,043 vs 8,318 full).
- **C. One authorized baseline pilot** per `BENCHMARK-RESULTS.md` section 3 step C (T1, T2 x arms A, B, D, N=1). Fills the first real nulls in `BENCHMARK-BASELINE.json` and the budget placeholders. Requires OWNER AUTHORIZATION; Sonnet 5.5 only.
Exit criterion: `HOOK-PAYLOADS.md` written, baseline JSON nulls for per-task tokens and cache fields replaced by measured values, and one sentence per backlog item re-labelled MEASURED or left ESTIMATED.

## 2. The proposed targets, evaluated against the baseline and REVISED

I was given five numeric targets explicitly (the brief says 7 and elides two with "..."); the other two were not named to me, so I evaluate five and do not invent the missing pair.

| Proposed target | Evidence for feasibility | Verdict | Revised target (to be re-based after step 0) |
|---|---|---|---|
| **-70% bootstrap context** | Minimal profile MEASURED: rcode-attributable turn-0 41,978 to 10,922 B (-74%); total turn-0 78,811 to 47,755 B (-39%) because 36.8 KB is not rcode's (global CLAUDE.md+RTK 10,130, repo CLAUDE.md 8,027, auto-memory 5,718, non-rcode listings ~12,958 chars) | Met for the rcode part, already shipped on main but NOT installed on this box. Infeasible for total turn-0 | "rcode-attributable fixed context <= 11 KB (est ~2.7k tok) on minimal, enforced by the existing CI gate; total turn-0 -39% on this box by reinstall; plus MCP/CLAUDE.md hygiene guidance (outside rcode)" |
| **-80% redundant instructions** | Disk duplication is 38.2% but costs no tokens. Per-run: 143,608 B repeated lines; mechanical categories convertible to code about 43 KB (banner 31,220, INIT guard 4,178, response_language 7,852) = about 30% of repeated-line bytes (ESTIMATED); include repetition already -36% (492,157 to 313,328 B). Safety-critical repeats (push, `--no-verify`, attribution, `git add -A`) cannot go until a registered hook backs them (TOK-10, TOK-18) | Infeasible at 80% | "-30 to -40% of repeated-line bytes by code conversion (OPT-16), plus safety prose shrink only after OPT-05 proves live; measure as bytes of repeated blocks in the loaded closure of plan/execute, not repo-wide" |
| **-50% tokens on routine tasks** | Turn-0 for a typo: 19.7k to 11.9k est (-40%) by profile alone (ESTIMATED). Routine tasks that currently walk plan+execute pay ~5 spawns (202,858 measured tokens, n=1); the router can make L0/L1 0-1 spawns | Plausible for L0/L1 (the share of real prompts that are L0/L1 is UNKNOWN); not for L2/L3 | "L0/L1: >= 50% fewer provider tokens per task vs arm C (full, current chain), with non-inferior acceptance pass rate, measured median over N=5; L2: report, no target; L3: no target (security floor)" |
| **-40% time** | Only measured time: 455 s / 5 spawns (executor 237, reviewer 35, verifier 37, planner+checker 146; n=1). Removing planner, checker, reviewer, verifier for a trivial task leaves the executor: about -48% (ESTIMATED). Hooks and CLI add under 1 s per workflow (MEASURED). Parallelizing independent steps saves about one agent duration (OPT-09/10, unmeasured) | Plausible for L0/L1; L2 about 10-25% (ESTIMATED: concurrency of panel/checker and verifier/falsifier); L3 about 0% by design (human gates and serial waves dominate) | "L0/L1 -40% median wall-clock; L2 -10%; L3 no regression; report seconds, not hook ms" |
| **-60% agent invocations** | Static topology: quick 0; plan 4-6; execute N+3; L0/L1 become 0-1 (-80 to -100%); L2 plan 1-3 and execute N+2 (about -30 to -40%); L3 unchanged by design | Plausible only as a mix; depends on prompt distribution | "L0/L1 >= 80% fewer spawns; L2 >= 30%; L3 0%; mix-weighted result reported from real usage logs (OPT-06), not asserted" |

Cross-cutting correction: all five were stated as relative to an implicit baseline. The baseline must be defined as arm C (current full install, default chain), measured per `BENCHMARK-RESULTS.md`; the unmeasured provider-cache effect can make real billed savings smaller than every byte-based figure here.

## 3. Release plan

### R1: smallest release that materially helps (target: one small PR series, no new agents, no workflow rewrites)
| Item | What | Why in R1 |
|---|---|---|
| OPT-00 A/B | capture and `doctor --tokens` results documented | makes R1's own claims checkable |
| OPT-01 | doctor `--tokens` nudge and docs to reinstall minimal; verify (do not assume) that v4.19.1 postinstall defaults to minimal (CHANGELOG line 8) | -74% rcode turn-0, zero code beyond a nudge |
| OPT-02 | `state brief` in council, pause-work, stats, session-report, diff; bare `state get` defaults to brief; CI lint for raw state dumps | -93% per replaced call (75,358 to 5,031 B); S effort |
| OPT-04 | fix `classify-plan` segment matching | verified bug, S effort, prerequisite for the router |
| OPT-03 (advisory) | `rcode-tools route` printing level and reasons; not yet gating behavior; `/rcode-do` shows it | collects real routing data to tune thresholds |
| OPT-05 | register `bash-guard` and `post-commit` by default at install; add `git add -A|.` rule | closes the dormant-guard gap that blocks every prose cut; correctness before cost |
| OPT-06 | single transcript-based usage logger (if step 0A confirms the fields) | first real telemetry |
| OPT-20 | CI size gate for per-spawn expanded prompt and total-run closure | prevents repeat of the "+10% total bytes" step-file surprise |
Lazy reference loading is already the 4.19 step-file design; R1 adds the measurement that shows whether it helps (OPT-20), not another split. Expected effect of R1 (ESTIMATED, not measured): rcode turn-0 -74% on reinstalled boxes; orchestrator state reads -93% where replaced; no change to spawn topology yet. R1 alone does not touch the dominant cost (spawns); that is R2.

### R2: topology and payload (needs R1 data)
OPT-03 enforced (L0/L1 fast path), OPT-09 plan tiering, OPT-10 verifier||falsifier, OPT-11 `verify run`, OPT-12 SPRINT lint, OPT-07/08 executor payload, OPT-13 spawn/budget hook, OPT-19 autonomous nested-Task fix. Gate: benchmark pilot on T1-T5 shows non-inferior pass rate before enabling by default.

### R3: only if justified by measurement
OPT-14 context engine (gate: exploration turns measured as a material share of tokens), OPT-15 memory selection upgrades, OPT-16 banners/INIT guard to code, OPT-18 hook multiplexer, OPT-17 unbounded-read guard, OPT-21..24.

## 4. Do-not-do list
- Do not add agents or "optimizer" agents; the fix is fewer spawns and more code.
- Do not delete repeated safety prose before the matching hook is registered and proven on a live payload.
- Do not quote "15.3k to 0.9k" or any bytes/4 figure as run cost; quote listing delta and "deferred".
- Do not claim token or time savings in CHANGELOG without a measured row in `BENCHMARK-BASELINE.json`.
- Do not let any mode, flag or budget skip a required gate or a security control (ADAPTIVE-EXECUTION-DESIGN section 6).
- Do not run the benchmark matrix without the owner's written authorization and budget.

## 5. Risks and how each is checked
| Risk | Check |
|---|---|
| Router down-routes risky work | monotonicity and risk-floor property tests; fail-closed on error |
| Hook payload assumptions wrong | step 0A before OPT-05/06/13/17 |
| `@` include semantics differ from assumption | measure real context in the pilot; until then all spawn sizes are upper bounds |
| Savings vanish under prompt caching | measure cache_read in pilot; report billed vs raw |
| Mirror drift hides regressions (4 generations coexist) | OPT-22: regenerate `.rcode/` and `.claude/` from source; run all checks on origin/main extract, not the dirty tree |

## Unknowns
- Share of real prompts that are L0/L1 (decides overall impact); marginal quality of each agent; whether PreToolUse can deny spawns; real provider tokens per anything except the one n=1 run.

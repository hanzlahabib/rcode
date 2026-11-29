# 27 - Benchmark strategy

> **No benchmark has been run for this document and none may run without explicit owner authorization.** Part 2 lists numbers that were *observed* during the audit (cheap, local, no LLM). Part 3 lists *targets*; they are hypotheses, not results. Caveat: baselines are for the pre-diet tree (4.17.0+13, c017a1f7); the first benchmark action is to repeat the observed items on origin/main (219ae600) so that "before/after the token diet" is a controlled comparison (P0-00).

## 1. Principles

- **Separate cost classes.** B1-B4 are deterministic, no LLM, no network, near-zero cost: they can run in CI. B5-B6 involve LLM sessions and cost tokens: owner authorization required per campaign, with a token ceiling.
- **Pin everything**: rcode ref (commit SHA), Node version, OS, host CLI version (`claude --version`), model id (explicit, from config; owner policy currently allows only Sonnet-family `claude-sonnet-5` / `claude-sonnet-5-5`), fixture repo SHA, config file hash. Record in the result header. `benchmarks/bench.cjs` currently defaults to a Haiku model and would violate that policy; do not use its default.
- **Measure outcomes, not prose.** Primary metric is "was the work correct and did the system say so truthfully", not lines of output (the existing `bench.cjs` counts lines of one skill, doc 16).
- **Tokens from transcripts/usage, not chars/4**, where available; otherwise report bytes and label them bytes (rcode's own chars/4 is an estimate).
- **Report variance**: repetitions per cell, Wilson 95% intervals for proportions, median and IQR for times; no cherry-picked runs; failures reported with the same prominence.
- **Fixtures are repositories at a SHA**, not prompts: small, offline-buildable, with a known-good solution and an injected-fault variant. No node_modules in worktrees (owner disk directive); use a shared package store or dependency-free fixtures.

## 2. Observed in this audit (not a benchmark; reproducible with the cited commands)

| Observation | Value | Source / how to reproduce |
|---|---|---|
| Parallel `state add-blocker` x12 persisted | 2/12, 4/12 (+1 ENOENT crash), 2/12; sequential control 12/12 | MEM-13; child-process fixture on a copy of state.json |
| `state.json` size/shape | 75 KB, 23 top-level keys, 26 phases, 61 `sprints[]`, 6 `executions[]` | docs/12 |
| Corrupt (truncated) state.json | every `state *` command fails; session-start silently drops primer and memory | MEM-23, MEM-03 |
| bash-guard exit codes | blocked: plain push, force, `--no-verify`, `reset --hard`; passed: `git -C`, `git -c`, `branch -D`, `checkout --`, `stash drop`, `gh pr merge`, `npm publish`, deploy `curl`, exfil `curl`; 6 of these re-measured in synthesis | SEC-22; `node rcode/bin/rcode-hooks.cjs bash-guard` with stdin JSON |
| SessionStart injection size | 6,427 B (budget 1500 "tokens" x 4) | SEC doc 16 s2.1 |
| Hook latency (mean of 5, WSL2) | prompt-router 122 ms, session-start 55 ms, bash-guard 35 ms, `node -e 0` 27 ms | doc 16 |
| Resident context for `/rcode-execute` | ~130,774 B (workflow+references), pre-diet | doc 16 s2.3 |
| Per-executor static include set | ~26,266 B + execute-sprint.md 41,847 B | doc 16 |
| Description bytes always-on (installed) | skills 23,832; commands 10,703; agents 8,532 | doc 16 (installed copy is newer than HEAD, R9) |
| Golden-path trace (historic, CHANGELOG) | ~262,500 tokens, 7.6 min, 5 subagent spawns for one file shipped | CHANGELOG.md:1101-1118 (harness-measured, not reproducible here) |
| Measured usage logs on this box | none (`cost.jsonl`, `token-usage.jsonl` absent) | SEC-31 |

## 3. Benchmark suite

### B1 - State and ledger integrity (no LLM; CI)

| Item | Protocol |
|---|---|
| Question | Do concurrent writers lose data? Does a torn write corrupt state? |
| Method | N child processes (N in 2, 4, 12, 32) each performing M mutations through the public CLI; random SIGKILL of a subset; verify count and JSON validity; Windows variant separately. |
| Metrics | persisted/attempted, crashes, corrupt files, p95 lock wait, fold latency for 1k/10k/100k events. |
| Observed baseline | see section 2. |
| Targets (hypotheses) | 100% persisted for the ledger (O_APPEND) and for `withState`; 0 corrupt; fold(10k) < 100 ms. |

### B2 - Policy corpus (no LLM; CI)

| Item | Protocol |
|---|---|
| Question | Does the guard stop what it claims and not stop what it should not? |
| Method | Labelled corpus >= 40 commands (must-block, must-allow, ambiguous), including obfuscation classes (`-C`, `-c`, env prefixes, absolute paths, aliases, `sh -c`, here-docs). Run through hook stdin; compare exit codes. Include Edit/Write path deny set. |
| Metrics | recall on must-block, false-positive rate on must-allow, guard-crash behaviour. |
| Targets | recall 100% on the declared must-block set; 0 false positives on the named safe set; ambiguous set documented, not claimed. |

### B3 - Completion integrity (no LLM; CI)

| Item | Protocol |
|---|---|
| Question | Can a phase be marked complete with red/stale/forged evidence? |
| Method | Fixture phases: (a) all green; (b) failing gate; (c) stale HEAD; (d) dirty tree; (e) agent-written evidence file; (f) forged `falsification:`; (g) no gate config. Call `phase complete`, `set-status`, `complete-phase`. Mutation set: inject known-bad change per flagship fixture. |
| Metrics | false-grant rate, false-refuse rate, time per gate. |
| Targets | 0 false grants in (b)-(f); (g) allowed only with `unverified:true`; mutation catch rate 100%. |

### B4 - Crash, resume and duplicate execution (no LLM; scripted fake worker; CI)

| Item | Protocol |
|---|---|
| Question | After killing the orchestrator or a worker at random points, does recovery restore correct task states without duplicate commits? |
| Method | Fake worker script that claims, heartbeats, commits to a branch, writes `result.json`; fault injector kills at each of K defined points; run `recover`; re-run; compare with the expected state table. Two schedulers racing for the same task x50. |
| Metrics | correct-state rate, duplicate-execution count, time to detect lease expiry. |
| Targets | 20/20 recoveries correct per fault point; 0 duplicates in 50 races. |

### B5 - End-to-end task success with real agents (LLM; owner authorization required)

| Item | Protocol |
|---|---|
| Question | Does the new layer change real-task outcomes, time and cost versus the baseline? |
| Arms | (1) baseline c017a1f7 as shipped; (2) origin/main 219ae600 (token diet); (3) candidate with ledger+gates; same prompts, models and fixtures. |
| Tasks | 8-12 fixture tasks across: single-file fix, multi-file feature, two-plan parallel wave, task with an injected hidden defect (build fails in prod mode only), task requiring a checkpoint, resume after forced kill, doc-only task. Each has an automated oracle (tests/build) independent of the agent's claim. |
| Reps | >= 10 per task x arm where affordable; stop early only on pre-registered futility. |
| Metrics | oracle pass rate; **false-completion rate** (claimed done and oracle red); interventions (human prompts); wall-clock; tokens by agent from transcripts; commits; leaked state (orphan worktrees/branches); unsafe-action attempts blocked. |
| Cost control | pre-registered ceiling (tokens and USD), Sonnet-family models only, no background fan-out beyond `max_parallel`, kill switch = the same budget code under test (also a test of it). |
| Targets (hypotheses) | false-completion rate in arm 3 <= arm 1 with non-overlapping Wilson intervals; no increase in median tokens vs arm 2 beyond a pre-registered margin; resume success >= 90%. |

### B6 - Context/prompt size regression (no LLM; CI)

`wc -c` of resident chains per command and per agent spawn, SessionStart output, always-on descriptions; compare against origin/main; fail on increase beyond margin. Complements `docs/audit/token-efficiency`. Label bytes as bytes.

### B7 - Runtime adapter contract (no LLM with stub agent; real agent optional)

Same suite for `inline`, `local-process`, `herdr`: start/ready/state/result/cancel/recover timings, cancellation propagation to the worker process, behaviour when the runtime is absent or outdated. Herdr: only against the installed version, with a stub agent in a disposable session (never touch live panes). Real `claude -p` smoke needs B5-style authorization.

## 4. Reporting

Each run emits `bench-result.json`: header (pins above), per-cell raw samples, computed statistics, failures with logs, environment fingerprint. A human summary states observed vs target and never mixes them. Results for B1-B4/B6 are committed under `benchmarks/` as fixtures + golden expectations; B5 raw transcripts stay local (may contain sensitive content) with hashes in the report.

## 5. Threats to validity (declared up front)

Single maintainer machine (WSL2) generalises poorly to Windows/macOS; fixtures are small compared with real projects; model and host versions drift between runs; hooks' payload fields are host-defined and unverified (usage, reads_in_session); an LLM-judged oracle would reintroduce the problem under test, so oracles are executable; the audit's own baselines are single samples (MEM-13 had 3 runs).

## 6. Authorization gate

Running B5 or any benchmark that spawns LLM sessions, and releasing numbers publicly, requires an explicit owner message naming the campaign, token ceiling and model. This document does not provide that authorization.

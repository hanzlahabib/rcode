# 00 - Executive summary: rcode platform audit

> **CAVEAT (read first).** The audited working tree is **v4.17.0 + 13 commits** (branch `fix/first-run`, HEAD `c017a1f7`). `origin/main` (`219ae600`, **v4.19.1**) is **53 commits ahead** (66 per REPO-01's `HEAD..v4.19.1` count) and contains a token diet, install profiles, `doctor --tokens`, SEO OS, step-file workflows and more. **None of that was audited here**; the separate `docs/audit/token-efficiency` audit covers the prompt-size delta. Consequences: (1) every statement about prompt size, install defaults or workflow shape is **pre-diet**; (2) some findings may already be fixed on main; (3) the roadmap therefore starts with **P0-00 "re-baseline on origin/main"**; (4) measurements taken from the host's installed `~/.claude` copy are post-diet (that copy is newer than HEAD, REPO-01) and must not be mixed with source-tree measurements.
>
> **Spec alignment.** Docs 21 (Scenarios A-G), 22 (Options A-E on the 12 criteria) and 29 (questions 1-26) follow the owner's spec excerpts (`_fragments/SPEC-RECUT.md`); my first cut had reconstructed them and was replaced. The spec has 25 distinct questions; slot 26 of doc 29 reports which findings remain unverified against v4.19.1. **Partial re-baseline (diff-only, nothing executed):** at tag v4.19.1, `state-io.cjs`, `phase.cjs`, `state-lifecycle.cjs`, `orchestrator.js`, `dashboard.js`, `scanner.js`, `uninstall.js`, `execute-sprint.md`, `verify.cjs` are byte-identical to the audited tree; bash-guard, the `.planning/HANDOFF.json` read and the `/rcode-ship` push lines are unchanged; `install.js` and `rcode-tools.cjs` changed and need re-audit (doc 29 Q26).

## 1. Verdict

rcode is **a prompt-and-file methodology (~120k lines of Markdown) plus thin, short-lived Node helpers; it is not a runtime** (REPO-09, RAES-01, RAES-50). Orchestration, scheduling, parallelism, retries, completion judgement and merge logic are text that the host LLM interprets. Executable code provides durable-ish state, a commit validator, advisory hooks, an installer and a dashboard. There is no resident process, no ledger of in-flight work, and no code path that *grants* completion from evidence.

The design instincts are good (reconcile state against artifacts, goal-backward verifier, adversarial falsifier, "SUMMARY is a claim", append-only memlog, JSON-speaking tool CLI). The enforcement is the gap: the repo's own mitigation pattern is "write more prose plus a grep-the-markdown test" (SEC-03: commit `c017a1f7` changed five Markdown files and zero code files).

## 2. Recommended direction (decided by the orchestrator; justified from evidence)

**Option B, evolving toward E.** Keep the file-based framework. Fix P0 correctness first. Then add a small local execution layer in Node on the existing `rcode-tools` helpers: per-run append-only JSONL ledger, leases, a ready-queue scheduler with admission control, and a verifier gate that *runs* gate commands and records exit codes. Herdr is an **optional** runtime adapter using its structured agent API (not `send-keys`); a local process adapter is the default; Project OS is an optional adapter via MCP/outbox. No CrewAI, no SQLite/Redis. Prompts stay for methodology, personas and planning prose; code owns state transitions, scheduling, ownership claims, gates, budgets, policy checks. Never rebuild Herdr's session manager, the host's agent loop, or a vector DB. Full reasoning: docs 22, 23, 25.

Why not the others *now* (option names per spec, doc 22): **A** (improve prompts) cannot fix lost updates or ungated completion, which are code defects; **C** (Herdr-powered) leaves state, scheduling and verification unbuilt, relies on screen-derived state and an unverified licence, and fits better as an optional adapter; **D** (independent runtime platform) is a daemon rewrite while P0 bugs still corrupt the state it would trust and a single maintainer cannot run it; **E** (hybrid platform) is the destination but needs B's ledger, gates and adapter contracts first. Scores: B 49, A 40, E 39, C 31, D 29 of 60; E becomes justified only when the escalation triggers in doc 22 trip.

## 3. Top conclusions (each traces to findings)

1. **Parallel state is unsafe today.** Measured: 12 concurrent `state add-blocker` writers persisted 2-4 of 12, silently (MEM-13; code re-read: lock is check-then-create, wraps only the write, fixed tmp name, `execSync('sleep')`). Every parallel-wave claim depends on convention ("orchestrator owns state").
2. **Completion is an honor system.** `phase complete` and `phase set-status` never read VERIFICATION.md (SEC-02, RAES-11); the `falsification: upheld` stamp is plain text; no gate captures an exit code, test output or HEAD (SEC-01). "Agent says done, build is red" is likely undetected (doc 13 section 5).
3. **Raees is a prompt, and nothing recovers a dead parent.** The persona has no Task tool (RAES-01); `server/orchestrator.js` is a PTY launcher that maps exit code 0 to board status `done` and accepts client-written `done` (RAES-12); the interrupted-agent detector is dead code (RAES-04); resume reads a path nobody writes (MEM-11).
4. **Guardrails are best-effort and partly self-contradictory.** bash-guard is bypassed by `git -C`/`-c`, `branch -D`, `gh pr merge`, `npm publish`; the push "approval" is a self-typable env prefix; `/rcode-ship` pushes without approval and collides with its own guard (SEC-22, SEC-23); the dashboard launches agents with skip-permissions and no Host check (SEC-24).
5. **Herdr has a structured agent API that rcode ignores** (`agent start/prompt --wait/wait`, hook-reported state; RT-02) while the skill still keystroke-injects and screen-scrapes (RT-01); Project OS has no integration at all but its tool schemas (idempotencyKey, separate verify, `changes_since`) fit an outbox adapter (RT-13/14).

## 4. Finding statistics (merged matrix, 170 IDs, no collisions)

| Classification | Count |
|---|---|
| Partially implemented | 63 |
| Documentation or prompt only | 41 |
| Implemented but insufficiently tested | 32 |
| Not implemented | 21 |
| Fully implemented and tested | 8 (+2 "Fully implemented") |
| Unable to verify / Experimental | 2 / 1 |

Reading: 41 prompt-only plus 21 not-implemented against 10 fully implemented. Tests mostly assert that files exist or that Markdown mentions a gate; no test spawns a workflow, and concurrency/locking/resume have none.

## 5. Verification performed by the synthesis agent (independent of workstream agents)

| # | Claim | Finding | Result | How |
|---|---|---|---|---|
| 1 | state writes lose updates | MEM-13 | confirmed: lock is `existsSync` then `writeFileSync` (no `wx`), covers only the write; `record-execution` does read-mutate-write outside it | read `state-io.cjs:185-241`, `state-decisions.cjs:99-111` |
| 2 | `phase complete` ignores VERIFICATION | SEC-02 | confirmed: `complete` sets status after only an earlier-phase warning; `set-status` checks enum membership only | read `phase.cjs:287-345, 445-480` |
| 3 | Raees cannot spawn | RAES-01 | confirmed: `tools: Read, Write, Bash, Grep, Glob`; grep for Task/Agent in all agent frontmatter: none | read + grep |
| 4 | PTY exit 0 means `done` | RAES-12 | confirmed: `exitCode===0 -> 'done'` then `setTaskOverride(storyId,'done')`; `/api/task-status` accepts client `done` | read `orchestrator.js:680-695, 765-780` |
| 5 | bash-guard bypasses | SEC-22 | confirmed by execution: exit 2 for `git push origin main`; exit 0 for `git -C . push`, `git -c core.x=1 push`, `RCODE_PUSH_OK=1 git push`, `git branch -D main`, `gh pr merge` | ran hook with stdin JSON |
| 6 | Herdr structured API exists, skill uses send-keys | RT-02, RT-01 | confirmed: `herdr 0.9.5 agent {start,prompt --wait,wait,explain,...}`; skill lines 45,89-90,105,109 use `send-text`/`send-keys` | `herdr agent --help`, grep |
| 7 | HANDOFF path mismatch | MEM-11, RAES-54 | confirmed: resume-work.md:87 reads `.planning/HANDOFF.json`; pause-work.md:4,117 and pre-compact (`rcode-hooks.cjs:524`) write `.rcode/HANDOFF.json` | grep |
| 8 | dead interrupted-agent detector | RAES-04 | confirmed: `rm -f` (execute-sprint.md:164) immediately before `if [ -f ... ]` (165) | read |
| 9 | ship vs guard | SEC-23 | confirmed: ship.md:169,174 run `git push`; `RCODE_PUSH_OK` appears only in rcode-hooks.cjs | grep |
| 10 | no branch check in commit | SEC-03 | confirmed: no protected-branch logic in `cmdCommit` region (grep) | grep `rcode-tools.cjs:1164-1300` |
| 11 | schema-drift never blocks | SEC-06 | confirmed: `blocking = Boolean(opts.block) && drift`; `--block` only from argv | read `verify.cjs` |
| 12 | Project OS contract | RT-14 | upgraded from inferred to **schema-verified for 5 tools** (loaded tool schemas, made no calls): `idempotencyKey` on writes, `task_finish` carries evidence + follow-ups, `task_add_verification_evidence` moves verification to PENDING, `task_verify` is a separate manager call, `changes_since` is cursor-based | tool schemas |
| 13 | resolve-model quality branch | RAES-24 | partially confirmed: `QUALITY_AGENTS` keys are `rcode-`-prefixed; un-prefixed id behaviour taken from doc 05 (not re-run) | read `rcode-tools.cjs:2893-2903` |

## 6. Reconciliations (contradictions between workstream docs and how I resolved them)

| # | Contradiction | Resolution |
|---|---|---|
| R1 | Persistence: docs 04/08 say "SQLite or JSONL"; doc 12 recommends JSONL | **JSONL.** `node:sqlite` is absent/experimental on `engines >=18`; a native module adds install risk to an npx installer; volume is hundreds of events per run (doc 12 option 3). |
| R2 | MCP: doc 20 C7 "Avoid building an MCP/tool layer" vs doc 14 "build a local stdio server, later" | Compatible once scoped: no hosted/bespoke tool layer (ADR 0003 stays draft); a thin read-mostly stdio wrapper over `rcode-tools` is P4-01, optional, after the JSON envelope exists (P1-02). |
| R3 | Herdr licence/source: doc 20 cites AGPL-3.0 (secondary sources, one repo of several forks); doc 09 used herdr.dev docs and the local 0.9.5 binary | **Unresolved.** Treated as AGPL-risk: external-process integration only, no vendored code, owner verifies the canonical repo's licence before P3-03 ships. |
| R4 | Codex subagents: docs 05/06/19 repeat install.js's "Codex has NO subagent concept"; doc 20 says Codex docs describe subagents | **Unresolved**, not load-bearing for this roadmap. Verification task folded into P4-03. |
| R5 | "Is server/orchestrator.js the Raees orchestrator / rcode's runtime adapter?" doc 19/20 treat it as the only runtime adapter; doc 04 says it is a launcher | Both true at different levels: it is a **PTY session launcher** with no task graph (RAES-02); it is a reusable *substrate* for a local adapter, not Raees. ADR 3 and 23 treat it that way. |
| R6 | Project OS: doc 10 "inferred from names only (no calls)" vs now-available schemas | Schemas read (no tool called). Five tools verified (row 12); the remainder stays inference. |
| R7 | Skill prose contradiction: RAES-14 (Overview "no Task() call" vs Output Format "spawn via Task()") | `agents/rules/orchestrator/contract.md:3-6` is the controlling statement; collapse to one contract (P3-07 scope). |
| R8 | Counts: README 45 agents/96 skills/130 workflows/4.9.0; SKILLS_INDEX 91; doc 18 "47 entries"; "83 files" | 46 agent definitions + 37 rule files = 83; 47 = 46 + `rules/` dir; skills 99, commands 117, workflows 131 (REPO inventory, `facts.cjs`). README/index are stale (PROD-01). |
| R9 | Pre-diet vs post-diet size: doc 16 measures source (pre-diet); doc 05/06 observe `~/.claude` rewritten agents (post-diet) | Never compare across; any size claim in 22-29 cites the source tree and says pre-diet. |
| R10 | `state sync` and completion: doc 03 says sync "downgrades"; doc 13 says it only downgrades on `status != passed` and merely flags self-certified passes while *promoting* a passed report to complete | Same facts, different emphasis; doc 13/RAES-11 wording used. |
| R11 | Cost telemetry: doc 16 says hooks probably no-op if Stop payload lacks `usage`; doc 17 "Unable to verify" | Single evidence: no `cost.jsonl` exists on this box despite heavy use. Treated as "probably dead telemetry, unproven" and replaced by a transcript-reading logger in P1-07. |
| R12 | Model strings: doc 09 notes skill hardcodes `--model sonnet`; owner policy requires explicit Sonnet 5.5 ids | Adapter passes explicit model ids from config; owner policy is configuration, not code (P3-06). |

## 7. Unknowns that affect the decision

- Which findings survive on origin/main (P0-00).
- Whether Claude Code delivers hook `additionalContext`/stderr to the model and whether Stop payloads carry `usage` (external; affects advisory hooks and cost).
- Claude Code subagent isolation and `isolation: worktree` crash behaviour; Herdr live behaviour (`agent start/prompt --wait`, events) was only help-verified.
- Real failure rates of LLM-run waves (no telemetry exists).
- Herdr licence; Codex subagent status; Windows behaviour of hooks and `sleep`.

## 8. Document map

01-03 repository, architecture, lifecycle | 04-06 Raees, agents, skills | 07, 11, 12 memory, concurrency, durable state | 08 workflow engine | 09-10, 14 runtime/Herdr, Project OS, MCP | 13, 15, 16 quality gates, security, cost | 17-20 observability, SDK, OSS product, competitors | **21-29 this synthesis** (workflows, options, target architecture, contracts, ADRs, roadmap, benchmarks, risks, final answers) | `capability-matrix.csv`, `proposed-backlog.json`, `evidence-index.md`.

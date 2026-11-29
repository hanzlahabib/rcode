# 28 - Risks and blockers

> Caveat: pre-diet tree (4.17.0+13); main (v4.19.1) not audited. Likelihood/Impact: H/M/L, judgement. "Blocker" = must be resolved before the dependent task can start. Task IDs: doc 26.

## A. Blockers (decisions or facts that gate work)

| ID | Blocker | Gates | Resolution owner |
|---|---|---|---|
| BL-1 | Findings not re-baselined on origin/main (53 commits ahead) | every P0/P1 scope | P0-00 (audit owner) |
| BL-2 | Owner decision: default behaviour changes shipped to consumers (completion guard, bash-guard fail-closed/approval files, dashboard view-only default, installer backup-on-overwrite) | P0-02, P0-04, P0-06, P0-07 | owner |
| BL-3 | Herdr canonical repo and licence unverified (AGPL claim from secondary sources; forks exist) | P3-03 | owner |
| BL-4 | Permission to run project commands as gates (`gate run`) and to define default gate sets per project type | P2-01 | owner |
| BL-5 | Which findings survive on main: only a diff-based partial re-baseline exists (doc 29 Q26); `install.js` and `rcode-tools.cjs` changes and new state writers are unaudited | P0-00 scope | audit owner |
| BL-6 | Upstream-notice/legal review for ported BMAD-derived skills; owner policy ("never name inspiration sources") conflicts with MIT notice duty (PROD-09) | P4-04 | owner + counsel |
| BL-7 | npm publish path is manual and unattested; CI publish needs token/provenance setup and edits `.github/workflows` (repo rule: confirm first) | P4-04 | owner |
| BL-8 | Token spend authorization for LLM benchmarks | P4-07 (B5) | owner |

## B. Technical risks

| ID | Risk | L | I | Evidence | Mitigation (task) |
|---|---|---|---|---|---|
| R-1 | New code that launches processes (local adapter) widens the attack surface and is the first rcode code to start agents | M | H | RAES-03, SEC-24 | permission profiles, no skip-permissions default, env allowlist, contract suite, off by default (P3-02) |
| R-2 | Completion guard blocks legitimate projects with no verification flow or flaky gates | H | M | SEC-05, doc 13 s6 | `unverified:true` degrade, `workflow.completion_guard` flag, per-gate `required_for`, flake policy (retry count recorded) (P0-02, P2-01) |
| R-3 | JSONL ledger unsafe on NFS/SMB; Windows `O_APPEND` semantics; large runs slow folds | M | M | docs/12 | document support matrix, snapshot/compaction event, escalation trigger to SQLite/daemon (doc 22) (P1-01) |
| R-4 | Lease/heartbeat false expiry duplicates work | M | H | MEM-24 | idempotency key + commit-presence check before restart; TTL generous; claim files O_EXCL (P1-03) |
| R-5 | Prompt/code drift returns: workflows call subcommands that do not exist or gate variables never assigned | H | M | RAES-60, #465 baseline of 15 drifts | gate-variable lint, cli-subcommand parity extended to new subcommands (P0-10) |
| R-6 | Fail-closed bash-guard blocks the owner's own workflows (merge-strategy `reset --hard`, ship) | H | M | MEM-19, SEC-23 | fix contradicting prose in same change; legacy token flag one release (P0-04) |
| R-7 | Installer changes (backup/sweep/uninstall) cause user-visible regressions across 8 IDE layouts, Windows untested | M | H | REPO-05/06/07 | extend install-matrix, dirty-tree tests; Windows CI exercise of hook shape (P0-06) |
| R-8 | Hooks fail open, host payload fields (`usage`, `reads_in_session`) may not exist; advisory output may be invisible to the model | M | M | REPO-12, SEC-31 | do not rely on hooks for correctness; put checks in `rcode-tools`; live payload capture task folded into P1-07 |
| R-9 | Herdr API drift (docs-reported events; `events_lost`, no replay; Gemini/Cline less tested; integration outdated v7<v11) | M | M | RT-08, doc 09 | version/protocol gate, local fallback, liveness hint only (P3-03) |
| R-10 | Project OS tool semantics beyond the 5 verified are inferred; `APPROVAL_REQUIRED` flow, claim locking across agents unknown | M | M | RT-14 | start with claim/note/evidence/finish only; park on APPROVAL_REQUIRED; fake-MCP contract tests (P3-05) |
| R-11 | Mirror/dogfood drift: repo's own agent runs stale `.rcode` copy; fixes appear untested in practice | H | M | REPO-02 | gate drift in CI or stop tracking mirror (P4-05) |
| R-12 | Dashboard hardening breaks the xterm panel/offline use or the owner's workflow | L | M | REPO-08 | feature flags, Host allowlist configurable (P0-07) |
| R-13 | Single maintainer: ~45 tasks exceed bus factor 1 capacity | H | H | REPO-04 | M1 scope (9 tasks) first, parallel agents with disjoint file ownership per owner directive, stop after M1 to reassess |
| R-14 | Scope creep into E (daemon/SQLite) before triggers trip | M | M | doc 22 | explicit escalation triggers; non-goals list in doc 23 |
| R-15 | Memory fence/secret scan false positives or truncation degrade useful context | L | L | MEM-04/09 | allowlist, metrics in B6 (P0-11) |

## C. Product / OSS risks

| ID | Risk | L | I | Evidence | Mitigation |
|---|---|---|---|---|---|
| R-16 | Claude Code natively ships skills, subagents, hooks, plugins, workflows, agent teams: the generic persona/workflow layer is commoditised | H | H | doc 20 s5 | differentiate on state machine, evidence-gated completion, ledger, drift/memory, multi-host JSON control plane; plugin packaging spike (P4-02) |
| R-17 | Support overclaim (Gemini, Codex, Antigravity) damages credibility | H | M | PROD-02 | support-tier table, remove dead options (P4-03) |
| R-18 | "Multi-agent" and "45 agents" positioning contradicts "not a multi-agent framework" | M | M | PROD-03 | retitle: specialist subagent definitions + deterministic CLI state (P4-04) |
| R-19 | Licence/attribution defect for ported content; AGPL contamination if Herdr code were vendored | M | H | PROD-09, doc 20 C16 | ship notices; external-process-only for Herdr; owner/legal review |
| R-20 | README/version/count drift (v4.9.0 vs 4.17.0 vs tags 4.19.1) erodes trust in a "memory that does not go stale" product | H | M | PROD-01, REPO-01 | generate README facts at release; CI check version==tag==README (P4-04) |
| R-21 | Supply chain: manual npm publish with global postinstall writing to `~/.claude` | L | H | SEC-27 | CI publish with provenance, `--ignore-scripts` documented, checksum of bundle (P4-04) |
| R-22 | Prompt-injection through repo content (`.rcode/**`, `.planning/**`) on cloned third-party repos is outside the stated threat model | M | H | SEC-20, SECURITY.md scope | fence envelope, hook pin to installed version or manifest hash, document trust boundary (P0-11, SEC-21 follow-up) |

## D. Open unknowns that could change the plan

1. Which findings are already fixed on main. 2. Whether Stop/hook payloads carry `usage`/`changed_files` (cost telemetry may be dead). 3. Claude Code subagent isolation and `isolation: worktree` crash/cleanup behaviour (affects B). 4. Herdr live semantics of `agent prompt --wait` and `events.subscribe` (help-verified only) and its licence. 5. Codex subagent support status. 6. Windows hook execution (`sh -c`, `sleep`). 7. Real failure rates of LLM-run waves (no telemetry). 8. DNS-rebinding exploitability of `/api/orch-token`. 9. Remaining ~30 Project OS tools and their approval semantics. 10. Real time-to-first-value (never measured).

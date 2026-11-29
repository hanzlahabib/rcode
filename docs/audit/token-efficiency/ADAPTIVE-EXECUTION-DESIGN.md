# Adaptive execution design: L0-L3 levels and FAST/BALANCED/DEEP/AUTO modes (PROPOSED)

Date 2026-11-27. Goal: spend orchestration only where the task needs it, with a deterministic router (no extra LLM call) and an invariant that security and authorization controls are never bypassed. Nothing in this file is implemented. Evidence labels: **EXISTS** (verified in code), **PROPOSED**.

## 1. What exists today (verified)
- `classifyScope(input)` (`rcode/bin/rcode-tools.cjs:1716-1763`): returns `ticket|feature|phase|initiative|drift` from regexes and prompt length; used by `/rcode-do` routing. Weaknesses read from the code: any text over 300 chars becomes `phase` and over 800 chars `initiative` (a verbose bug report over-escalates); the words `sprint`/`phase`/`epic` force `phase`; `add|build|create|design` force `feature` even for a one-line edit. No file count, path, or risk input.
- `classify-plan` (`rcode-tools.cjs:2228-2262`, issue #1021): picks the executor persona from a plan's `files_modified`. **Known bug, reproduced by me:** `f.includes('ui')`/`'api'`/`'db'` are substring tests, so `scripts/build.cjs` returns `frontend`/`rcode-haitham` ("b-ui-ld"); the same pattern misfires on `guide`, `suite`, `quiet`, `capital`, `rapid`. Impact today: wrong persona only. Impact if reused as a router: wrong level. Therefore the router must NOT reuse its output; it reuses only the idea (path rules in code) and fixes matching to path segments/extensions.
- Existing effort gates (EXISTS, prose-run): `plan --tier trivial|small` skips research and verify; `plan-effort-tier.md` auto-skips verify for a single clean sprint; `--no-panel`; revision cap 1 (yolo) / 3 (guided); `research_by_default: false` (`rcode-tools.cjs:604`); council scorer min 1 / max 3-4 (`council-panel.cjs:32-37`).
- Deterministic safety hooks (EXISTS, mostly unregistered here): `bash-guard`, `post-commit`, `pre-edit` (`rcode-hooks.cjs`; TOK-10). `NEVER_BREAK` set keeps `bash-guard`, `pre-tool-use`, `pre-edit`, `pre-workflow` from being auto-disabled by the crash breaker (`:1252-1256`).

## 2. Router: `rcode-tools route` (PROPOSED)
Pure function over observable facts, JSON out, p95 target below 60 ms (CLI floor measured 35-60 ms):
```
route --prompt "<text>" [--files a,b,c] [--diff] [--mode auto|fast|balanced|deep] [--phase N]
-> { level: "L0".."L3", mode, floor: "L?", reasons: [..], risk_signals: [..],
     caps: { spawns, panel, checker, reviewer, verifier, falsifier, research },
     gates: [..required..], context_profile: "minimal|standard|full", budget_ref }
```
Inputs, all deterministic: (1) explicit file list from the prompt (`path/like.this` tokens), SPRINT `files_modified`, or `git diff --name-only`; (2) file count and directory spread; (3) path risk table; (4) keyword table with word boundaries; (5) change-shape signals (deletes, renamed exports, dependency manifest or lockfile edits, test deletions); (6) `classifyScope` output as one weak input; (7) config mode.

### 2.1 Risk table (floor = L3, cannot be lowered by mode or flag)
Path segments or extensions matched on whole segments (split on `/ . - _` and camelCase), never substrings: `auth, authn, authz, login, session, oauth, jwt, password, secret(s), token(s), credential(s), crypto, permission(s), rbac, acl, policy, policies, rls, payment(s), billing, stripe`; `migration(s)`, `*.sql`, `schema.prisma`; `.env*`; `.github/workflows/*`, `Dockerfile*`, `docker-compose*`, infra/terraform; dependency manifests and lockfiles; `rcode/bin/rcode-hooks.cjs`, `.claude/settings*`, install code (the guard layer itself). Keywords with word boundaries: `security, vulnerability, cve, injection, xss, csrf, authz, privilege, production, prod, deploy, release, rotate, revoke, delete data, drop table`. Table lives in one reviewed data file (`rcode/data/risk-table.json`, PROPOSED) with tests.

### 2.2 Level rules (first match from the top wins; evaluate L3 triggers first)
| Level | Trigger (all deterministic) | Meaning |
|---|---|---|
| **L3 DEEP-REQUIRED** | any risk-table hit; or files > 10; or scope in `phase|initiative`; or multi-sprint plan; or classifier error/unknown input shape (fail closed); or a prior verifier failure in this phase | full existing pipeline, all gates |
| **L2** | 4-10 files, or 2+ top-level directories, or new files plus tests, or scope `feature` with no risk hit | single-sprint plan, checker, executor(s), verifier; reviewer if diff over a threshold or any public export changed |
| **L1** | 1-3 files, one module, scope `ticket` or small `feature`, no risk hit, a verify command exists | no plan files; inline implementation (the `/rcode-quick` path, 0 spawns) plus deterministic `verify run`; at most 1 reviewer spawn if the diff touches an exported symbol |
| **L0** | read-only question, or at most 1 file and the change is doc/comment/text/config-value (extension `.md|.txt|.rst`, or comment-only diff), no risk hit | inline, 0 spawns, no plan, no state writes beyond the commit |
The levels are advisory thresholds to be tuned on the benchmark fixtures; the numbers (3, 10) are placeholders until `BENCHMARK-RESULTS.md` data exists (PROPOSED).

### 2.3 Never-downgrade rule
Risk signals only escalate. A mode, a flag, or the user can raise the level; nothing can set it below `floor`. The classifier never infers L0/L1 from absence of information: unknown file list for a non-read-only prompt means L2 minimum, and an exception inside the router returns L3 with `reasons: ["router_error"]`.

## 3. Mapping existing workflows to levels
| Workflow | L0 | L1 | L2 | L3 |
|---|---|---|---|---|
| `/rcode-do` (router) | answer inline | route to quick path | route to plan (tier small) | route to plan+execute full; `drift` stays `/rcode-feature-drift` |
| `/rcode-quick` (0 spawns, 29.8 KB instructions) | yes | yes | no (escalates) | no |
| `/rcode-plan` | not used | not used | `--tier small`: planner + checker, panel only on domain risk | full: planner, panel (waleed+fatima), checker, revision loop |
| `/rcode-execute` | n/a | n/a | N executors + verifier (+ reviewer on diff threshold) | N + reviewer + verifier + falsifier (N+3 today) |
| `/rcode-code-review` (1 spawn) | optional | optional | yes | yes, required |
| `/rcode-verify-phase` | n/a | deterministic `verify run` only | verifier | verifier + falsifier |
| `/rcode-council` | not used | not used | scorer min panel | scorer max panel, Round 2 per existing rules |
| `/rcode-autonomous` | n/a | n/a | per phase | per phase; classify EACH phase, never the whole run once |
| `/rcode-new-project` | n/a | n/a | 1 researcher for known stack | 4 researchers + synthesizer + roadmapper + review |

## 4. Escalation triggers during a run (PROPOSED)
Level can only increase mid-run, recorded in state (`run.level_history[]`):
- verify fails twice for the same task;
- diff touches a risk path not present in the plan's `files_modified`;
- changed-file count exceeds the plan's by more than 50% or crosses 10;
- a new dependency, a deleted test, a weakened assertion, or a skipped hook is detected;
- checker or reviewer reports a blocking finding;
- budget breach of a REQUIRED gate (see `TOKEN-BUDGET-DESIGN.md`).
De-escalation is never automatic.

## 5. Modes as real runtime behavior
A mode changes four concrete knobs: spawn caps, gate set, context profile, and escalation behavior. It is resolved by `route` and read from `.rcode/config.yaml` (`execution.mode`) or `--mode`.

| Mode | Level selection | Spawn caps | Gates | Context profile | Escalation |
|---|---|---|---|---|---|
| FAST | `min(classifier, L1)` unless floor says L3 | 0 at L0/L1; floor level keeps its own caps | deterministic gates (hooks, `verify run`, schema checks) plus all mandatory security gates; optional LLM gates skipped | minimal (L0 injects 1-line primer only; no panel, no research) | auto-escalates to the floor on any trigger and tells the user |
| BALANCED (default for interactive) | classifier result | level caps as in section 2.2/3 | level gate set | standard (state brief, ranked memory within cap, `context pack` if available) | asks the human (`AskUserQuestion`) before escalating by more than one level |
| DEEP | `max(classifier, L2)` | full caps of the level; falsifier and panel enabled at L2 | all gates including falsifier and reviewer | full (context pack plus prior summaries on large-context models) | pre-escalated |
| AUTO | classifier result with budget awareness | level caps shrunk only for OPTIONAL spend as the budget nears limits | level gate set; required gates are never dropped | standard, drops to minimal for optional spawns near budget | auto-escalates per section 4, never auto-de-escalates; unattended runs pause rather than skip |
AUTO is the intended unattended default and is the only mode allowed in `/rcode-autonomous`; BALANCED/FAST/DEEP are user-pinned.

### 5.1 How the caps become real (honest limits)
Today spawn counts are prose (LAT-01). Enforcement tiers, weakest to strongest:
1. Prompt: workflows read `route` JSON and obey `caps` (same strength as today; bounded by LLM compliance).
2. State: each spawn increments a counter via `rcode-tools budget spend --kind spawn`; the workflow aborts when `route` says over cap (LLM must call it; fails soft).
3. Hook (strongest, **VERIFY FIRST**): a PreToolUse hook on the Task/Agent tool reads the counter and exits 2 to deny an over-cap spawn. This depends on a live payload capture showing that PreToolUse sees the Task tool and `subagent_type` (OPT-00; UNVERIFIED). Required gate spawns (verifier, falsifier, reviewer at L3) are always allowed through; the hook only denies OPTIONAL spawns.

## 6. Invariant: security and authorization are never bypassed
1. `bash-guard` (push, force-push, `--no-verify`, `reset --hard`, `clean -f`, destructive `rm`), attribution checks and the human-approval rule for every `git push` apply at every level and mode. Prerequisite: register them by default at install (OPT-05); until then the prose rules in CLAUDE.md remain the only guard and must not be trimmed.
2. Any risk-table hit forces L3 and, in addition, requires the security reviewer path (`rcode-security-auditor`/`rcode-security-adversary` or the `rcode-auth-audit` skill) as a REQUIRED gate for that level. FAST cannot waive it.
3. Falsifier independence (it must not read SUMMARY/VERIFICATION) is preserved at L3.
4. Human gates that exist for safety (UAT gate, review-blocking findings, checkpoint pauses) are never auto-answered by any mode, including AUTO.
5. Router fails closed (L3) on error or unknown input; `reasons[]` is always printed so a human can see why a level was chosen.
6. `--fast` on a risky change does not error, it clamps to the floor and says so.
7. Waived or skipped gates are written to the phase's VERIFICATION record as `waived: <gate> by <user|policy>`; nothing is skipped silently.
8. Level choice does not change who may push or merge (still human only), what may be committed (specific files only), or secrets handling.

## 7. Testing the router (PROPOSED)
Table-driven fixtures: for each level at least 10 prompts + file lists, including adversarial ones (`scripts/build.cjs`, `docs/guide/auth.md`, a long bug report, a README typo plus a lockfile change, a migration hidden in a "small fix"). Properties to test: (a) risk hits never yield below L3 regardless of mode; (b) adding a file to the input never lowers the level (monotonicity); (c) router errors yield L3; (d) segment matching does not fire on `build`, `guide`, `suite`. A mis-route rate target is set only after the first real prompts are collected; none is claimed.

## Unknowns
- Real distribution of user prompts across levels (decides the overall saving).
- Whether PreToolUse can deny Task spawns; whether hook stderr reaches the model.
- Correct thresholds (files, diff size) — placeholders until benchmark data exists.
- Whether reviewer-on-diff-threshold is worth its tokens (marginal value unmeasured).

# rcode platform audit: consolidated report for an external principal architect

Prepared 2026-11-27. Audience: a principal architect with no access to the repository. Everything needed to judge the argument is in this file; evidence IDs (for example `MEM-13`) refer to a 170-row finding matrix that exists in the full audit set but is not required to follow the argument. No secrets, tokens or credentials appear in this report or were opened during the audit.

Labels used throughout:

- **VERIFIED-HERE**: re-read from source or re-executed by the author of this consolidation (not only by workstream agents).
- **per <doc>**: taken from a workstream document, not re-verified in this pass. Doc numbers refer to the audit set (01-29), listed in section 11.
- **MEASURED / ESTIMATED / PROPOSED**: for numbers. MEASURED means produced by `wc`, a script, or a recorded execution. ESTIMATED means derived (bytes/4 for tokens, prose-derived spawn counts, extrapolation from n=1). PROPOSED means a target with no baseline.

---

## 1. Executive verdict and recommended direction

### 1.1 Verdict

rcode (npm package `@hanzlaa/rcode`, MIT, single maintainer) is **a prompt-and-file methodology (about 120,000 lines of Markdown) plus thin, short-lived Node helpers. It is not a runtime.** Orchestration, scheduling, parallelism, retries, completion judgement and merge logic are text that a host LLM (Claude Code, Cursor, Codex and others) interprets. Executable code provides durable-ish state files, a commit validator, advisory hooks, an installer, a read-only dashboard and a PTY session launcher. There is no resident process, no ledger of in-flight work, and no code path that grants "complete" from evidence the code itself produced.

The design instincts are good: state reconciled against artifacts, a goal-backward verifier, an adversarial falsifier, "a SUMMARY is a claim", an append-only memory log, a JSON-speaking tool CLI, git-tracked project memory. The gap is **enforcement**. The repository's own recurring mitigation is "write more prose plus a test that greps the Markdown": the most recent safety commit (`c017a1f7`) changed five Markdown files and zero code files (per doc 13, SEC-03). The same defect class (a gate variable never set, a path nobody writes) keeps coming back (per doc 08, RAES-60).

### 1.2 Recommended direction

**Option B (Local Execution Orchestrator), evolving toward Option E (Hybrid Agent Platform).** Concretely:

1. Fix correctness defects in the existing code first (P0): lost state updates, ungated completion, a resume path nobody writes, bypassable guards and a self-contradicting push policy, installer overwrite/uninstall residue, dashboard privilege.
2. Add a small local execution layer in Node, stdlib-only, no daemon, on top of the existing `rcode-tools` CLI: a per-run append-only JSONL ledger, leases, a ready-queue scheduler with admission control, budgets, and a gate runner that executes verification commands and records exit codes. Completion is **granted by code from evidence code produced**; agents may only request it.
3. Treat Herdr (an external terminal multiplexer for agents) as an **optional** runtime adapter using its structured agent API, and Project OS (an external task tracker reached over MCP) as an **optional** tracker adapter with an outbox. A local headless process adapter is the default.
4. Keep prompts for cognition (methodology, personas, planning prose, review judgement). Move facts to code (state transitions, scheduling, ownership claims, gates, budgets, policy).
5. Do not adopt CrewAI, SQLite or Redis; do not build a daemon, a session manager, a vector database or a plugin marketplace until measured escalation triggers trip (section 6.3).

Smallest milestone proving it (M1, 9 tasks): P0-01, P0-02, P0-03, P1-01, P1-02, P1-03, P2-01, P2-02, P2-03, demonstrated on a two-plan fixture phase with a scripted fake worker (section 8).

Proposed positioning (per doc 29, Q25): "the verification and memory layer for AI coding agents", not "a multi-agent framework". The generic persona/workflow layer is being commoditised by the hosts themselves (per doc 20); the part a host does not document as built in is evidence-gated completion plus an auditable ledger plus git-tracked memory.

### 1.3 Scope caveat (read before relying on any number)

| Item | Fact | Source |
|---|---|---|
| Audited tree | **v4.17.0 + 13 commits**, branch `fix/first-run`, HEAD `c017a1f7`, dirty working tree (9 modified files, untracked audit folder) | VERIFIED-HERE (`git describe` = `v4.17.0-13-gc017a1f7`, HEAD short hash) |
| What exists beyond it | `origin/main` is tag **v4.19.1** and is ahead by 53 commits (orchestrator count, docs 00/26/28/29) or 66 commits (`git rev-list --count HEAD..v4.19.1`, doc 01). The two figures are different measures of the same gap; neither was re-run here | per docs 00, 01 |
| Not audited | The "token diet" (v4.19.0), install profiles and `doctor --tokens`, minimal global profile (v4.19.1), SEO OS (v4.18.0), step-file workflows, new state writers (`state-archive.cjs`, `state-projections.cjs`) | per docs 00, 29 Q26 |
| What was re-baselined | Diff-only partial check against the **tag** v4.19.1 (not the main tip, nothing executed): `state-io.cjs`, `phase.cjs`, `state-lifecycle.cjs`, `orchestrator.js`, `dashboard.js`, `scanner.js`, `uninstall.js`, `execute-sprint.md`, `verify.cjs` are byte-identical to the audited tree; bash-guard, the `HANDOFF.json` read and the `/rcode-ship` push lines are unchanged. `install.js` and `rcode-tools.cjs` changed and need re-audit | per doc 29 Q26 |
| Additionally re-checked in this pass on the audited tree | state writer, `phase complete` / `set-status`, orchestrator exit-code mapping, bash-guard behaviour (7 commands executed), Herdr skill keystroke lines, HANDOFF path split, dead interrupted-agent detector, Raees tool list, `cost-track` input, absence of telemetry files | VERIFIED-HERE (section 3) |
| Hazard | Measurements from the host's installed `~/.claude` copy are **post-diet** (newer than HEAD, doc 01 REPO-01) and must not be mixed with source-tree measurements (doc 00 R9) | per docs 00, 01 |

Consequence: every statement about prompt size, install defaults or workflow shape is **pre-diet**; some findings may be fixed on main. The roadmap therefore starts with P0-00, "re-run the probes on origin/main".

### 1.4 Method and evidence standards

- Read-only audit; no installs, deploys, pushes or network calls except reading official docs. Nothing executed beyond existing hooks fed stdin JSON, `--help` output, `wc`, and copies of state in scratch directories.
- Every finding carries file and line evidence and one classification: Fully implemented and tested | Implemented but insufficiently tested | Partially implemented | Documentation or prompt only | Experimental | Deprecated | Not implemented | Unable to verify.
- Every claim distinguishes (a) what a prompt instructs an LLM to do, (b) what executable code enforces, (c) what an external runtime provides, (d) what needs manual intervention, (e) what survives process death.
- **No LLM benchmark was run.** The only real model-usage number anywhere is one historical n=1 run (section 5). All token figures other than that run are bytes divided by four.

Finding statistics (170 IDs, VERIFIED-HERE by parsing the capability matrix):

| Classification | Count | Share |
|---|---:|---:|
| Partially implemented | 63 | 37% |
| Documentation or prompt only | 41 | 24% |
| Implemented but insufficiently tested | 32 | 19% |
| Not implemented | 21 | 12% |
| Fully implemented and tested / Fully implemented | 8 + 2 | 6% |
| Unable to verify / Experimental | 2 + 1 | 2% |

Confidence: 130 high, 38 medium, 2 low. Prefix families: REPO 27, RAES 53, MEM 25, RT 26, SEC 26, PROD 13. Reading: 41 prompt-only plus 21 not-implemented against 10 fully implemented. Tests mostly assert that files exist or that Markdown mentions a gate; no test spawns a workflow, and there are no tests for locking, concurrency, resume or completion gating (per docs 11, 13).

---

## 2. What rcode is today

### 2.1 Identity and scale

| Fact | Value | Basis |
|---|---|---|
| Distribution | npm package, one runtime dependency (`ws`), one optional (`node-pty`); installer copies content into a project and optionally `~/.claude` | per doc 01 |
| Authored Markdown | about 120,423 lines under `rcode/` | per doc 01 |
| Executable code | about 43k lines JS/shell across `cli/` (12,774), `rcode/bin/` (13,493), `server/` (16,140), `scripts/` (502); tests 13,566 lines in 87 files | per doc 01 |
| Content counts | 46 agent definitions, 117 commands, 131 workflows, 99 skills, 94 reference files, 40 templates | agents 46, commands 117, workflows 131, skills 99 VERIFIED-HERE by `ls`/`find`; references and templates per doc 01 (top-level `ls` of references gives 85, the 94 is a recursive count) |
| Largest code files | `rcode-tools.cjs` 4,275 lines (a ~400-line `main()` switch), `install.js` 1,896, `rcode-hooks.cjs` 1,375, `orchestrator.js` 930 | VERIFIED-HERE (`wc -l`) |
| Hosts targeted | Claude Code (primary), Cursor, Codex, Gemini, Grok, Antigravity, Windsurf; uneven support; Gemini advertised but not installed | per docs 09, 19 (RT-06, RAES-36, PROD-02) |
| Maintainers | bus factor 1 | per doc 01 (REPO-04) |
| Repository age | first commit 2026-04-10, 1,889 commits at HEAD | per doc 01 |
| Ratio | roughly 3x more prompt Markdown than executable code | per doc 01 |

### 2.2 What is prompt, what is executable

| Concern | Prompt (LLM follows text) | Executable code (enforces) | External runtime provides | Survives process death |
|---|---|---|---|---|
| Phase/plan decomposition, personas, reviews | 131 workflows, 46 agents | none | host model | plan files on disk |
| Orchestration ("Raees") | persona and contract text; frontmatter has no Task tool | none; `server/orchestrator.js` is a PTY launcher, not a planner | Task fan-out by host | nothing about who-does-what |
| Wave scheduling | LLM-run loop in `execute-waves.md`; two divergent wave algorithms | `phase-plan-index`, `plan check-wave-overlaps` (plan-time, same-wave overlap only) | host background tasks | none in-flight |
| State | workflows call `rcode-tools state ...` | `state-io.cjs` atomic rename, lossy lock | filesystem | `state.json`, last rename |
| Completion | grep of an LLM-written `VERIFICATION.md` | `phase complete` sets status unconditionally; `state sync` reconciles later | none | status string |
| Quality gates | verifier, falsifier, regression, review prose | `node --check` at Stop; commit-format validator; rcode's own CI | none | none (no evidence record) |
| Guardrails | AGENTS.md and workflow prose | `bash-guard` regex deny list, fail-open hooks, advisory hooks | host permission modes, sandbox | none |
| Memory | every write is an LLM workflow | read, rank, inject, drift-detect (`memory-select`, `memory-drift`) | none | git-tracked Markdown |
| Merge of worker branches | about 100 lines of prose bash | none | git | branches/commits |
| Budgets, retries, timeouts, cancel | prose | none (memory injection budget only) | none | none |
| Runtime/terminal control (Herdr) | keystroke runbook in a skill | none | Herdr binary | Herdr layout, not intent |
| Telemetry | hooks intended to log usage | `cost-track`, `stop` (read a field that may not exist) | host payloads (unverified) | no log exists on the audit box |
| Install/uninstall | n/a | `cli/install.js`, `uninstall.js` with manifests | npm, git | manifest, files |

Source: per docs 02, 03, 04, 08, 13. The pattern is summarised by the repository's own repair code: "state is code, sequencing is prose" (per token audit, `autonomous.md:505-520`).

### 2.3 Component picture

```mermaid
flowchart TB
  subgraph EXT["External runtime (not rcode code)"]
    HOST["Claude Code / Cursor / Codex / Gemini / Grok<br/>slash-command loader, Task tool, hook dispatcher"]
    LLM["Host LLM<br/>follows workflow markdown"]
    GIT["git"]
  end
  subgraph SRC["rcode/ authored source (~120k md lines)"]
    CMD["commands (117)<br/>thin wrappers"]
    WF["workflows (131)<br/>bash snippets + Task() templates"]
    AG["agents (46)<br/>subagent system prompts"]
    SK["skills (99)"]
    REF["references (94), templates (40)"]
  end
  subgraph PROJ["Per-project install"]
    PCMD[".claude/{commands,agents,skills}"]
    PRC[".rcode/{workflows,references,bin,config.yaml,state.json}"]
    PLAN[".planning/{ROADMAP,STATE,MEMLOG}.md + phases/**"]
    SET[".claude/settings.json (merged hooks)"]
    GH[".git/hooks/pre-commit (marked block)"]
  end
  subgraph CODE["Executable rcode code"]
    CLI["cli/ installer, update, uninstall, doctor"]
    TOOLS["rcode/bin/rcode-tools.cjs + lib/ (25)<br/>state/phase/roadmap/commit/config/memlog JSON CLI"]
    HOOKS["rcode/bin/rcode-hooks.cjs<br/>13 subcommands; bash-guard is the only blocking one"]
    DASH["server/dashboard.js :7717 (GET only)"]
    ORCH["server/orchestrator.js :7718<br/>PTY launcher, --dangerously-skip-permissions"]
  end
  CLI -- "copy + convert" --> PCMD
  CLI --> PRC
  CLI --> SET
  CLI --> GH
  HOST -- "loads" --> PCMD
  HOST --- LLM
  LLM -- "Bash: rcode-tools ..." --> TOOLS
  LLM -- "Task(subagent_type=...)" --> HOST
  HOST -- "hook events (stdin JSON)" --> HOOKS
  TOOLS <--> PRC
  TOOLS <--> PLAN
  TOOLS --> GIT
  HOOKS --> PRC
  GH -- "state sync --from-disk" --> TOOLS
  DASH -- "scan (read-only)" --> PRC
  DASH -- "fork + token" --> ORCH
  ORCH -- "spawn CLI in PTY" --> HOST
```

Adapted from the audit's D1 (per `architecture-diagrams.md`). Boxes under "Executable rcode code" are the only places rcode enforces anything; the LLM box is where orchestration happens.

---

## 3. The most consequential findings

Ten findings, ordered by how much of the recommendation they carry. Excerpts below were pulled from the audited tree (`c017a1f7`) in this pass. Line numbers are as read; the working tree is dirty but none of the files quoted is among the modified ones.

### F1. MEM-13: shared state is read-modify-write outside the lock, and the lock is check-then-create

- Path: `rcode/bin/lib/state-io.cjs:185-241` (lock 217-230, write 232-239); caller `rcode/bin/lib/state-decisions.cjs:99-111`, `170-186`.
- Classification: Implemented but insufficiently tested. Confidence: high (experiment reproduced three times per doc 11; code re-read here).

```js
  while (fs.existsSync(lockPath) && attempts < 50) {
    ...
    require('child_process').execSync('sleep 0.05'); // 50ms backoff
    attempts++;
  }
  ...
  try {
    fs.writeFileSync(lockPath, String(process.pid));
    const tmp = statePath + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(state, null, 2) + '\n');
    fs.renameSync(tmp, statePath);
```

```js
    const state = readState() || defaultState();      // add-blocker: read ...
    state.blockers.push({ description, ... });         // ... mutate ...
    return writeState(state);                          // ... write (lock covers only this)
```

- Why it fails: the lock wraps only the final write, not the read-modify-write cycle. Acquisition is `existsSync` then `writeFileSync` (no `wx`), so two writers can both pass. The temp file name is fixed, so concurrent writers share it. There is no `fsync` (a correct helper with `wx` + fsync + unique tmp exists in `cli/lib/fsutil.cjs` but is not used here).
- Measured (per doc 11, a copy of a real 75 KB `state.json`, 12 parallel `state add-blocker` processes): 2/12, 4/12 (plus one process crashing with ENOENT on the shared tmp), 2/12 persisted; 11 to 12 of 12 processes exited 0, so the loss is silent. Sequential control: 12/12. The file stayed valid JSON, so this is loss, not corruption.
- Consequence: every parallel-wave claim rests on a convention ("only the orchestrator writes state", `execute-waves.md:141`) that is prose. Any executor calling `rcode-tools state ...` can lose writes silently. Fix is one critical section (`wx` lock with pid+nonce, unique tmp, fsync) before any multi-writer feature (task P0-01, gate G1).

### F2. SEC-02: `phase complete` and `phase set-status` never read verification evidence

- Path: `rcode/bin/lib/phase.cjs:287-345` (`complete`), `445-482` (`set-status`).
- Classification: Not implemented as a gate. Confidence: high (VERIFIED-HERE; same files byte-identical at v4.19.1 per doc 29).

```js
    state.phases[idx].status = 'complete';
    state.phases[idx].status_updated = new Date().toISOString();
```
```js
    if (!validStatuses.includes(newStatus)) {
      throw new Error(`Invalid status "${newStatus}". Valid: ${validStatuses.join(', ')}`);
    }
    ...
    state.phases[phaseIdx].status = newStatus;
```

- The only check before `complete` is a warning if an earlier phase is still `executing`. `set-status` validates enum membership only, so any status transitions to any status. The workflow runs a `grep` for `status:` and `falsification:` in an LLM-written file and calls `phase complete` only if the grep passes; the code does not repeat it. `state sync --from-disk` can later downgrade a complete phase if `VERIFICATION.md` says otherwise, but only when someone runs it.
- Related (per doc 13): no gate captures an exit code, test output or HEAD (SEC-01); `verify artifacts` and `verify key-links` are referenced everywhere and do not exist (SEC-04); the schema-drift gate is non-blocking in practice (SEC-06); the executor can mark its own task complete (SEC-08).
- Consequence: "agent says done; production build and browser tests are red" is likely undetected. Detection depends on the planner having written a build/e2e verify command, a UI smoke check hitting the broken path, or a human at `human_needed` (per doc 13 s5, estimate not measured). Fix: transition table plus interim guard (P0-02), then a completion grant from evidence (P2-03, gates G2, G9).

### F3. RAES-12 and RAES-01: Raees is a prompt, and the one executable "orchestrator" conflates exit 0 with done

- Paths: `server/orchestrator.js:680-695` and `765-780`; `rcode/agents/rcode-orchestrator.md:4` (frontmatter). Classification: Documentation or prompt only (Raees); Partially implemented (launcher). Confidence: high.

```js
  proc.onExit(({ exitCode, signal }) => {
    const status = signal ? 'stopped' : (exitCode === 0 ? 'done' : 'exited');
    ...
      try { setTaskOverride(storyId, 'done', null); } catch (err) {
```
```js
const TASK_STATUS_ENUM = new Set(['todo', 'in_progress', 'blocked', 'done']);
...
    setTaskOverride(storyId, status, null);   // client-supplied 'done' accepted
```
```
tools: Read, Write, Bash, Grep, Glob        # rcode-orchestrator.md: no Task/Agent tool
```

- The Raees persona has no tool to spawn agents; the controlling contract says the host session is the orchestrator (per doc 04, `agents/rules/orchestrator/contract.md`; a skill file contradicts itself, RAES-14). The only executable that starts sessions maps a CLI process exit code of 0 to board status `done` and accepts a client-written `done` through `/api/task-status`. "Process exited cleanly" is recorded as "work verified".
- Also (per doc 04): the interrupted-agent detector is dead code (F8); duplicate-execution prevention is "SUMMARY.md exists" (RAES-10); there is no capacity model (RAES-07); blocked-session detection is a regex over terminal text (RAES-17); dashboard run history is keyed by story id only (RAES-05).
- Consequence: nothing can recover a dead parent session, and reported-vs-verified are one status. A scheduler, lease and recovery layer must exist in code (P1-01..04); an explicit decision is needed on whether Raees may spawn (RAES-14).

### F4. SEC-22 and SEC-23: bash-guard is a best-effort regex; the push approval is a self-typable string; `/rcode-ship` contradicts the guard

- Paths: `rcode/bin/rcode-hooks.cjs:351` (`isPush`), `383` (token), `1256` (never auto-disabled); `rcode/workflows/ship.md:169,174`. Classification: Partially implemented. Confidence: high (re-executed here).

```js
    const isPush = /\bgit\s+push\b/.test(command);
    ...
    if (isPush && !/^\s*RCODE_PUSH_OK=1(\s|$)/.test(command)) {
      block('git push requires explicit human approval.', ...
```
```bash
git push origin ${CURRENT_BRANCH} 2>&1          # ship.md:169
git push --set-upstream origin ${CURRENT_BRANCH} 2>&1   # ship.md:174
```

Executed here by feeding stdin JSON to `node rcode/bin/rcode-hooks.cjs bash-guard` (exit 2 = block):

| Command | Exit |
|---|---:|
| `git push origin main` | 2 (blocked) |
| `git -C . push origin main` | 0 |
| `git -c core.x=1 push origin main` | 0 |
| `RCODE_PUSH_OK=1 git push origin main` | 0 |
| `git branch -D main` | 0 |
| `gh pr merge 1 --squash` | 0 |
| `npm publish` | 0 |

- The "approval" is an environment prefix any agent can type. `\bgit\s+push\b` does not match global-option forms. `/rcode-ship` runs `git push` itself, so a fail-closed guard would block the project's own workflow (risk R-6). There is no protected-branch check inside `rcode-tools commit` (SEC-03, per doc 13). The registry of hooks that would back the safety prose (`bash-guard`, `post-commit`, `cost-track`) is not registered in the settings files on the audit box (per token audit TOK-10), so the prose rules have no live backstop there.
- Consequence: safety is regex plus prose. Target: tokenizer-based deny set, push only with a human-created approval file bound to branch and SHA also checked by a git pre-push hook, labelled defence-in-depth with host permission modes as the real boundary (ADR AUD-8; P0-04, gate G3).

### F5. RT-01 and RT-02: Herdr offers a structured agent API; the rcode skill keystroke-injects and screen-scrapes

- Path: `rcode/skills/actions/4-implementation/rcode-herdr-orchestration/SKILL.md:45, 59, 89-90, 105, 109, 164`. Classification: Not implemented (adoption of the structured API). Confidence: high on the skill text and Herdr 0.9.5 `--help`; live behaviour Unable to verify.

```
herdr pane send-text <pane_id> "text"  # types text (no newline)
herdr pane send-keys <pane_id> Enter|C-c|BSpace
4. Launch `cld` in every pane (`send-text "cld"` + `send-keys Enter`). Sleep 7s after.
6. Monitor: `herdr pane list` every ~2 min. Unblock stuck panes via `send-keys`/`send-text`.
```

- Herdr 0.9.5 (protocol 22) exposes `agent start`, `agent prompt --wait --timeout`, `agent wait`, `agent explain`, hook-reported state and `events.subscribe` (per doc 09, from `--help` and official docs; not run against live agents). The skill uses a shell alias (`cld`), a fixed `sleep 7`, bracketed text injection and a heartbeat poll. Herdr's own state detection is screen-derived (unknown prompts can read as idle).
- Also: durable campaign state is hand-edited Markdown; no capacity cap; no completion contract; the Herdr probe is `command -v herdr`; the integration is reported outdated on the audit box (RT-04, RT-08, RT-09); Herdr's canonical repository and licence are unresolved (AGPL claim from secondary sources, doc 00 R3).
- Consequence: Herdr is a good *observability and session* substrate and a bad *source of truth*. Right role: an optional `RuntimeAdapter` whose "state" is a liveness hint; completion comes from a result file and commits, never terminal text (ADR AUD-4; P3-03).

### F6. MEM-11 and RAES-54: resume reads a path nobody writes

- Paths: `rcode/workflows/resume-work.md:87`; `rcode/workflows/pause-work.md:4,117`; `rcode/bin/rcode-hooks.cjs:524` (pre-compact). Classification: Partially implemented. Confidence: high.

```
cat .planning/HANDOFF.json 2>/dev/null || true         # resume-work.md:87 (reader)
Write `.rcode/HANDOFF.json` with structured data:       # pause-work.md:117 (writer)
const handoffPath = path.join(rcodeDir, 'HANDOFF.json'); # rcode-hooks.cjs:524 (writer)
```

- Reader and writers disagree on directory (`.planning/` vs `.rcode/`). Two writers (pause-work and pre-compact) also use incompatible shapes (per doc 07 / 24 A7). The `|| true` hides the miss. The real crash path in `resume-work.md` is "PLAN without SUMMARY", archaeology from files, which is the only recovery that works after a hard crash.
- At tag v4.19.1 the line is at 75 instead of 87 but still reads `.planning/HANDOFF.json` (per doc 29 Q26).
- Consequence: the graceful pause/resume feature does not round-trip; one canonical location plus a stale-reject rule is a P0 fix (P0-03).

### F7. RAES-04, MEM-24, MEM-23: interrupted-agent detection is dead code; no leases, heartbeats, attempts or fsync

- Paths: `rcode/workflows/execute-sprint.md:164-165`; `rcode/bin/lib/state-io.cjs` (no fsync, fixed tmp, per F1). Classification: Documentation or prompt only. Confidence: high (VERIFIED-HERE).

```bash
rm -f .planning/current-agent-id.txt
if [ -f .planning/current-agent-id.txt ]; then
  INTERRUPTED_ID=$(cat .planning/current-agent-id.txt)
```

- The `rm -f` immediately precedes the existence test, so the branch can never fire. Beyond this: no machine-readable in-flight state, no lease or heartbeat, no attempt counters, no idempotency keys (MEM-24, per doc 12). What survives a crash: commits, worktree branches, SUMMARY files and the last `state.json` rename. What does not: which agent was doing what, attempts, pending approvals, partial-plan progress. A power loss can truncate `state.json`; every `state *` command then fails and SessionStart silently drops its primer (MEM-23, MEM-03, per docs 12, 07).
- Consequence: recovery is archaeology. Target: ledger + O_EXCL lease files + `run recover` (P1-01..03; gates G4 and G5).

### F8. SEC-24: the dashboard launches agents with permissions skipped; the guard is Origin-only

- Paths: `server/orchestrator.js:129-135`; `server/dashboard.js:90-95, 153-161`. Classification: Implemented but insufficiently tested. Confidence: high (VERIFIED-HERE for the flags and the Origin-only logic; token/DNS-rebinding exploitability per doc 15 is an open unknown).

```js
      ? [prompt, '--dangerously-skip-permissions', '--model', model]
      : [prompt, '--dangerously-skip-permissions'],
...
  if (!candidate) return true; // no Origin/Referer → same-origin GET or non-browser
```

- The launcher grants the strongest privilege by default. The cross-origin guard allows requests with no Origin or Referer and (per doc 15) there is no Host check; the orchestrator token endpoint returns to Origin-less callers. A DNS-rebinding attack against a loopback listener is the textbook route; whether it is exploitable end to end is an owner-checkable unknown (doc 28 D8).
- Related (per doc 15): untrusted repo content (`.rcode/**`, `.planning/**`, SPRINT `<action>` blocks) is injected into model context with no trust fence (SEC-20); hooks execute repo-local scripts on every event with no hash or version pin (SEC-21); a shell-string sink exists in the scanner (SEC-25). The stated threat model (`SECURITY.md`) excludes cloned untrusted repos containing `.rcode/`, yet rcode auto-injects that content.
- Consequence: configurable permission profile with a non-bypass default, Host/Origin hardening, view-only default on (P0-07, gate G7), trust fence plus secret scan before injection (P0-11).

### F9. SEC-31 and TOK-11: rcode cannot measure its own cost

- Path: `rcode/bin/rcode-hooks.cjs:746-775` (`cost-track`), `1154-1190` (`stop`). Classification: Unable to verify (inputs); Partially implemented. Confidence: medium-high.

```js
    const usage = input.usage || input.tool_input?.usage || null;
    if (!usage || typeof usage !== 'object') {
      process.exit(0);
    }
```

- Both hooks silently exit when the Stop payload carries no `usage` field, which it probably does not (the documented fields are `transcript_path` and `stop_hook_active`; unverified). The test fixture is synthetic. VERIFIED-HERE: `.rcode/telemetry/` and `~/.rcode/logs/` do not exist on the audit box despite heavy use. A second logger hard-codes $3/$15 per million tokens (per doc 16). `post-commit` reads `output` where PostToolUse carries `tool_response` (per token audit LAT-41).
- Consequence: all token-saving claims in the project's CHANGELOG and in this audit rest on character counts. Measurement comes first in the performance roadmap (OPT-00).

### F10. SEC-32 and TOK-01..06: context cost is dominated by fixed context and static spawn payloads, not by hooks

- Basis: MEASURED bytes per token audit (section 5). Classification: Partially implemented (mitigations exist on main, unaudited here). Confidence: high on bytes, low on billed tokens.
- A typo fix opens with 78,811 bytes (about 19.7k tokens estimated) of which 41,978 bytes (53%) is rcode (listings of 102 rcode skills, 48 agents, 121 commands, plus a 6,427-byte SessionStart memory block). The task needs at most about 18.6 KB. An executor spawn carries 79-86 KB of static instructions (upper bound). `council.md:203` runs `cat .rcode/state.json` on a 75,358-byte file (VERIFIED-HERE: `test -f` + `wc -c`); a 5,031-byte `state brief` exists on main. The one real LLM measurement (n=1, historical): 202,858 tokens, 5 spawns, 49 tool calls, 455 s to ship one paragraph.
- Consequence: cost scales with topology, not task size. Spawn counts are prose and uncounted in code (LAT-01, SEC-33). A deterministic router plus level-conditional topology is the largest lever, but it is unmeasured (section 5).

### 3.1 Cross-cutting pattern

Findings F1, F2, F3, F6, F7 and F9 share one shape: **a protection exists in prose, the corresponding code check is absent or inert, and a test asserts the prose exists**. That is the argument for B over A: prose fixes cannot close this class. Findings F4 and F8 show the second pattern: best-effort controls presented as boundaries.

---

## 4. Architecture diagrams

### 4.1 Current: `/rcode-execute 3` end to end (lifecycle sequence)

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

  U->>H: /rcode-execute 3
  H->>HK: PreToolUse (bash-guard warns/blocks regex)
  H->>L: command + workflow + references
  L->>T: init execute 3 / state begin-phase / phase-plan-index
  T->>FS: read-modify-write state.json (lossy lock)
  loop per wave (LLM-decided)
    L->>H: Task(rcode-executor) x N, background
    H->>S: new subagent context
    S->>T: rcode-tools commit "type(scope): msg" --files ...
    T->>G: validate format, git add <files>, git commit
    S-->>H: result / checkpoint
    H-->>L: completion (or lost: "treat as success via spot-check")
  end
  L->>S: spawn rcode-verifier -> writes VERIFICATION.md
  L->>L: bash grep status: / falsification: (gate decision is LLM-run)
  alt grep passes
    L->>T: phase complete 3
    T->>FS: status=complete (no VERIFICATION precheck in code)
  else fails
    L->>T: phase set-status 3 executed
  end
  H->>HK: Stop: stop-verify (node --check), cost-track (likely no-op)
  Note over G,FS: later: git pre-commit -> state sync --from-disk (only reconciliation)
```

Adapted from the audit's D2. Annotated facts: the gate decision (step "bash grep") happens in the LLM, and `phase complete` does not repeat it; there is no ledger of which executors were started.

### 4.2 Current: phase status state machine

```mermaid
stateDiagram-v2
  [*] --> planned: phase add / plan
  planned --> executing: state begin-phase
  executing --> executed: phase set-status (verification missing/fail/unfalsified)
  executing --> complete: phase complete (workflow calls only after grep = pass)
  executed --> complete: phase complete after re-verification
  complete --> in_progress: state sync --from-disk, VERIFICATION status != passed
  in_progress --> complete: state sync --from-disk, VERIFICATION status passed
  planned --> blocked: set-status / add-blocker
  executing --> blocked
  note right of complete
    Code does not check VERIFICATION.md on
    phase complete or set-status (any enum -> any enum).
    Reconciliation happens only at state sync.
  end note
```

### 4.3 Target architecture (Option B, layers)

```mermaid
flowchart TB
  subgraph HOST["Host runtimes (external)"]
    CC["Claude Code (Task, hooks)"]
    OTH["Codex / Cursor / Gemini (files + JSON CLI)"]
    HD["Herdr 0.9.x (optional)"]
  end
  subgraph PROMPT["L1 Prompts (Markdown, unchanged)"]
    WF["workflows, commands, agents, skills, references"]
  end
  subgraph CORE["L2 Local execution layer (new, Node, stdlib-only, no daemon)"]
    LED["run-ledger.cjs append-only JSONL + fold"]
    LSE["lease.cjs claims, heartbeat, attempts, idempotency"]
    SCH["scheduler.cjs one wave algorithm, ready-queue, admission"]
    GAT["gate.cjs execFile gates, evidence records"]
    GRA["grant: complete from evidence"]
    BUD["budget.cjs phases, spawns, wall-clock, bytes"]
    POL["policy: bash-guard v2, approval files, path deny set"]
    WMG["wave-merge.cjs, git preflight"]
  end
  subgraph STATE["L3 Durable files (survive process death)"]
    RUNS[".rcode/runs/RUN/events.jsonl"]
    EVD[".rcode/evidence/RUN/*.json (agent-unwritable)"]
    ST[".rcode/state.json (projection)"]
    PL[".planning/** PLAN SPRINT SUMMARY VERIFICATION"]
    MEMB[".rcode/memory/** (written via tool)"]
  end
  subgraph ADP["L4 Adapters (interfaces + contract suite)"]
    RA["RuntimeAdapter: inline | local-process (default) | herdr"]
    TA["TrackerAdapter: none | github | project-os (outbox)"]
    TR["Tool roles -> MCP/CLI mapping"]
  end
  subgraph OBS["L5 Views"]
    DASH["dashboard.js (GET only) reads ledger"]
    MCP["optional stdio MCP wrapper (read-mostly)"]
    CLI["rcode-tools JSON envelope"]
  end
  WF -- "calls rcode-tools" --> CLI
  CLI --> LED & GAT & SCH & BUD & GRA
  SCH --> LSE --> LED
  GAT --> EVD
  GRA -- "requires" --> EVD
  LED --> RUNS
  GRA --> ST
  RA -- "spawn/observe" --> HOST
  RA -- "events" --> LED
  TA -- "claim / evidence / finish" --> LED
  DASH --> RUNS & PL
  MCP --> CLI
  POL -. "hooks" .- CC
```

### 4.4 Target: run lifecycle with the completion grant

```mermaid
sequenceDiagram
  autonumber
  participant L as LLM orchestrator (workflow prose)
  participant T as rcode-tools
  participant S as scheduler
  participant A as RuntimeAdapter
  participant W as Worker (agent)
  participant G as gate runner
  participant LG as ledger
  L->>T: run start --phase 3
  T->>LG: run_started (workflow_version, base_sha, budget)
  loop until ready-queue empty or budget hit
    L->>T: run next
    T->>S: admit? (deps verified, max_parallel, claims, resources, disk)
    S-->>L: task_ready(plan A) or wait
    L->>A: startTask(envelope, permission profile, model id)
    A->>LG: task_claimed (lease, attempt, idempotency key)
    A->>W: spawn / prompt
    W-->>LG: heartbeat (hook or adapter)
    W-->>A: result.json + commits
    A->>LG: task_reported
    L->>T: gate run unit,build
    T->>G: execFile, timeout, output cap
    G->>LG: gate_recorded (exit, head, dirty, tail hash)
  end
  L->>T: phase complete 3
  T->>LG: fold; require evidence exit 0 at HEAD, VERIFICATION passed, falsification record
  alt grant
    T-->>L: ok (task_verified event)
  else refuse
    T-->>L: typed error with missing-evidence list
  end
```

Adapted from doc 23 s4. Recovery: `run recover` folds the ledger, lists expired leases, finds branch commits per attempt and emits a plan (retry / fail / ask human). Idempotency key is `plan_id + base_sha`; a task whose commits already exist on the recorded branch is skipped.

### 4.5 Target: run-ledger task state machine (fold, not a stored field)

Derived from doc 24 B1 text ("task state is a fold ... leases expire at `lease_until` without a heartbeat"); the audit set contains the transitions in prose, not as a diagram.

```mermaid
stateDiagram-v2
  [*] --> pending
  pending --> ready: task_ready (deps verified, admission ok)
  pending --> blocked: unmet deps or approval_requested
  blocked --> ready: deps verified or approval_granted
  ready --> leased: task_claimed (attempt N, O_EXCL claim file)
  leased --> leased: task_heartbeat (extends lease_until)
  leased --> reported: task_reported (claimed_status done|failed|checkpoint)
  leased --> failed: lease_expired (class retryable) / crash
  reported --> verified: task_verified (granted_by rcode-tools or human, evidence refs)
  reported --> failed: gate_failed / invalid_output / conflict
  failed --> ready: retryable and attempts < max_attempts
  failed --> [*]: permanent or needs_human
  verified --> [*]
  pending --> cancelled: task_cancelled
  ready --> cancelled
  leased --> cancelled
  cancelled --> [*]
```

Invariants (doc 23 s7): I1 events append-only and fold deterministically; I2 at most one live lease per task; I3 no `complete` without evidence at HEAD; I4 agents cannot write evidence, ledger or approval paths; I5 no dispatch beyond budget; I6 no push without an approval bound to branch+SHA; I7 an adapter never infers success from terminal text; I8 tracker outage never blocks local work; I9 rcode stores no secrets.

---

## 5. Token and latency findings and revised targets

Scope: the token audit covers the pre-diet tree and compares with origin/main v4.19.1 where cheap. No LLM was run; no provider token count was measured; prompt caching is not modelled, so every "tokens" figure overstates billed input for repeated static prefixes by an unknown amount.

### 5.1 Where the cost is

| # | Mechanism | Evidence | Label |
|---|---|---|---|
| 1 | Fixed turn-0 context: 78,811 B (about 19.7k tok), 41,978 B (53%) rcode-attributable | sum of listings (rcode 35,551 chars), SessionStart 6,427 B, global/repo instruction files | MEASURED bytes; tokens ESTIMATED |
| 2 | Orchestrator instruction closure: `/rcode-plan` about 112-140 KB, `/rcode-execute` about 75-135 KB (doc 16 gives about 130,774 B for execute) | upper bound; whether the host expands nested `@` includes is unverified | MEASURED bytes (upper bound) |
| 3 | Per-spawn static payload: planner 29.5-35 KB, executor 79-86 KB (including a 41.8 KB `execute-sprint.md`) | paid per sprint and per wave | MEASURED bytes (upper bound) |
| 4 | Fixed spawn topology: plan 4-6 spawns, execute N+3, regardless of task triviality | prose-derived; no code counts spawns | ESTIMATED (from prose) |
| 5 | Raw state dumps: 75,358 B `state.json` read by council vs a 5,031 B `state brief` on main | council.md:203 verified | MEASURED bytes |
| 6 | Read amplification: reviewer, verifier and falsifier each re-read the same SUMMARY/SPRINT/source | per token audit | prose-derived |

### 5.2 Latency

| Item | Value | Label |
|---|---|---|
| Node cold-start floor (WSL2, quiet) | 26 ms median | MEASURED |
| Hooks: session-start 94 ms, prompt-router 122 ms (every prompt; 0 B emitted in 5 of 6 probes), pre-compact 98 ms, stop-verify 56 ms (483 ms in one dirty-tree copy), others 33-36 ms | per-event 35-125 ms | MEASURED (some under load, relative only) |
| `rcode-tools` calls | 35-60 ms each, about 1 s per workflow | MEASURED |
| 100-Bash session hook overhead | about 7 s | ESTIMATED |
| End-to-end, historical run (n=1, trivial task, older version) | 455 s over 5 sequential spawns: executor 237 s, reviewer 35 s, verifier 37 s, planner+checker 146 s | MEASURED once, n=1; not reproducible here |
| Same run, tokens | 202,858 tokens (5 subagent `usage` blocks), 49 tool calls | MEASURED once, n=1 |

Conclusion (per token audit): wall clock is LLM turns, not code. Converting prose to CLI saves tokens and LLM round trips, not process time. The critical path of execute is serial over waves plus review, verify, falsify and human gates.

### 5.3 What is already on main and what is not (per token audit; not re-run)

- Minimal install profile: rcode-attributable fixed context 41,978 B to 10,922 B (-74%); total turn-0 78,811 B to 47,755 B (-39%), because 36.8 KB is not rcode's to cut. Status: shipped in v4.19.x but **not installed on the audit box** (it runs the full profile). Whether the v4.19.1 postinstall truly defaults to minimal rests on a CHANGELOG line, not an install run.
- `state brief`: -93% per replaced call (75,358 B to 5,031 B), present on main; several workflows still `cat` the whole file.
- Step-file workflows: defer content, do not shrink it. Re-measured: plan 62,943 B to 3,009 + 66,328 = 69,337 B (+10.2%); execute 54,761 B to 2,317 + 57,482 = 59,799 B (+9.2%). The headline "15.3k to 0.9k tokens for /rcode-plan" is true only for the command plus one include level.
- Static budget gate `scripts/token-budget.cjs`: listing 2,112 (minimal) / 8,043 (full) estimated tokens on main, reproduced by the audit with dependencies stubbed; the CHANGELOG says 2,113 / 8,318.

### 5.4 Revised performance targets

The brief proposed numeric targets; five were given to the token audit (the other two were not named, and the audit did not invent them). Verdicts against the baseline:

| Proposed target | Verdict | Revised target (to be re-based after measurement) | Label of the support |
|---|---|---|---|
| -70% bootstrap context | Met for the rcode part (-74%) by the minimal profile, shipped but not installed here; infeasible for total turn-0 (-39% max) | rcode-attributable fixed context at or below 11 KB (about 2.7k tokens est) on minimal, enforced by the existing CI gate; total turn-0 -39% on this box by reinstalling | MEASURED bytes; token figure ESTIMATED |
| -80% redundant instructions | Infeasible at 80%. Disk duplication is 38.2% but costs no tokens; per-run repeated lines 143,608 B; mechanical categories convertible to code about 43 KB (about 30%). Safety repeats (push, `--no-verify`, attribution, `git add -A`) cannot go until a registered hook backs them | -30% to -40% of repeated-line bytes by code conversion, measured on the loaded closure of plan/execute, not repo-wide | MEASURED bytes; reduction ESTIMATED |
| -50% tokens on routine tasks | Plausible only for L0/L1 tasks; share of real prompts that are L0/L1 is UNKNOWN | L0/L1: at least 50% fewer provider tokens vs the current full-chain arm, non-inferior pass rate, median over N=5; L2 report only; L3 no target | PROPOSED (turn-0 -40% by profile is ESTIMATED) |
| -40% time | Plausible for L0/L1 only (about -48% if only the executor remains, ESTIMATED from n=1); L2 about 10-25%; L3 about 0% by design | L0/L1 -40% median wall clock; L2 -10%; L3 no regression; report seconds, not hook milliseconds | ESTIMATED from n=1 |
| -60% agent invocations | Plausible only as a mix | L0/L1 at least 80% fewer spawns; L2 at least 30%; L3 0%; mix-weighted result from real usage logs, not asserted | PROPOSED (topology is prose-derived) |

Cross-cutting correction: all five were stated against an implicit baseline. The baseline must be defined as the current full install with the default chain, measured per the benchmark protocol. Prompt caching can make real billed savings smaller than every byte-based figure.

### 5.5 Performance releases (dependency-ordered, per PERFORMANCE-ROADMAP)

| Release | Contents | Gate |
|---|---|---|
| Step 0 | OPT-00 measurement: (A) live hook-payload capture (needs one tiny owner-authorized prompt), (B) `rcode doctor --tokens --json`, (C) authorized pilot (T1, T2 across 3 arms, N=1) | Hook-payload doc written; baseline JSON nulls replaced by measured values |
| R1 (no new agents, no workflow rewrites) | OPT-01 doctor nudge to reinstall minimal; OPT-02 `state brief` in council/pause/stats/session-report/diff plus lint; OPT-04 fix `classify-plan` (substring bug, reproduced: `scripts/build.cjs` returns `frontend` because of `f.includes('ui')`); OPT-03 router in advisory mode; OPT-05 register `bash-guard` and `post-commit` by default; OPT-06 transcript-based usage logger; OPT-20 CI size gate | No savings claim before OPT-00 |
| R2 | OPT-03 enforced (L0/L1 fast path), OPT-09 plan tiering, OPT-10 verifier in parallel with falsifier, OPT-11 `verify run`, OPT-12 SPRINT lint, OPT-07/08 executor payload, OPT-13 spawn/budget hook, OPT-19 nested-Task fix | Benchmark pilot shows non-inferior pass rate |
| R3 (only if measured as material) | OPT-14 context engine, OPT-15 memory selection, OPT-16 banner/INIT guard to code, OPT-18 hook multiplexer, OPT-17 unbounded-read guard | Exploration turns measured as material |

Router design (PROPOSED, doc ADAPTIVE-EXECUTION-DESIGN): `rcode-tools route` is a pure deterministic function (no extra LLM call) over file list, directory spread, a whole-segment path-risk table and change-shape signals. Levels: L3 (any risk hit, more than 10 files, phase or initiative scope, unknown input: full pipeline), L2 (4-10 files, single sprint with checker and verifier), L1 (1-3 files, inline plus `verify run`, 0-1 spawn), L0 (read-only or one doc/comment file, inline). Never-downgrade rule: risk signals only escalate; router error returns L3. Thresholds (3, 10) are placeholders until benchmark data exists.

Do-not-do list (per roadmap): no "optimizer agents"; do not delete safety prose before the matching hook is registered and proven on a live payload; do not quote bytes/4 as run cost; no CHANGELOG savings claim without a measured baseline row; no mode or flag may skip a gate or security control; no benchmark matrix without written owner authorization and budget.

---

## 6. Options evaluation and recommendation

### 6.1 Options (as defined in the owner's spec)

| Option | Meaning for rcode |
|---|---|
| A. Improve existing prompt framework | Keep as is; fix with better prompts, more workflow text and grep-the-Markdown tests |
| B. Local execution orchestrator | Keep the file framework; P0 fixes plus a lightweight executable layer on `rcode-tools`: JSONL ledger, leases, ready-queue scheduler, budgets, gate runner, completion grant. No daemon. Runtime adapters optional |
| C. Herdr-powered orchestrator | Herdr is the execution adapter; rcode keeps planning, task state and verification (which still need rcode code, so C without B's layer reduces to prose plus panes) |
| D. Independent runtime platform | rcode builds its own supervisor daemon, task graph and agent supervision, with optional third-party adapters |
| E. Hybrid agent platform | Multiple runtime adapters, durable workflow execution, optional Project OS, extensible plugins |

### 6.2 Scores on the 12 criteria

Scale 1-5 where 5 is the favourable end (for complexity, effort, cost and dependency risk, 5 means low). These are engineering judgements grounded in cited findings, not measurements (per doc 22).

| # | Criterion | A | B | C | D | E |
|---|---|---:|---:|---:|---:|---:|
| 1 | Architectural complexity (5 = low) | 5 | 4 | 3 | 1 | 1 |
| 2 | Implementation effort (5 = low) | 5 | 4 | 3 | 1 | 1 |
| 3 | Reliability | 1 | 4 | 3 | 4 | 5 |
| 4 | Maintainability | 3 | 4 | 3 | 1 | 2 |
| 5 | Backward compatibility | 5 | 4 | 3 | 2 | 3 |
| 6 | Cost (5 = low) | 5 | 4 | 3 | 1 | 2 |
| 7 | Security | 2 | 3 | 2 | 3 | 4 |
| 8 | Portability | 2 | 4 | 2 | 4 | 5 |
| 9 | Dependency risks (5 = low) | 5 | 5 | 2 | 3 | 3 |
| 10 | Open-source adoption | 4 | 5 | 2 | 2 | 3 |
| 11 | Product differentiation | 1 | 4 | 2 | 3 | 5 |
| 12 | Long-term extensibility | 2 | 4 | 3 | 4 | 5 |
| | **Total (max 60)** | **40** | **49** | **31** | **29** | **39** |

Totals recomputed here: A 40, B 49, C 31, D 29, E 39 (all match doc 22).

Sensitivity (recomputed here): doubling Reliability, Security and Long-term extensibility gives B 60, E 53, A 45, D 40, C 39. Doubling Complexity, Effort, Maintainability and Cost gives B 65, A 58, E 45, C 43, D 33. B leads under both weightings. A is the runner-up when cost and effort dominate, which is why it is the right first week but not a direction. E closes the gap only when reliability and extensibility dominate.

Main evidence behind the scores that carry the decision: Reliability for A is 1 because of MEM-13 and RAES-04 (code defects prose cannot fix); C scores 2 on Security and Portability because Herdr panes inherit skip-permissions launches (RT-04), Herdr targets Linux/macOS and its canonical licence is unresolved; D scores 1 on maintainability because a single maintainer would own a whole runtime (REPO-04); E scores 5 on differentiation and extensibility but 1 on complexity and effort.

### 6.3 Recommendation and escalation

Recommendation: **B, evolving toward E.** B is the only option that fixes the measured defects (state loss, ungated completion, unrecoverable parent death) without infrastructure the distribution model cannot carry (an npx installer, loopback only, single maintainer). Its parts (ledger, leases, scheduler, gate runner, adapter interface, tracker interface) are the first slice of E, so nothing is thrown away. Herdr (C's idea) and Project OS (E's idea) arrive as optional adapters on B.

Why not the others now:

| Option | Reason it is not the immediate goal |
|---|---|
| A | Lost updates, bypassable guards and an unrecoverable parent are code problems; each recent prose fix shows the defect class returning (RAES-60). Cheap and right for week one, insufficient as a direction |
| C | Gives panes, status detection and layout persistence, not task intent, leases, completion evidence or capacity policy (RT-11); state detection reads screens; licence unresolved; external binary prerequisite. Right role: optional adapter (P3-03) |
| D | A daemon rewrite while `state.json` still loses writes and completion is unguarded; heaviest maintenance burden; would compete with Herdr and the host's own agent loop, which must never be rebuilt |
| E now | Right destination, but needs B's ledger, gates and adapter contracts first; building plugin and multi-adapter surfaces before contracts stabilise freezes accidental shapes (RT-19) |

Escalation triggers B to E (any two, measured per the benchmark strategy): (1) unattended runs that must outlive the terminal for hours with more than about 8 concurrent workers; (2) cross-project scheduling needing one authoritative scheduler beyond the queue index; (3) ledger fold latency over target (10k events over 100 ms) or multi-writer contention that O_APPEND cannot serve (NFS/SMB users); (4) demand for push-based live control the file ledger cannot meet; (5) third parties asking to ship adapters or plugins; (6) a second maintainer able to operate a service. Until then the supervisor substrate stays `server/orchestrator.js` (PTY) plus adapters reading and writing the ledger.

Also evaluated and rejected (per docs 20, 25): CrewAI integration (Python in-process framework with its own LLM loop that would bypass the host's permissions, hooks and sandbox; borrow only task-level checkpoints, guardrail-with-retry and an event schema); general workflow platforms such as Temporal or LangGraph (operational dependency larger than the problem, and rcode still needs its own gate and evidence semantics); SQLite (`node:sqlite` is absent or experimental on `engines >=18`, a native module risks the npx installer, volume is hundreds of events per run).

---

## 7. Target architecture, key contracts and decisions

### 7.1 What becomes code and what stays prompt

| Concern | Today | Target |
|---|---|---|
| Phase/plan decomposition, personas, review judgement | prompt | prompt |
| Wave computation | two divergent algorithms, one LLM-run loop | one function (cycle = error); scheduler runs it |
| Who runs what now (ready queue) | LLM wave loop | scheduler admits; LLM executes the work content |
| File ownership | declared at plan time, exact match | claim registry, glob containment, merge-time diff check |
| In-flight work | host Task state only | ledger: claim, heartbeat, report, attempt |
| Completion | grep in prose; `phase complete` unguarded | grant from evidence at a clean HEAD |
| Quality gates | LLM-run, no record | `gate run` with exit code, HEAD, output hash |
| Approvals | chat prompts | ledger events; push = approval file |
| Budgets | prose | code, persisted |
| Memory writes | LLM edits files | tool applies deltas with a secret scan, serial single writer |
| Merge of worker branches | about 100 lines of prose bash | `wave merge` with proof-of-merge before branch delete |
| Model choice | two resolvers, one dead branch | one resolver from agent spec tier plus config policy |

Never rebuilt: Herdr's session manager and state detector, the host's agent loop and permission/sandbox machinery, a vector database, an agent-to-agent message bus, a Python/CrewAI embed, a hosted brain server before the local layer, a plugin marketplace or SDK package now (per docs 22, 23, 29 Q18).

New files (additions only, per doc 23 s6): `.rcode/runs/<run_id>/events.jsonl` (untracked ledger), `.rcode/runs/<run_id>/leases/<task>.claim` (O_EXCL), `.rcode/evidence/<run_id>/<ts>-<gate>.json` (tool-written only), `.rcode/outbox.jsonl`, `.rcode/approvals/<branch>-<sha>.json` (human-created), config keys `gates:`, `runtime:`, `tracker:`, `budgets:`, `protected_branches:`; libraries `run-ledger`, `lease`, `scheduler`, `gate`, `budget`, `wave-merge`, `contracts` plus `runtime/{adapter,inline,local,herdr}` and `tracker/{adapter,projectos}`. `state.json` remains as a projection for humans and the dashboard.

### 7.2 Key contracts (trimmed TypeScript, proposed; none exists yet)

Conventions: every persisted record carries `schema_version` (additive changes do not bump; removing or retyping bumps and ships a migrator or fold-time upgrader); ledger events are immutable and the fold upgrades old versions in memory; unknown fields are preserved; unknown event types are skipped with a warning; every `rcode-tools` JSON command returns exactly one document `{ ok: true, data, schema_version, warnings? } | { ok: false, error: { code, message, details? }, schema_version }`. Ids: `run_id = YYYYMMDD-HHMMSS-<4hex>`; `task_id` reuses the existing plan/sprint id; `event_id = <run_id>:<seq>`. Existing field names are reused verbatim (no mixed naming).

```ts
// Ledger events (append-only JSONL, one object per line, under 4 KB, O_APPEND)
type EventType =
  | 'run_started' | 'run_finished' | 'run_cancelled'
  | 'task_ready' | 'task_claimed' | 'task_heartbeat' | 'task_reported'
  | 'task_verified' | 'task_failed' | 'task_cancelled'
  | 'gate_recorded' | 'approval_requested' | 'approval_granted' | 'approval_denied'
  | 'budget_exceeded' | 'adapter_event' | 'tracker_event_queued' | 'tracker_event_sent';

interface RunEventBase {
  schema_version: 1; event_id: string; run_id: string; seq: number; ts: string;
  type: EventType;
  actor: { kind: 'orchestrator'|'worker'|'verifier'|'human'|'adapter'|'tool'; id: string; session_id: string | null };
}
interface TaskClaimed extends RunEventBase {
  type: 'task_claimed'; task_id: string; attempt: number;
  idempotency_key: string;            // plan_id + base_sha
  lease_until: string; worktree: string | null; branch: string | null; files_claimed: string[];
}
interface TaskReported extends RunEventBase {
  type: 'task_reported'; task_id: string; attempt: number; result_path: string;
  commits: string[]; claimed_status: 'done'|'failed'|'checkpoint';
}
interface TaskFailed extends RunEventBase {
  type: 'task_failed'; task_id: string; attempt: number;
  class: 'retryable'|'permanent'|'needs_human';
  reason: 'crash'|'lease_expired'|'rate_limited'|'gate_failed'|'invalid_output'|'conflict'|'cancelled'|'other';
  detail: string;
}

// Budget and approval
interface Budget {
  max_phases: number | null; max_spawns: number | null; max_wall_clock_s: number | null;
  max_output_bytes: number | null; max_parallel: number;   // default 4 (existing wave-design guidance: default 4, max 5)
  min_free_disk_mb: number | null;
}
interface ApprovalRecord {            // human-created file, never agent-written
  schema_version: 1; kind: 'push'|'protected_branch_commit'|'deploy'|'spend'|'other';
  branch: string; head_sha: string; granted_by: string; granted_at: string; expires_at: string; note: string | null;
}

// Gates and evidence (written only by `rcode-tools gate run`; path denied to agents)
interface GateDefinition {
  id: string; argv: string[]; cwd: string; timeout_s: number;
  required_for: Array<'task'|'phase'|'ship'>; parser: 'exit-only'|'junit'|'tap'; max_output_bytes: number;
}
interface EvidenceRecord {
  schema_version: 1; gate: string; argv: string[]; cwd: string;
  exit_code: number | null; signal: string | null; timed_out: boolean;
  started: string; ended: string; git_head: string; tree_dirty: boolean;
  stdout_tail: string; stdout_tail_sha256: string;            // tail <= 4 KB
  versions: { node: string; package_manager: string | null };
  artifacts: Array<{ path: string; sha256: string }>;
}
interface CompletionGrantCheck {
  required_gates: string[]; missing: string[]; stale_head: string[];
  verification_status: string | null;
  falsification: { recorded_by_tool: boolean; session_differs_from_verifier: boolean } | null;
  human_needed_open: number; allowed: boolean; unverified: boolean;
}

// Runtime contract (completion is read from result.json, never from terminal text)
interface TaskEnvelope {
  schema_version: 1; run_id: string; task_id: string; attempt: number;
  plan_path: string; cwd: string; branch: string; base_sha: string; prompt_path: string;
  permission_profile: 'read-only'|'workspace-write'|'bypass-isolated';   // last only in a disposable worktree/container
  model: string;                       // explicit id from config, never an alias
  deadline: string | null; result_path: string; files_claimed: string[];
}
interface TaskResult {
  schema_version: 1; task_id: string; attempt: number; status: 'done'|'failed'|'checkpoint';
  commits: string[]; summary_path: string | null; verification_refs: string[];
  usage?: { input_tokens: number; output_tokens: number; cache_read?: number; cache_write?: number };
  error?: { code: string; message: string };
}
type AdapterName = 'inline' | 'local-process' | 'herdr';
interface RuntimeAdapter {
  discoverCapabilities(): Capabilities;                              // never throws
  startTask(env: TaskEnvelope): Promise<{ ref: string }>;           // returns after readiness handshake, not a fixed sleep
  getState(ref: string): { state: 'starting'|'working'|'blocked'|'done'|'failed'|'unknown';
                           confidence: 'structured'|'screen'|'none'; since: string };
  collectArtifacts(ref: string): Promise<TaskResult | null>;        // reads result.json only
  cancelTask(ref: string): Promise<void>;                           // must propagate to the worker process
  recoverSession(ref: string): Promise<{ recovered: boolean; resumeSupported: boolean; lostWork: string[] }>;
}

// Tracker adapter (Project OS) with outbox
interface TrackerEvent {
  schema_version: 1; idempotency_key: string;                        // hash(task_id, phase, step, content_digest)
  op: 'note'|'evidence'|'finish'|'block'|'claim';
  external_ref: { system: 'project-os'|'github'; task_id: string; project_id?: string };
  payload: unknown; state: 'queued'|'sent'|'parked_approval_required'|'failed'; attempts: number; created_at: string;
}
```

Existing schemas retained unchanged (per doc 24 Part A): `.rcode/state.json` (`RcodeState`, `PhaseStatus` = planned|executing|executed|complete|blocked, with known vocabulary drift to normalise later: running = executing|active|in_progress; complete = complete|completed|done), `team.yaml` entries, flat agent frontmatter (`name, description, tools, color`), command/skill frontmatter, SPRINT frontmatter (`depends_on, wave, files_modified, owner, autonomous, sequential`; new optional `max_attempts, deadline, verify`), VERIFICATION frontmatter (`status`, `falsification`). A proposed `AgentSpec` sidecar in `team.yaml` (model tier, modes, permissions, owns/never, routing keywords) generates the hand-duplicated routing tables.

Completion grant rule (doc 23): `phase complete` and `task complete` refuse unless every `required_for` gate has `exit_code == 0` at the current HEAD with a clean tree, `VERIFICATION.md` has `status: passed`, a tool-recorded falsification exists from a different session, and no unresolved `human_needed` remains without a human `accept` record. With no gate configuration, completion is allowed but marked `unverified: true` and shown as such.

### 7.3 The ten decision records (all Proposed pending owner approval; numbered AUD-n)

| ADR | Decision | Rejected alternatives | Main trade-off | Tasks |
|---|---|---|---|---|
| AUD-1 Runtime abstraction | One `RuntimeAdapter` interface with `inline` (default until proven), `local-process`, `herdr`; completion from `result.json`; 429 maps to `failed:rate_limited`, no provider failover | per-skill choreography; Herdr as the abstraction; adopt an agent SDK as the abstraction | New code launches processes (largest new risk surface); two worker modes | P3-01, P3-02 |
| AUD-2 Durable state and ledger | Fix `writeState` now (P0-01), then append-only JSONL run ledger with `state.json` as a projection | fix only; SQLite; external workflow DB | Not safe on NFS/SMB; Windows `O_APPEND` differs; events under about 4 KB | P0-01, P1-01..03, P1-08 |
| AUD-3 Workflow engine | Small own engine: ready-queue over existing SPRINT frontmatter, admission control, leases, gate runner, grant; workflows remain the work content; shadow mode first | none; Temporal/LangGraph/Argo; CrewAI Flows | Writing a scheduler is real work; LLM stays in the loop so end-to-end reliability stays probabilistic | P1-04, P1-05 |
| AUD-4 Herdr | Optional adapter using `agent start`, `agent prompt --wait`, `pane report-agent`, `events.subscribe`; capability probe via `herdr status` and `api schema`; state is a liveness hint; external process only | status quo; Herdr as orchestrator; build own multiplexer | Extra moving part; docs-reported event semantics (no replay); AGPL risk unresolved | P3-03 |
| AUD-5 Project OS | Optional TrackerAdapter via host MCP tools with an outbox; default `tracker: none`; `task_finish` only after gates pass; **`task_verify` never called by rcode**; park on `APPROVAL_REQUIRED`; idempotency key on every write; rcode stores no credentials | none; hard-wired MCP calls; REST/webhook service | Depends on host exposing MCP tools; only 5 tool schemas verified | P3-05 |
| AUD-6 Memory | Keep Markdown; add fence plus provenance envelope and secret scan before injection; tool-applied deltas through a serial single writer; never a vector DB | keep as is; vector database | Retrieval stays heuristic; agents return deltas rather than edit | P0-11, P4-06 |
| AUD-7 Agent definitions | `AgentSpec` sidecar in `team.yaml` (flat scalars only in frontmatter); strict schema plus parity test; generate routing tables; one resolver; id equals file stem equals name equals team id | leave; nested YAML in frontmatter; another format | Migration of 46 entries; nested structure breaks regex readers unless updated together | P0-09, P3-06..08 |
| AUD-8 Tool security and policy | Tokenizer-based deny set, approval files bound to branch+SHA, path deny set (`.git/`, settings, `.env*`, evidence, ledger), dashboard Host/Origin hardening and view-only default, configurable permission mode (default acceptEdits); labelled defence-in-depth, isolation delegated to the host | accept best-effort; own sandbox or broker; MCP gateway (revisit with the MCP wrapper) | Still a denylist; fail-closed guard may block legitimate work; consumer-visible behaviour change | P0-04, P0-07, P0-08, P2-02, P3-08 |
| AUD-9 Quality verification | Agents request, code grants: `gate run` evidence plus completion grant; LLM verification stays for wiring/intent/UX; no config means allowed but `unverified` | more prompts; rely on CI only | Runs project commands (time, flakiness); session id is not proof of independence | P0-02, P2-01..06 |
| AUD-10 OSS core boundary | Core = state/ledger/scheduler/gates/policy, JSON envelope, agents/workflows/skills, installer, GET dashboard, local adapter. Optional (default off) = Herdr, trackers, SEO suite, MCP wrapper, integration descriptors. Stable contracts documented and versioned. Not now: SDK package, marketplace, runtime plugin loading | everything in core; full plugin SDK; multiple packages | Third-party extension limited to descriptors and overlays | P4-03..05, P4-08 |

---

## 8. Roadmap

45 tasks in five phases (`proposed-backlog.json`, VERIFIED-HERE: 12 + 9 + 6 + 9 + 9 = 45). Critical path: P0-01 to P1-01 to P1-03 to P1-04 to P1-05; and P2-01 to P2-03; both converge at M1. P4 can run in parallel when owners are free. Complexity and risk values are per doc 26 and the backlog.

### 8.1 Phase summary

| Phase | Theme | Tasks | Smallest milestone (proposal derived from the dependency graph) | Key dependencies |
|---|---|---|---|---|
| P0 | Correctness fixes on the existing framework; no new architecture | P0-00 re-baseline on main; P0-01 single critical-section state writer; P0-02 transition table plus interim completion guard; P0-03 one HANDOFF location and stale rejection; P0-04 bash-guard v2 (tokenizer, approval file); P0-05 protected-branch check inside `commit`; P0-06 installer overwrite and uninstall residue; P0-07 dashboard orchestrator hardening; P0-08 remove shell-string sink; P0-09 one canonical agent id and resolver; P0-10 repair dead gates; P0-11 trust fence and secret scan | P0-00, P0-01, P0-02, P0-03: re-baseline plus the three defects that invalidate everything above them | P0-00 gates P0-01, P0-04, P0-06, P0-07, P0-09..11; P0-01 gates P0-02, P0-05 |
| P1 | Local execution layer | P1-01 ledger library; P1-02 `rcode-tools run` CLI with JSON envelope; P1-03 leases, attempts, idempotency keys; P1-04 one wave algorithm plus ready-queue scheduler; P1-05 shadow mode in execute workflows; P1-06 wave merge and git preflight; P1-07 run budgets; P1-08 `state.json` as a projection; P1-09 halt/quarantine and incident record | P1-01, P1-02, P1-03: ledger, CLI, leases (this is the recovery capability) | P1-01 needs P0-01; P1-04 needs P1-01 and P1-03; P1-05 needs P1-02 and P1-04 |
| P2 | Verifier gate and evidence | P2-01 `gate run`; P2-02 evidence and policy path protection; P2-03 completion grant; P2-04 implement `verify artifacts` and `key-links`; P2-05 regression gate via gate config; P2-06 mutation check on gates (honest-gate test) | P2-01, P2-02, P2-03 | P2-03 needs P0-02, P2-01, P2-02 |
| P3 | Runtime adapters, Herdr, Project OS, agent specs | P3-01 envelope and result contract; P3-02 `RuntimeAdapter` plus local process adapter (default); P3-03 Herdr adapter; P3-04 dashboard reads the ledger; P3-05 Project OS adapter (outbox); P3-06 capability-based model selection; P3-07 `AgentSpec` sidecar; P3-08 enforce agent permissions; P3-09 non-coding task kinds and validators | P3-01, P3-02 (a contract suite against a scripted fake worker; no Herdr, no tracker) | P3-02 needs P1-03 and P3-01; P3-03 needs P3-02; P3-05 needs P1-01 and P2-03 |
| P4 | Product, OSS and ecosystem | P4-01 read-mostly stdio MCP server; P4-02 Claude Code plugin packaging spike; P4-03 provider descriptors and honest support tiers; P4-04 release hygiene and OSS compliance; P4-05 mirror and naming drift; P4-06 memory write path in code; P4-07 benchmark harness (needs authorization); P4-08 extension seams; P4-09 multi-project queue index | P4-04 (generated README facts, CI version check) and P4-03 (support-tier table) | P4-04 has no dependency; P4-07 needs P1-03 and P2-03 |

### 8.2 M1: "evidence-gated, ledger-backed phase on one machine"

Scope (9 tasks): P0-01, P0-02, P0-03, P1-01, P1-02, P1-03, P2-01, P2-02, P2-03. Runtime stays the existing `inline` path (host Task tool); the LLM remains the worker. Excluded on purpose: Herdr, Project OS, MCP, scheduler admission (P1-04).

Scripted demonstration (no LLM needed for the gate and recovery parts), on a fixture phase with two plans: (1) a fake worker claims plan A and plan B concurrently and all state writes persist; (2) worker B is `kill -9`ed, `run recover` reports its expired lease and the commits already on its branch, and a re-run skips committed tasks; (3) plan A's gate (a `node --test` fixture) is recorded with exit code and HEAD; (4) `phase complete` refuses while a required gate is red or stale and succeeds once green at HEAD; (5) the agent cannot write the evidence file (pre-edit deny).

### 8.3 Release gates

Baselines are OBSERVED in the audit; targets are TARGETS. No gate has been run against any implementation (none exists yet).

| Gate | Metric | Observed baseline | Target | Method | Tasks |
|---|---|---|---|---|---|
| G1 | 12 parallel `state add-blocker` persisted | 2/12, 4/12, 2/12; one ENOENT crash (MEM-13) | 12/12 in 20 consecutive runs, 0 crashes | child-process fixture | P0-01 |
| G2 | `phase complete` accepted without a passing VERIFICATION | accepted (VERIFIED-HERE, F2) | 0 accepted over at least 10 fixtures | temp-repo CLI | P0-02, P2-03 |
| G3 | bash-guard corpus | `git -C`, `git -c`, `branch -D`, `gh pr merge`, `npm publish`, `curl -X POST` deploy, `checkout -- .`, `stash drop` all exit 0 (7 re-executed here) | 100% of must-block set blocked, 0 of a named-safe set blocked, corpus at least 40 | hook stdin fixture | P0-04 |
| G4 | kill -9 recovery | no machine-readable in-flight state (RAES-04, MEM-24) | 20 of 20 trials: lease expiry detected, no duplicate commits on re-run | fault injection with scripted worker | P1-03 |
| G5 | duplicate execution under two schedulers | no lease; SUMMARY-only guard (RAES-10) | 0 duplicates in 50 races | multi-process race | P1-03 |
| G6 | installer data loss | silent overwrite under `--yes`, no backup (REPO-05) | 0 unrecoverable edits; uninstall residue 0 | install/uninstall matrix on dirty tree | P0-06 |
| G7 | dashboard Host/Origin | no Host check; token to Origin-less callers (SEC-24) | foreign Host and Origin-less token request rejected 100% | HTTP fixture | P0-07 |
| G8 | agent id parity | 2 mismatches (`code-fixer`, `code-reviewer`; RAES-22) | 0, strict test | parity test | P0-09 |
| G9 | false-complete on red build | detection low (estimated, not measured) | 100% of mutation fixtures | gates-mutation test | P2-03, P2-06 |
| G10 | resident context regression | execute chain about 130,774 B pre-diet (SEC-32) | no increase vs origin/main after diet (measure on main first) | `wc -c` script | all workflow edits |

M1 exit = G1, G2, G4, G5, G9 pass.

### 8.4 Owner-approval items (per doc 26)

Approval required before work (`approval_required: true` in the backlog): P0-02, P0-04, P0-06, P0-07 (defaults that change consumer behaviour); P1-06, P1-07 (replace prose merge, set default ceilings); P2-01..P2-03 (run project commands, first blocking policy, completion semantics); P3-02, P3-03, P3-05, P3-08 (launch agents, external binary with unverified licence, writes to the owner's work system, permission enforcement); P4-01, P4-02, P4-04, P4-05, P4-07 (new interface, packaging, publishing and legal, file removal, token spend). Repository rules also apply: no push without per-push approval; changes to CI workflows need confirmation first.

---

## 9. Security and quality-gate posture

### 9.1 Quality-gate matrix (what exists, per doc 13)

| Gate | Exists as | Enforced by code? | Records evidence? | Note |
|---|---|---|---|---|
| Commit format, no AI attribution, no `--no-verify` | `rcode-tools commit` validator | yes | no | one of the few real code gates (REPO-13 class) |
| `node --check` at Stop | `stop-verify` hook | advisory | no | JS/JSON syntax only |
| Executor self-check | prompt checklist | no | no | executor can mark its own task complete (SEC-08) |
| Planner-declared `<verify>` commands | LLM runs extracted commands | no (no `verify run`) | no | prod-only failures pass if unit tests pass |
| Code review gate | prompt | no | no | reads source, does not build |
| Regression gate | prompt | no | no | re-runs prior jest/vitest files only (SEC-05) |
| Schema-drift (Prisma) | `verify.cjs` | non-blocking in practice (SEC-06) | no | `blocking = Boolean(opts.block) && drift`; `--block` only from argv |
| Verifier and falsifier | prompt, independent context | no | text stamp | independence is context-level only (SEC-07); `falsification: upheld` is plain text |
| `verify artifacts`, `verify key-links` | referenced everywhere | **not implemented** (SEC-04) | n/a | |
| Browser/e2e/a11y/perf/visual/SEO gates | skills | not completion requirements (SEC-10) | no | |
| rcode's own CI | GitHub Actions (matrix Node 18/20/22/24 x 3 OSes) | yes | yes | the only real executed gate (SEC-11) |

Test posture: about 581 test call sites in 87 files; recent safety fixes verified by greps over Markdown; no behavioural test for locking, resume, concurrency or completion.

### 9.2 Threat summary (per doc 15 unless marked)

| ID | Threat | Posture today | Target |
|---|---|---|---|
| SEC-20 | Untrusted repo content injected into context with no fence | not implemented; any contributor with write access to `.rcode/` or `.planning/` can steer every agent session | fence plus provenance envelope, "memory is data" preamble, secret scan (P0-11) |
| SEC-21 | Hooks execute repo-local scripts on every event; self-heal copies repo code into `.rcode/bin/lib` | no hash or version pin; host project-trust dialog is the real control | point hooks at the installed versioned binary or verify a manifest hash |
| SEC-22/23 | bash-guard bypasses; self-typable approval; ship vs guard | F4, VERIFIED-HERE | tokenizer, approval files, pre-push hook (P0-04) |
| SEC-24 | Dashboard launches skip-permissions agents; Origin-only guard | F8, VERIFIED-HERE | Host/Origin hardening, permission profile, view-only default (P0-07) |
| SEC-25 | One shell-string sink in the scanner | present | remove (P0-08) |
| SEC-27 | Manual unattested `npm publish`; global postinstall writes to `~/.claude` | supply-chain surface | CI publish with provenance (P4-04; needs owner decision BL-7) |
| SEC-33 | No ceiling on autonomous runs | prompt-level only | persisted budgets and halt (P1-07, P1-09) |
| REPO-05/07 | Installer silently overwrites under `--yes` with no backup; uninstall residue | data-loss risk | backup-on-overwrite, uninstall matrix (P0-06, G6) |

Host permission modes and devcontainers remain the real boundary; the target design explicitly labels rcode's controls defence-in-depth. A fail-closed bash-guard will block the project's own `merge-strategy` `reset --hard` and `/rcode-ship` flows unless the prose is fixed in the same change (risk R-6); a legacy token is accepted for one release behind a flag.

### 9.3 Risk register (top items, per doc 28)

| ID | Risk | L | I | Mitigation (task) |
|---|---|---|---|---|
| R-1 | Local adapter launches processes and widens attack surface | M | H | permission profiles, no skip-permissions default, env allowlist, contract suite, off by default (P3-02) |
| R-2 | Completion guard blocks legitimate projects with no verification flow or flaky gates | H | M | `unverified` degrade, `workflow.completion_guard` flag, per-gate `required_for`, flake policy (P0-02, P2-01) |
| R-3 | JSONL ledger unsafe on NFS/SMB; Windows `O_APPEND` semantics; large runs slow folds | M | M | support matrix, compaction event, escalation trigger (P1-01) |
| R-4 | Lease false expiry duplicates work | M | H | idempotency key plus commit-presence check before restart; generous TTL (P1-03) |
| R-5 | Prompt/code drift returns (workflows call missing subcommands or never-set gate variables) | H | M | gate-variable lint, subcommand parity tests (P0-10) |
| R-13 | Single maintainer: about 45 tasks exceed bus-factor-1 capacity | H | H | M1 first (9 tasks), then reassess |
| R-16 | Claude Code natively ships skills, subagents, hooks, plugins: the persona layer is commoditised | H | H | differentiate on evidence-gated completion, ledger, memory, multi-host JSON control plane (P4-02) |
| R-19 | Licence/attribution defect for ported content; AGPL contamination if Herdr code were vendored | M | H | notices; external-process-only for Herdr; owner and legal review |

---

## 10. Explicit unknowns and owner decisions required

### 10.1 Blockers and owner decisions (BL list, per doc 28)

| ID | Item | Gates | Owner |
|---|---|---|---|
| BL-1 | Findings not re-baselined on origin/main | every P0/P1 scope | audit owner (P0-00) |
| BL-2 | Default behaviour changes shipped to consumers: completion guard, bash-guard fail-closed with approval files, dashboard view-only default, installer backup-on-overwrite | P0-02, P0-04, P0-06, P0-07 | owner |
| BL-3 | Herdr canonical repository and licence unverified (AGPL claim from secondary sources; forks exist) | P3-03 | owner |
| BL-4 | Permission to run project commands as gates; default gate sets per project type | P2-01 | owner |
| BL-5 | Which findings survive on main: only a diff-based partial re-baseline exists; `install.js`, `rcode-tools.cjs` changes and new state writers unaudited | P0-00 scope | audit owner |
| BL-6 | Upstream-notice and legal review for ported third-party-derived skills; the owner's "never name inspiration sources" policy conflicts with MIT notice duty (PROD-09) | P4-04 | owner and counsel |
| BL-7 | npm publish is manual and unattested; CI publish needs token and provenance setup and edits CI workflows (repo rule: confirm first) | P4-04 | owner |
| BL-8 | Token-spend authorization for LLM benchmarks (none given; budget cells left as placeholders) | P4-07, performance step 0C | owner |

Additional owner decisions surfaced by the audit (not numbered BL in the source): whether Raees may spawn subagents (RAES-14); which of Gemini and Codex support to remove or implement (RAES-36, PROD-02); acceptance of the proposed positioning ("verification and memory layer", dropping "multi-agent framework"); the non-inferiority margin for benchmarks (placeholder 10 percentage points).

### 10.2 Unknowns that could change the plan (per doc 28 s D, plus token audit)

1. Which findings are already fixed on main (P0-00).
2. Whether hook payloads carry `usage` / `changed_files` / `tool_response` and whether hook stderr or `additionalContext` reaches the model (cost telemetry and advisory hooks may be dead).
3. Claude Code subagent isolation and `isolation: worktree` crash and cleanup behaviour.
4. Live Herdr semantics of `agent prompt --wait` and `events.subscribe` (help-verified only), plus its licence.
5. Codex subagent support status (docs disagree; not load-bearing).
6. Windows behaviour of hooks (`sh -c`, `sleep`).
7. Real failure rates of LLM-run waves (no telemetry exists).
8. DNS-rebinding exploitability of the orchestrator token endpoint.
9. The remaining roughly 30 Project OS tools and their approval semantics (five schemas verified; no tool called).
10. Real time-to-first-value for a new user (never measured).
11. Whether the host expands nested `@` includes inside included files and agent definitions (all spawn-size figures are upper bounds until measured).
12. Marginal quality of each agent and the share of real prompts that are L0/L1 (decides total impact of the router).
13. Whether the v4.19.1 postinstall really installs the minimal profile (CHANGELOG claim only).

### 10.3 Inconsistencies found between source documents

| # | Inconsistency | Resolution here |
|---|---|---|
| 1 | Gap to main stated as **53 commits** (docs 00, 26, 28, 29) and **66 commits** (doc 01, `rev-list HEAD..v4.19.1`); doc 00 mentions both | Different measures (main tip vs tag). Both quoted; neither re-run |
| 2 | Doc 29 says the spec has 25 distinct questions yet answers 26 | Slot 26 carries the re-baseline status (doc 29 says so explicitly); not an error |
| 3 | Golden-path cost: CHANGELOG, doc 16 and doc 27 call about 262,500 tokens "measured"; the token audit shows only 202,858 is hard and the rest is an orchestrator estimate | This report uses 202,858 |
| 4 | Always-on listing size appears three ways: 27,169 + 9,503 + 13,004 chars (seed brief), 48,509 chars total with rcode 35,551 (token audit), 23,832 + 10,703 + 8,532 B (doc 16); installed copy is post-diet, scopes differ | Not reconciled; this report quotes the token audit and says so |
| 5 | Reference file count: 94 in the inventory vs 85 for a top-level `ls` of the references directory | 94 is a recursive count (not re-run recursively here) |
| 6 | Resume read line: `resume-work.md:87` (audited tree) vs line 75 (tag v4.19.1) | Same defect at two line numbers in two trees; 87 VERIFIED-HERE |
| 7 | Full-profile listing estimate: 8,043 (token audit, source) vs 8,318 (CHANGELOG, isolated-HOME install) | Within 3.3%; scope difference; quote "about 8.0-8.3k" |
| 8 | "15.3k to 0.9k tokens" for `/rcode-plan` vs measured whole-workflow bytes up about 10% | Headline counts only command plus one include level |
| 9 | Exec summary says "8 (+2 'Fully implemented')" while the matrix has two spellings of the top class | Both counted as 10 here (VERIFIED-HERE) |
| 10 | Persistence: docs 04/08 say "SQLite or JSONL", doc 12 recommends JSONL | Resolved to JSONL (doc 00 R1) |
| 11 | Herdr licence (doc 20 AGPL vs doc 09 official docs and local binary); Codex subagents (docs 05/06/19 vs doc 20) | Unresolved (doc 00 R3, R4) |
| 12 | Hooks described as active guarantees in several docs vs not registered in the settings files on the audit box (TOK-10) | Treat as dormant until OPT-05 |
| 13 | Token-audit brief pointed memory selection at `cli/lib/memory-bank.cjs`; selection is in `rcode/bin/lib/memory-select.cjs` | Corrected by the token audit (D1) |

---

## 11. Appendix

### 11.1 Deliverables index

Directory `docs/audit/rcode-platform/` (relative to the repository root):

| File | Content |
|---|---|
| 00-executive-summary.md | verdict, reconciliations R1-R12, synthesis verification table |
| 01-repository-inventory.md | git state, manifests, counts, build/CI, installer (REPO-01..08) |
| 02-current-architecture.md | components, state, hooks, dashboard (REPO-09..14) |
| 03-execution-lifecycle.md | step trace, state transitions (REPO-15..19) |
| 04-raes-orchestrator-audit.md | Raees and the PTY launcher (RAES-01..19) |
| 05-agent-catalog-audit.md | 46 agents, roster sources, resolvers (RAES-20..29) |
| 06-skills-and-commands.md | commands, skills, parity (RAES-30..39) |
| 07-memory-architecture.md | Memory Bank, selector, injection (MEM-01..12) |
| 08-workflow-engine.md | LLM-interpreted workflows, capability matrix (RAES-50..63) |
| 09-runtime-and-herdr-integration.md | Herdr facts and the RuntimeAdapter sketch (RT-01..12) |
| 10-project-os-integration.md | tracker contract (RT-13..15) |
| 11-concurrency-and-worktrees.md | state races, worktree lifecycle (MEM-13..21) |
| 12-durable-state-and-recovery.md | schema drift, crash consistency, leases (MEM-22..26) |
| 13-quality-gates.md | gate matrix, completion scenario (SEC-01..11) |
| 14-mcp-and-tool-architecture.md | tool roles, MCP |
| 15-security-threat-model.md | trust boundaries, SEC-20..30 |
| 16-cost-and-resource-management.md | context size, telemetry, budgets (SEC-31..34) |
| 17-observability-and-dx.md | logs, dashboard, DX |
| 18-plugin-and-sdk-architecture.md | extension seams |
| 19-open-source-product-review.md | product readiness (PROD-01..13) |
| 20-competitor-gap-analysis.md | hosts and agent frameworks |
| 21-real-world-workflow-analysis.md | Scenarios A-G (revamp, multi-project queue, interrupted execution, independent verification, SEO research, catalog research, security incident) plus operating modes H-M |
| 22-architecture-options.md | options A-E on 12 criteria |
| 23-recommended-target-architecture.md | layers, invariants, non-goals |
| 24-data-models-and-contracts.md | existing schemas and new contracts |
| 25-architecture-decision-records.md | AUD-1..10 |
| 26-implementation-roadmap.md | P0-00..P4-09, gates G1-G10, M1 |
| 27-benchmark-strategy.md | suites B1-B7, threats to validity, authorization gate |
| 28-risks-and-blockers.md | BL-1..8, R-1..22, unknowns |
| 29-final-recommendation.md | answers to the owner's questions |
| architecture-diagrams.md | D1-D5 Mermaid diagrams |
| capability-matrix.csv | 170 findings (id, capability, classification, path, lines, confidence, notes) |
| agent-inventory.csv, dependency-inventory.csv | agents, dependencies |
| proposed-backlog.json | 45 tasks (id, priority, title, depends_on, complexity, risk, approval_required, acceptance) |
| evidence-index.md | finding to evidence mapping |
| RCODE-AUDIT-CONSOLIDATED.md | this report |

Directory `docs/audit/token-efficiency/`:

| File | Content |
|---|---|
| TOKEN-EFFICIENCY-AUDIT.md | synthesis, ten questions, spot-check log, discrepancies D1-D8 |
| PERFORMANCE-ROADMAP.md | step 0, revised targets, R1-R3, do-not-do list |
| BENCHMARK-RESULTS.md, BENCHMARK-BASELINE.json | protocol and arms (nothing run; tables intentionally empty) |
| CONTEXT-LOADING-TRACE.md, AGENT-OVERHEAD-ANALYSIS.md | resident context and per-spawn payloads (LAT/TOK) |
| LATENCY-PROFILE.md, TOOL-OUTPUT-AUDIT.md | hook and CLI timings, unbounded outputs |
| DUPLICATION-REPORT.md, DETERMINISTIC-CANDIDATES.md | repeated blocks, prose that could be code |
| CONTEXT-ENGINE-ARCHITECTURE.md, ADAPTIVE-EXECUTION-DESIGN.md, TOKEN-BUDGET-DESIGN.md | proposed designs (L0-L3 router, budgets) |
| OPTIMIZATION-BACKLOG.json | 25 items OPT-00..OPT-24 |
| PROMPT-INVENTORY.csv, _fragments-LAT.csv, _fragments-TOK.csv | 2,756-file byte inventory and finding fragments |

Documents I read in full for this report: 00, 22, 23, 24, 25, 28, 29, architecture-diagrams, TOKEN-EFFICIENCY-AUDIT, PERFORMANCE-ROADMAP, BENCHMARK-RESULTS, plus the full finding blocks quoted from docs 11, 13, 09, 21 and 27; docs 01, 03, 04, 07, 08, 12, 15, 16 and the remaining token documents were read by section and headings, and the capability matrix and backlog were parsed by script. Claims drawn from unread portions are marked "per doc".

### 11.2 How to reproduce the key measurements

All commands run from the repository root at HEAD `c017a1f7` on a machine with Node 18+ and git. Use a scratch directory for anything that writes. No command needs a network or spends model tokens.

**Identity and counts (re-run for this report)**

```bash
git rev-parse --short HEAD && git describe --tags         # c017a1f7, v4.17.0-13-gc017a1f7
git rev-list --count HEAD..v4.19.1                         # 66 (doc 01); main tip count 53 per orchestrator
ls rcode/agents/*.md | wc -l                               # 46
ls rcode/commands | wc -l                                  # 117
ls rcode/workflows | wc -l                                 # 131
find rcode/skills -name SKILL.md | wc -l                   # 99
wc -l rcode/bin/rcode-tools.cjs rcode/bin/rcode-hooks.cjs server/orchestrator.js cli/install.js
wc -c .rcode/state.json                                    # 75358 on the audit box
```

**Finding statistics** (parses the 170-row matrix; run from `docs/audit/rcode-platform/`)

```bash
node -e '
const t=require("fs").readFileSync("capability-matrix.csv","utf8").trim().split("\n");
function p(l){const r=[];let c="",q=false;for(const ch of l){if(ch=="\""){q=!q}else if(ch==","&&!q){r.push(c);c=""}else c+=ch}r.push(c);return r}
const rows=t.slice(1).map(p),cnt={};for(const r of rows)cnt[r[2]]=(cnt[r[2]]||0)+1;
console.log(rows.length,new Set(rows.map(r=>r[0])).size,cnt)'
node -e 'const b=JSON.parse(require("fs").readFileSync("proposed-backlog.json","utf8"));console.log(Object.keys(b).length)'   # 45
```

**bash-guard corpus (F4; re-run for this report; exit 2 = blocked)**

```bash
for c in 'git push origin main' 'git -C . push origin main' 'git -c core.x=1 push origin main' \
         'RCODE_PUSH_OK=1 git push origin main' 'git branch -D main' 'gh pr merge 1 --squash' 'npm publish'; do
  printf '%s' "{\"tool_name\":\"Bash\",\"tool_input\":{\"command\":\"$c\"}}" \
    | node rcode/bin/rcode-hooks.cjs bash-guard >/dev/null 2>&1; echo "exit=$? :: $c"
done
# observed: 2, 0, 0, 0, 0, 0, 0
```

**Lost state updates (F1; fixture shape per doc 11, not re-run in this pass)**

```bash
T=$(mktemp -d) && cp -r .rcode "$T/" && cp -r .planning "$T/" 2>/dev/null; cd "$T" && git init -q
for i in $(seq 12); do node .rcode/bin/rcode-tools.cjs state add-blocker "b$i" >/dev/null 2>&1 & done; wait
node -e 'const s=JSON.parse(require("fs").readFileSync(".rcode/state.json","utf8"));console.log(s.blockers.length)'
# doc 11 observed 2, 4 (+1 ENOENT crash), 2 of 12; sequential control 12 of 12; first confirm the baseline blocker count in the copy
```

`add-blocker` takes the description as positional arguments (VERIFIED-HERE at `state-decisions.cjs:170-186`); in the real run subtract any blockers already present in the copied state.

**Completion without verification (F2)**: read `rcode/bin/lib/phase.cjs:287-345` and `445-482`; for an executable check, in a scratch project run `rcode-tools phase set-status <n> complete` with no `VERIFICATION.md` present and observe `ok: true`.

**Orchestrator exit-code mapping (F3)**: `sed -n 680,695p server/orchestrator.js` and `sed -n 762,780p server/orchestrator.js`.

**Raees tool list (F3)**: `sed -n 1,8p rcode/agents/rcode-orchestrator.md`; `grep -l "^tools:.*\(Task\|Agent\)" rcode/agents/*.md` should print nothing (per doc 00 verification 3).

**Herdr skill keystrokes (F5)**: `grep -n "send-keys\|send-text\|sleep 7" rcode/skills/actions/4-implementation/rcode-herdr-orchestration/SKILL.md`; Herdr API existence: `herdr agent --help`, `herdr agent prompt --help`, `herdr status` (Herdr 0.9.5 was installed on the audit box).

**HANDOFF path split (F6)**: `grep -n HANDOFF rcode/workflows/resume-work.md rcode/workflows/pause-work.md rcode/bin/rcode-hooks.cjs`.

**Dead detector (F7)**: `sed -n 160,168p rcode/workflows/execute-sprint.md`.

**Dashboard privilege (F8)**: `grep -n "dangerously-skip-permissions" server/orchestrator.js`; `sed -n 88,100p server/dashboard.js`.

**Telemetry absence and cost-track input (F9)**: `ls .rcode/telemetry ~/.rcode/logs` (both absent on the audit box); `sed -n 746,760p rcode/bin/rcode-hooks.cjs`.

**Token and latency measurements (token audit; not re-run in this pass except where noted)**

```bash
# SessionStart emission (6,427 B per audit): run in a scratch copy, never in the real repo
T=$(mktemp -d); cp -r .rcode .planning "$T"/; (cd "$T" && git init -q && HOME="$T" \
  echo '{}' | node .rcode/bin/rcode-hooks.cjs session-start | wc -c)
# prompt-router emission for a trivial prompt (0 B per audit)
echo '{"prompt":"fix a typo in README"}' | node rcode/bin/rcode-hooks.cjs prompt-router | wc -c
# council reads the whole state file (VERIFIED-HERE)
sed -n 203p rcode/workflows/council.md; wc -c .rcode/state.json
# step-file byte deltas on main (+10.2% plan, +9.2% execute per audit)
git show origin/main:rcode/workflows/plan.md | wc -c
# static listing budget on main, without installing (deps stubbed in a scratch dir, per token audit)
git archive origin/main | tar -x -C "$(mktemp -d)"   # then run scripts/token-budget.cjs --json
# classify-plan substring bug
node rcode/bin/rcode-tools.cjs classify-plan --files=scripts/build.cjs --objective="tweak build script"   # frontend / rcode-haitham
```

Hook latency: five repeated `node rcode/bin/rcode-hooks.cjs <sub> < sample.json` timings in a scratch copy, compared against `node -e 0` (floor 26 ms median per audit; run on a quiet box because the audit's origin/main runs were under load).

**Not reproducible without authorization**: any LLM benchmark. The protocol (5 arms, 10 task tiers, cold and warm cache definitions, N=5 or 3, median plus IQR plus bootstrap CI, hidden acceptance tests, non-inferiority rule) is in `BENCHMARK-RESULTS.md` and `27-benchmark-strategy.md`; 440 full-matrix runs and a 6-run pilot are specified; budget cells are intentionally blank pending owner authorization.

### 11.3 Benchmark suites (per doc 27) for the roadmap's gates

| Suite | Needs an LLM? | Purpose |
|---|---|---|
| B1 state and ledger integrity | no (CI) | concurrent writers, torn last line, fuzzed truncation, 10 concurrent appenders |
| B2 policy corpus | no (CI) | at least 40 commands, must-block and named-safe sets |
| B3 completion integrity | no (CI) | mutation fixtures: red build, stale HEAD, forged stamp |
| B4 crash, resume, duplicates | no (scripted fake worker, CI) | `kill -9` recovery, race of two schedulers |
| B5 end-to-end task success | yes (owner authorization) | real-agent success, tokens, time, quality |
| B6 context size regression | no (CI) | per-spawn and per-run closure bytes |
| B7 runtime adapter contract | no with a stub agent | adapter conformance |

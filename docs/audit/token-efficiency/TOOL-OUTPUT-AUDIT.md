# Tool-output audit (PREFIX LAT)

Method: grep of rcode/workflows (HEAD) and `git grep` on origin/main (219ae600); real byte counts of read-only rcode-tools output in a scratchpad copy (no repo/home writes); structure-only read of ~/.claude.json and ~/.claude/mcp.json (server names/types only; env/headers/args never printed). tok = B/4, ESTIMATE.
Rule applied to every proposal: never hide failures or security warnings. Compress successes; keep failing lines, exit codes, stderr tails and `critical/high` findings verbatim; always leave an artifact path for the full output.

## 1. rcode-tools output sizes (measured stdout B, working tree; origin/main where noted)
state read 75,358 (~18.8k tok) | state get (no field) 75,358 | **state brief (origin/main) 5,031 (~1.26k)** | help 9,320 | phases list 15,112 | audit-uat 7,582 | roadmap list-phases 4,637 | init plan-phase 3,006 | init execute 1,551 | select-panel 1,340 | list-agents 875 | everything else <300. SessionStart hook 6,427 (working tree) / 2,776 (origin/main). pre-compact hook 2,899-3,010. Note the 75 KB is this repo's mature state (26 phases); a young project is far smaller.

### LAT-36 Raw state.json still dumped by four workflows
- Classification: Partially implemented
- Path(s): workflows/council.md:203 (`test -f .rcode/state.json && cat .rcode/state.json`; also 204 config.yaml, 257), pause-work.md:38, stats.md:29, session-report.md:41, forensics.md:29 (HEAD)
- Evidence: each is an unconditional `cat` of the whole file: 75,358 B here. origin/main converted forensics.md:26 to the state digest and replaced 13 `state read | python3` pipes (now 4 `python3` matches in workflows), but council.md:203, pause-work.md:38, stats.md:29 remain on origin/main. Also unbounded: `cat .planning/ROADMAP.md` at autonomous steps 02-init-discover.md:78 and 05-iterate.md:62 (origin/main; CHANGELOG #1064 claimed these were removed for the loop; two sites remain), `cat ${PHASE_DIR}/*-VERIFICATION.md` in ship.md:119, cleanup.md:22,50 (MILESTONES.md).
- Test evidence: none found for "no raw state cat".
- Maturity / limitations: council's panelists never get the raw file (only a 5-8 line block, council.md:216-224), so the cost is orchestrator-side, once per council.
- Architectural consequence: swap to `state brief`/`state field`; add a lint in test/ that fails on `cat .rcode/state.json` in workflows.
- Confidence: high
- origin/main: PARTIAL.

### LAT-37 `state get` with no field is an alias for the full dump
- Classification: Partially implemented
- Path(s): bin/rcode-tools.cjs state dispatch (help text "state get -> alias for state read"); origin/main state projections
- Evidence: on origin/main `state get` returned 75,358 B (same as read); only `brief`, `field`, `phase-status` are bounded.
- Architectural consequence: a bare `state get` is a footgun; default it to `brief`, keep `read` for the full dump.
- Confidence: high (measured)
- origin/main: OPEN.

## 2. Workflow patterns that inflate tool output

### LAT-38 Unbounded or whole-file reads directed at agents
- Classification: Documentation or prompt only
- Path(s): execute-verify-phase-goal.md:214 (`cat {phase_dir}/{phase_num}-VERIFICATION.md` "full report"), execute.md:~660 (failing verify commands: "Output: {stderr/stdout}" unbounded), execute-regression-gates.md:38 (`python -m pytest ... -q --tb=short 2>&1` full run, no tail), audit-fix.md:135 (`npm test 2>&1 | tail -20`, bounded, good), verify-phase.md:225 (skip-marker grep, bounded by pattern), karpathy-audit.md:227-236 (`git diff ${DIFF_BASE}..HEAD -- "$file"` per file in a loop, no cap), diff.md:31 (`git diff $sha1 $sha2 -- .planning/ .rcode/state.json`: pulls the 75 KB state diff), session-report.md:143-145 (`git log ... | head -20`, bounded).
- Evidence: bounded forms exist (`head -20`, `tail -20`, `--name-only`, `--stat`) and are used for scope discovery (code-review.md:257-262 uses `--name-only` with pathspec exclusions: good). Unbounded: the ones listed. Executor prompts tell agents to run `<verify>` commands whose logs go straight into the transcript; the planner template forbids raw `jest` and mandates `pnpm run <script>` but sets no output cap (plan-spawn-planner.md:230-245).
- Maturity / limitations: reviewer/verifier/falsifier each re-`Read` the same SUMMARY/SPRINT/source files (AGENT-OVERHEAD LAT-05/06); that is read amplification, not command-output bloat.
- Architectural consequence: add a `verify run` wrapper (DETERMINISTIC LAT-29) that tees full logs to `.planning/phases/<p>/logs/<cmd>.log`, returns exit code + last 40 lines on failure + one line on success.
- Confidence: medium (prose read, not executed)
- origin/main: OPEN.

### LAT-39 Directory/file listings
- Classification: Documentation or prompt only
- Path(s): council.md:213-215 (`git log --oneline -20`, `ls -la`, `head -60 README.md`, manifests `head -40`: bounded and labelled "Target < 2k tokens"), execute-sprint.md:200 (`cat ...SPRINT.md`: a plan file, needed), init/scan flows (not exhaustively audited)
- Evidence: the council scan is the best-bounded example in the repo (explicit caps). Most `ls`/`find` uses I saw are `| head`.
- Confidence: medium (spot-sampled, not exhaustive)

## 3. Hook output as context

### LAT-40 pre-tool-use "large-read" hook is not a size check and is not installed by the template
- Classification: Partially implemented
- Path(s): bin/rcode-hooks.cjs:1114-1152 (`shouldNudgeCompact`: regex `RESEARCH\.md|SUMMARY\.md|ROADMAP\.md` on the Read path or Bash command; message "Context nearing limit - consider /compact"), cli/lib/install-hooks.cjs:138 (VALID_SUBS lists it), templates/settings-hooks.json (no entry references `pre-tool-use`; matchers present: Edit|Write, SlashCommand, Bash x2, and "" x4)
- Evidence: I fed it a Read of the 187 KB rcode-tools.cjs: it printed nothing (name does not match); it never stats the file; the "context nearing limit" text is printed whether or not context is near the limit. It writes to stderr, which Claude Code shows to the user/model only on exit code 2 or in verbose mode, so even a match may not reach the model (runtime behavior UNVERIFIED). Template installs no Read matcher at all, so the hook cannot fire in a template-installed project.
- Test evidence: test/ has hook tests for compact-nudge (not re-run); none found proving pre-tool-use is wired.
- Maturity / limitations: effectively decorative.
- Architectural consequence: real large-read protection would be a PreToolUse Read hook that stats the file and, over N KB (say 40 KB) with no offset/limit, exits 2 with "use offset/limit or Grep" (blocking the unbounded read, not hiding anything). Failures/warnings are untouched.
- Confidence: high on code, medium on stderr visibility
- origin/main: not re-read.

### LAT-41 post-commit hook reads a field the PostToolUse event may not provide
- Classification: Implemented but insufficiently tested
- Path(s): bin/rcode-hooks.cjs:236-247 (`tool_input.output`/`input.output`)
- Evidence: PostToolUse carries `tool_response`; if `output` is always empty the hook exits at the `commitMatch` guard and never validates commits (also see LATENCY LAT-16). Consequence for RTK: because the hook never reads tool stdout, RTK's output compression cannot break it, but it also cannot validate anything.
- Confidence: medium
- origin/main: not re-read.

## 4. RTK interplay (user has an rtk proxy hook)
### LAT-42 RTK and rcode hooks both mutate Bash, order is host-defined
- Classification: Unable to verify
- Path(s): `which rtk` -> /home/hanzla/.local/bin/rtk 0.37.1; ~/.claude/RTK.md (documents "git status -> rtk git status" via a Claude Code hook); ~/.claude/settings.json has no `hooks` key (hook registration is therefore elsewhere: plugin or managed settings; not visible to me); ~/.claude/hooks/lean-ctx-rewrite.sh exists (rewrites git/npm/pnpm/docker... to `lean-ctx -c`), not referenced in settings.json
- Evidence / analysis:
  - rcode `bash-guard` (rcode-hooks.cjs:336-460) inspects the command string; RTK/lean-ctx rewrite the same string. If a rewriter runs first, bash-guard sees `rtk git push` / `lean-ctx -c git push` and its `git push` and `--no-verify` patterns may not match (token-smuggling handling exists per CHANGELOG 1735 for other shapes; rewrite-prefix not tested here). Hook ordering across plugin/user/project scopes is a host concern (UNVERIFIED).
  - RTK compresses stdout, which helps bloat (LAT-38) but strips lines. rcode flows that parse output (`git log --oneline --all --grep` spot-checks in execute-waves.md:297-312, `git rev-parse`, commit hash capture in quick.md) would see rewritten text; RTK keeps exit codes but can drop context, so a failing test run compressed by RTK must still show failure lines (rtk's own contract; not verified).
  - lean-ctx and RTK doing the same job is a duplicate; having both enabled risks double rewriting (`rtk` of an already `lean-ctx -c` command).
- Test evidence: none found for rcode-hooks vs rewriters.
- Recommendation: add a regression test feeding bash-guard `rtk git push` and `lean-ctx -c git push --force`; keep one compressor; never let a compressor sit in front of `bash-guard` for blocking decisions unless the guard normalizes the rewrite prefix.
- Confidence: low

## 5. MCP tool-description cost (configuration structure only)
### LAT-43 Large always-listed MCP surface
- Classification: Unable to verify (counts approximate; schema sizes not fetched)
- Path(s): ~/.claude.json mcpServers (global): posthog(http), apollo(http), project-os(http), google-analytics(stdio), rea(stdio), gsc-wizard(http), serpup-local(http, failed ECONNREFUSED this session), serpup(http), semrush(http), blender(stdio), surgegraph(http) = 11; project mcpServers: none; project `.mcp.json`: none; ~/.claude/mcp.json (stitch, filesystem, playwright, figma): not a path Claude Code reads for servers as far as I know, and none of those tools appear in this session (consistent, UNVERIFIED). This session also lists connector/plugin servers (Ahrefs, Epidemic Sound, Figma, Gmail, Google Calendar/Drive, Claude Docs, cloudflare, magicpath, claude-in-chrome).
- Evidence: tools are DEFERRED in this session (only names listed; schemas load via ToolSearch), which is the correct mitigation. Counting names by eye from this session's deferred list: rea ~230, gsc-wizard ~190, Ahrefs ~185, serpup ~125, surgegraph ~105, project-os ~75, magicpath ~50, claude-in-chrome 20, blender 10, others <15 each: ~1,000+ names. At ~38 chars/name that is ~40 KB (~10k tok est) of name list per turn (prompt-cached) plus the schema cost of each tool actually loaded. Per-tool description sizes were not measured (loading ~1,000 schemas is exactly the cost to avoid); the three Claude Docs tools whose schemas I do see are ~100-350 chars each.
- Test evidence: n/a.
- Maturity / limitations: rcode itself registers no MCP servers (no `.mcp.json`; the `mcp_tools` block at execute-waves.md:215-221 only tells executors to prefer MCP code-index tools if CLAUDE.md names them).
- Architectural consequence: for rcode sessions, per-project enablement (disable SEO servers like gsc-wizard/serpup/surgegraph/Ahrefs/rea/blender for non-SEO/RE repos) removes ~8-9k tok est of listing with zero quality loss for rcode work. This is an environment property of this user's machine, not an rcode defect.
- Confidence: low-medium

## 6. Proposals (all preserve failures and security output)
1. Pagination/summaries: `state brief` default for bare `state get`; `phases list --limit/--pick` already exists (use it); `audit-uat --summary`; `roadmap list-phases --current` (return the active phase + next 2).
2. Artifact references: long outputs (test logs, REVIEW.md bodies, VERIFICATION.md) written to a phase `logs/` or the existing REVIEW/VERIFICATION file; the transcript gets path + status line + counts (the REVIEW.md frontmatter `critical/high/medium/low` pattern, execute.md:~700, is already the right shape and fails closed when malformed).
3. Failure fidelity: wrappers return `exit`, last 40 lines of stderr and every line matching /error|fail|critical|security|vulnerab/i; compression only applies on exit 0.
4. Block, don't hide: unbounded Read guard (LAT-40) exits 2 with an instruction instead of truncating content.
5. CI lint: forbid `cat .rcode/state.json` and bare `state read` in workflows (test/ grep, like workflows-no-verify.test.cjs).

## Unknowns
- Real Stop/PostToolUse/PreToolUse payload shapes and whether hook stderr reaches the model.
- How RTK/lean-ctx are registered (not in settings.json) and their ordering relative to rcode hooks.
- Exact MCP tool counts and per-tool schema sizes (not fetched on purpose).
- Whether `~/.claude/mcp.json` is read by any client here.

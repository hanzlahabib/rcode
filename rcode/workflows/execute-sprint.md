<purpose>
Execute a phase prompt (SPRINT.md) and create the outcome summary (SUMMARY.md).
</purpose>

<process>
This workflow is split into step files plus on-demand sections so only what you need is loaded.
Execute the steps in order. Before each step, Read its file with the Read tool (paths below are plain paths, never `@`-includes).
Do not read ahead, and skip a step only when its Read-when condition is false.
On-demand files under `execute-sprint/on-demand/` are listed in step 01 — Read them only when that step's table says so.

| # | Step | File | Read when |
|---|------|------|-----------|
| 01 | Required reading, on-demand table, owner_agent_resolution | `.rcode/workflows/execute-sprint/steps/01-owner-preamble.md` | Always, first |
| 02 | Dependency preflight, init_context, identify plan, snapshot | `.rcode/workflows/execute-sprint/steps/02-init.md` | Always |
| 03 | parse_segments, agent tracking, Pattern A/B/C | `.rcode/workflows/execute-sprint/steps/03-routing.md` | Always (routing) |
| 04 | load_prompt, previous_phase_check, per-task execute loop | `.rcode/workflows/execute-sprint/steps/04-execute-loop.md` | While executing tasks |
| 05 | precommit handling, task_commit, post_step_revert_gate | `.rcode/workflows/execute-sprint/steps/05-commit-protocol.md` | Before/when committing each task |
| 06 | verification_failure_gate, timing, user-setup, SUMMARY | `.rcode/workflows/execute-sprint/steps/06-verify-summary.md` | After tasks complete |
| 07 | State, decisions, continuity, phase/roadmap/requirements/git/map | `.rcode/workflows/execute-sprint/steps/07-state-roadmap.md` | After SUMMARY |
| 08 | offer_next | `.rcode/workflows/execute-sprint/steps/08-offer-next.md` | Last |

Rules that hold for every step:
- Read step 01 first, in full, before taking any action — it carries required reading, the OPT-08 on-demand table, and owner resolution.
- Re-Read a step file if its content is no longer in context (compaction / loop-back).
- Step files keep their original `<step>` / `<preflight>` / protocol tags; references such as `task_commit` or `checkpoint_protocol` point into the step or on-demand files above.
- Never `@`-include step or on-demand files from a Task prompt — only this orchestrator may be `@`-included (OPT-08 continue).
</process>

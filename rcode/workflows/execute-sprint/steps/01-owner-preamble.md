<!-- execute-sprint step 01: owner resolution + required reading. Always first. -->

<required_reading>
Read STATE.md before any operation to load project context.
Read config.yaml for planning behavior settings.

@.rcode/references/git-integration.md
@.rcode/references/karpathy-guidelines.md
</required_reading>

<available_agent_types>
Valid rcode subagent types (use exact names — do not fall back to 'general-purpose'):
- rcode-executor — Executes plan tasks, commits, creates SUMMARY.md (default)
- rcode-haitham / rcode-hanzla / rcode-omar / rcode-waleed / rcode-yousef — same execution contract as rcode-executor (via `@.rcode/references/persona-executor-mode.md`), used ONLY when `owner:` in SPRINT.md frontmatter names one of them (see `owner_agent_resolution` below)
</available_agent_types>


<on_demand_sections>
**OPT-08 — load only when needed (Read tool, plain path, never `@`-include).** These used to ship inside every executor spawn via `@.rcode/workflows/execute-sprint.md`.

| Section | File | Read when |
|---------|------|-----------|
| Deviation + auth gates | `.rcode/workflows/execute-sprint/on-demand/deviation.md` | Before applying Rule 1–4, documenting deviations, or handling an auth gate |
| TDD | `.rcode/workflows/execute-sprint/on-demand/tdd.md` | Plan or task has `tdd="true"` / `type: tdd` |
| Checkpoint | `.rcode/workflows/execute-sprint/on-demand/checkpoint.md` | SPRINT.md has `type="checkpoint` or a dynamic checkpoint is raised |

Do not read ahead. After Read, follow that file's instructions exactly, then return here.
</on_demand_sections>


<step name="owner_agent_resolution">
**Resolve which agent actually executes this plan.**

Read the `owner:` field from the SPRINT.md frontmatter (set by `/rcode-plan` from the council decision's lead persona, when one exists — see `plan.md`'s `owner_field` step). This is a plain frontmatter read, not a new tool call.

```bash
SPRINT_OWNER=$(grep -m1 '^owner:' .planning/phases/XX-name/{phase}-{plan}-SPRINT.md 2>/dev/null | sed 's/^owner:[[:space:]]*//' | tr -d '"' | xargs)
VALID_OWNERS="haitham hanzla omar waleed yousef"
if [[ -n "$SPRINT_OWNER" ]] && echo "$VALID_OWNERS" | grep -qw "$SPRINT_OWNER"; then
  EXEC_AGENT="rcode-${SPRINT_OWNER}"
else
  EXEC_AGENT="rcode-executor"
fi
```

Use `$EXEC_AGENT` as the `subagent_type` in every Task spawn below (Pattern A, Pattern B subagent route). No other change to the spawn prompt is needed — the persona file's own conditional clause tells it to load the full executor playbook when it sees `subagent_type` = itself and a SPRINT.md path in the prompt.

**Fall back to `rcode-executor` and note the fallback in SUMMARY.md's Deviations section (do not fail the sprint) when:**
- `$EXEC_AGENT` is a persona and that persona's agent file is not installed in this project, OR
- The persona agent **declines/refuses the role** — a persona's own scope-discipline and anti-injection instincts may correctly distrust a spawn prompt that merely *asserts* "you are the sprint executor" without provenance from a real `/rcode-execute` dispatch (confirmed live: this happens; a hand-authored trigger reads exactly like a prompt-injection attempt to the persona, and refusing that is the correct default). Detect this by the spawn returning zero commits / zero file changes with a refusal-shaped response (no tool calls, explanation citing lack of authorization or wrong capability lane) rather than a normal execution report. Retry once with `rcode-executor`; do not retry the same persona a second time.
</step>

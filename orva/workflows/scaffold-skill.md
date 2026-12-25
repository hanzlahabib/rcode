# Workflow: orva-scaffold-skill

<purpose>
Create a new compliant SKILL.md file for a orva role in one command. Eliminates the friction of finding a folder, reading an existing skill, copying it, renaming, and chasing the 5-component compliance check.

Output: a SKILL.md that already passes `test/compliance.test.cjs` and is ready to be filled in.
</purpose>

## Step 0 — Parse Arguments

Expected forms:

```
/orva-scaffold-skill --role <role> --name <skill-name>
/orva-scaffold-skill --role pm --name sharper-prd-discovery
/orva-scaffold-skill --help
```

Required: `--role` (one of: `pm`, `qa`, `architect`, `frontend`, `backend`, `marketing`, `designer`, `writer`, `engineer`, `ml`, `branding`, `eng-manager`, `analyst`, `director`, `scout`).

Required: `--name` — kebab-case identifier. Validate it matches `^[a-z][a-z0-9-]+$`.

Optional: `--dry-run` — print the file content to stdout instead of writing.

If `$ARGUMENTS` is `--help` or empty, print usage and STOP.

## Step 1 — Resolve target path

Map `--role` to a directory under `orva/skills/actions/`. Group by role family:

| Role flag | Target directory |
|-----------|------------------|
| `pm` | `orva/skills/actions/1-discovery/orva-<name>/` |
| `architect` | `orva/skills/actions/2-planning/orva-<name>/` |
| `engineer`, `frontend`, `backend`, `ml` | `orva/skills/actions/4-implementation/orva-<name>/` |
| `qa` | `orva/skills/actions/5-verification/orva-<name>/` |
| `designer`, `branding` | `orva/skills/actions/3-design/orva-<name>/` |
| `marketing`, `writer`, `eng-manager`, `analyst`, `director`, `scout` | `orva/skills/actions/6-other/orva-<name>/` |

If the directory already exists, abort with: `Skill orva-<name> already exists at <path>. Pick a different --name or delete the existing directory first.`

## Step 2 — Write the template

Write `orva/skills/actions/<group>/orva-<name>/SKILL.md` with this content (substitute `<NAME>`, `<ROLE>`, `<DESCRIPTION_FILLER>`):

```yaml
---
name: orva-<NAME>
description: >
  <One-line summary of what this skill does. Activates when the user says
  "<trigger phrase>", "<another phrase>". Do NOT use for: <negative
  boundaries>.>
triggers:
  - "<trigger phrase 1>"
  - "<trigger phrase 2>"
  - "<trigger phrase 3>"
  - "<trigger phrase 4>"
  - "<trigger phrase 5>"
---

# <NAME> — <ROLE>

## Overview

<2-3 sentences explaining what the skill does and when it's invoked. What
real-world problem does it solve? What does the user get back when they
invoke it?>

## Workflow

<Step-by-step instructions the model follows. Use numbered steps. Each step
should be specific enough that two different models converge to similar
output. Reference orva-tools subcommands where state changes are needed.>

1. <First step>
2. <Second step>
3. <Third step>

## Output Format

<Exact shape of the output. If markdown, include the headers. If JSON, the
schema. The compliance check expects this section verbatim — keep the
heading text as "## Output Format".>

## Examples

### Happy path

<Input → output example showing the skill at its best>

### Edge case

<Input → output for a tricky variant (missing data, ambiguous request, etc.)>

### Negative

<Input that should NOT trigger this skill — show the redirect>
```

## Step 3 — Verify compliance

Run the 5-component check on the new file:

```bash
F="orva/skills/actions/<group>/orva-<name>/SKILL.md"
fails=""
grep -q "^triggers:" "$F" || fails="$fails triggers-frontmatter"
grep -q "^## Overview"      "$F" || fails="$fails overview"
grep -q "^## Workflow"      "$F" || fails="$fails workflow"
grep -q "^## Output Format" "$F" || fails="$fails output-format"
grep -q "^## Examples"      "$F" || fails="$fails examples"

if [ -n "$fails" ]; then
  echo "✖ Scaffolded skill missing components:$fails"
  echo "  This is a bug in the scaffolder template — file an issue."
  exit 1
fi
```

## Step 3.5 — Prove It Moved the Needle

Passing the 5-component check in Step 3 only proves the file has the right shape — a triggers block, an Overview, a Workflow, an Output Format, and Examples. It says nothing about whether loading the skill actually changes what an agent does. A skill can be structurally perfect and still be a no-op in practice: the model reads it, nods along, and then falls back to its untrained default the moment a real scenario hits.

Do not mark a new or edited skill as ready to ship until you've run this gate:

1. **Write at least 3 pressure scenarios**, not one — a happy path, an edge case, and an adversarial/negative case (a task that looks like it should trigger the skill but shouldn't, or one that tempts the wrong shortcut the skill exists to close off). One scenario only proves the skill helps in the single case you thought of; it doesn't reveal whether the Workflow section is under-specified (silent on cases outside the one you tested) or over-specified (steers correctly for the happy path but backfires on an edge case). Phrase each as a concrete task an agent could be handed cold, with no mention of the skill.
2. **Run the control for each scenario.** Spawn a fresh subagent with no memory of this conversation and the skill NOT loaded (do not mention it, do not point at its path). Give it the pressure scenario. Record what it does by default — this is almost always the suboptimal or wrong behavior the skill exists to correct.
3. **Run the treatment for each scenario.** Spawn a second fresh subagent, same scenario, this time with the skill loaded (either by having it available for the model to invoke, or by including its content directly in the prompt). Record what it does.
4. **Spot-check the smallest model tier the skill will actually run under.** If the skill is invoked by subagents that may run on a smaller/cheaper tier than the one you're testing with by default, rerun at least one scenario (the one most likely to expose under-specification) on that smaller tier. A skill that only holds up on a larger model is under-specified — instruction-following sensitivity differs by tier, and a gate that only ever tests the largest tier won't catch that.
5. **Compare.** Each treatment run must diverge from its control run in the specific direction the skill claims to produce. "Both agents produced fine-looking output" is not a pass — the question is whether the skill was the reason for the difference. If any scenario's two runs land on the same behavior, the skill has no measurable effect yet for that case, no matter how clean its markdown is.

If any comparison shows no behavioral difference, the skill is not done. Go back and sharpen the Workflow section, the triggers, or the examples — whichever part failed to actually steer the model — and rerun this gate. Do not ship on structural compliance alone.

Skip this gate only when scaffolding a brand-new, still-empty skill (Step 2's placeholders haven't been filled in yet — there's no behavior to test). Once real content replaces the placeholders, this gate becomes mandatory before the skill is considered ready.

## Step 4 — Confirm and Next Up

Print:

```
✓ Skill scaffolded: orva-<NAME>
  Location: orva/skills/actions/<group>/orva-<NAME>/SKILL.md

  All 5 required components are present (triggers, Overview, Workflow,
  Output Format, Examples). The placeholders need real content before
  the skill becomes useful — and once they're filled in, run Step 3.5
  (Prove It Moved the Needle) before calling the skill done.

▶ Next Up
  $EDITOR orva/skills/actions/<group>/orva-<NAME>/SKILL.md
                                                  # fill in placeholders
  npx orva install --force              # install to .claude/skills/
  node --test test/compliance.test.cjs            # verify compliance
                                                  # then: control vs. treatment
                                                  # subagent run (Step 3.5)
```

## Next Up

- `/orva-install` — install the new skill if it's a module dependency
- `/orva-do` — use the new skill in your workflow

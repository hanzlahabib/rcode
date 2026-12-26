# Workflow: orva-progress

<purpose>
**`/orva-progress` is an alias of `/orva-status --verbose`.**

Historically this was a separate workflow with overlapping data and a heavier render. They both read the same source of truth (`orva-tools progress init`), so we collapsed them: `/orva-status` is the canonical renderer with built-in slim/verbose modes, and `/orva-progress` is a thin alias that always runs in verbose mode.

Use whichever name you prefer — they produce the same output.
</purpose>

<required_reading>
@.orva/workflows/status.md
</required_reading>

<process>

## Step 1 — Delegate to /orva-status in verbose mode

Execute the workflow defined in `.orva/workflows/status.md` end-to-end, with one override:

- Always render in **verbose mode** (full Steps 2–6 output: banner + phases + insights + decisions + blockers + Next Up route tree).
- Treat `$ARGUMENTS` exactly as `/orva-status --verbose $ARGUMENTS` would.

Do not parse ROADMAP.md, walk SUMMARY.md files, or grep state.json directly. If the underlying CLI reports a drift insight, surface it — do not silently compensate.

## Step 2 — Footer note (one-time alias hint)

After the verbose status output, append a single grey line:

```
(/orva-progress is an alias of /orva-status --verbose — same data, same source.)
```

Skip this footer if `$ARGUMENTS` already contains `--no-alias-hint`.

</process>

## Success Criteria

- [ ] Calls the status workflow with verbose mode forced
- [ ] No independent CLI parsing — single source of truth via `progress init`
- [ ] Optional alias hint footer printed unless suppressed

## On Error

Defer to `.orva/workflows/status.md` error handling. This workflow adds nothing on top.

## Next Up

- `/orva-next` — auto-advance to the next logical step
- `/orva-do` — take action on what the progress view surfaced

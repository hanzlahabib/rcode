# State Sync Rule

Referenced by skills that write `ROADMAP.md`, `epics.md`, or sprint artifacts. These artifacts are not authoritative on their own — downstream workflows (`/orva-status`, `/orva-progress`, `/orva-execute`) read `.orva/state.json`. If you write a planning artifact and skip state sync, the project ends up with two divergent pictures.

## The Rule

Immediately after appending content to any of:

- `.planning/ROADMAP.md` — milestones and phases
- `.planning/epics.md` — epics and stories
- `.planning/phases/{phase-dir}/{phase}-{plan}-SPRINT.md` — sprint commitments

Call the state-sync helper:

```bash
node .orva/bin/orva-tools.cjs state sync --from-disk
```

or, for a more targeted write, use the JSON-API helpers exposed by `orva-tools.cjs`:

```bash
node .orva/bin/orva-tools.cjs state upsert-milestone <json>
node .orva/bin/orva-tools.cjs state upsert-phase <json>
node .orva/bin/orva-tools.cjs state upsert-epic <json>
```

If `orva-tools.cjs` does not yet expose the needed subcommand, fall back to `state sync --from-disk` which re-parses `ROADMAP.md` + `epics.md` and rebuilds the relevant sections of `state.json`.

## Verification After Sync

- `node .orva/bin/orva-tools.cjs state phase-status` lists a phase count that matches the phase table in `ROADMAP.md`.
- `/orva-status` and `/orva-progress`, run back-to-back, agree on the current milestone name and phase count.

## Why This Matters

Observed failure (orva, social-poster-x install, Apr 2026):

- User ran `/orva-create-epics-and-stories`.
- `ROADMAP.md` gained 10 phases; `epics.md` gained 62 stories.
- `.orva/state.json` remained at the initial bootstrap with 1 phase.
- `/orva-status` showed 1 phase; `/orva-progress` showed 10.

That divergence is what this rule exists to prevent.

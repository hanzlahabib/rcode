# orva — Public Roadmap

This roadmap is published so every orva user (and every curious observer) can see where orva is going next. Each release below has a scope, an acceptance signal, and is tracked in the GitHub milestone linked beside it.

All dates are targets, not commitments. Scope and dates shift when reality shifts; the roadmap gets updated in the same PR that lands the change.

---

## Shipped

### v1–v3 — Methodology foundation (landed)
- Phrase-activated skills, slash-command methodology, council/chain/discuss modes.
- File-based state in `.orva/`.
- Intent guards, plan verification, post-execute gates.
- Global agents at `~/.orva/agents/` for customization.

### v4.0.0 — `rihal-*` → `orva-*` rename + populated Memory Bank
- Hard rename across the entire stack: `.rihal/` → `.orva/`, `/rihal-*` → `/orva-*`, agent and skill prefixes.
- 45 agents, 116 slash commands, 86 skills, file-based state in `.orva/`.
- Memory Bank ships populated (orva dogfoods its own bank under `.orva/memory/`).
- `brain pull` working end-to-end against real sources.
- Install via `pnpm dlx orva install`.

---

## Next

### v4.x — Per-role contribution onboarding
**Goal:** A new contributor can open a PR improving their role's skill in under 10 minutes, without reading the 5-component compliance doc first.

- In-editor templates (`orva/skills/templates/role/`) that pre-fill the correct structure.
- `/orva-scaffold-skill --role pm` command that generates a ready-to-fill skill.
- Automated compliance check in CI (no reviewer time spent on structural issues).

### v4.x — Progress/status UX polish
**Goal:** Running `/orva-progress` or `/orva-status` on any project feels instantaneous and actionable — pre-computed CLI output, surfaced insights, and an intent-based Next Up menu instead of a single suggestion.

- Pre-computed CLI output, insight block for drift, intent-tree Next Up.
- Opt-in telemetry on skill invocations so we know what's actually used.

---

## On the horizon

### v5.0 — MCP server
**Goal:** No more `/orva-update`. The orva brain is queried live; every orva user's AI always sees the latest orva standard the moment it's published.

- Hosted on orva infra, authenticated via orva SSO.
- Migration path: v4.x and v5.0 run side-by-side for one release, then `brain pull` is deprecated.

### v5.x — Internal orva registry
**Goal:** orva users install from an internal source, not GitHub. Faster, access-controlled, audit-trailed.

- Replaces `pnpm dlx orva@latest` as the primary install path for orva employees.
- GitHub release stays available for non-orva-team contributors and for transparency.

---

## Further out (not scheduled)

These are ideas that have been raised but have no owner and no window. If you see one that matters, open an issue and make the case.

- Multi-language brain content — Arabic versions of key docs for non-English-preferring contributors.
- IDE-specific adapters beyond Claude Code / Cursor (JetBrains, Zed, VS Code native extension).
- orva dashboard showing aggregate brain-content adoption across installed projects (opt-in).
- orva council-as-a-service — spin up a council session from any orva project with one command.

---

## How to influence the roadmap

- Open an issue with the `enhancement` label and a clear "why now" statement.
- Start a `/orva-council` session in a orva project to pressure-test the idea with multiple perspectives before filing.
- PRs that align with a milestone get priority review from the role owner (see CODEOWNERS after M3 lands).

The roadmap changes. This page is updated in the same PR that lands the change — never in isolation, never as a forward-promise without matching scope.

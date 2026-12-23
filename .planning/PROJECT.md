# Orva

**One-line:** skills and agents that take a coding task from request to verified result, with only as much process as
the task needs. For Claude Code and Codex.

Up to version 4 it was called rcode. Version 5.0.0 is a rewrite: see `CHANGELOG.md` and `docs/migration-v5.md`.

## What it is

- 7 commands: `/orva-do`, `/orva-plan`, `/orva-execute`, `/orva-review`, `/orva-research`, `/orva-status`,
  `/orva-herdr-orchestration`
- 4 agents: `orva-planner`, `orva-executor`, `orva-reviewer`, `orva-security`
- Plain files: no dependencies, background processes, hooks, dashboard or build step
- CLI `orva`: `install`, `update`, `uninstall`, `doctor`
- Package `orva` (was `@hanzlaa/rcode`)

## Layout

- `orva/skills/`, `orva/agents/` — the commands and subagents
- `cli/` — the installer
- `test/` — `node:test` suite
- `docs/` — migration note and the version 5 plan (`docs/orva-v5-plan.md`, current work status)

## Links

- Repo: https://github.com/hanzlahabib/rihal-code
- Open issues: https://github.com/hanzlahabib/rihal-code/issues

## Rules

`AGENTS.md` (imported by `CLAUDE.md`) and `CONTRIBUTING.md`.

# History (rcode, up to version 4)

## M3 — Archon Dashboard Port (v5)

**Superseded** by the version 5 rewrite, which removed the dashboard. Kept below as history.

**Goal:** Port high-value Archon UI patterns into the Diwan/Majlis Preact dashboard without adding server dependencies.

**Target features:**
- Status Summary Bar with aggregate count chips and multi-attribute filtering
- Session history panel (persisted past runs, grouped by status/date)
- Searchable, categorized command palette (Cmd+K style)
- Sidebar with live health badges (active sessions, blockers)
- Poll/realtime dedup-merge so live SSE/WS events and persisted history render once
- Lightweight hand-rolled SVG phase DAG view (depends_on waves)
- Structured rejection dialogs that collect a reason at checkpoint gates

**Constraint:** `server/dashboard.js` stays Node-stdlib only (no new server deps); client stays Preact (htm + ESM CDN, no build step); dashboard server keeps zero write endpoints.

M1 — Ship v2 + Tier Docs shipped 2026-05-16 (phases 01–19). See `MILESTONES.md`.
M2 — Hardening & Polish (phases 20–33) in progress — see `ROADMAP.md`.

---
*Last updated: 2026-12-23 — describes Orva v5*

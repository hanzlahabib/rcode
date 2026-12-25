# orva Migrations

Every renamed, merged, or dropped surface across the orva improvement programme. If you're upgrading from a pre-Phase 1 install, this is the file that tells you what changed and what to use instead.

> **Compatibility window.** Old slash names continue to be ignored gracefully — they simply produce "command not found". No workflow is silently rerouted. We chose explicit-fail over surprise-rename.

---

## v3 → v4 (2026-05-23) — hard break, clean cutover

v4.0.0 is a **hard rename** from the legacy `rihal` branding to `orva`. There is no auto-migration path. There are also no existing users to break — v4 ships as a clean cutover.

### What changed

| Surface | v3 | v4 |
|---|---|---|
| Project directory | `.rihal/` | `.orva/` |
| Slash command prefix | `/rihal-*` | `/orva-*` |
| Agent prefix | `rihal-*` | `orva-*` |
| Skill prefix | `rihal-*` | `orva-*` |
| Colon-style slash | `/rihal:foo` | `/orva-foo` (hyphen only) |
| Install command | `npx orva install` | `pnpm dlx orva install` |
| Memory Bank | Skill primitives existed, source bank was empty | orva now ships with a populated Memory Bank under `.orva/memory/` (commits `da20232`, `817a937`) |
| Brain pull | Scaffolded with placeholders | `orva-tools brain pull` working end-to-end |

### What you do

If you have a v3 install in a project, treat it as uninstalled. Either:

1. **Fresh install** — `rm -rf .rihal/` and run `pnpm dlx orva install`. Re-run `/orva-init`. Re-create planning artifacts.
2. **Salvage** — copy any hand-written content out of `.rihal/JOURNEY.md`, `.rihal/state.json`, and `.planning/` *before* removing `.rihal/`. Drop the copies into the v4 equivalents (`.orva/JOURNEY.md`, `.orva/state.json`, `.planning/`).

There is **no scripted migration**. The rename touched 1,000+ files; the safe path is a clean install.

### Why no auto-migration

There were no production v3 users — only the internal dogfood project (this repo). Shipping a migrator would have added 2,000+ lines of code that nobody would ever exercise. Hard cut + this MIGRATIONS section is the honest answer.

---

## Slash commands

### Dropped (alias / pure duplicate)

| Old | Replacement |
|---|---|
| `/orva-report` | `/orva-session-report` (this was always the canonical workflow) |

### Dropped (self-declared internal)

| Old | Replacement |
|---|---|
| `/orva-new-project-research` | Use `/orva-new-project` (which calls this internally as a sub-workflow) |
| `/orva-new-project-roadmap` | Use `/orva-new-project` (same — internal sub-workflow) |
| `/orva-check-implementation-readiness` | Internal guard called by `/orva-plan` and `/orva-execute`; no user-facing slash |

### Folded into flags

| Old | Replacement |
|---|---|
| `/orva-discuss-phase-power` | `/orva-discuss-phase --power` |
| `/orva-karpathy-audit` | `/orva-review --karpathy` |
| `/orva-review-adversarial` | `/orva-review --attack` (plain English; "adversarial" was jargon) |
| `/orva-review-edge-case-hunter` | `/orva-review --edge-cases` |

The underlying workflow files remain — `code-review` delegates to them when the corresponding flag is set. This means existing automation that calls those workflows directly still works; only the user-facing slash invocations changed.

---

## Agents

### Dropped (overlap merged)

| Old | Replacement |
|---|---|
| `orva-architect` | `orva-waleed` (CTO + Chief Architect — already covered the full architecture scope) |
| `orva-tech-writer` | `orva-noor` (Technical Writer & Presentation Lead — absorbed README, API docs, changelogs, migration guides, inline comments) |

`team.yaml` count: 47 → 45 (further entries trimmed in subsequent merges).

### Capability changes

- **Noor** now has `Write, Edit` tools (added when absorbing tech-writer's documentation-writing scope).
- **Waleed**'s capability table previously delegated `RV` (architecture review) to `orva-architect`; now `RV` is `inline` (Waleed handles it).

---

## Skills

### Naming convention

- New skills (Memory Bank, future engineering and real-pain skills) are conceptually `orva-*` in branding (slash commands like `/orva-memory-init`), but folder names stay `orva-memory-*` for `cli/install.js` compatibility. The installer hardcodes the `orva-` prefix at line 741 of `install.js`; renaming would break installs. Documented in [`BRAND.md`](BRAND.md).

### Slimmed (≤120 lines, detail moved to sibling `references.md`)

These skill folders gained a `references.md` file containing the in-depth principles, scripts, templates, and checklists that previously bloated `SKILL.md`:

- `orva/skills/core/orva-clone-website/` (416 → 75 lines)
- `orva/skills/core/orva-distillator/` (212 → 63)
- `orva/skills/core/orva-editorial-review-structure/` (211 → 73)
- `orva/skills/core/orva-advanced-elicitation/` (167 → 67)
- `orva/skills/agents/dalil-scout/` (202 → 120)
- `orva/skills/agents/majlis-council/` (192 → 98)
- `orva/skills/agents/raees-orchestrator/` (166 → 105)
- `orva/skills/actions/2-plan/orva-frontend-design/` (182 → 92)

The skill behaviour is unchanged. If you previously cited a section by line number from one of these SKILL.md files, that reference is now broken — re-cite from `references.md`.

### Added (Memory Bank — Phase 3)

New skill primitives. None replace existing skills; they enable the persistent project memory layer.

- `orva-memory-init` — bootstrap `.orva/memory/` for an existing project
- `orva-memory-update` — surgical update to a Memory Bank file from conversation context
- `orva-memory-distill` — regenerate fast-load distillates from sources
- `orva-memory-audit` — find stale entries, contradictions, missing sections

Slash names: `/orva-memory-init`, `/orva-memory-update`, `/orva-memory-distill`, `/orva-memory-audit`.

---

## Configuration

### `orva/config/model-profiles.json`

The key `tech-writer` was renamed to `noor` in all 5 profile blocks (`fast`, `balanced`, `quality`, `inherit-fast`, `inherit-quality`). If you have a custom `model-profiles.json` override locally, update the key name.

---

## Files added

- `BRAND.md` — voice guide, naming conventions, persona glossary
- `MEMORY_BANK.md` — Memory Bank specification
- `MIGRATIONS.md` — this file
- `TASKS.md` — master task tracker for the orva improvement programme
- `orva/templates/memory/` — 13 template files used by `orva-memory-init`
- `server/lib/scanner.js` — extended with `scanMemoryBank()`
- `server/lib/api.js` — extended with `handleApiMemory`
- `server/dashboard.js` — `/api/memory` route registered (additive)
- `server/lib/html/shell.js` — Memory Bank nav entry + view container (additive)
- `server/lib/html/client.js` — `renderMemory()` view renderer (additive)
- `test/skills-compliance.test.cjs`
- `test/dashboard-boot.test.cjs`
- `test/memory-templates.test.cjs`
- `test/agents-registry.test.cjs`

---

## Files removed

- `orva/commands/report.md`
- `orva/commands/new-project-research.md`
- `orva/commands/new-project-roadmap.md`
- `orva/commands/discuss-phase-power.md`
- `orva/commands/karpathy-audit.md`
- `orva/commands/review-adversarial.md`
- `orva/commands/review-edge-case-hunter.md`
- `orva/commands/check-implementation-readiness.md`
- `orva/agents/orva-architect.md`
- `orva/agents/orva-tech-writer.md`

---

## Quick upgrade checklist

If you are running orva from before this programme:

1. Replace any `/orva-report ...` calls with `/orva-session-report ...`
2. Replace any `/orva-karpathy-audit ...` with `/orva-review ... --karpathy`
3. Replace any `/orva-review-adversarial ...` with `/orva-review ... --attack`
4. Replace any `/orva-review-edge-case-hunter ...` with `/orva-review ... --edge-cases`
5. Replace any `/orva-discuss-phase-power ...` with `/orva-discuss-phase ... --power`
6. Stop calling `/orva-check-implementation-readiness`, `/orva-new-project-research`, `/orva-new-project-roadmap` directly — they are internal sub-workflows now
7. Anywhere your project references `orva-tech-writer`, swap to `orva-noor`
8. Anywhere your project references `orva-architect`, swap to `orva-waleed`
9. Run `/orva-memory-init` to bootstrap the new Memory Bank for your project

CI runs `node --test` — none of these changes break public surfaces, but if your custom workflows reference dropped surfaces, the test suite will catch missing files at install time.

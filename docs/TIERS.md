# orva — Tiers

orva has **26 action skills, 17 team agents, 13 core skills, and 99 slash commands**. That's a lot. To keep it approachable, everything is organized into four tiers plus a preview track.

> **New to orva?** Start with the 🌱 Starter tier. You can do a complete project with just 7 skills. Ignore everything else until you need it.

---

## 🌱 Starter — The Golden Path

The seven skills you actually need to ship your first orva project, in order:

| # | Skill | What it does | Say this to activate |
|---|-------|--------------|----------------------|
| 1 | `orva-scaffold-project` | Clone the orva template into a new folder | "scaffold a new project" or `/orva-install` |
| 2 | `orva-create-prd` | Interview you and write a Product Requirements Document | "create a PRD" or `/orva-do` |
| 3 | `orva-create-story` | Break the PRD into implementable stories | "create a story" |
| 4 | `orva-sprint-planning` | Plan a sprint with the team | "plan a sprint" or `/orva-sprint-planning` |
| 5 | `orva-dev-story` | Implement a story (code + tests + PR) | "dev this story" or `/orva-dev-story` |
| 6 | `orva-review` | Review changes before merging | "review this code" or `/orva-review` |
| 7 | `orva-sprint-status` | Check sprint progress + blockers | "sprint status" or `/orva-sprint-status` |

**Starter agents (3):** Sadiq (strategy) · Hussain (PM) · Nasser (engineering manager).

If you only learn these, you can run a full project from zero to ship.

---

## 🌿 Advanced — Real Sprint Team

For teams running multiple sprints with formal ceremonies and design work.

### Skills (11)

| Skill | What it does | Say this to activate |
|-------|--------------|----------------------|
| `orva-product-brief` | 1–2 page executive brief (input to PRD) | "create a product brief" or `/orva-product-brief` |
| `orva-prfaq` | Amazon Working Backwards PRFAQ challenge | "create a PRFAQ" or `/orva-prfaq` |
| `orva-edit-prd` | Revise an existing PRD | "edit the PRD" or `/orva-edit-prd` |
| `orva-validate-prd` | Check PRD completeness and consistency | "validate the PRD" or `/orva-validate-prd` |
| `orva-create-epics-and-stories` | Expand PRD → epics → stories batch | "create epics" or `/orva-create-epics-and-stories` |
| `orva-create-architecture` | Write an Architecture Decision Record (ADR) | "write an ADR" or `/orva-create-architecture` |
| `orva-create-ux-design` | UX flows, wireframes, design system | "create UX design" or `/orva-create-ux-design` |
| `orva-frontend-design` | Typography, colours, motion, spatial design | "design this UI" or `/orva-frontend-design` |
| `orva-qa-generate-e2e-tests` | Generate end-to-end test cases | "generate e2e tests" or `/orva-qa-generate-e2e-tests` |
| `orva-retrospective` | Run a retro, capture action items | "run retrospective" or `/orva-retrospective` |
| `orva-new-milestone` | Create milestone definition | "create a milestone" or `/orva-new-milestone` |

### Agents (8)

Waleed (CTO) · Ahmed Al Hassani (tech director) · Layla (designer) · Zahra (branding) · Haitham (frontend) · Yousef (backend) · Fatima (QA) · Hussain-SM (scrum master).

---

## 🌳 Ultra Advanced — Power User Workflows

For multi-agent consultation, reverse engineering, project recovery, and deep context work.

### Skills (8)

| Skill | What it does | Say this to activate |
|-------|--------------|----------------------|
| `orva-check-implementation-readiness` | Verify alignment before dev | "check implementation readiness" or `/orva-check-implementation-readiness` |
| `orva-correct-course` | Pivot mid-project with minimal disruption | "course correct" or `/orva-correct-course` |
| `orva-clone-website` | Reverse-engineer a website (CSS + content + layout) | "clone this website" or `/orva-clone-website` |
| `orva-document-project` | Auto-generate full project docs for AI agents | "document this project" or `/orva-document-project` |
| `orva-generate-project-context` | Extract conventions, stack, patterns → `.orva/project-context.md` | "generate project context" or `/orva-generate-project-context` |
| `orva-checkpoint-preview` | LLM-assisted human-in-the-loop review | "checkpoint" or `/orva-checkpoint-preview` |
| `research` | Generic multi-source research skill | "research [topic]" |
| `orva-brainstorming` | Structured brainstorming workflow | "brainstorm" or `/orva-brainstorming` |

### Agents (7)

Majlis (multi-agent council) · Raees (orchestrator) · Zayd (ML) · Hanzla (engineer) · Omar (engineer) · Mariam (marketing) · Noor (writer) · Khalid (DevOps).

### Power tools

- `pnpm dlx orva dashboard` — launches Diwan view-only dashboard on :7717
- `pnpm dlx orva digest` — compact agent summaries
- `pnpm dlx orva github-sync` — sync phases/epics/stories to GitHub issues
- `pnpm dlx orva context --refresh` — refresh memory bank from current repo state

---

## 📐 Standards — For Contributors

If you're contributing to orva itself (not just using it), read [`STANDARDS.md`](./STANDARDS.md).

Covers:
- 5-component skill spec (YAML header, overview, workflow, output format, examples)
- Conventional Commits (no AI attribution)
- File size limits (1000 lines max)
- PR template compliance
- Never-push-to-main rule

---

## 🧪 Preview — v2

v2 has been merged into the main methodology — there is no separate `orva/v2/` directory anymore. All 41 agents, 96 commands, and 80 skills ship through the single `cli/install.js` installer. See [`V2-PREVIEW.md`](./V2-PREVIEW.md) for migration notes.

---

## CLI Commands at a Glance

Grouped by purpose (full help: `pnpm dlx orva help`):

### Project commands
`install` · `update` · `uninstall` · `config` · `context` · `github-sync`

### Team commands
`team` · `digest` · `show-model` · `dashboard`

### Meta commands
`doctor` · `tiers` · `set-profile` · `set-mode` · `version` · `help`

---

## How to use this document

- **Learning orva?** Do the Starter tier end-to-end on a real small project.
- **Picking up in the middle?** Jump to Advanced for the skill you need.
- **Going deep?** Ultra Advanced has the multi-agent + recovery tooling.
- **Contributing?** Read Standards.

Keep what you need visible, ignore the rest.

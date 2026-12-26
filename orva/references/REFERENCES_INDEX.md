# References Index

Human-maintained catalogue of which reference files are loaded by which agents and workflows.

Source: `orva/references/` (tracked in git).
Runtime: `.orva/references/` (gitignored, installed by `cli/install.js`).

Update this file whenever you add a new reference or change which agents load it.

---

## Contents
- Cluster References (added phases 22-23)
- Universal References (loaded by most agents)
- Workflow References
- Specialist References
- Persona ↔ SKILL.md Mapping (#714)
- Size Compliance

## Cluster References (added phases 22-23)

These files were extracted from heavy agents (>100L) to reduce context budget per spawn.

| File | Loaded by |
|------|-----------|
| `assumptions-analyzer-playbook.md` | orva-assumptions-analyzer |
| `auditor-shared-checklists.md` | orva-docs-auditor, orva-edge-case-hunter, orva-nyquist-auditor, orva-security-adversary, orva-security-auditor, orva-ui-auditor |
| `code-fixer-playbook.md` | orva-fixer |
| `code-reviewer-playbook.md` | orva-reviewer |
| `codebase-mapping-process.md` | orva-codebase-mapper |
| `debugger-playbook.md` | orva-debugger |
| `docs-auditor-playbook.md` | orva-docs-auditor |
| `executor-playbook.md` | orva-executor |
| `integration-verification-playbook.md` | orva-integration-checker |
| `nyquist-auditor-playbook.md` | orva-nyquist-auditor |
| `persona-engineer-shared.md` | orva-haitham, orva-omar, orva-yousef |
| `planner-playbook.md` | orva-planner |
| `remediation-planner-playbook.md` | orva-remediation-planner |
| `research-synthesis-playbook.md` | orva-research-synthesizer |
| `researcher-shared.md` | orva-advisor-researcher, orva-phase-researcher, orva-profiler, orva-project-researcher |
| `roadmapper-playbook.md` | orva-roadmapper |
| `sprint-checker-playbook.md` | orva-sprint-checker |
| `ux-designer-playbook.md` | orva-ux-designer |
| `verifier-playbook.md` | orva-verifier |

---

## Universal References (loaded by most agents)

| File | Loaded by |
|------|-----------|
| `agent-core.md` | every orva agent (single include replacing response-style + karpathy-guidelines*) |
| `agent-shared-rules-extended.md` | read on demand by the persona agents; not auto-included |
| `agent-shared-rules.md` | orva-fatima, orva-hanzla, orva-hussain-pm, orva-mariam, orva-sadiq, orva-waleed; Calibration discipline section also referenced by orva-verifier and orva-reviewer |
| `codebase-grounding.md` | orva-ahmed, orva-fatima, orva-haitham, orva-hanzla, orva-hussain-pm, orva-khalid, orva-layla, orva-mariam, orva-nasser, orva-noor, orva-omar, orva-sadiq, orva-waleed, orva-yousef, orva-zahra, orva-zayd |
| `karpathy-guidelines.md` | orva-assumptions-analyzer, orva-fixer, orva-debugger, orva-deviation-analyzer, orva-fatima, orva-haitham, orva-hanzla, orva-hussain-pm, orva-integration-checker, orva-khalid, orva-noor, orva-omar, orva-phase-researcher, orva-profiler, orva-project-researcher, orva-remediation-planner, orva-research-synthesizer, orva-roadmapper, orva-ui-auditor, orva-ux-designer, orva-waleed, orva-yousef, orva-zayd |
| `karpathy-guidelines-full.md` | orva-codebase-mapper, orva-reviewer, orva-docs-auditor, orva-edge-case-hunter, orva-executor, orva-nyquist-auditor, orva-planner, orva-security-adversary, orva-security-auditor, orva-sprint-checker, orva-verifier |
| `response-style.md` | orva-advisor-researcher, orva-ahmed, orva-assumptions-analyzer, orva-codebase-mapper, orva-fixer, orva-reviewer, orva-debugger, orva-deviation-analyzer, orva-docs-auditor, orva-edge-case-hunter, orva-executor, orva-haitham, orva-integration-checker, orva-khalid, orva-layla, orva-nasser, orva-noor, orva-nyquist-auditor, orva-omar, orva-phase-researcher, orva-planner, orva-profiler, orva-project-researcher, orva-remediation-planner, orva-research-synthesizer, orva-roadmapper, orva-security-adversary, orva-security-auditor, orva-sprint-checker, orva-ui-auditor, orva-ux-designer, orva-verifier, orva-yousef, orva-zahra, orva-zayd |

| `github-comment-style.md` | ship, pr-branch, export-to-github, review-adversarial, orva-herdr-orchestration, and any agent dispatched into a repo with a GitHub remote |

---

## Workflow References

| File | Loaded by |
|------|-----------|
| `auto-init-guard.md` | workflows/council.md, workflows/do.md, workflows/execute.md, workflows/new-project.md, workflows/plan.md, workflows/status.md |
| `git-preflight.md` | workflows/code-review-fix.md, workflows/dev-story.md, workflows/execute.md, workflows/quick.md |
| `output-format.md` | workflows/autonomous.md, workflows/council.md, workflows/decisions.md, workflows/discuss.md, workflows/do.md, workflows/execute.md, workflows/export-to-github.md, workflows/feature-drift.md, workflows/from-template.md, workflows/list-plans.md, workflows/map-codebase.md, workflows/new-milestone.md, workflows/new-project.md, workflows/next.md, workflows/notify-test.md, workflows/plan.md, workflows/replay.md, workflows/sprint-planning.md, workflows/sprint-status.md, workflows/status.md, workflows/verify-work.md |

---

## Specialist References

| File | Loaded by |
|------|-----------|
| `design-tokens.md` | orva-haitham, workflows/lens-audit.md (Lens 11) |

---

## Persona ↔ SKILL.md Mapping (#714)

Persona agents are thin pointers — the bulk of each persona's playbook lives
in a `SKILL.md` at `orva/skills/agents/<name>-<role>/SKILL.md` and gets pulled
in via `@-include`. This keeps agent files dependency-free + IDE-discoverable
while the playbook can grow without ballooning every spawn.

| Persona | Agent file | Playbook |
|---------|------------|----------|
| Hanzla | orva-hanzla.md | orva/skills/agents/hanzla-engineer/SKILL.md |
| Waleed | orva-waleed.md | orva/skills/agents/waleed-architect/SKILL.md |
| Sadiq | orva-sadiq.md | orva/skills/agents/sadiq-analyst/SKILL.md |
| Fatima | orva-fatima.md | orva/skills/agents/fatima-qa/SKILL.md |
| Mariam | orva-mariam.md | orva/skills/agents/mariam-marketing/SKILL.md |
| Layla | orva-layla.md | orva/skills/agents/layla-designer/SKILL.md |
| Hussain-PM | orva-hussain-pm.md | orva/skills/agents/hussain-pm/SKILL.md |
| Noor | orva-noor.md | orva/skills/agents/noor-writer/SKILL.md |
| Nasser | orva-nasser.md | orva/skills/agents/nasser-eng-manager/SKILL.md |
| Zahra | orva-zahra.md | orva/skills/agents/zahra-branding/SKILL.md |
| Ahmed | orva-ahmed.md | orva/skills/agents/ahmed-hassani-director/SKILL.md |
| Zayd | orva-zayd.md | orva/skills/agents/zayd-ml/SKILL.md |
| Yousef | orva-yousef.md | orva/skills/agents/yousef-backend/SKILL.md |
| Haitham | orva-haitham.md | orva/skills/agents/haitham-frontend/SKILL.md |
| Khalid | orva-khalid.md | *(inline — 99L, no separate playbook)* |
| Omar | orva-omar.md | *(inline — 96L, no separate playbook)* |

Khalid and Omar keep their content inline because no separate playbook
exists. Both are under the 100-line budget; extracting them to SKILL.md is
optional scope and not required for compliance.

---

## Size Compliance

The Agent File Size Rule (CONTRIBUTING.md:212) requires agents >100L to extract to references.

**All 45 agents currently comply** (max: 99L). The previously-listed exceptions
(`orva-nyquist-auditor.md` at 176L, `orva-docs-auditor.md` at 173L) were slimmed
in #713: their playbooks live in `nyquist-auditor-playbook.md` and
`docs-auditor-playbook.md` respectively.

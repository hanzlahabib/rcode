# orva — Skills Index

All 93 skills in orva, organized by category: 23 agent skills, 38 action skills, 26 core skills, plus 3 shared modules (SEO, plus the new dev-practices module).

## Agent Skills (23)

Each agent has a persona, principles, and a capabilities table that lists which action skills it can invoke.

| orva Name | Arabic | Role | Skill Path |
|---|---|---|---|
| **Waleed** | وليد | System Architect / CTO | `agents/waleed-architect/` |
| **Sadiq** | صادق | Business Analyst / Strategy | `agents/sadiq-analyst/` |
| **Hussain (PM)** | حسين | Product Manager | `agents/hussain-pm/` |
| **Hussain (SM)** | حسين | Scrum Master | `agents/hussain-sm/` |
| **Layla** | ليلى | UX Designer | `agents/layla-designer/` |
| **Hanzla** | حنظلة | Senior Developer | `agents/hanzla-engineer/` |
| **Fatima** | فاطمة | Test Architect (QA) | `agents/fatima-qa/` |
| **Noor** | نور | Technical Writer | `agents/noor-writer/` |
| **Ahmed Al Hassani** | أحمد الحسني | Technology & Development Director | `agents/ahmed-hassani-director/` |
| **Haitham** | هيثم | Senior Frontend Engineer | `agents/haitham-frontend/` |
| **Mariam** | مريم | Marketing Lead | `agents/mariam-marketing/` |
| **Nasser** | ناصر | Engineering Manager | `agents/nasser-eng-manager/` |
| **Yousef** | يوسف | Senior Backend Engineer | `agents/yousef-backend/` |
| **Zahra** | زهرة | Branding & Creative Director | `agents/zahra-branding/` |
| **Zayd** | زيد | Senior ML Engineer | `agents/zayd-ml/` |
| **Raees** | رئيس | Orchestrator | `agents/orchestrator/` |
| **Majlis** | مجلس | Multi-Agent Council | `agents/majlis-council/` |
| **Dalil** | دليل | Codebase Scout | `agents/dalil-scout/` |
| **Cross-Platform Auditor** | — | Cross-Platform Auditor | `agents/orva-cross-platform-auditor/` |
| **Dep Auditor** | — | Dependency Health Auditor | `agents/orva-dep-auditor/` |
| **Deviation Analyzer** | — | Deviation Analyzer | `agents/orva-deviation-analyzer/` |
| **i18n Auditor** | — | i18n / L10n Auditor | `agents/orva-i18n-auditor/` |
| **Observability Auditor** | — | Observability Auditor | `agents/orva-observability-auditor/` |

Note: Hussain has two hats — **PM** (strategic product management) and **SM** (scrum master / sprint ops). Real teams often combine these.

---

## Action Skills (38)

Invoked by agents via the capabilities table in their SKILL.md. Organized by SDLC phase.

### 1 — Analysis (6)
- `actions/1-analysis/research/orva-domain-research` — domain-specific research
- `actions/1-analysis/research/orva-market-research` — market and competitive research
- `actions/1-analysis/research/orva-technical-research` — technical deep-dive research
- `actions/1-analysis/orva-product-brief` — write product brief
- `actions/1-analysis/orva-prfaq` — Amazon Working Backwards PRFAQ challenge
- `actions/1-analysis/orva-document-project` — document an existing codebase (brownfield)

### 2 — Planning (8)
- `actions/2-plan/orva-create-prd` — create product requirements doc
- `actions/2-plan/orva-edit-prd` — edit existing PRD
- `actions/2-plan/orva-validate-prd` — validate PRD completeness
- `actions/2-plan/orva-create-ux-design` — create UX design
- `actions/2-plan/orva-frontend-design` — typography, colours, motion, spatial design
- `actions/2-plan/orva-create-epics-and-stories` — break down PRD into epics and stories
- `actions/2-plan/orva-create-story` — prepare a dev-ready user story
- `actions/2-plan/orva-new-milestone` — create milestone definition

### 3 — Solutioning (3)
- `actions/3-solutioning/orva-create-architecture` — architectural decision record (ADR)
- `actions/3-solutioning/orva-check-implementation-readiness` — verify PRD/UX/arch alignment
- `actions/3-solutioning/orva-generate-project-context` — generate project-context.md

### 4 — Implementation (21)
- `actions/4-implementation/orva-dev-story` — execute a story (write tests + code)
- `actions/4-implementation/orva-review` — comprehensive code review
- `actions/4-implementation/orva-qa-generate-e2e-tests` — generate e2e test suite
- `actions/4-implementation/orva-sprint-planning` — plan a sprint
- `actions/4-implementation/orva-sprint-status` — sprint status report
- `actions/4-implementation/orva-retrospective` — retro workflow
- `actions/4-implementation/orva-correct-course` — course-correction for off-track stories
- `actions/4-implementation/orva-scaffold-project` — scaffold new project from orva template
- `actions/4-implementation/orva-checkpoint-preview` — LLM-assisted human-in-the-loop review
- `actions/4-implementation/orva-browser-verify` — verify browser behaviour via Chrome DevTools MCP
- `actions/4-implementation/orva-ci` — CI/CD setup and quality gates
- `actions/4-implementation/orva-debug` — root-cause debugging via the scientific method
- `actions/4-implementation/orva-git-flow` — branching, commits, conflicts, parallel work
- `actions/4-implementation/orva-harden` — security hardening checklist for SaaS apps
- `actions/4-implementation/orva-incremental` — ship code in small, atomic, verifiable steps
- `actions/4-implementation/orva-migrate` — move from MVP to production-grade infrastructure
- `actions/4-implementation/orva-perf` — performance optimisation (LCP / TBT / CLS / hydration)
- `actions/4-implementation/orva-prove-it` — test-first development
- `actions/4-implementation/orva-source-truth` — cite official docs before writing framework code
- `actions/4-implementation/orva-trim` — code simplification
- `actions/4-implementation/orva-herdr-orchestration` — orchestrate parallel cld agents in herdr; single-shot fan-out OR long-running autonomous wave-based fix campaign with durable backlog + integration branch + heartbeat

---

## Core Skills (26)

Shared utilities used across agents and workflows.

- `core/orva-init` — INTERNAL config loader (installs to .orva/skills/, not .claude/skills/)
- `core/orva-lazy` — always-on YAGNI/simplicity lens; prevents bloat before code is written (orva-trim removes it after)
- `core/orva-help` — meta-help on available skills
- `core/orva-brainstorming` — structured brainstorming workflow
- `core/orva-advanced-elicitation` — advanced requirements elicitation
- `core/orva-distillator` — distill information into concise summaries
- `core/orva-index-docs` — index documentation for search
- `core/orva-shard-doc` — shard large documents into linked sections
- `core/orva-clone-website` — reverse-engineer and clone a website
- `core/orva-editorial-review-prose` — editorial review for prose quality
- `core/orva-editorial-review-structure` — editorial review for structural quality
- `core/orva-review-adversarial-general` — adversarial review for robustness
- `core/orva-review-edge-case-hunter` — edge case hunting and boundary testing
- `core/orva-party-mode` — multi-agent collaboration mode
- `core/orva-auth-audit` — audit Keycloak ↔ AD sync, JWT validation, tenant isolation
- `core/orva-client-gate` — client requirement freeze gates and async-comm patterns
- `core/orva-deploy-unify` — detect and unify multiple deployment paths
- `core/orva-incident-record` — generate a change record + post-mortem
- `core/orva-memory-init` — bootstrap the Memory Bank for a project
- `core/orva-memory-update` — surgical update of specific Memory Bank files
- `core/orva-memory-audit` — audit the Memory Bank for stale entries and contradictions
- `core/orva-memory-distill` — regenerate token-optimised Memory Bank distillates
- `core/orva-mvp-graduate` — move an MVP to production-grade infrastructure incrementally
- `core/orva-ocr-consistency` — OCR pipeline determinism + ground-truth validation
- `core/orva-rebrand` — stack-wide rebranding migration
- `core/orva-theme-system` — audit a frontend's design tokens before launch

---

## How Skills Work

1. **Agent skills** give a persona and list capabilities
2. **Action skills** are the actual capabilities that do work
3. **Core skills** are shared utilities

Agents reference actions by their skill name in their Capabilities table:

```markdown
| Code | Description | Skill |
|------|-------------|-------|
| DS | Write the next story's tests and code | orva-dev-story |
| CR | Comprehensive code review | orva-review |
```

When a user picks capability `DS`, Claude invokes the `orva-dev-story` skill.

---

## SEO Module (11)

Full-spectrum SEO skills — content factory, growth orchestrator, audits, writer, site builder, local SEO, on-page and technical auditors, plus the framework-agnostic SEO operating system/intelligence router and its Astro implementation layer.

| Skill | Path | Description |
|---|---|---|
| **seo-content-factory** | `orva/skills/seo/seo-content-factory/` | Continuous organic-traffic growth via produced SEO pages; the production line for content-driven strategies |
| **seo-growth-orchestrator** | `orva/skills/seo/seo-growth-orchestrator/` | Strategic SEO orchestrator across five plays: local, affiliate, technical, content-factory, and e-commerce |
| **seo-audit** | `orva/skills/seo/seo-audit/` | Full-spectrum SEO audit covering on-page, technical, content, and backlink signals |
| **on-page-seo-auditor** | `orva/skills/seo/on-page-seo-auditor/` | On-page analysis covering title tags, meta, headings, keyword integration, and CTR optimization |
| **technical-seo-checker** | `orva/skills/seo/technical-seo-checker/` | Technical SEO audit covering crawlability, robots.txt, sitemaps, Core Web Vitals, and indexability |
| **seo-content-writer** | `orva/skills/seo/seo-content-writer/` | SEO-optimized content writing with natural keyword integration and E-E-A-T quality signals |
| **seo-site-builder** | `orva/skills/seo/seo-site-builder/` | End-to-end affiliate content site builder: niche discovery, keyword analysis, competitor intel, and site build |
| **rank-and-rent-local-seo** | `orva/skills/seo/rank-and-rent-local-seo/` | Rank-and-rent local SEO business playbook: niche selection, long-tail targeting, multi-city expansion |
| **seo-aeo-geo** | `orva/skills/seo/seo-aeo-geo/` | Answer-engine and generative-engine optimization: structuring content for citation in AI Overviews, ChatGPT, and Perplexity answers |
| **seo-os** | `orva/skills/seo/seo-os/` | Framework-agnostic SEO operating system: project classification, lifecycle/stage gates, opportunity scoring, and the data-driven intelligence layer (GSC/Ahrefs ingestion, striking-distance/decay/action-queue) that routes to the skills above |
| **seo-astro-implementation** | `orva/skills/seo/seo-astro-implementation/` | Astro-specific implementation layer for `seo-os` decisions — SEOHead, canonical/OG/Twitter tags, SchemaRenderer, sitemap/hreflang/redirects (internal, invoked by `seo-os`) |

---

## Dev Practices Module (3)

Framework and engineering best-practices skills — Next.js, React, and LLM/agent engineering.

| Skill | Path | Description |
|---|---|---|
| **nextjs-best-practices** | `orva/skills/dev-practices/nextjs-best-practices/` | Next.js App Router patterns: Server/Client Components, data-fetching and caching, middleware, performance pitfalls |
| **react-best-practices** | `orva/skills/dev-practices/react-best-practices/` | React component architecture, hooks discipline, state boundaries, and common anti-patterns |
| **llm-engineering-best-practices** | `orva/skills/dev-practices/llm-engineering-best-practices/` | Prompt design, evals, RAG/context design, and tool-calling patterns for building with LLMs |

---

## Licensing

Free to use and adapt.

## Command-twin skills (hidden from the model listing)

These action skills have a same-named slash command (the workflow path) and set `disable-model-invocation: true`, so they cost no listing tokens and stay reachable via `/name`: document-project, prfaq, create-epics-and-stories, create-prd, create-story, edit-prd, validate-prd, check-implementation-readiness, create-architecture, checkpoint-preview, review, correct-course, dev-story, retrospective, scaffold-project, sprint-planning, sprint-status, review-edge-case-hunter. Model-activated entry points that keep a visible description: debug, help, init, lazy, memory-init, memory-update, memory-audit, memory-distill.

The `minimal` install profile (`orva/profiles.yaml`) installs only 8 of these skills; the hidden twins above exist only in `full`. The token-budget gate (`node scripts/token-budget.cjs`) skips hidden skills when it counts the listing.

These same skills are not invoked by any `orva/workflows/*.md` file (no `delegate_to_skill` cross-reference in either direction); they are reachable by phrase trigger, `/name`, or explicit `@`-inclusion.

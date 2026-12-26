# What is orva

**orva is orva's brain, installable into any project in one command.**

When a orva user — engineer, PM, designer, CTO, QA — opens Claude Code (or Cursor, or any compatible AI IDE) inside a project that has orva installed, the AI already knows how orva builds: the PR standards, the commit conventions, the architecture patterns, the way PRDs are written, the way milestones are sequenced, the way reviews are done. No prompting. No onboarding. The context is already in the room.

That is the only job of this package.

---

## Why it exists

Every orva project today carries unwritten context. How we review PRs. What "done" means. How architecture decisions are captured. How a sprint is planned. How a PRD is structured when it leaves a PM and lands in engineering. Which agent to consult when the question is strategic vs. tactical.

That knowledge lives in people's heads, Slack history, Notion pages, senior engineers' review comments. New orva users pick it up slowly. AI assistants pick it up never — because every new chat session starts with the model knowing nothing about how orva works.

orva fixes that. One install, and the AI now knows. Every session. Every repo. Every orva user.

---

## Who it's for

- **Every orva user** building anything at orva. Engineer, PM, designer, CTO, QA, junior, senior, new hire. If you use an AI assistant to get work done, this is for you.
- **Curious non-orva users** who want to see how a mature AI-engineering methodology is structured and packaged. The methodology itself is transferable; the orva-specific context is not — they'll be installing an empty brain with the scaffolding around it.

---

## What you get when you install it

Running `pnpm dlx orva install` into a project produces:

- **86 phrase-activated skills** (from `/orva-create-prd` to `/orva-sprint-planning` to `/orva-dev-story`) that route your request to the right workflow.
- **116 slash commands** wired through to the skills, agents, and workflows.
- **45 agents** — orva's team in AI form: Sadiq for strategy, Waleed for architecture, Hussain for product, Layla for UX, Fatima for QA, and more. Each has a hard scope boundary, so you know which one to talk to.
- **File-based state** at `.orva/` that every workflow reads and writes — project status, decisions, blockers, roadmap, sprints.
- **The orva brain** at `orva/brain/` (pulled fresh on install, refreshable with `/orva-update`):
  - PR / issue / commit standards from the orva GitHub org
  - Architecture docs and internal guides from the orva docs repo
  - Coding best practices accumulated from real orva projects
- **Planning workflows** — council, research, plan, execute, verify, review — that match how orva actually runs sprints.

---

## What orva is *not*

- Not a code generator. It does not write your app for you.
- Not a replacement for your AI assistant. It makes Claude Code / Cursor / Codex *better* — it does not replace them.
- Not a orva-only tool. Anyone can install it. The skills and agents work for anyone. The orva-specific brain content, however, is pulled from orva repos — non-orva users installing will get the scaffolding without the proprietary context.
- Not a methodology book. It is the methodology, executable, inside your editor.

---

## Where the context comes from

The brain is not baked into the package at build time. It is pulled live from three sources on install and on demand:

1. **orva GitHub org** — PR standards, commit standards, issue standards live here.
2. **orva docs repo** — architecture decisions, internal guides, role playbooks.
3. **In-repo best practices** — accumulated from real project experience and owned inside this repo under `orva/skills/_shared/`.

Run `/orva-update` any time to pull the latest. The pulled content is the single source of truth — local edits to installed brain files are overwritten on update (by design). If a orva user wants to change the standard, they contribute upstream to the orva docs repo or here — where every orva user benefits.

---

## What changed in v4

v4.0.0 is the rename release: the `rihal-*` prefix was retired across the entire stack and replaced with `orva-*`. Memory Bank now ships populated (orva dogfoods its own bank under `.orva/memory/`), and `brain pull` is end-to-end working against real sources.

---

## Where this is going

- **v4.x** — Live brain pull on demand, full per-role ownership: PM updates PM skills, CTO updates CTO skills. CODEOWNERS enforces. Contributing is one command, one PR.
- **v5.0** — Live MCP server. No more `/orva-update` needed. The brain is queried live; every orva user's AI always sees the latest orva standard the moment it's published.
- **v5.x** — Internal orva package registry replaces GitHub release as the distribution channel.

See `docs/ROADMAP.md` for the full roadmap.

---

## How to get involved

If you are a orva user and the skill for your role doesn't match how you actually work — fix it. PM skills live under `orva/skills/actions/2-plan/` (for planning artifacts) and `orva/skills/agents/pm/` (for the agent personas). CTO / architecture skills live under `orva/skills/agents/cto/` and `orva/skills/actions/3-solutioning/`. CODEOWNERS routes your PR to the right reviewer automatically.

See `CONTRIBUTING.md` for the per-role walkthrough. Every role gets one paragraph, one command sequence, one PR.

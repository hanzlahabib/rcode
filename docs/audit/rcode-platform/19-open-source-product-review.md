# 19 - Open-source product review (PREFIX PROD)

Scope: README truthfulness vs implementation, onboarding, community/release/licence files, dependency health, positioning. Repo state: branch fix/first-run, HEAD c017a1f7, dirty tree, read-only. Date: 2026-11-27. Method: Read/Grep/Bash only; no installs, no network for this document (competitor research is in 20).

Classification note: these are product/documentation findings; "Classification" describes the claim vs. the code that backs it.

## Summary

rcode is honest in tone (it has a "What it isn't" section and a reproducible `benchmarks/facts.cjs`), but the headline surfaces drift from the code: version, counts, IDE support, and "multi-agent" wording contradict each other across README, package.json and install.js. Biggest risks: (1) Gemini advertised, install emits nothing for it; (2) ported BMAD skills ship without attribution in the npm package; (3) README is not maintained per release (says v4.9.0 while package is 4.17.0); (4) positioning contradicts itself ("45 agents" vs "not a multi-agent framework").

## Findings

### PROD-01 README release/count drift
- Classification: Partially implemented (claims stale)
- Path(s): README.md:9, 26, 157, 160, 232-234; package.json:3; CHANGELOG.md:6; `node benchmarks/facts.cjs` output
- Evidence: README says "v4.9.0 on npm" (L26, L232) and "45 agents" (L9, L26, L136); package.json is 4.17.0; `facts.cjs` run today reports v4.17.0, 46 agent files, 117 commands, 131 workflows, 99 skills, 610 tests / 83 test files; README says 130 workflows, 96 skills, 598 tests across 74 files, ~105k lines (facts: 109,780), ~9,700 CLI lines (facts: 12,144). `git tag` lists v4.18.0, v4.19.0, v4.19.1; `git describe` = v4.17.0-13-gc017a1f7, and CHANGELOG top entry is v4.17.0 - so tags 4.18/4.19 are not ancestors of this branch and have no changelog entry here (could be on another branch; Unable to verify).
- Test evidence: none found for README-vs-facts consistency (no test asserts README numbers).
- Maturity / limitations: README itself says counts "may drift", but a stale *version* string is a credibility issue for a tool whose pitch is "memory that doesn't go stale".
- Architectural consequence: release process does not regenerate README/numbers; the machine-readable `facts.cjs` exists but is not wired to README.
- Confidence: high

### PROD-02 Multi-IDE support overclaim (Gemini, Antigravity, Codex)
- Classification: Documentation or prompt only (claim) / Experimental (implementation)
- Path(s): package.json:4; cli/install.js:333-346, 501-506, 521-556; cli/lib/install-ide.cjs:25; docs/getting-started.md:19
- Evidence: package.json description: "Works in Claude Code, Cursor, Gemini, VS Code, and Antigravity". install.js prints "gemini - Gemini CLI (planned - not yet implemented)" (L503) and, on `--ide gemini`, "Gemini CLI install not yet implemented" then drops it from the list (L534-540). getting-started.md L19: "Gemini CLI install is not yet implemented." Antigravity: "experimental", and files are skipped entirely on a project-local install because the hook that makes them work is global-only (L545-556, 592-606). Codex: needs `--global`; project-local install "enables NEITHER" slash commands nor skills and Codex "has no agents surface at all" (L526-531). VS Code is "installing to .claude/ paths" (L517-518) - i.e. it works only through Claude Code/Continue/Copilot extensions reading `.claude/`. Cursor gets `.mdc` conversion (L1279) - the one non-Claude target that is real. README table claims "IDE lock-in: Claude / Cursor / Codex / VS Code / Antigravity / Windsurf" (L139).
- Test evidence: test/install-matrix.test.cjs, test/prompt-router-install.test.cjs exist (content not audited here).
- Maturity / limitations: honest messages exist in the installer and getting-started doc; the npm description, README table and SECURITY.md out-of-scope list overstate. Effective tiers: Claude Code = first class; Cursor = rules conversion; VS Code/Grok = piggyback on `.claude/`; Codex/Antigravity = global hook router; Gemini = none.
- Architectural consequence: "works in N IDEs" is really "Claude Code format + converters"; agents/subagents only exist in IDEs with a subagent surface (Codex has none per install.js L529). Multi-IDE messaging should be a support-tier table, not a list.
- Confidence: high

### PROD-03 "Multi-agent" / "45 agents" vs "Not a multi-agent framework"
- Classification: Documentation or prompt only (agents are markdown personas)
- Path(s): README.md:9, 15, 72, 124; package.json:4, keywords ("multi-agent", "subagents", "orchestration"); rcode/agents/ (47 entries), rcode/skills/agents/ (23 SKILL.md)
- Evidence: README L124: "Not a multi-agent framework. No agent-to-agent message bus. One agent reads markdown structure and navigates it." L72: "Single agent navigates the structure." Yet headline L9 sells "45 agents", council "5 agents debate it, 2 rounds" (L199), and package keywords include "multi-agent". "Agents" are files: rcode/agents/*.md are Claude-Code-style subagent definitions; the debate/parallelism only happens if the host IDE spawns subagents (Claude Code Task/Agent tool). server/orchestrator.js:1-30 is a separate PTY launcher that spawns whole CLI sessions - not agent-to-agent messaging.
- Test evidence: skill compliance checks (structure only); no behavioural test that a council actually spawns N subagents (not found).
- Maturity / limitations: README is internally consistent about the *mechanism* but the numerals read as a roster of running agents. The "46 vs 45" count also includes non-persona agents (researchers, checker, verifier).
- Architectural consequence: positioning should state: "specialist subagent definitions + deterministic CLI state, executed by your IDE's own agent runtime". Drop "multi-agent" keyword or qualify it.
- Confidence: high

### PROD-04 Quick-start and time-to-first-value
- Classification: Partially implemented (install is 1 command; value needs further steps)
- Path(s): README.md:169-204; docs/getting-started.md (182 lines, headed "5-minute guide"); docs/install.md (295 lines)
- Evidence: README quickstart = 2 steps/2 commands: `pnpm dlx @hanzlaa/rcode install`, restart IDE, `/rcode-init`. First "real" output needs more: `/rcode-new-project` (questioning, research, requirements, roadmap) -> `/rcode-plan` -> `/rcode-execute` (README L106, L197-202; `/rcode-init` auto-routes greenfield to new-project, L182). Optional `/rcode-enable-hooks` (L184). So: 1 shell command + 1 restart + >=3 slash commands to the first executed sprint; install is fast but first value is a multi-turn LLM interview. Prerequisite friction: README pushes pnpm over npx (L179); engines.node >=18 (package.json:67). Only 3 markdown walkthroughs in examples/ (268 lines total), not linked from README/DOCS/getting-started (grep found no reference) and there is no runnable sample repo.
- Test evidence: Timing not measured (Unable to verify actual minutes). Branch name fix/first-run and v4.19.x notes in memory indicate first-run defects were still being fixed - not re-verified here.
- Maturity / limitations: the single-command install and `/rcode-init` router are good. Missing: a 60-second "see it work" path that needs no interview (e.g. `rcode doctor`/`/rcode-status` on a fixture, or a pre-baked example repo).
- Architectural consequence: onboarding value depends on LLM turns, so TTFV is non-deterministic; deterministic fast path would raise conversion.
- Confidence: medium

### PROD-05 Dependency claims: "1 runtime dependency / zero infrastructure"
- Classification: Implemented but insufficiently tested
- Path(s): package.json:67-90 (dependencies: ws ^8.21.0; optionalDependencies: @lydell/node-pty 1.2.0-beta.12; devDependencies bundled via esbuild); README.md:9, 159; pnpm-lock.yaml (575 lines); .github/dependabot.yml
- Evidence: README says 1 runtime dep (ws) "for the dashboard socket". Also present: an **optional native, beta-pinned** dependency (node-pty) that the orchestrator needs to spawn PTYs (server/orchestrator.js:3) - not mentioned in the "1 dependency" claim. Build tooling (@clack/prompts, zod, semver, diff, fast-glob...) is devDependencies, bundled into dist/rcode.js (scripts/build.cjs; bin -> dist/rcode.js) - so the shipped CLI is effectively zero-dep at runtime, which is a real strength. Dependabot is weekly for npm + actions. CodeQL workflow exists. `npm audit`/`pnpm audit` was NOT run (no installs/network per brief): CVE status Unable to verify.
- Test evidence: CI matrix Node 18/20/22/24 x ubuntu/macos/windows (.github/workflows/test.yml:15-24). Node 18 is past upstream EOL (general knowledge; not re-fetched this session).
- Maturity / limitations: package.json `files` ships cli/, rcode/, server/, dist/ - dev deps not needed by consumers. Pinning a beta native module as optional is acceptable but should be disclosed.
- Architectural consequence: "zero runtime deps" is true for the file-shipping core; the dashboard/orchestrator is the only place a native module and ws enter.
- Confidence: medium

### PROD-06 Repository/identity drift
- Classification: Partially implemented
- Path(s): package.json:50-55; README.md:23, 126, 266; `git remote -v` (origin git@github.com:hanzlahabib/rcode.git); repo directory `rihal-code`; CLAUDE.md/MEMORY "rihal"->"rcode" rename
- Evidence: package.json `repository.url`/`bugs`/`homepage` point to hanzlahabib/rihal-code; README badges/issue links and git origin point to hanzlahabib/rcode. SECURITY.md documents the v3->v4 `rihal`->`rcode` rename as a hard break. Legacy "rihal-" names remain in repo CLAUDE.md memory notes and `.rcode`/`rcode` dual dirs (`.rcode/references/*` and `rcode/references/*` both modified in git status).
- Test evidence: none found.
- Maturity / limitations: GitHub redirects renamed repos, so links work, but npm page metadata and README disagree about the canonical home.
- Architectural consequence: single source of truth for repo URL should be generated into README/package.json at release.
- Confidence: high

### PROD-07 Community and governance files
- Classification: Fully implemented (files) / Implemented but insufficiently tested (process)
- Path(s): CONTRIBUTING.md (588 lines), CODE_OF_CONDUCT.md (83), SECURITY.md (58), .github/ISSUE_TEMPLATE/{bug_report,epic,feature_request,task}.yml, .github/pull_request_template.md, .github/CODEOWNERS, .github/labels.yml, .github/workflows/{semantic,require-issue-link,commit-author,codeql,dogfood,test,release}.yaml|yml
- Evidence: complete OSS hygiene set. SECURITY.md has supported-versions table (4.x active), private email reporting, 72h ack, 14/30-day fix targets, 90-day disclosure, scope in/out. Gaps: SECURITY.md does not mention GitHub private vulnerability reporting/advisories; solo maintainer is single point of contact (README L236 "Funding: none"). CONTRIBUTING at 588 lines is long for first-time contributors (repo rule elsewhere caps files at 600-1000 lines; fine) but has no short "good first issue" path; `require-issue-link.yml` forces issue-before-PR which raises contribution friction by design.
- Test evidence: workflows exist; their effectiveness on external PRs is Unable to verify (no external PRs inspected).
- Maturity / limitations: very strong for a one-person project; "A handful of others run it" (README L235) means the process is mostly self-exercised.
- Architectural consequence: none; bus-factor = 1 is the real risk.
- Confidence: medium

### PROD-08 Release process and version discipline
- Classification: Implemented but insufficiently tested
- Path(s): .github/workflows/release.yml:1-80; .github/workflows/semantic.yaml; package.json:3; CHANGELOG.md (2,776 lines, top v4.17.0 2026-09-09); git tags
- Evidence: release.yml triggers on `v*` tag push, runs pnpm install --frozen-lockfile, **test suite as release gate** (comment cites v4.4.0 shipping with 8 red tests), builds dist/rcode.js, self-contained bundle check, 5-component skill compliance, attaches GitHub Release. It does **not** publish to npm (grep for `npm publish`/NPM_TOKEN/provenance in workflows: none) - npm publishing is manual out-of-band, so no provenance attestation and tag/npm/package.json can diverge (they have: tags to 4.19.1 vs package.json 4.17.0 on this branch; README says 4.9.0). CHANGELOG is detailed and narrative (good) but 2,776 lines, no "Unreleased" convention observed in the head. Conventional-commit PR titles enforced by semantic.yaml.
- Test evidence: release gate runs `pnpm test` (610 tests per facts.cjs).
- Maturity / limitations: strong gate, weak publish path (manual, unattested).
- Architectural consequence: add tag->npm publish with provenance and a CI check that package.json version == tag == README stated version.
- Confidence: high

### PROD-09 Licence and attribution defects
- Classification: Partially implemented
- Path(s): LICENSE (MIT, (c) 2026 Hanzla Habib); ATTRIBUTION.md:1-25; package.json:15-24 (`files`); rcode/skills/actions/1-analysis/rcode-prfaq/; README.md:281
- Evidence: (a) ATTRIBUTION.md lists four BMAD-METHOD ports at paths `rcode/skills/actions/rcode-prfaq/` etc.; actual path is `rcode/skills/actions/1-analysis/rcode-prfaq` - stale. (b) `files` in package.json does not include ATTRIBUTION.md (npm always adds LICENSE), so the attribution never reaches consumers; grep of the ported skill dirs finds no "BMAD" mention (only unrelated seo-site-builder files match). MIT requires the upstream copyright and permission notice to accompany copies/substantial portions; ATTRIBUTION.md gives the copyright holder and says "MIT" but does not reproduce the notice text. (c) README credits the Karpathy skills repo (MIT) at L281 but ATTRIBUTION.md omits it. (d) ATTRIBUTION "Other References" says patterns are "shared patterns in the agentic-engineering community" - vague; any other derived structure (phase/plan/execute taxonomy) is unattributed - Unable to verify provenance. (e) Owner policy elsewhere (memory: never reference inspiration sources by name in commits/PRs/docs) conflicts with MIT notice obligations for actually copied/ported text; legal compliance must win for ported files. I am not giving legal advice; recommend counsel/owner review.
- Test evidence: none found.
- Maturity / limitations: low-effort fix (ship ATTRIBUTION.md, add NOTICE with upstream MIT text, fix paths, add Karpathy).
- Architectural consequence: compliance risk grows with every external-pattern port; add a "provenance" frontmatter field to skills.
- Confidence: medium-high

### PROD-10 Arabic/Oman persona naming - help or hindrance
- Classification: Documentation or prompt only
- Path(s): README.md:3, 11, 242; rcode/team.yaml:7-129 (names with Arabic script); BRAND.md; rcode/skills/agents/*; agent files named rcode-waleed, rcode-fatima etc.
- Evidence: Arabic names are used for identity (Raees/Diwan/Majlis/Sadiq/Waleed...). The README only explains them at L242 ("Arabic placeholders. Swap them for your team in rcode/team.yaml") - the first appearance is the image alt text at L11 with no gloss. Swap claim: team.yaml has the names, but skills/agents/commands are filed and routed by persona name (rcode-waleed-architect, rcode-hanzla-engineer, trigger phrases like "talk to Hanzla"), so a swap in team.yaml alone does not rename them; `grep team.yaml` consumers found only rcode/bin/lib/council-panel.cjs (so the file is not the routing source of truth). Not verified end-to-end.
- Test evidence: none found for "swap persona" behaviour.
- Maturity / limitations: Help for brand memorability and the Gulf niche; hindrance for discoverability: users can't guess `rcode-waleed-architect` means "architecture", and trigger phrases ("kaam ko route karo", Urdu/Hinglish, in skill descriptions) mix languages. Role-first aliases (rcode-architect) with persona as flavour would fix it.
- Architectural consequence: persona-as-identifier couples routing to cultural names; routing keys should be roles.
- Confidence: medium

### PROD-11 Competitor comparison table is inaccurate
- Classification: Documentation or prompt only
- Path(s): README.md:131-142; evidence from 20-competitor-gap-analysis.md
- Evidence: README L133-140 says CrewAI/AutoGen = "Python server", "Vector DB", "Tracing dashboard". Per CrewAI docs (verified 2026-11-27): CrewAI is a Python library, not a server; default memory store is LanceDB under ./.crewai/memory; has checkpointing to JSON/SQLite; tracing UI is a commercial AMP feature but local event listeners are built in. The row "Auditability: git log" omits that rcode's own state mutates outside git (.rcode/state.json is tracked-modified in git status). Microsoft names Agent Framework 1.0 (GA 2026-04-03) as the AutoGen/Semantic Kernel successor (see doc 20) - README still names only AutoGen. Cursor/Windsurf row ("Per-user, not git-tracked") not verified.
- Test evidence: none.
- Maturity / limitations: the table is a comparison against strawmen; it positions rcode against general frameworks rather than its true neighbours (Claude Code native features, plugins, spec-driven tools).
- Architectural consequence: the honest competitor set is Claude Code's own skills/subagents/hooks/plugins/agent teams (doc 20), which erode the "files your IDE reads" differentiator.
- Confidence: high

### PROD-12 Docs that overpromise or can't be verified
- Classification: Documentation or prompt only
- Path(s): README.md:41, 126, 184, 208-226, 235; DOCS.md
- Evidence: "most P1 bugs get fixed within 48 hours" (L126, L235) - no SLA evidence; "Every release is run against fresh projects ... before publish" (L41) - dogfood.yml exists but external-project runs not verifiable; "Open issues ~50" (L233) - not checked (gh not used); roadmap items "Voice-controlled sessions", "Cloud sync for Memory Bank" are speculative (L219-220) though labelled mid-term; "Core-op latency ~60 ms, 0 LLM tokens" is plausible and reproducible via facts.cjs but measures the CLI only, not the LLM-driven workflows that dominate cost. "9 other opt-in guardrails" in hooks (L184) - not counted here. Section "Honest state of things" duplicates v4.9.0 (stale).
- Test evidence: benchmarks/facts.cjs reproduces inventory numbers (strength).
- Maturity / limitations: tone is candid; specific unverifiable SLAs should be dropped or linked to data.
- Architectural consequence: none.
- Confidence: medium

### PROD-13 Dashboard/orchestrator vs "view-only, no server" messaging
- Classification: Partially implemented (contradiction in rules/claims)
- Path(s): CLAUDE.md "Dashboard Server Rules"; README.md:52 ("no server to run"), :13; server/orchestrator.js:1-30
- Evidence: project rules: dashboard is view-only, "NEVER add write endpoints, POST handlers". server/orchestrator.js (930 lines, port 7718) exposes `POST /api/run` and `POST /api/stop` that spawn PTY CLI sessions (claude/codex/grok/copilot runners, non-claude marked beta/untested at L98-125). Tests orchestrator-security.test.cjs and orchestrator-view-only.test.cjs exist. README says "no server to run" for the core, true; the Diwan is optional. Not audited for security here (other workstream).
- Test evidence: test/orchestrator-security.test.cjs, test/orchestrator-view-only.test.cjs, test/orchestrator-project-root.test.cjs.
- Maturity / limitations: the orchestrator is rcode's only real "runtime adapter" (see doc 20) and it is the least-documented feature in README.
- Architectural consequence: it is the natural seam to integrate herdr/Claude Agent SDK instead of growing a bespoke PTY bridge.
- Confidence: medium

## Recommended value proposition and positioning (one paragraph)

rcode is a methodology-as-files layer for AI coding agents: it ships specialist subagent definitions, slash-command workflows and a git-tracked Memory Bank, plus a small deterministic Node CLI that owns project state (phases, sprints, decisions), so that planning, review and decisions survive session resets in whichever agent runtime you already use. It is not an agent runtime or framework; it composes with Claude Code's native skills, subagents and hooks and with terminal multiplexers, and its edge is auditable project memory and phase discipline, not orchestration plumbing. Lead with the problem ("your agent forgets every decision"), claim Claude Code as first class, list other IDEs by explicit support tier, and retire "multi-agent" and the strawman competitor table in favour of a comparison against Claude Code's own extension surfaces.

## Prioritised fixes (cheap first)
1. Regenerate README numbers and version from `facts.cjs`/package.json in the release script; fix stale v4.9.0 (PROD-01).
2. Remove "Gemini" from package.json description; publish a support-tier table (PROD-02).
3. Ship ATTRIBUTION.md in `files`, fix paths, add upstream MIT notices and Karpathy (PROD-09).
4. Drop/qualify "multi-agent" keyword and the 45-agents headline (PROD-03).
5. Add npm publish-with-provenance job gated on version==tag (PROD-08).
6. Link examples/ from README; add a deterministic 60-second demo (PROD-04).
7. Role-first command aliases; gloss persona names at first use (PROD-10).

## Unknowns
- Actual time-to-first-value (not measured; no fresh-install run was executed, per read-only brief).
- Whether tags v4.18.0-v4.19.1 and their changelog live on another branch/main (not ancestors of HEAD).
- Live npm registry version and downloads; GitHub issue counts (no network calls to repo/npm made).
- `pnpm audit`/CVE status of ws and node-pty beta; dependency freshness vs latest.
- Whether any external contributors/PRs exist and whether require-issue-link blocks them.
- Whether persona swap via team.yaml actually propagates to routing.
- Provenance of rcode's phase/plan/execute taxonomy relative to other public methodologies.

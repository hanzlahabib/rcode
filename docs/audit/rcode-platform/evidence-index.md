# Evidence index

Maps every finding ID in the audit to its primary evidence location and the document that holds the full finding block. Generated from `capability-matrix.csv` (merged from `_fragments/*-capabilities.csv`; 170 unique IDs, no collisions). `path` and `lines` are as reported by the workstream agent; the 13 findings spot-checked by the synthesis agent are marked V in the last column (see 00, section Verification). Audited ref: fix/first-run @ c017a1f7 (4.17.0+13).

| Finding | Classification | Evidence (path : lines) | Doc | Conf | V |
|---|---|---|---|---|---|
| REPO-01 | Fully implemented and tested | package.json; CHANGELOG.md; git tags : 3; 6 | 01-repository-inventory.md | high |  |
| REPO-02 | Partially implemented | .rcode/; .cursor/rules/rcode/; .rcode/_config/manifest.yaml : 2; n/a | 01-repository-inventory.md | high |  |
| REPO-03 | Implemented but insufficiently tested | scripts/build.cjs; scripts/prepack-strip.cjs; cli/postinstall.js; .github/workflows/release.yml : 1-60; 1-60; 25-125; 1-138 | 01-repository-inventory.md | high |  |
| REPO-04 | Fully implemented and tested | .github/workflows/*; .github/CODEOWNERS; .github/dependabot.yml : all | 01-repository-inventory.md | high |  |
| REPO-05 | Implemented but insufficiently tested | cli/install.js; cli/lib/install-manifest.cjs; cli/lib/install-hooks.cjs : 1201-1285; 216-274; 94-196 | 01-repository-inventory.md | high |  |
| REPO-06 | Partially implemented | cli/lib/homedir.cjs; cli/lib/install-hooks.cjs; rcode/bin/lib/state-io.cjs : 17-21; 462-488; 227 | 01-repository-inventory.md | medium |  |
| REPO-07 | Implemented but insufficiently tested | cli/uninstall.js; cli/nuke.js : 384-460; 671-1020; 317-409 | 01-repository-inventory.md | high |  |
| REPO-08 | Implemented but insufficiently tested | server/lib/html/shell.js : 37-40 | 01-repository-inventory.md | high |  |
| REPO-09 | Documentation or prompt only | rcode/workflows/execute.md; rcode/workflows/execute-waves.md; rcode/bin/rcode-tools.cjs : 1-1145; 74-130; 3821-4250 | 02-current-architecture.md | high |  |
| REPO-10 | Implemented but insufficiently tested | rcode/bin/lib/state-io.cjs; rcode/bin/lib/state-lifecycle.cjs; rcode/bin/lib/phase.cjs : 43-243; 440-530; 287-480 | 02-current-architecture.md | high |  |
| REPO-11 | Partially implemented | rcode/bin/lib/state-io.cjs; rcode/bin/lib/state-decisions.cjs : 185-242; 99-140 | 02-current-architecture.md | high |  |
| REPO-12 | Partially implemented | rcode/bin/rcode-hooks.cjs : 100-123; 231-330; 336-457; 1250-1300 | 02-current-architecture.md | high |  |
| REPO-13 | Fully implemented and tested | rcode/bin/rcode-hooks.cjs; cli/rcode-slash-router.cjs : 929-1075; 1199-1246; 1-118 | 02-current-architecture.md | high |  |
| REPO-14 | Implemented but insufficiently tested | server/dashboard.js; server/orchestrator.js; server/lib/view-only.js : 100-170; 95-140; 1-35 | 02-current-architecture.md | high |  |
| REPO-15 | Implemented but insufficiently tested | rcode/bin/rcode-hooks.cjs; rcode/bin/rcode-tools.cjs; rcode/workflows/execute.md : see 03 | 03-execution-lifecycle.md | high |  |
| REPO-16 | Partially implemented | rcode/workflows/execute.md; rcode/bin/lib/state-lifecycle.cjs; rcode/bin/lib/phase.cjs : 827-910; 456-520; 287-345 | 03-execution-lifecycle.md | high |  |
| REPO-17 | Partially implemented | rcode/workflows/execute-waves.md; rcode/workflows/execute.md; rcode/bin/lib/state-io.cjs : 116-130; 273-285; 185-242 | 03-execution-lifecycle.md | medium |  |
| REPO-18 | Partially implemented | rcode/bin/rcode-hooks.cjs; rcode/bin/lib/memlog.cjs; cli/doctor.js; server/orchestrator.js : 460-606; 1-80; 105-140; 239-272 | 03-execution-lifecycle.md | high |  |
| REPO-19 | Implemented but insufficiently tested | rcode/bin/rcode-tools.cjs (resolve-model set-model classify-plan); rcode/config/model-profiles.json; server/orchestrator.js : cmdSetModel; n/a; 96-135 | 03-execution-lifecycle.md | medium |  |
| REPO-20 | Implemented but insufficiently tested | rcode/bin/rcode-tools.cjs : 4250; 3641-3670 | 17-observability-and-dx.md | high |  |
| REPO-21 | Partially implemented | server/orchestrator.js : 239-272; 470-515; 857-866 | 17-observability-and-dx.md | high |  |
| REPO-22 | Partially implemented | rcode/bin/lib/memlog.cjs; rcode/bin/lib/state-decisions.cjs; server/lib/scanner.js : 1-80; 99-150; 130-150 | 17-observability-and-dx.md | high |  |
| REPO-23 | Partially implemented | rcode/bin/rcode-hooks.cjs : 746-780; 1154-1195 | 17-observability-and-dx.md | medium |  |
| REPO-24 | Documentation or prompt only | cli/install.js; rcode/bin/rcode-hooks.cjs; rcode/workflows/execute.md : n/a; 1250-1300; 931-934 | 17-observability-and-dx.md | high |  |
| REPO-25 | Implemented but insufficiently tested | server/dashboard.js; server/lib/scanner.js : 100-170; 130-150; 676-720 | 17-observability-and-dx.md | high |  |
| REPO-26 | Partially implemented | cli/install.js; cli/postinstall.js; rcode/references/auto-init-guard.md : 1099-1115; 1747-1870; 127-165 | 17-observability-and-dx.md | medium |  |
| REPO-27 | Partially implemented | package.json; scripts/dogfood-check.sh; scripts/sync-bin.sh : 9-19; 1-207; 1-30 | 17-observability-and-dx.md | medium |  |
| RAES-01 | Documentation or prompt only | rcode/agents/rcode-orchestrator.md : 1-94 | 04-raes-orchestrator-audit.md | high | V |
| RAES-02 | Implemented but insufficiently tested | server/orchestrator.js : 1-27;121-198;561-709 | 04-raes-orchestrator-audit.md | high |  |
| RAES-03 | Implemented but insufficiently tested | server/orchestrator.js : 133-135;239;636-695 | 04-raes-orchestrator-audit.md | high |  |
| RAES-04 | Partially implemented | rcode/workflows/execute-sprint.md : 159-176 | 04-raes-orchestrator-audit.md | high | V |
| RAES-05 | Partially implemented | rcode/bin/lib/state-io.cjs : 184-241 | 04-raes-orchestrator-audit.md | high |  |
| RAES-06 | Not implemented | server/orchestrator.js : 529-554 | 04-raes-orchestrator-audit.md | high |  |
| RAES-07 | Not implemented | rcode/skills/actions/4-implementation/rcode-herdr-orchestration/rules/wave-design.md : wave size rules | 04-raes-orchestrator-audit.md | high |  |
| RAES-08 | Partially implemented | rcode/bin/rcode-tools.cjs : 2165-2225 | 04-raes-orchestrator-audit.md | high |  |
| RAES-09 | Partially implemented | rcode/bin/rcode-tools.cjs : 974-1000;2046-2140 | 04-raes-orchestrator-audit.md | high |  |
| RAES-10 | Partially implemented | rcode/workflows/execute.md : 490;612;1129-1136 | 04-raes-orchestrator-audit.md | high |  |
| RAES-11 | Documentation or prompt only | rcode/bin/lib/state-phase-lifecycle.cjs : 296-340 | 04-raes-orchestrator-audit.md | high |  |
| RAES-12 | Implemented but insufficiently tested | server/orchestrator.js : 680-695;765-780 | 04-raes-orchestrator-audit.md | high | V |
| RAES-13 | Not implemented | server/orchestrator.js : 57-59;372-392 | 04-raes-orchestrator-audit.md | high |  |
| RAES-14 | Documentation or prompt only | rcode/skills/agents/orchestrator/SKILL.md : 53;96;113;150 | 04-raes-orchestrator-audit.md | high |  |
| RAES-15 | Documentation or prompt only | rcode/skills/actions/4-implementation/rcode-herdr-orchestration/SKILL.md : 1-170 | 04-raes-orchestrator-audit.md | high |  |
| RAES-16 | Documentation or prompt only | rcode/skills/actions/4-implementation/rcode-herdr-orchestration/SKILL.md : 1-170 | 04-raes-orchestrator-audit.md | medium |  |
| RAES-17 | Experimental | server/orchestrator.js : 460-515 | 04-raes-orchestrator-audit.md | high |  |
| RAES-18 | Documentation or prompt only | rcode/agents/rcode-orchestrator.md : 62-71 | 04-raes-orchestrator-audit.md | medium |  |
| RAES-19 | Partially implemented | rcode/bin/rcode-tools.cjs : 2233-2262 | 04-raes-orchestrator-audit.md | high |  |
| RAES-20 | Fully implemented and tested | rcode/team.yaml : 1-542 | 05-agent-catalog-audit.md | high |  |
| RAES-21 | Partially implemented | rcode/agents/ : frontmatter lines 1-8 | 05-agent-catalog-audit.md | high |  |
| RAES-22 | Partially implemented | rcode/workflows/code-review-fix.md : 216;332 | 05-agent-catalog-audit.md | high |  |
| RAES-23 | Partially implemented | rcode/bin/lib/council-panel.cjs : 1-60 | 05-agent-catalog-audit.md | high |  |
| RAES-24 | Partially implemented | rcode/bin/rcode-tools.cjs : 2875-2925 | 05-agent-catalog-audit.md | high |  |
| RAES-25 | Documentation or prompt only | rcode/agents/ : n/a | 05-agent-catalog-audit.md | medium |  |
| RAES-26 | Partially implemented | rcode/agents/ : tools lines | 05-agent-catalog-audit.md | high |  |
| RAES-27 | Documentation or prompt only | rcode/references/persona-executor-mode.md : 1-30 | 05-agent-catalog-audit.md | high |  |
| RAES-28 | Not implemented | rcode/team.yaml : n/a | 05-agent-catalog-audit.md | medium |  |
| RAES-29 | Partially implemented | rcode/bin/rcode-tools.cjs : 292-307 | 05-agent-catalog-audit.md | high |  |
| RAES-30 | Fully implemented and tested | cli/lib/install-skills.cjs : 63-196 | 06-skills-and-commands.md | high |  |
| RAES-31 | Partially implemented | rcode/workflows/execute-sprint.md : 150 | 06-skills-and-commands.md | high |  |
| RAES-32 | Implemented but insufficiently tested | test/skills-compliance.test.cjs : 1-25 | 06-skills-and-commands.md | high |  |
| RAES-33 | Documentation or prompt only | rcode/workflows/autonomous.md : 424;452;477 | 06-skills-and-commands.md | high |  |
| RAES-34 | Documentation or prompt only | rcode/skills/agents/orchestrator/SKILL.md : 1-30 | 06-skills-and-commands.md | high |  |
| RAES-35 | Partially implemented | cli/lib/install-ide.cjs : 114-231 | 06-skills-and-commands.md | high |  |
| RAES-36 | Not implemented | cli/install.js : 534-545 | 06-skills-and-commands.md | high |  |
| RAES-37 | Partially implemented | cli/lib/install-ide.cjs : 273-283 | 06-skills-and-commands.md | high |  |
| RAES-38 | Partially implemented | rcode/skills/ : SKILL.md layout | 06-skills-and-commands.md | medium |  |
| RAES-39 | Implemented but insufficiently tested | cli/generate-command-skills.cjs : 21-45 | 06-skills-and-commands.md | medium |  |
| RAES-50 | Documentation or prompt only | rcode/workflows/execute-waves.md : 1-515 | 08-workflow-engine.md | high |  |
| RAES-51 | Implemented but insufficiently tested | rcode/bin/rcode-tools.cjs : 383;918;2046;2165;2265 | 08-workflow-engine.md | high |  |
| RAES-52 | Documentation or prompt only | rcode/workflows/execute-waves.md : 6;115-124;297-318 | 08-workflow-engine.md | high |  |
| RAES-53 | Documentation or prompt only | rcode/workflows/execute.md : 513 | 08-workflow-engine.md | high |  |
| RAES-54 | Partially implemented | rcode/workflows/resume-work.md : 86-90;114-129 | 08-workflow-engine.md | high | V |
| RAES-55 | Not implemented | rcode/workflows/execute-waves.md : 441-505 | 08-workflow-engine.md | high |  |
| RAES-56 | Partially implemented | rcode/workflows/execute.md : 490;1129-1136 | 08-workflow-engine.md | high |  |
| RAES-57 | Documentation or prompt only | rcode/workflows/rerun.md : 44-72 | 08-workflow-engine.md | high |  |
| RAES-58 | Documentation or prompt only | rcode/workflows/replay.md : 1-60 | 08-workflow-engine.md | high |  |
| RAES-59 | Partially implemented | rcode/bin/lib/state-schema.cjs : 34-130 | 08-workflow-engine.md | medium |  |
| RAES-60 | Documentation or prompt only | rcode/workflows/execute-sprint.md : 159-176 | 08-workflow-engine.md | high |  |
| RAES-61 | Partially implemented | rcode/bin/lib/state-io.cjs : 184-241 | 08-workflow-engine.md | high |  |
| RAES-62 | Partially implemented | rcode/workflows/execute-verify-phase-goal.md : 59;108-113 | 08-workflow-engine.md | medium |  |
| RAES-63 | Not implemented | n/a : n/a | 08-workflow-engine.md | medium |  |
| MEM-01 | Documentation or prompt only | rcode/workflows/memory-update.md : 1-92 | 07-memory-architecture.md | high |  |
| MEM-02 | Fully implemented and tested | rcode/bin/lib/memory-select.cjs : 17-20;134-166;186-243 | 07-memory-architecture.md | high |  |
| MEM-03 | Partially implemented | rcode/bin/rcode-hooks.cjs : 1199-1243 | 07-memory-architecture.md | high |  |
| MEM-04 | Partially implemented | rcode/bin/lib/memory-select.cjs : 168-175;222-240 | 07-memory-architecture.md | high |  |
| MEM-05 | Partially implemented | rcode/bin/lib/memory-digest.cjs : 20-72 | 07-memory-architecture.md | high |  |
| MEM-06 | Implemented but insufficiently tested | cli/lib/memory-bank.cjs : 32-35;197-206;231-358 | 07-memory-architecture.md | high |  |
| MEM-07 | Fully implemented and tested | rcode/bin/lib/memory-drift.cjs : 109-231 | 07-memory-architecture.md | medium |  |
| MEM-08 | Not implemented | rcode/workflows/memory-update.md : Step 3 | 07-memory-architecture.md | high |  |
| MEM-09 | Not implemented | rcode/bin/lib/memory-select.cjs : 208-216 | 07-memory-architecture.md | high |  |
| MEM-10 | Partially implemented | rcode/bin/lib/memlog.cjs : 23-124 | 07-memory-architecture.md | high |  |
| MEM-11 | Partially implemented | rcode/bin/rcode-hooks.cjs : 460-590 | 07-memory-architecture.md | high | V |
| MEM-13 | Implemented but insufficiently tested | rcode/bin/lib/state-io.cjs : 185-241 | 11-concurrency-and-worktrees.md | high | V |
| MEM-14 | Documentation or prompt only | rcode/workflows/execute-waves.md : 100-135;162-183;329-435 | 11-concurrency-and-worktrees.md | high |  |
| MEM-15 | Partially implemented | rcode/bin/rcode-tools.cjs : 2165-2227 | 11-concurrency-and-worktrees.md | high |  |
| MEM-16 | Documentation or prompt only | rcode/workflows/execute-waves.md : 185-215 | 11-concurrency-and-worktrees.md | medium |  |
| MEM-17 | Not implemented | rcode/skills/actions/4-implementation/rcode-herdr-orchestration/rules/wave-design.md : 40-48 | 11-concurrency-and-worktrees.md | high |  |
| MEM-18 | Documentation or prompt only | rcode/workflows/execute.md : 87-90 | 11-concurrency-and-worktrees.md | high |  |
| MEM-19 | Implemented but insufficiently tested | rcode/bin/rcode-hooks.cjs : 336-451 | 11-concurrency-and-worktrees.md | high |  |
| MEM-20 | Implemented but insufficiently tested | cli/worktree.js : 25-112 | 11-concurrency-and-worktrees.md | high |  |
| MEM-21 | Not implemented | rcode/workflows/execute-waves.md : n/a | 11-concurrency-and-worktrees.md | medium |  |
| MEM-22 | Partially implemented | rcode/bin/lib/state-io.cjs : 28-49;61-146;249-274 | 12-durable-state-and-recovery.md | high |  |
| MEM-23 | Implemented but insufficiently tested | rcode/bin/lib/state-io.cjs : 149-241 | 12-durable-state-and-recovery.md | high |  |
| MEM-24 | Not implemented | rcode/bin/lib/state-io.cjs : 218-230 | 12-durable-state-and-recovery.md | high |  |
| MEM-25 | Documentation or prompt only | rcode/workflows/rerun.md : 37-60 | 12-durable-state-and-recovery.md | high |  |
| MEM-26 | Partially implemented | rcode/workflows/resume-work.md : 35-136 | 12-durable-state-and-recovery.md | high |  |
| RT-01 | Documentation or prompt only | rcode/skills/actions/4-implementation/rcode-herdr-orchestration/SKILL.md : 44-49;85-93;105-109 | 09-runtime-and-herdr-integration.md | high |  |
| RT-02 | Not implemented | rcode/skills/actions/4-implementation/rcode-herdr-orchestration/SKILL.md : 85-93 | 09-runtime-and-herdr-integration.md | high | V |
| RT-03 | Documentation or prompt only | rcode/workflows/execute-waves.md : 297-309 | 09-runtime-and-herdr-integration.md | high |  |
| RT-04 | Documentation or prompt only | rcode/skills/actions/4-implementation/rcode-herdr-orchestration/SKILL.md : 44-63;105 | 09-runtime-and-herdr-integration.md | high |  |
| RT-05 | Partially implemented | rcode/config/model-profiles.json : whole file | 09-runtime-and-herdr-integration.md | high |  |
| RT-06 | Partially implemented | cli/lib/install-ide.cjs;cli/install.js : 25;127-230;534-541 | 09-runtime-and-herdr-integration.md | high |  |
| RT-07 | Not implemented | rcode/workflows/execute.md : 143-212 | 09-runtime-and-herdr-integration.md | high |  |
| RT-08 | Partially implemented | cli/lib/install-router.cjs : 52-78 | 09-runtime-and-herdr-integration.md | high |  |
| RT-09 | Partially implemented | rcode/workflows/execute.md : 143-212 | 09-runtime-and-herdr-integration.md | high |  |
| RT-10 | Unable to verify | SKILL.md (herdr skill) : 47-49 | 09-runtime-and-herdr-integration.md | medium |  |
| RT-11 | Documentation or prompt only | rcode/skills/actions/4-implementation/rcode-herdr-orchestration/rules/orchestrator-rhythm.md : 98;104-108 | 09-runtime-and-herdr-integration.md | medium |  |
| RT-12 | Documentation or prompt only | rcode/skills/actions/4-implementation/rcode-herdr-orchestration/SKILL.md : 68-76 | 09-runtime-and-herdr-integration.md | medium |  |
| RT-13 | Not implemented | (repo-wide grep) : n/a | 10-project-os-integration.md | high |  |
| RT-14 | Unable to verify | (tool names only) : n/a | 10-project-os-integration.md | low | V |
| RT-15 | Not implemented | rcode/bin/rcode-tools.cjs : 3790-3793 | 10-project-os-integration.md | medium |  |
| RT-16 | Not implemented | cli/lib/install-hooks.cjs : 94-180 | 14-mcp-and-tool-architecture.md | high |  |
| RT-17 | Documentation or prompt only | rcode/workflows/verify-work.md : 107-133 | 14-mcp-and-tool-architecture.md | high |  |
| RT-18 | Documentation or prompt only | docs/adr/0003-mcp-server-for-rcode-brain.md : 1-142 | 14-mcp-and-tool-architecture.md | high |  |
| RT-19 | Implemented but insufficiently tested | rcode/bin/rcode-tools.cjs : 2806-2817;3850;3996;4263 | 14-mcp-and-tool-architecture.md | high |  |
| RT-20 | Implemented but insufficiently tested | rcode/bin/rcode-hooks.cjs : 1285-1352 | 14-mcp-and-tool-architecture.md | high |  |
| RT-21 | Partially implemented | cli/lib/install-plan.cjs : 165-211 | 18-plugin-and-sdk-architecture.md | high |  |
| RT-22 | Implemented but insufficiently tested | rcode/bin/lib/customize.cjs : 1-40 | 18-plugin-and-sdk-architecture.md | medium |  |
| RT-23 | Implemented but insufficiently tested | cli/lib/schemas.cjs : 1-50 | 18-plugin-and-sdk-architecture.md | medium |  |
| RT-24 | Partially implemented | rcode/internal-workflows.yaml;rcode/command-aliases.yaml : 1-30 | 18-plugin-and-sdk-architecture.md | medium |  |
| RT-25 | Not implemented | cli/index.js;package.json : 1-30 | 18-plugin-and-sdk-architecture.md | high |  |
| RT-26 | Partially implemented | cli/lib/install-ide.cjs : 25 | 18-plugin-and-sdk-architecture.md | medium |  |
| SEC-01 | Not implemented | rcode/bin/rcode-tools.cjs; rcode/bin/lib/verify.cjs : 3832-4110; 1-123 | 13-quality-gates.md | high |  |
| SEC-02 | Partially implemented | rcode/bin/lib/phase.cjs; rcode/bin/lib/state-lifecycle.cjs; rcode/workflows/execute.md : 287-355; 455-525; 827-905 | 13-quality-gates.md | high | V |
| SEC-03 | Documentation or prompt only | rcode/workflows/execute.md; execute-sprint.md; execute-waves.md; rcode/bin/rcode-tools.cjs : execute.md 80-85 835-905; execute-sprint.md 347-370; rcode-tools.cjs 1164-1300 | 13-quality-gates.md | high | V |
| SEC-04 | Not implemented | rcode/bin/lib/verify.cjs; rcode/workflows/verify-phase.md : verify.cjs 107-117; verify-phase.md 118-123 163-168 | 13-quality-gates.md | high |  |
| SEC-05 | Partially implemented | rcode/workflows/execute-regression-gates.md : 19-57 | 13-quality-gates.md | high |  |
| SEC-06 | Partially implemented | rcode/bin/lib/verify.cjs; rcode/workflows/execute-regression-gates.md : verify.cjs 78-117; gates 76-110 | 13-quality-gates.md | high | V |
| SEC-07 | Documentation or prompt only | rcode/agents/rcode-verifier.md; rcode/references/verifier-playbook.md; rcode/workflows/execute-verify-phase-goal.md : verifier 1-40; playbook 44-80; goal 57-110 | 13-quality-gates.md | high |  |
| SEC-08 | Documentation or prompt only | rcode/agents/rules/executor/self-check.md : 7-60; 201-216 | 13-quality-gates.md | high |  |
| SEC-09 | Fully implemented | rcode/bin/rcode-hooks.cjs : 100-125; 638-744; 1154-1190 | 13-quality-gates.md | high |  |
| SEC-10 | Documentation or prompt only | rcode/skills/actions/4-implementation/rcode-browser-verify/SKILL.md; rcode/agents/rules/verifier/reachability-check.md : 1-73 | 13-quality-gates.md | high |  |
| SEC-11 | Fully implemented and tested | .github/workflows/test.yml; .github/workflows/release.yml : test.yml 45-48; release.yml 42-47 | 13-quality-gates.md | high |  |
| SEC-20 | Not implemented | rcode/bin/rcode-hooks.cjs; rcode/bin/lib/memory-select.cjs : hooks 1199-1245; memory-select 258-269 | 15-security-threat-model.md | high |  |
| SEC-21 | Partially implemented | rcode/templates/settings-hooks.json; cli/lib/install-hooks.cjs; rcode/bin/rcode-hooks.cjs : hooks.json all; install-hooks 73-195; rcode-hooks 39-55 | 15-security-threat-model.md | high |  |
| SEC-22 | Partially implemented | rcode/bin/rcode-hooks.cjs : 322-458; 351; 383; 1256 | 15-security-threat-model.md | high | V |
| SEC-23 | Partially implemented | rcode/workflows/ship.md; rcode/bin/rcode-hooks.cjs; cli/lib/install-hooks.cjs : ship.md 165-175; hooks 351-387; install-hooks 462-520 | 15-security-threat-model.md | high | V |
| SEC-24 | Partially implemented | server/orchestrator.js; server/dashboard.js; server/lib/view-only.js; rcode/skills/actions/4-implementation/rcode-herdr-orchestration/SKILL.md : orch 124-135 564-600 826-835 917-921; dash 58-72 92-103 158-167; herdr 45-70 | 15-security-threat-model.md | medium |  |
| SEC-25 | Implemented but insufficiently tested | server/lib/scanner.js; rcode/bin/lib/verify.cjs : scanner 753-762 784-806; verify 14-20 | 15-security-threat-model.md | high |  |
| SEC-26 | Implemented but insufficiently tested | cli/postinstall.js; cli/lib/install-hooks.cjs; cli/lib/install-backup.cjs : postinstall 61-120; install-hooks 22-195 454-520; backup 19-30 | 15-security-threat-model.md | high |  |
| SEC-27 | Partially implemented | package.json; scripts/prepack-strip.cjs; .github/workflows/release.yml; rcode/bin/lib/brain.cjs : brain 204-236 326-356 | 15-security-threat-model.md | medium |  |
| SEC-28 | Documentation or prompt only | rcode/agents/*.md; rcode/commands/*.md : frontmatter tools/allowed-tools | 15-security-threat-model.md | medium |  |
| SEC-29 | Partially implemented | rcode/bin/rcode-tools.cjs; rcode/references/execute-notify-webhooks.md; server/dashboard.js : tools 2974-3024; notify 16-22; dash 58-72 | 15-security-threat-model.md | medium |  |
| SEC-30 | Implemented but insufficiently tested | cli/nuke.js; cli/uninstall.js; cli/lib/fsutil.cjs : uninstall 482-510 | 15-security-threat-model.md | low |  |
| SEC-31 | Implemented but insufficiently tested | rcode/bin/rcode-hooks.cjs; rcode/templates/settings-hooks.json; rcode/workflows/session-report.md : hooks 746-775 1154-1190; session-report 80-110 | 16-cost-and-resource-management.md | medium |  |
| SEC-32 | Implemented but insufficiently tested | rcode/workflows/execute.md; execute-sprint.md; execute-waves.md; rcode/agents/rcode-executor.md : execute.md 54761 B; sprint 41847 B; waves 25049 B; executor 7-12 | 16-cost-and-resource-management.md | high |  |
| SEC-33 | Documentation or prompt only | rcode/workflows/plan.md; rcode/workflows/autonomous.md; rcode/workflows/execute-waves.md : plan 583-614 874-905; autonomous 727-745; waves 6-48 | 16-cost-and-resource-management.md | high |  |
| SEC-34 | Partially implemented | rcode/workflows/execute.md; rcode/references/context-budget.md : execute 361-368; context-budget 10-14 | 16-cost-and-resource-management.md | high |  |
| PROD-01 | Partially implemented | README.md : 9;26;157;160;232-234 | 19-open-source-product-review.md | high |  |
| PROD-02 | Documentation or prompt only | cli/install.js;package.json : install.js:501-556;package.json:4 | 19-open-source-product-review.md | high |  |
| PROD-03 | Documentation or prompt only | README.md;package.json : README:9;72;124;package.json keywords | 19-open-source-product-review.md | high |  |
| PROD-04 | Partially implemented | README.md;docs/getting-started.md : README:169-204 | 19-open-source-product-review.md | medium |  |
| PROD-05 | Implemented but insufficiently tested | package.json;pnpm-lock.yaml : package.json:67-90 | 19-open-source-product-review.md | medium |  |
| PROD-06 | Partially implemented | package.json;README.md;git remote : package.json:50-55 | 19-open-source-product-review.md | high |  |
| PROD-07 | Fully implemented | CONTRIBUTING.md;SECURITY.md;.github/ : n/a | 19-open-source-product-review.md | medium |  |
| PROD-08 | Implemented but insufficiently tested | .github/workflows/release.yml : 1-80 | 19-open-source-product-review.md | high |  |
| PROD-09 | Partially implemented | ATTRIBUTION.md;package.json : ATTRIBUTION.md:1-25 | 19-open-source-product-review.md | medium |  |
| PROD-10 | Documentation or prompt only | README.md;rcode/team.yaml : README:11;242;team.yaml:7-129 | 19-open-source-product-review.md | medium |  |
| PROD-11 | Documentation or prompt only | README.md : 131-142 | 19-open-source-product-review.md | high |  |
| PROD-12 | Documentation or prompt only | README.md : 41;126;235 | 19-open-source-product-review.md | medium |  |
| PROD-13 | Partially implemented | server/orchestrator.js;CLAUDE.md : orchestrator.js:1-30;98-125 | 19-open-source-product-review.md | medium |  |

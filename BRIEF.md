# BRIEF — rihal-code-nizam campaign bulk wave
Worktree: /home/hanzla/development/.planning/campaign-all/worktrees/rihal-code-nizam
Branch: campaign-bulk-rihal-code-nizam
Parent: campaign-integration (NOT main/master)

## Task
Leave no stone unturned in THIS repo only:
1. Read README.md, STATUS.md, RESUME*.md, .planning/**, docs/** for open work (2 min scan).
2. Pick the top 3-5 highest-leverage unfinished code items that need no owner product decision.
3. Implement surgically; one conventional commit per item.
4. Write `.planning/audits/AUDIT-bulk.md` with what shipped + leftovers.
5. End with commit hashes + one-liners.

If the repo is already ship-clean, do a focused bug/TODO sweep (rg TODO|FIXME|HACK) and fix 3 real issues, or document "no actionable code work" in the audit and stop.


## Code-Quality Contract (mandatory)
- Search before creating ANYTHING. Reuse existing helpers/components/types.
- No duplicated logic. Minimal diff. No new abstraction for one caller.
- No dead code, no console.log, no unneeded deps.
- Match CLAUDE.md / AGENTS.md. Document reused vs added in FIXED.md / AUDIT.
- Stay in this worktree. Local commits only. No push. No merge to main/master.

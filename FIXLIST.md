# rcode 4.1.0 Harness Fix List

Source audits:
- `/home/hanzla/development/rcode-harness-demos/codex/AUDIT-cld.md`
- `/home/hanzla/development/rcode-harness-demos/grok/AUDIT-codex.md`
- `/home/hanzla/development/rcode-harness-demos/copilot/AUDIT-grok.md`
- `/home/hanzla/development/rcode-harness-demos/cld/AUDIT-copilot.md`

## P0 - First-Use Breakage

1. ✅ FIXED (ce1c5e0) — Broken installed skill path resolution across multiple workflows.
   - Workflows for `create-prd`, `create-architecture`, `sprint-planning`, and `retrospective` search `.rcode/skills/actions/...` or `.claude/skills/...` even though project installs flatten skills under `.rcode/skills/<name>/`.

2. ✅ FIXED (09e1a81) — Dashboard command does not resolve local npm installs.
   - Resolver now checks `./node_modules/@hanzlaa/rcode/server/dashboard.js`.

3. ✅ FIXED (this branch) — Agent namespace fails on first use after install.
   - council.md and execute-sprint.md now document `rihal-{id}` fallback when `rcode-{id}` is not yet registered (pre-reload state).

4. ✅ FIXED (328facb) — State sync wipes sprint state and velocity history.
   - `state sync --from-disk` now preserves existing sprint/story data.

5. ✅ FIXED (this branch) — CLI lifecycle bridge missing for Codex/Copilot/Grok.
   - Added `rcode workflow list|show <name>` command and updated help text.

6. ✅ FIXED (this branch, partial) — Workflow/template path mismatches.
   - `brainstorm.md`: `rcode/references/` → `.rcode/references/`
   - `execute-sprint.md`: `config.json` → `config.yaml`
   - `retrospective/workflow.md`: `config.json` → `config.yaml`
   - NOTE: `verify-phase` `.rcode/phases` vs `.planning/phases` discrepancy not confirmed in current code; investigate separately.

## P1 - Workflow/State Consistency

7. ✅ FIXED (this branch) — Golden paths skip required project initialization.
   - Install still seeds INSTALL STUB planning + `_seeded_stub` state (intentional).
   - `project-status` classifies stub vs real; plan/execute/sprint-planning/autonomous/status refuse stubs and point at `/rcode-new-project`.

8. ✅ FIXED (this branch) — Phase and sprint helpers are inconsistent.
   - `padded_phase` is unpadded by design (#652); `1-`/`01-`/`001-` dirs resolve via phase resolver.
   - `sprint add` accepts phase name, unpadded, or zero-padded `--phase` (normalize leading zeros) and hints `state sync` when missing.
   - `docs/numbering.md` documents canonical unpadded dirs + legacy padded acceptance.

9. ✅ FIXED (this branch) — Guided/default modes block automation.
   - sprint-planning.md: yolo/--auto mode bypasses first-sprint velocity prompt and capacity confirmation.
   - retrospective/workflow.md: AUTO MODE preamble skips all 25 WAIT gates and roleplay dialog.
   - discuss-phase.md: already had --auto flag.
   - audit.md: added explicit --auto flag that forces MODE=yolo for one invocation; updated help text.
   - create-architecture/workflow.md: added AUTO MODE section + config.json→config.yaml fix.
   - create-architecture/steps/step-01-init.md: confirmation gate now skipped in auto/yolo mode.

10. ✅ FIXED (this branch) — Scaffold-project cannot initialize an existing working directory.
    - `--here` / brownfield path runs real `cli/install.js --target … --yes` (not a solo config.json stub).
    - Skill `workflow.md` restored so `/rcode-scaffold-project` can locate the flow.

## P2 - Token Waste and Output Quality

11. ✅ FIXED (this branch) — High prompt payload in workflow files.
    - `retrospective/workflow.md`: AUTO MODE preamble added (previous commit). 4 largest roleplay output blocks (78, 54, 56, 58 lines) collapsed to data-only format — saved ~185 lines (1491→1306). Operative metrics/templates preserved.
    - `council.md`: removed output-format.md (398 lines) from <required_reading> — council is self-contained via its own <output_format> block. Saves 398 tokens on every council invocation.
    - `discuss-phase.md`: condensed <philosophy> block (17→3 lines).

12. ✅ FIXED (this branch, discoverability slice) — Duplicate global namespace bloat.
    - Cleanup already shipped: `rcode doctor` warns, `rcode migrate-namespace [--yes]` backs up + removes legacy twins, `rcode update` auto-migrates.
    - Install warning + getting-started/install docs now point at that path so users find it without hunting (#954 tooling).

13. ✅ FIXED (this branch, disclosure + opt-out slice) — Installer has surprising global side effects and high footprint.
    - Help/docs now separate project vs `--global` / npm `-g` postinstall footprint; `RCODE_NO_POSTINSTALL` + `uninstall`/`nuke` called out; `--dry-run` / `--profile minimal` recommended.
    - Remaining product choice: whether postinstall should default off — not flipped here.

14. ✅ FIXED (this branch, messaging slice) — Install and docs remain Claude-centric despite cross-IDE claims.
    - `rcode install --help` + install/getting-started docs no longer list Gemini as a live peer; VS Code→`.claude/` and Codex/Grok surfaces are stated honestly.
    - Remaining: deeper native surfaces (true VS Code UX, Gemini implementation) are product work — not claimed as done.

15. ✅ FIXED (this branch) — Generated artifacts leak internal references.
    - INSTALL STUB banner no longer embeds GitHub issue URLs; `scripts/build.cjs` banner uses `rcode` not `rihal-code`.
    - NOTE: `package.json` / nuke legacy `@hanzlahabib/rihal-code` refs stay for package metadata / cleanup compat.
    - Impact was: user-facing planning stubs looked unfinished.

16. ✅ FIXED (f9128e4) — Config value quoting is sloppy.
    - `config-set` now strips surrounding quotes from stored values.

17. ✅ FIXED (4c7ef2d) — Generated `.gitignore` misses `node_modules/`.
    - Installer now adds node_modules to .gitignore by default.

## P3 - Product Polish

18. ✅ FIXED (this branch) — Dashboard "view-only" starts an additional orchestrator port without clear disclosure.
    - Default view-only still does **not** spawn the orchestrator; live mode banner + `[orch] ready` log disclose the second internal port vs browser URL.
    - `/rcode-dashboard` workflow + command description document the two-process model.

19. ✅ FIXED (this branch) — Python/mixed-language workflows lack interpreter/version guidance.
    - `docs/getting-started.md` Runtimes table (Node 18+ / Python 3.10+).
    - `cli/lib/python-probe.cjs` + doctor preflight (warn if missing or `< 3.10`).
    - Regression gates assert 3.10+ via `python3` before pytest.

20. ✅ FIXED (this branch) — File-organizer harness surfaced planning quality gaps.
    - `checklist-story-draft.md` / `checklist-story-dod.md` + `create-story` entry gate now reject live-iterator mutation, bare `except Exception`, and blind overwrite in story pseudocode/Dev Notes.

## Working Priority

1. Fix path resolution and local dashboard lookup.
2. Protect state sync from deleting sprint/velocity data.
3. Improve phase/sprint helper output and hints.
4. Add non-Claude CLI/discoverability bridge or at least expose lifecycle commands in help.
5. Reduce the largest prompt payloads.
6. Clean generated artifacts, install messaging, `.gitignore`, and config quoting.

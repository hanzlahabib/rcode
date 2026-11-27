# Decisions

- D-1 (2026-11-27, owner chat): working package/brand name is `nizamify` or `nizam-cli` for now; unscoped `nizam` is owned by someone else. No publish. Local bin alias only.
- D-2: Same repo, isolated branch `nizam/rearchitecture-20261127` from local `origin/main` 219ae600; owner's dirty checkout untouched (fingerprint verified).
- D-3: Evidence-gated completion is the differentiator; the guard defaults ON in this branch. Default-on needs owner approval before any release (changes who may mark work done). Rollback: `workflow.completion_guard: off`.
- D-4: `RCODE_PUSH_OK=1` no longer authorizes a push. A human runs `rcode-hooks approve-push` (binds repo+branch+HEAD sha+expiry, single use). Legacy token only with `hooks.bash_guard.legacy_token: true`, with a deprecation warning. Needs owner approval before release. The git `pre-push` subcommand exists but is NOT registered by the installer (P0-06 not done).
- D-5: Gates are defined in `.rcode/gates.json` (JSON, because the config.yaml parser cannot express argv arrays) and run only after a human `gate approve` pins the file hash. Deviation from the spec text (config.yaml) recorded here.
- D-6: Pause/resume resolver is `session-handoff` (not `handoff`): the existing `handoff write|read|clear` skill-to-skill command must keep working.
- D-7: New library modules live flat in `rcode/bin/lib/` (no subdirectories): that folder is copied flat into consumer projects.
- D-8: Local bin alias `nizamify` -> the single `dist/rcode.js`. `nizam` is deliberately not claimed (owned by another npm package). No publish.
- D-9: Evidence is tamper-EVIDENT (hash checked), not tamper-PROOF: a process running as the same OS user can forge files. Stated in code, tests and reports.
- D-10 (revised): P0-06 and P0-07 are implemented in the branch (isolated fixtures / temporary servers only). The core directive authorises implementing protective installer/dashboard changes in the branch; what stays unauthorised is applying them to the owner's live installation. P2-02 (blocking pre-edit hook) is implemented too; the pre-push hook registration by the installer is the remaining piece of that family. I had earlier treated all three as blocked on approval, which was more conservative than the directive requires.

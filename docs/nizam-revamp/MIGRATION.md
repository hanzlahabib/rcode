# Migration notes (local branch only; nothing applied to any live install)

- No global mutation was performed. All fixtures ran in temp HOME/project dirs. The owner's `~/.claude`, `~/.claude.json` and checkout were not touched by this work.
- New files only: `.rcode/runs/`, `.rcode/evidence/`, `.rcode/gates.json`, `.rcode/gates.approved`, `.rcode/approvals/push.json`, `.rcode/consent-events.jsonl`, `.rcode/HANDOFF.precompact.json`, `.rcode/state.json.bak`. Rollback: delete them.
- Behaviour changes users will notice (all need owner approval before release): phase completion needs VERIFICATION evidence or `--unverified`; `rcode-tools commit` refuses protected branches; `git push` needs `approve-push`; `RCODE_PUSH_OK` stops working unless opted in via config.
- `.rcode/HANDOFF.json` is untracked and ignored in this repo; legacy `.planning/HANDOFF.json` is still read for one release.
- Alias: `nizamify` bin maps to the same artifact as `rcode`. `.nizam/` directory migration and the `nizam` name were NOT done.

# Release checklist (nothing below is done by the agent; each needs the owner)

Local state: branch `nizam/rearchitecture-20261127`, 67 commits ahead of `origin/main`, unpushed.

- [ ] Review COMPLETION-MATRIX.json and KNOWN-LIMITATIONS.md; decide whether the efficiency result blocks release.
- [ ] Decide on an ablation (about 6-8 more subscription runs) to bisect the ~11k fixed context.
- [ ] Run the full suite with deps installed: `pnpm install --frozen-lockfile` then `node --test` (expect 0 failures; the two formerly environment-dependent tests are now hermetic).
- [ ] Confirm the new defaults ship behind the rollback switches for one release (ROLLBACK-GUIDE.md).
- [ ] Windows/macOS runs and the CI matrix change (needs approval to edit `.github/workflows`).
- [ ] Decide the dashboard rule: keep view-only (current) or allow a write endpoint for opt-in/cancel.
- [ ] Choose the npm name (`nizam` is taken); `package.json` currently unchanged apart from the `nizamify` bin alias.
- [ ] Authorise push, open the PR (conventional-commit title), merge, then publish. None of these were done.

## Push status (2026-11-29)
- [x] Branch `nizam/rearchitecture-20261127` pushed to `hanzlahabib/rcode` on the owner's explicit instruction (no force, not `main`, no PR, no merge). Pushed over HTTPS with the owner's `gh` login because the SSH remote key is rejected. Post-push secret scan of the 85-commit diff: no credentials (matches were the scanner's own regexes and a dummy test fixture).
- [ ] Open a PR (runs the Node 18/20/22/24 CI matrix; no CI has run on the branch yet).
- [ ] Merge, publish and the npm name: still owner-only.

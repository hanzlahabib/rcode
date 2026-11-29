# Memory validation

## Verified
- **Untrusted-data envelope**: memory text injected into context is fenced as data, not instructions (`memory-trust-fence`).
- **Secret redaction** on read and on write via one shared `secret-scan` used by `memory-select`, `memlog`, `memory-write` (Memory Bank CLI + distill/update workflows), and `state add-decision` / `add-blocker`.
- **Hard edit-tool guard:** `pre-edit` blocks Write/Edit under `.rcode/memory/**` (via `protected-paths`) and points agents at `rcode-tools memory write|append`.
- **Bash redirect/tee guard:** `bash-guard` blocks `>/.rcode/memory` and `tee .rcode/memory` (allows the memory CLI). Best-effort, not a sandbox.
- **Selection timing**: the existing memory-select timing test is stable except under heavy load (one flake, base shows the same spread).
- Handoff/session state: resolver and rename regression (`handoff-resolver`).

## Not built (honest status)
OPT-14 (git-aware JSONL context index with ripgrep retrieval and provenance), OPT-15 (section-level selection, freshness, git-aware invalidation, duplicate and conflict detection), P4-06 (memory write path in code), and stress tests for those. No retrieval-quality or token-saving number exists for memory; none is claimed. The session-start memory distillate is 86 days stale on this checkout.

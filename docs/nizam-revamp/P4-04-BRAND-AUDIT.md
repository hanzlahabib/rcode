# P4-04 — README / brand claims audit (2026-11-29)

Source of truth for inventory numbers: `node benchmarks/facts.cjs` on this checkout (`@hanzlaa/rcode` **v4.19.1**).

## Findings (before fix)

| Claim in README (pre-fix) | Measured | Verdict |
|---|---|---|
| npm status line `v4.9.0` | package + npm registry `4.19.1` | **Stale** — removed hard-coded npm version; badge is authoritative |
| 45 agents | 46 | **Stale** |
| 130 workflows | 131 | **Stale** |
| 96 skills | 101 | **Stale** |
| ~105,000 corpus lines | 107,598 | **Rounded under** |
| ~9,700 CLI lines | 15,600 | **Stale** |
| 598 tests / 74 files | facts.cjs runs full suite (counts drift; CI badge is live status) | **Stale hard-code** — replaced with pointer to script + CI |
| ~60 ms core-op | version ~57 ms, classify ~48 ms (best-of-7) | **Acceptable band**; wording widened to ~50–60 ms |
| "best AI-development practices" (marketing) | Opinion / positioning | **Kept** — not a measurable claim |
| Multi-IDE support list | Install docs / installer profiles | **Not re-validated** in this pass |

## Actions taken

1. README inventory rows and hero counts aligned to `benchmarks/facts.cjs` output.
2. Hard-coded npm `v4.9.0` removed from the status line.
3. Note added: do not hand-edit inventory; regenerate from the script.

## Ported-skills MIT (same item)

BMAD-METHOD `LICENSE` fetched 2026-11-29 (HTTP 200, sha256 `0aa79baf6328b4a1e694ce10a12ffc36d7666554da128dff0e8fcda0fc536a66`). `THIRD-PARTY-NOTICES.md` methodology section now embeds that file **byte-for-byte** (including upstream TRADEMARK NOTICE). Prior paraphrase of the CONTRIBUTORS / trademark lines is retired.

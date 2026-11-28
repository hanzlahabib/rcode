# Performance results: six-run pilot (NOT statistically conclusive)

**Scope.** Six real `claude -p` executions on the existing subscription (no credits, no API key, no overage; every run reported rate-limit status `allowed`). 3 configurations x 2 tasks, **n = 1 per cell**. This validates the measurement pipeline and gives first comparative evidence; it must not be read as a production-wide result. Raw records: `BENCHMARK-RAW.jsonl` (usage and tool counts only, no transcripts). Harness: `scripts/benchmark-pilot.cjs` (tested against a fake binary; it refuses a seventh real run).

**Conditions.** Host Claude Code 2.1.332, model `claude-sonnet-5-5`, `--permission-mode acceptEdits`, `--setting-sources project` (the user's own hooks/CLAUDE.md excluded) and an empty strict MCP config, disposable fixture projects, git rev `01020f16`. Configurations: **native** = bare host; **legacy** = rcode as shipped on `origin/main` (4.19.1, minimal profile, nag router, no dispatch); **nizam** = this branch (minimal profile, router-driven dispatch). Tasks: **T1** fix a typo in README.md (expected L0); **T2** rename a function in two files (expected L1). Order was balanced (native, legacy, nizam, nizam, legacy, native). Cache state was not controlled.

## Measured (provider-reported usage)

| config | task | correct | input | output | cache read | cache create | **total** | turns | agent spawns | wall ms | notional cost USD | dispatch level |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| native | T1 | True | 6 | 213 | 50193 | 7206 | **57618** | 3 | 0 | 6280 | 0.0360 | - |
| legacy | T1 | True | 6 | 211 | 57385 | 10800 | **68402** | 3 | 0 | 6133 | 0.0511 | - |
| nizam | T1 | True | 6 | 242 | 57494 | 10869 | **68611** | 3 | 0 | 12189 | 0.0517 | L0 |
| native | T2 | True | 6 | 257 | 50188 | 7247 | **57698** | 3 | 0 | 6609 | 0.0366 | - |
| legacy | T2 | True | 6 | 212 | 57480 | 10885 | **68583** | 3 | 0 | 6999 | 0.0514 | - |
| nizam | T2 | True | 6 | 281 | 57831 | 11097 | **69215** | 3 | 0 | 6956 | 0.0530 | L1 |

All six tasks were completed correctly. The Nizam hook demonstrably ran in headless mode: it recorded L0 for T1 and L1 for T2.

## What the numbers say

| | native total | legacy total | nizam total | legacy vs native | nizam vs native | nizam vs legacy |
|---|---|---|---|---|---|---|
| T1 (typo) | 57618 | 68402 | 68611 | +10784 (+18.7%) | +10993 (+19.1%) | +209 |
| T2 (rename) | 57698 | 68583 | 69215 | +10885 (+18.9%) | +11517 (+20.0%) | +632 |

1. **The framework's fixed context is the dominant overhead, and it is large.** Either framework adds roughly **11k tokens (about +19%)** to a trivial task before any work happens (about 7.2k extra cache-read plus 3.6k extra cache-creation tokens). In notional cost the gap is larger (about +40-45%) because cache-creation tokens are priced higher.
2. **Router-driven dispatch did not reduce that overhead, and was never going to by itself.** Dispatch changes what the session spawns and which workflow steps run; the fixed listing (commands, skills, agents, rule block) is paid regardless. Nizam vs legacy is +209 (T1) and +632 (T2) tokens, i.e. no improvement and a small cost for the injected L1 line. **The product's primary objective (a trivial task should cost close to native) is NOT yet met.**
3. **Spawn avoidance was not exercised.** All runs used 0 agents because these tasks never tempt a spawn. The 0/1/6/12 enforcement is proven by the hook tests, not by this pilot.
4. **The static estimator understates reality by about 5x.** The installed fixture's static listing is about 2.2k tokens by the chars/4 estimator, but the measured overhead is about 11k. Static byte figures must not be used to claim savings; only measured usage counts.
5. **Wall time is noise at this n.** Nizam T1 took 12.2 s against about 6 s for the others; with one sample per cell this is unexplained, not a finding.

## Caveats and data notes

- n = 1 per cell, one day, one host version. Differences of a few hundred tokens (for example nizam vs legacy) are within what run-to-run variation could produce and are not evidence either way.
- Run 1 (native, T1) carries `limit_or_charge_signal: true` in the raw file. That flag came from my first, too-loose regex over the whole stream; runs 2-6, using the structured detector, all recorded rate-limit status `allowed`, and run 1 itself finished `success` with exit 0. Its raw stream was not retained, so the benign explanation is the likely, not a proven, one. The raw record was left unedited.
- `total_cost_usd` is the notional API-equivalent figure the CLI reports; on a subscription nothing was charged.
- Token totals add input, output, cache-read and cache-creation tokens as reported. Parent/subagent double counting cannot occur (0 spawns).
- Excluded and unobservable: the host's hidden system prompt and tool schemas are inside every number, equally across configurations, which is why the native run is the baseline and the framework figure is a difference.
- Not measured: a larger matrix, other models, multi-phase workflows, L2/L3 tasks. Those need separate authorisation.

## What this implies (next engineering steps, not yet done)

The remaining ~11k is carried by what the installer puts in the project. Where exactly it goes cannot be bisected with six runs; it needs an ablation (installed surface removed in steps) that this authorisation does not cover. Directions worth evaluating once measurement is authorised: a lean default install (router entry point and hooks only, workflow commands and agents installed on demand when a dispatch reaches L2+), shorter agent and command descriptions, and removing the agent listing from L0/L1 sessions.

## Ablation (2026-11-28): where the ~11k tokens go

**Authorisation.** The owner said (2026-11-28) "jo be chahie chalao, do not wait for me", which I read as lifting the six-run cap for this ablation only: six more real runs, same subscription, same conditions, no credits/overage (every run reported no limit signal). Pilot id `ablation-2026-11-28`; raw records appended to `BENCHMARK-RAW.jsonl`. Task T1, config `nizam`, n = 1 per cell, harness `--ablate <surface>` removes one installed surface from the fixture after install.

| removed surface | total tokens | vs full nizam T1 (68611) | cache read | cache create |
|---|---|---|---|---|
| (none, earlier pilot) | 68611 | - | 57494 | 10869 |
| `.claude/agents` (19 agents) | 63708 | **-4903** | 54249 | 9236 |
| `.claude/commands` (40 commands) | 64751 | **-3860** | 54947 | 9583 |
| `CLAUDE.md` rule block | 67525 | -1086 | 56797 | 10508 |
| `.claude/skills` (8 skills) | 67965 | -646 | 57089 | 10650 |
| `.claude/settings.json` (hooks) | 68512 | -99 | 57423 | 10836 |
| all five | 57531 | **-11080** | 50133 | 7174 |

Findings (n = 1 each, so +/- a few hundred tokens is within noise):
1. The harness is sound: removing everything lands on the native baseline (57531 vs native 57618).
2. The effect is roughly additive: 4903 + 3860 + 1086 + 646 + 99 = 10594 of the 11080 total.
3. **Agents and commands are about 80% of the overhead.** Hooks cost essentially nothing in tokens. The static chars/4 estimate (about 1.1k for agents, 2.2k for commands) understates what the host actually charges by 3-4x.
4. The lever is therefore the always-listed surfaces, not dispatch or hooks.

## Lean default profile (2026-11-28): measured result

Change: new `lean` install profile (19 commands, 4 skills, 10 agents: core loop on an existing project) is the default for new project and global installs; `minimal` (the previous default: 40 commands, 19 agents) stays one flag away. Pilot `lean-2026-11-28`, two real runs, same conditions, no limit signal.

| task | native | nizam, minimal profile (before) | nizam, lean profile (after) | overhead before | overhead after |
|---|---|---|---|---|---|
| T1 | 57618 | 68611 | **63565** | +10993 (+19.1%) | **+5947 (+10.3%)** |
| T2 | 57698 | 69215 | **64238** | +11517 (+20.0%) | **+6540 (+11.3%)** |

The default's fixed overhead drops by about 46% (n = 1 per cell; a few hundred tokens is within noise). It is **still not native-parity**: about +6k tokens remain (10 agents, 19 commands, rule block, skills). Further cuts need on-demand install of agents at L2+, which is not done. Project bootstrap, milestone and review/fix commands are no longer in the default listing: `--profile minimal` (or `--purpose ...`) restores them.

### Negative result: agent rule files are not the cost (pilot `rules-2026-11-28`, 1 run)

Hypothesis: the 28 `.claude/agents/rules/**` files (no frontmatter) are scanned by the host as agents and explain why 19 agents cost ~4.9k instead of the ~1.1k their frontmatter suggests. Test: lean install with only that subtree removed (`--ablate agentrules`). Result: 63557 vs 63565 for the unmodified lean install, a difference of 8 tokens, so **refuted**. The per-agent host cost (about 100-260 tokens each) is not reducible by moving rule files. Trimming it further means fewer or shorter agent entries; on-demand install does not work mid-session because the host resolves the agent list at session start. The remaining ~6k is therefore mostly a floor for this feature set, not a bug.

## Hook latency (measured 2026-11-28/29, WSL2, Node 26): where the time goes, and a negative result

Per-call cost of a PreToolUse/PostToolUse hook (mean of 20-30 spawns): `pre-edit` ~185-217 ms, `compact-nudge` ~226 ms, `bash-guard` ~219 ms, `read-guard` ~224 ms, `task-gate` ~232 ms, against **~133-153 ms for a bare `node -e 0`** on the same box. So **about 65-75% of every hook is Node process start-up**, and the hook's own logic is only ~45-80 ms. An Edit pays this twice (`pre-edit` + `compact-nudge`), a Bash call twice.

- **V8 compile cache: no gain, not shipped.** `NODE_COMPILE_CACHE` set at process start gave 217 -> 179 ms, but calling `module.enableCompileCache()` from inside the hook (the only place the package controls) gave no measurable change in an installed fixture (cache on 204/233 ms vs off 200/205 ms): it does not cover the entry file, and the hook loads most modules lazily. I reverted it rather than ship a placebo.
- **Hook multiplexer (OPT-18): deferred.** Folding `pre-edit` + `compact-nudge` into one process would save one start-up (~150 ms per Edit), but every subcommand calls `process.exit` itself inside a 1,435-line file, so in-process composition means refactoring all of them.
- **What would actually cut it:** removing the Node start-up from the hot path, i.e. a small native hook binary (the Rust idea). On this box that is the only change that could take a hook from ~200 ms to single-digit milliseconds. It also means building and shipping a binary per platform, which breaks the "file-shipping, stdlib-only" design and needs a toolchain decision. Not started; this note is the evidence for making that call.

### Rust prototype: hook latency 208 ms -> 6 ms (measured, one hook, throwaway)

To test the "use Rust where it pays" idea on evidence, I built a throwaway Rust port of `read-guard` (stdlib only, no JSON crate, `opt-level=s`, LTO, stripped: **290 KB** binary; source kept outside the repo at `~/.cache/nizam-bench/rg-proto/`). Same decision logic as `read-guard.cjs` (128 KiB threshold, rendered-type exemption, offset/limit/pages/allow_large exemption, fail-open on stat error). Equivalence on two inputs: a 300 KB file is blocked (exit 2) and a tiny file allowed (exit 0) by both implementations. Latency, mean of 50 spawns with the same stdin: **Node 208 ms, Rust 6 ms (about 35x)**. Per Edit (two hooks) that is roughly 410 ms -> 12 ms of added latency; per Bash call likewise.

What this does and does not show: it is a wall-clock latency win, not a token win (tokens are the +6k above and are unaffected). It is one hook, a simplified port, n = 1 measurement series, on one WSL2 box where Node start-up is unusually slow (133-153 ms); on a fast native machine the Node figure is lower, so the absolute gain will be smaller there.

**What adopting it would take (a design decision, NOT done):** an optional accelerated path, never a replacement. The hook command in `settings.json` would prefer `.rcode/bin/rcode-hook-<platform>` when present and fall back to the existing Node hook, so a missing or unsupported binary degrades to today's behaviour. The five hot PreToolUse hooks (`bash-guard`, `read-guard`, `pre-edit`, `compact-nudge`, `task-gate`) are the candidates. Costs and risks: (1) a second implementation of the policy logic, so drift is the main risk; the existing `bash-guard-corpus` test would need to run against both implementations as a parity gate; (2) per-platform build and distribution (linux/macOS x64+arm64, Windows) needs a release-workflow change (`.github/workflows` is protected), and macOS/Windows binaries have signing and quarantine issues I cannot test from here; (3) it departs from the "files only, stdlib-only Node" identity recorded in the project decisions. Recommendation: worth doing for `read-guard` and `bash-guard` first behind the Node fallback, once you approve the CI/distribution change.

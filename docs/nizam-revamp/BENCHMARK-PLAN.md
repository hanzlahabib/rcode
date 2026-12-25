# Benchmark plan (no live model run was performed or authorized)

Authorized and done: deterministic static budget (`scripts/token-budget.cjs`) before vs after on a pristine `origin/main` export: identical output (fixed listing minimal 2112 tok, full 8043 tok, estimator chars/4). Provider usage capture exists (`usage-reader.cjs`, `cost-track`) but has produced no real data.
Requires owner approval (model spend): the audit's 6-run pilot, then the 440-run matrix. Use ordinary sessions only, record provider usage fields, report nulls as unknown, same tasks/models for baseline vs revamp, acceptance quality scored by the gate runner. Do not publish any savings claim before that.

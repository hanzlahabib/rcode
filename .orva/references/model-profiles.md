# Model Profiles

orva v2 supports four model profile configurations that control which Claude model variant is assigned to each agent. Use the `resolve-model` subcommand to look up the model for a specific agent under the active profile.

## Profile definitions

### quality

Optimized for reasoning-heavy agents that make strategic decisions or verify work. Uses Claude Opus 5.6 for maximum capability on complex analysis; Haiku for lightweight utilities.

| Agent | Model | Role |
|-------|-------|------|
| orva-sadiq | claude-opus-5-6 | Strategic priority, decision framing |
| orva-waleed | claude-opus-5-6 | Architecture, technical feasibility |
| orva-planner | claude-opus-5-6 | Plan generation and task breakdown |
| orva-sprint-checker | claude-opus-5-6 | Plan verification and quality gates |
| orva-fatima | claude-sonnet-5-6 | QA strategy and release readiness |
| orva-executor | claude-sonnet-5-6 | Task execution and implementation |
| orva-verifier | claude-sonnet-5-6 | Post-execution verification |
| All others | claude-haiku-5-5 | Utility agents, research, synthesis |

### balanced

Standard configuration. Uses Claude Sonnet 5.6 for all agents, balancing speed and capability.

| Agent | Model |
|-------|-------|
| All agents | claude-sonnet-5-6 |

### budget

Cost-optimized. Uses Claude Haiku 5.5 for all agents, prioritizing latency and cost over maximum reasoning capability.

| Agent | Model |
|-------|-------|
| All agents | claude-haiku-5-5 |

### inherit

No model override. Agents use the model specified by the parent session context (e.g., Claude Code's current model selection). Useful for keeping subagent model aligned with the user's environment.

| Agent | Model |
|-------|-------|
| All agents | (inherited from parent) |

## Configuration

The active profile is set in `.orva/config.yaml` under the key `model_profile`:

```yaml
user_name: User
project_name: my-project
communication_language: English
mode: guided
model_profile: balanced
```

If `model_profile` is absent or unrecognized, the default is `balanced`.

## Usage

To query the model for an agent under the current profile:

```bash
node .orva/bin/orva-tools.cjs resolve-model <agent-id>
```

Example:

```bash
$ node .orva/bin/orva-tools.cjs resolve-model orva-sadiq
claude-opus-5-6

$ node .orva/bin/orva-tools.cjs resolve-model orva-executor
claude-sonnet-5-6
```

When spawning a subagent in a workflow, use the resolved model:

```bash
MODEL=$(node .orva/bin/orva-tools.cjs resolve-model <agent-id>)
# Pass $MODEL to the Task spawn instruction
```

## Design rationale

- **quality** is recommended for council (advisor agents) and plan/execute gatekeepers where reasoning depth matters.
- **balanced** is the default and suitable for most projects.
- **budget** is for rapid iteration cycles or cost-constrained environments where latency is acceptable.
- **inherit** allows parent context (Claude Code, IDE harness) to fully control model selection, useful when testing or when the user has explicit model preferences in their session.

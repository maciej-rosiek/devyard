# 0010. Agent, model and effort per developer

Status: Accepted; the command lines, runtimes and options of the profiles are superseded by [0073](0073-the-hosted-agent-is-the-only-agent-runtime.md)

## Context

The developers of one team use different coding agents and pay for different plans. The options of each CLI are facts of that CLI.

## Decision

The team files hold the agent profiles: the command line of each CLI, its runtime and its model and effort options, and a default choice. Each developer picks the profile, model and effort in the settings dialog. The choice is stored in `preferences.json` of the data folder, not in the team files. An empty model or effort means the default of the CLI. A profile also has a `fast` model and effort for short runs.

## Consequences

- One team can use several CLIs at once.
- `DEVYARD_AGENT` overrides the choice for one command.
- The usage dashboard shows the cost per model, so the team sees what each choice costs.

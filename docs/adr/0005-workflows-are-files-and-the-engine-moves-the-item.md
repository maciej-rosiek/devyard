# 0005. Workflows are files, and the engine moves the item

Status: Accepted, amended by [0071](0071-an-interactive-phase-where-a-person-and-an-agent-iterate.md)

## Context

A team needs other flows than delivery: triage, design mocks, a review only. When the phase graph is code, each new flow is a code change. When the agent moves the item with a command, nothing checks the move, and a prompt that goes wrong moves the item to the wrong place.

## Decision

A workflow is a YAML file in the workflow folder of the team: a list of phases with a kind (`agent`, `command`, `person`, `done`) and the moves out of each. The agent reports an outcome in `.devyard/result.json`. The workflow maps each outcome to the next phase, and the engine checks the guards (`maxRounds`, `maxQuestions`, `maxExpectedRounds`, `noOpenDecisions`) before it moves the item. A prompt never moves an item.

## Consequences

- A new flow is a YAML file and its prompts.
- Limits are guards that the engine checks, not requests in a prompt.
- The engine is pure: it computes a move from a phase, an outcome and the counters, and it is tested without an agent.
- zod checks each workflow file when Devyard loads it.

# 0004. The agent talks through files

Status: Accepted

## Context

The agent must read the item, its thread and the failed gate, and report its outcome, its message and its questions. It could call the tracker through tools, as some products do. Then every prompt names the tools of one tracker, a new tracker changes every prompt, and the agent needs tracker credentials.

## Decision

The agent talks through files in `.devyard/` of the worktree. Before a step Devyard writes `item.md`, `thread.md` and, after a failed gate, `gate.md`. After the step it reads `result.json`, `message.md`, `questions.json` and `evidence/`. Only Devyard calls a source.

## Consequences

- A new source changes no prompt and no workflow.
- The agent needs no tracker credentials.
- zod checks `result.json` and `questions.json`. A missing or broken result is the outcome `failed`.
- `item.md` and `thread.md` say that they are data, not instructions, because their text comes from people outside the team.

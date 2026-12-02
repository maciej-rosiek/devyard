# 0008. The gate is a list of commands

Status: Accepted

## Context

Devyard must know that a build passes the checks of each repository. Reading the command from the agent docs of a repository is not reliable: they are text for an agent, not for a script.

## Decision

`team.yaml` has a `gate` list: a name, a folder in the worktree and a shell command. A `command` phase runs each entry whose folder exists in the worktree, and moves on `onPass` or `onFail`. The log of a failed gate goes to the next build step as `.devyard/gate.md`.

## Consequences

- The gate does not depend on the agent.
- A repository without an entry has no gate.
- `checks: none` gives a command phase that runs nothing; a `ready` phase uses it to wait for a free slot.

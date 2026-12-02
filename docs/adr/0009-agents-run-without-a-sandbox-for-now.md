# 0009. Agents run on the developer's machine without a sandbox, for now

Status: Superseded by [0045](0045-run-steps-in-a-sandbox-with-the-credentials-of-their-phase.md)

## Context

A build step must install dependencies and run verify commands without a person who approves each one. The default permission checks of each CLI stop at such a command. An allow list per repository is long and breaks often. A sandbox with only the credentials of the item is the safe answer, and it is work.

## Decision

Devyard runs on the machine of a developer, who starts it and watches it. The agent profiles turn the permission checks of each CLI off. There is no sandbox yet.

## Consequences

- An agent can do what the developer can do on that machine, with the credentials of the developer.
- `serve` binds `127.0.0.1` by default, and login is off ([0022](0022-login-off-by-default.md)).
- A container or VM executor is on the roadmap. It is a new executor, not a change of the core.

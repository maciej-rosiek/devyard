# 0066. Label Claude Code runs devyard

Status: Accepted

## Context

Claude Code sends an entrypoint label with each request, in its user agent and as `cc_entrypoint`. `claude -p` sends `sdk-cli`, and the Agent SDK sends `sdk-ts`. A run that Devyard starts is neither a person at the terminal nor a program of the user built on the SDK, and the label should say so.

The label comes only from the process variable `CLAUDE_CODE_ENTRYPOINT`; there is no flag, SDK option or request field. `cli` does not work, because `claude -p` rewrites it to `sdk-cli`.

A Claude Code session that starts Devyard also passes its own variables to every child, so a `claude` that an agent or a gate command starts would act as a part of that session.

The alternative was to tell each team to start its profile command with `env CLAUDE_CODE_ENTRYPOINT=...`. Each team must know about it and repeat it in every profile, and it does not reach the agent inside a container.

## Decision

- Every child process of Devyard, the agents and the gate commands, gets `CLAUDE_CODE_ENTRYPOINT=devyard` from `childEnvironment()`, and the container sandbox passes it into the container. A value in the environment of Devyard wins, except one inherited from a Claude Code session that started Devyard.
- Claude Code turns its Artifact tools off by default only for an `sdk-*` label. With `devyard`, `claude -p` 2.1.322 listed `Artifact`, `ArtifactComments` and `ArtifactData` as three more tools. The children therefore also get the documented `CLAUDE_CODE_DISABLE_ARTIFACT=1`, unless the environment of Devyard sets it.
- The children do not get the variables of a Claude Code session that started Devyard (`CLAUDECODE`, `CLAUDE_CODE_SESSION_ID`, the messaging socket and token, `CLAUDE_EFFORT`, `CLAUDE_PID` and the like), so a `claude` they start does not act as a part of that session.
- Both variables go to every child, not only to agents: a gate command that runs `claude` gets the same label, and the variables mean nothing to other programs.

## Consequences

- Claude Code may key other behaviour on the `sdk-*` labels that a `devyard` run then no longer gets, as it did for the Artifact tools. A new release can add such behaviour; check the `tools` of the `init` event after an upgrade.
- An operator overrides either variable in the environment of Devyard, for example in its `.env`: another label, or `sdk-cli` for the default of `claude -p`; `CLAUDE_CODE_DISABLE_ARTIFACT=0` keeps the Artifact tools.

# 0040. A restart stops the agents that a crash left running

Status: Superseded by [0058](0058-agents-survive-a-restart-of-devyard-which-picks-them-up-again.md)

## Context

An agent runs in its own process group ([0030](0030-a-step-ends-with-the-process-group-of-its-agent.md)), so it does not get the terminal's Ctrl-C, and the group stops only when Devyard stops it. When Devyard ended without stopping its steps (a crash, an out-of-memory kill, `kill -9`, a container restart, the second Ctrl-C), the group kept running. On the next start Devyard marked every running step failed without looking at its process, and the item could run a new step in the same worktree while the old agent still edited it.

## Decision

- When the agent starts, the step records its process: the group id, the host name and the start time of the group leader (`ps -o lstart=`).
- On start, for each running step, Devyard checks the recorded group:
  - gone, or its id now belongs to another process (the leader's start time differs): the step fails as before;
  - still the agent's: Devyard sends `SIGTERM` to the group, `SIGKILL` after 5 seconds, and fails the step once the group is gone;
  - still alive after that, or Devyard cannot tell: the step stays running, the item waits, and Devyard names the problem. It checks again on each pass and runs the item once the group is gone.
- A group recorded on another host cannot be checked: the step fails as before, with a problem in the log.
- A group alive without its leader is still the agent's: the system does not reuse a process group id while a member of the group lives.
- The second Ctrl-C sends `SIGKILL` to the groups of the running agents before Devyard exits.

## Consequences

- A step that started before this change has no recorded process and fails on start as before.
- Devyard needs `ps` with `-o lstart=`, which Linux and macOS have.
- Several Devyard servers that share one database on different hosts still fail each other's running steps on start.

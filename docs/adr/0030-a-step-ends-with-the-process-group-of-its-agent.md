# 0030. A step ends with the process group of its agent

Status: Accepted

## Context

An agent started a dev server in its shell for a UI check, wrote `.devyard/result.json` and its message, and then its CLI never exited, because the dev server kept running under it. The step sat for more than half an hour with its result written. Dev servers that earlier steps left behind kept their ports busy for the next steps.

## Decision

- Devyard starts each agent command in its own process group. When the agent process exits, when the step times out, and when Devyard stops, it sends `SIGTERM` to the whole group, and `SIGKILL` a few seconds later. No child of a step outlives the step.
- While an agent runs, Devyard watches for a finished step: when `.devyard/result.json` exists and is valid JSON, and the agent has written no output for `limits.quietAfterResultMinutes` (5 by default, 0 turns it off), Devyard stops the group and finishes the step with that result. The agent log ends with a line that says so.

## Consequences

- A dev server, a watcher or a browser that an agent starts for a check stops with the step. A process that leaves the group on purpose (`setsid`, a daemon) is not stopped.
- A step that writes its result early and then keeps working without output for the quiet time is cut short. A prompt writes `result.json` as its last action.

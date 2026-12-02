# 0058. Agents survive a restart of Devyard, which picks them up again

Status: Accepted. Supersedes [0040](0040-a-restart-stops-the-agents-that-a-crash-left-running.md)

## Context

ADR 0040 made a restart stop an agent that a crash left running, and run the step again. A restart for an upgrade or a crash then threw away up to an hour of agent work, and a graceful stop waited for every running step. kandev keeps its agents running through a restart and reconnects to them, with a journal of their output it can replay. Devyard already has the pieces: the agent talks through files (`.devyard/result.json`), it runs in its own process group, and the step records the group and the start time of its leader.

## Decision

- The agent writes its output straight into the log file of its step (its stdout and stderr are the open file, not a pipe to Devyard), in its own session. Devyard follows the log by its size. The log is the journal: nothing is lost while Devyard is down.
- Stopping Devyard (Ctrl-C, `SIGTERM`) no longer stops the agents. Devyard lets go of them; the step stays `running`. Devyard then waits 3 seconds before it exits: a second Ctrl-C in that time kills the process groups of the running agents and records their steps as stopped, as the Stop of the web app does.
- On start, a running step of an item still in the phase of the step is picked up when its item runs: when its process group is ours and alive, Devyard waits for the leader to end, then stops what is left of the group; when it is gone (or the group id was reused by another process), it goes on at once. Either way it reads the log from the start and `result.json`, and finishes the step as if it had run it. The timeout of the step counts from its start. A step whose item left its phase or was archived, or whose agent ran on another host, fails as before; when Devyard cannot tell whether the group runs, the item waits.
- The exit code of a picked-up agent is unknown: a readable `result.json` counts as a clean exit.

## Consequences

- A restart costs no agent work, and a graceful stop is immediate.
- An agent keeps running while Devyard is down, with no timeout watching it until Devyard is back.
- The credential files of a container step stay until its next step, because the sandbox of the old process is not closed.

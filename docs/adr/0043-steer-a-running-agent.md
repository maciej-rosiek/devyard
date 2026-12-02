# 0043. Steer a running agent

Status: Accepted, amends [0004](0004-the-agent-talks-through-files.md); amended by [0067](0067-a-session-host-keeps-an-acp-agent-open-behind-a-session-port.md), [0068](0068-agent-steps-run-through-the-session-host-and-a-steer-goes-in-live.md) and [0075](0075-the-agent-worker-is-the-session-host.md); the `resume` keys of a profile are superseded by [0073](0073-the-hosted-agent-is-the-only-agent-runtime.md), and a steer that stops its run resumes its session

## Context

A person who watches the live activity of an agent step and sees it go the wrong way could only write a message, which reached the agent at the next step after this one had spent its time and tokens, or stop Devyard as a whole. The agent starts with its prompt as an argument and no input, so nothing reached it while it ran, and Devyard kept no session id to resume it.

## Decision

- A person can steer the agent run of an item: a phase step, a side step or a run that resumes one. A steer is a thread message with a mode and a state.
  - **Steer now** (the default) stops the agent and runs the same phase again in the same worktree.
  - **Queue** lets the run finish and runs the phase once more with the queued steers before the engine reads the outcome.
  - While no agent runs, a steer is queued for the next agent run of the item. If the item reaches a person phase first, the steer stays in the thread as a normal message (`kept`).
- The steers reach the agent as a file, `.devyard/steer.md`, newest last, so the agent still talks only through files.
- Each runtime reads the session id of its CLI from the log, and the step keeps it. An agent profile can name how to resume a session: `resume.args`, added to the command, or `resume.command`, a whole command line. With a session id and a resume, the next run resumes the session with a short prompt that points at `steer.md`. Without, it is a fresh run of the phase, whose prompt points at the same file.
- Each agent run has its own abort signal under the runner's. A steer stops the run with the reason `steer`; **Stop step** stops it with the reason `person`, ends the process group ([0030](0030-a-step-ends-with-the-process-group-of-its-agent.md)) and hands the item over to a person.
- A stopped run ends as `cancelled` with the outcome `steered` or `stopped`, keeps its usage, and is not a failure.
- Steering changes what the agent does inside the phase, never the phase. It does not count as a round and does not reset counters or guards. `forbidsChanges` compares with the worktree before the first run of the phase. Only the `result.json` of the last run counts.
- Everyone who can post a message on the item can steer it.
- A run that a steer started has the origin `steer` on the Runs page, with the text and the mode. The scorer reads the steer in `follow-up.md`, since a steer usually means the prompt missed something.

## Consequences

- A steer now loses the work in flight of the stopped run that the agent did not save in the worktree. A resumed session keeps the context of the CLI.
- Live steering without a stop, through a CLI's input channel (stream-json input, an app server, ACP), is a later stage. The runtime adapter would own the input, and the profile would say whether the runtime can steer live.

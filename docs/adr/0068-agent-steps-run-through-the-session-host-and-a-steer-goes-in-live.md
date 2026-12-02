# 0068. Agent steps run through the session host, and a steer goes in live

Status: Accepted, amends [0043](0043-steer-a-running-agent.md) and [0067](0067-a-session-host-keeps-an-acp-agent-open-behind-a-session-port.md); amended by [0075](0075-the-agent-worker-is-the-session-host.md): every agent step on the host runs through the session of the agent worker

## Context

[0043](0043-steer-a-running-agent.md) steers an agent by stopping it and running the phase again, resuming the CLI session when the profile has a resume. The stopped run loses its work in flight, and the new process pays the start of the agent again. [0067](0067-a-session-host-keeps-an-acp-agent-open-behind-a-session-port.md) added a session host that keeps an ACP agent open and takes a `steer` command, but kept `run()` on the one-prompt form, because a step relies on the process, timeout, quiet-result and adopt handling of `runAgentProcess` ([0030](0030-a-step-ends-with-the-process-group-of-its-agent.md), [0058](0058-agents-survive-a-restart-of-devyard-which-picks-them-up-again.md)).

A step through the host must keep every guarantee of a step: the timeout, the quiet-result rule, the process group, the pick-up after a restart, the retries after a rate limit or a provider error ([0059](0059-retry-an-agent-step-after-a-rate-limit-or-a-provider-error.md)), the failure classes, the usage and the live activity.

## Decision

- **A runtime with a session runs its agent steps through the host.** `AgentRuntime.runSession` is set for a runtime that `sessionFor` names, `null` for the others, which keep `run()`. The host is one process for the whole step: Devyard opens it with the prompt of the phase and closes it when the step is done. A step in a sandbox other than `host` (the container) stays on `run()`, since the host in a container is not verified yet.
- **One code path for the guarantees.** The host is the process of the step: its process group is the group that the timeout, the quiet-result rule, **Stop step** and the stop of Devyard act on, through the same watch as a one-prompt run, and the step records it. The usage, the turns, the failure class and the error come from the log with the same report. A restart picks the step up by `attach` when its folder has the control file of a host, and by the one-prompt adopt otherwise.
- **The step drives its turns.** Devyard counts the turns it is owed: the first prompt and each `prompt` or `steer` command in the control file, less each `stop` with its id and each `steered`. A turn the agent starts on its own is not owed. When no owed turn is left and none runs, the workflow names the next prompt, or Devyard sends `close`. Reading the control file on attach makes a restart reach the same state from the log.
- **Steer now goes in live.** The runner hands the steer to the running step instead of stopping it. Devyard writes all steers of the step, newest last, into `.devyard/steer.md`, removes `.devyard/result.json`, and sends a `steer` whose text is the prompt that a resumed run gets today: read `steer.md` and continue. An agent with the steering extension takes it into its running turn; without it the host cancels the turn and runs the text as the next turn on the same session. Both are the same step: the step lists the steers in `steeredBy`, and no second step and no second process start.
- **Queue becomes a prompt after the turn.** When the owed turns are done and steers are queued, Devyard writes them into `steer.md`, removes `result.json` and sends the same text as a `prompt` on the same session.
- **One reminder for a missing result.** An agent can end a turn cleanly without `result.json`: Claude Code moves a long command, or a command running when a steer comes in, to the background and ends its turn, meaning to go on when the command ends. A one-prompt run ends there and fails. A step through the host sends one more prompt that asks the agent to wait for its background commands and write the result, once per step and only after a turn that ended with `end_turn`.
- A steer that arrives while the step closes stays queued, and the phase runs once more as before: with a resume of the session, now through a new host.

## Consequences

- A steer keeps the work in flight and the context of the agent, and costs no new start. The 0043 rules hold: a steer is no round and resets no counter or guard, `forbidsChanges` compares with the worktree before the first run, only the last `result.json` counts, and the steer is in the thread.
- A live-steered run is one row on the Runs page with the origin `Steered`. The scorer reads the steers that came while the step ran in its own `follow-up.md`, not in the one of the step before.
- A turn that the agent starts on its own after the step closed dies with the host ([0067](0067-a-session-host-keeps-an-acp-agent-open-behind-a-session-port.md) left this open).
- A host that dies inside a step ends the step as a crashed one-prompt agent does: no result, a failure class from the log. Devyard does not resume the session inside the step.
- Only the `acp` runtime has a session, so a live steer needs an ACP profile. The other runtimes steer as in 0043.

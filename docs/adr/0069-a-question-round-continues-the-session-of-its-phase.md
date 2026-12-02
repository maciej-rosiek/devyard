# 0069. A question round continues the session of its phase

Status: Accepted, amends [0029](0029-the-next-step-reads-the-previous-step.md)

## Context

Each agent step is a fresh run that reads the files of the step before ([0029](0029-the-next-step-reads-the-previous-step.md)). When a phase asks questions ([0006](0006-questions-in-rounds-with-hard-limits.md)), a person answers, and the phase runs again, the agent starts cold: it reads the code, the item and its own earlier findings again, and pays the context again. A host kept alive while the item waits could keep the context, but a person can take days to answer.

## Decision

- An agent phase can set `continuesSession`, off by default. A step of such a phase continues the session of the step before it when that step is the newest agent step of the item, of the same phase, finished, with a session id, run by the same agent profile, with the same prompt file and the same version of its template, and the profile can resume.
- The continued step resumes the stored session id: through the session host for a runtime with a session ([0068](0068-agent-steps-run-through-the-session-host-and-a-steer-goes-in-live.md)), through the `resume` of the profile otherwise, as a steer does ([0043](0043-steer-a-running-agent.md)). Its prompt is short: Devyard wrote the files of `.devyard/` again; read the thread for the answers and `previous-step.md`, then go on with the task of the phase. Devyard writes the contract files as for every step.
- No process stays alive while the item waits for a person. The step ends when the agent reports its outcome, as every step does.
- When the continued step writes no `result.json` and its failure is not a rate limit or an error of the provider, Devyard runs the phase at once as a fresh step with the full prompt, in the same round. A rate limit or a provider error waits for the retry of [0059](0059-retry-an-agent-step-after-a-rate-limit-or-a-provider-error.md), which runs fresh, since the step before it failed.
- The round, the counters, the guards and the moves are those of a fresh step: the engine reads the outcome and moves the item.

## Consequences

- An agent keeps what it learned across question rounds, and a round costs less context.
- A resume that fails costs one failed step on the item page and the Runs page before the fresh one.
- Devyard does not check whether a person changed the worktree while the item waited; the prompt tells the agent that files may have changed. A step of another phase or a side step in between starts the next round fresh.
- A continued step keeps the prompt version of its template, so the scores of its runs count for that prompt.

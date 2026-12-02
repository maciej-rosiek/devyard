# 0029. The next step reads the previous step

Status: Accepted. Amends [0004](0004-the-agent-talks-through-files.md); amended by [0069](0069-a-question-round-continues-the-session-of-its-phase.md)

## Context

The message of an agent step reaches the thread only when the item stops at a person. Between two automatic phases it was lost: a build after a review never saw the blocking findings, and a build after a take-over never saw the work that was left. A phase that publishes after the review also had no screenshots, because only side steps could take the evidence of an earlier step.

## Decision

- Before each agent step, Devyard writes `.devyard/previous-step.md`: the name, phase, round, outcome, summary, review points and message of the newest agent step of the item. It is data, like the thread. The thread keeps only the messages for a person, so the item page does not repeat every step.
- An agent phase can set `usesEvidence`, like a side step. It then gets the evidence of the last step that kept some in `.devyard/evidence/`.

## Consequences

- A workflow can loop from a review back to the build, and the build reads the findings without a person in between.
- A prompt names `previous-step.md` where it continues the work of another step. A first step, or a step after a person action, still reads the thread.

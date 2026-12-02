# 0036. Score a run on request

Status: Accepted, amends [0034](0034-score-each-agent-run-with-a-prompt-of-the-team.md); its buttons are superseded by [0037](0037-score-runs-in-bulk-from-the-runs-list.md)

## Context

[ADR 0034](0034-score-each-agent-run-with-a-prompt-of-the-team.md) scores a run once, after its follow-up is known or a day passed, and only the sampled runs. A person who changed a scorer, wants a score of a run that the sample skipped, or wants to see a score before the follow-up comes, has to wait or cannot get one.

## Decision

- A person asks for a score: "Score" on a finished agent step of the item page or on a row of the Runs page, or "Score the steps" for every covered step of an item.
- A requested score runs at once: it skips the wait for the follow-up and the sample rate, and it runs while `scoring.enabled` is false, as long as a scorer covers the phase of the step. The follow-up file holds what happened next so far.
- A request queues one score per step and scorer. A queued score goes before the automatic ones, in the same free slots of `parallelItems`, and it waits while all slots are taken. It survives a restart of Devyard.
- A step can have several scores. A new request adds a score in its own folder; the item page shows the newest and folds the earlier ones with their prompt version. A step whose score is queued or running gets no second request.
- A request fails with a clear message in view-only mode, where Devyard runs no agent, and when the team has no scorer.

## Consequences

- The one-score-per-step rule of ADR 0034 is gone: the dashboard and the prompt tuning count every finished score, so a run scored twice counts twice.
- A score without its follow-up judges less: it cannot see a gate or a review that has not happened yet.

# 0037. Score runs in bulk from the runs list

Status: Accepted, amends [0034](0034-score-each-agent-run-with-a-prompt-of-the-team.md), supersedes the buttons of [0036](0036-score-a-run-on-request.md)

## Context

[ADR 0036](0036-score-a-run-on-request.md) put a Score button on each run: on the item page, in the run panel and on the rows of the Runs page. Scoring the runs of a week meant one click and one scorer run per run, and each scorer run starts an agent with its own context, so many small runs cost more than one run over many.

## Decision

- Scoring starts in one place: the selection of the Runs page. Each run that a scorer covers has a checkbox; the header checks the runs of the page, "Select all N in this filter" takes every matching run of the filter, and "Score N" scores them. A run that already has a score gets a new one. The chip "Not scored" narrows the list to covered runs without a score.
- The item page and the run panel show the scores and a "Scoring" note while a score runs, and have no score button. The API has one request: `POST /runs/score` with `stepIds` or a `filter`.
- Devyard groups the requested scores by scorer and prompt file and runs up to `scoring.batchSize` of them in one scorer run (default 8; 1 keeps one run per score). The batch folder `<runs>/<organization>/<team>/_scores/<batch>/` has one folder per run, `runs/<step id>/`, with the usual input files, and the scorer writes `scores/<step id>.json`. Devyard appends the batch instructions to the scorer prompt, so a scorer prompt written for one run also works for a batch. A batch of one uses the single-run layout.
- Each run of a batch keeps its own score row with its prompt version. The usage of the batch is split evenly across its rows. The Runs page shows the batch once, as "Scored N runs". A missing or broken score file fails only its run; a failed scorer run fails the whole batch.

## Consequences

- One scorer run reads several runs, so its context is larger; a team with long runs can lower `batchSize`.
- A score in a batch costs a share of the batch, not its own measured usage.
- The automatic scoring of ADR 0034 still scores one run per scorer run.

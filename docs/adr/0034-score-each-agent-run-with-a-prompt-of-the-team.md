# 0034. Score each agent run with a prompt of the team

Status: Accepted, amended by [0036](0036-score-a-run-on-request.md)

## Context

A team improves its prompts by feel: a person notices that a build missed a test, or that a spec asked the same question twice, and edits the prompt. Nothing says whether the edit helped, or which prompt causes the most rework. The runs list shows what happened, but not how good it was.

## Decision

- A scorer is a prompt of the team, set in `scoring` of `team.yaml`, for some or all agent phases and side steps, with a sample rate. Devyard runs it as an agent, with the choice of the developer unless the scorer names its own profile, model or effort.
- Devyard scores a finished agent run once its follow-up is known: the next step of the item ended, a person wrote to the item, the item was archived, or `waitForFollowUpMinutes` passed. The follow-up is the most important input: a gate that failed after a build, the blocking findings of the review, the changes that a person asked for.
- The scorer runs in a folder of the step in the runs folder, never in the worktree, and reads copies: the prompt as sent, the result, the message, a short activity log and the follow-up. It writes `score.json` with an overall score from 0 to 1, criteria, a summary, and the issues of the prompt that caused a problem, with a quote.
- Each agent step records its prompt file and the sha256 of the prompt template. A score belongs to that prompt version, so a change of a prompt starts a new line in the numbers.
- Scoring runs one score per step and scorer, in the slots of `parallelItems` that no item needs. It never delays a step. A run that Devyard stopped is not scored.
- The store keeps the scores in their own table, with the usage of the scoring run. The Runs page lists scoring runs as the kind `score` and shows the score of each run; the item page and the dashboard show the scores per step, prompt version, phase and model.

## Consequences

- Scoring costs agent time and tokens. `sample` lowers it, and the dashboard shows the cost of each scoring run.
- A scorer judges with what the files show. A follow-up that comes after the wait (a person who answers days later) is not part of the score.
- The prompt issues are the input for a later step that proposes prompt changes.

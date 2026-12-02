# 0035. Propose prompt changes from the scores, and let a person apply them

Status: Accepted; amended by [0065](0065-the-tuner-sees-its-earlier-proposals-and-keeps-a-prompt-short.md)

## Context

The scores of [ADR 0034](0034-score-each-agent-run-with-a-prompt-of-the-team.md) show which prompt versions do badly, and the scorers quote the wording that caused a problem. Turning that into a better prompt is work that an agent can do. But a prompt drives every agent run of a team: a change that fixes one item can make others worse, and a silent change takes control from the team.

## Decision

- `promptTuning` in `team.yaml` turns it on, with a cron, a tuner prompt and an apply mode.
- A prompt qualifies for tuning when its current version has at least `minRuns` finished scores and its average is under `threshold`, or more than `1 - threshold` of its runs score under 0.6. A version is the sha256 of the prompt file as it is now, so old scores do not count against a new version.
- The tuner is an agent run in a folder of the runs folder. It reads the prompt, the lowest scored runs (with what the agent did and what followed, for the worst) and the best runs, and writes `proposal.json`: the whole new prompt, the rationale, the expected effect and the runs behind it. It changes the least that fixes a pattern of several runs, and never weakens a rule about safety or approvals.
- Devyard checks a proposal: it must change the prompt, keep most of it, and keep the same placeholders. One open proposal per prompt version.
- Nothing changes a prompt without a person. The Prompts page shows the diff, the rationale and the runs; a person applies or rejects it. Apply opens a draft pull request in the git repository of the team config, from a temporary worktree, so the team reviews the change like code. A team can choose `write` to change the file in place.
- A proposal whose prompt changed since it was made becomes `superseded`.

## Consequences

- The loop is: runs, scores, a proposal, a review, a new prompt version, and new scores that show whether it helped.
- A tuner run costs agent time once per qualifying prompt and cron.
- Comparing versions needs runs of both: the numbers of a new version start empty. A replay of old runs against a new prompt is a later step.

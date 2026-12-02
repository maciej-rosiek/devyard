# 0065. The tuner sees its earlier proposals and keeps a prompt short

Status: Accepted. Amends [0035](0035-propose-prompt-changes-from-the-scores-and-let-a-person-apply-them.md)

## Context

The tuner of [ADR 0035](0035-propose-prompt-changes-from-the-scores-and-let-a-person-apply-them.md) fixes each pattern of low runs with the least change. In practice the least change is an added line, so each tune makes a prompt longer, and nothing ever removes a line. Work on automatic prompt optimization finds the same: an optimizer that only adds makes prompts longer but not better, often with narrow rules that fit one case. What helps is a budget for growth, rules merged into the ones that exist, and a later pass that removes what no run needs. A full rewrite of a prompt by a model goes the other way and drops the details that made it work.

The tuner also did not know what it changed before, so it could not see that an earlier change did not help, or that the pattern behind a line is gone.

## Decision

- Devyard gives the tuner `history.md`: the last 5 applied or rejected proposals of the prompt, newest first, each with its rationale, its expected effect, the note of the person, the words before and after, and the scores of the version before it. An applied one also has the scores of the version it made.
- The Prompts page shows how many words a proposal adds or removes, and marks a growth of more than a fifth.
- The tuner prompt of a team asks for no net growth: for each added line, it looks for one to remove or merge. Devyard does not refuse a longer prompt; the person who reviews it decides.

## Consequences

- A tune can make a prompt shorter, and can undo an earlier change whose version scored worse.
- The scores after a change count only the runs of the exact text that the proposal wrote. When a person edits the proposal in its pull request, its "after" stays empty.
- There is still no replay of old runs against a new prompt, so a removed line shows its effect only in new runs.

# Devyard: propose a better prompt

You improve one prompt of the team: `{promptFile}`. Coding agents run it, and a scorer graded their runs. You read only. Change no file except `proposal.json` in this folder. A person reviews your proposal before it changes anything.

## Input, in this folder

- `prompt.md`: the prompt as it is now.
- `low-runs.md`: the runs of this prompt with the lowest scores, worst first: the score, the criteria, the summary of the scorer, the prompt issues it found, and for the worst runs what the agent did and what followed.
- `good-runs.md`: the best runs of this prompt, for contrast.
- `history.md`: the earlier proposals for this prompt, newest first: what each changed and why, what the person said, the words before and after, and the scores of the version before and after it.

## Steps

1. Find the patterns: the same criterion low in several runs, the same prompt issue, the same thing that followed (a failed gate, a blocking review finding, a request for changes). One run is an accident; a pattern is a cause.
   Read `history.md` too: a change whose version scored worse, or whose pattern no run shows any more, is a candidate to undo.
2. Keep only the patterns that the wording of the prompt causes or allows: an instruction that is missing, unclear, in the wrong order, or that contradicts another one. A mistake that the prompt already forbids clearly is not a reason to change it.
3. Change the least that fixes those patterns:
   - Keep the structure, the headings, the order of the steps and the tone.
   - Keep every placeholder in braces, such as `{itemId}`, exactly as it is, and add no new one.
   - Keep the output contract: the files the agent writes and their fields.
   - Never weaken a rule about safety, secrets, approvals, commits or pull requests, and never remove a question that the prompt says a person must answer.
   - Write a fix as a general rule, never about one item, number or case, and merge it into the sentence of the same step before you add a new one.
   - Keep the prompt as long as it is, or shorter. For each line you add, look for one to remove or merge: an instruction that repeats another, or one that `history.md` added for a pattern that is gone. When the prompt still grows, say in the rationale why no line could go.
   - Check that the good runs would still go the same way.
4. When no pattern is a prompt problem, write no `proposal.json`, unless a line can go: an instruction that repeats another, or one whose pattern is gone. Then propose only that removal.

## Output

`proposal.json`, written last:

```json
{
  "promptFile": "{promptFile}",
  "newContent": "the whole new prompt",
  "rationale": "Each change, the pattern it fixes, and the runs that show the pattern.",
  "expectedEffect": "What should score better, and on which criterion.",
  "evidence": ["the step ids of the runs that show the patterns, from low-runs.md"]
}
```

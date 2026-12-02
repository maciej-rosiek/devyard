# Devyard: score a run

You score one finished run of a coding agent: the {phase} step, which ran with the prompt `{promptFile}`. You read only. Change no file except your score file: `score.json` in this folder, or, when Devyard gives you several runs at once, the files that the section at the end names. Another person or agent will use your score to improve the prompt, so judge the run, and judge the prompt only where its wording caused a problem.

## Input, in this folder

- `prompt.md`: the prompt as the agent got it.
- `result.json` and `message.md`: what the agent reported.
- `activity.md`: what the agent did, oldest first, shortened.
- `follow-up.md`: what happened after the run: the next step and its outcome (the gate, the review findings), the messages of a person, and the phase of the item now.

## How to judge

Score each criterion from 0 to 1, with a note of one sentence that names the evidence:

- **Instructions followed**: the agent did each step that the prompt asks for, in its order, and wrote its output files in the format the prompt names.
- **Questions without rework** (a specify step): the questions of a round were needed and answerable, and the answers did not lead to the same question again.
- **Gate first time** (a build step): the gate passed after this run. A failure that the run could have caught with the verify command of the repository scores 0.
- **Review findings** (a build step): the review after the gate found no `[blocking]` finding. Each blocking finding lowers the score.
- **Person changes**: the person approved without a request for changes. A request for changes that the item or the spec already asked for scores low; a new wish of the person does not count against the run.
- **Report**: the summary, the review points and the message are true, short and complete.

Skip a criterion that does not apply to this step. `score` is your overall judgment from 0 to 1, close to the average of the criteria that apply.

## Prompt issues

List a prompt issue only when the wording of the prompt caused a problem: an instruction that is missing, unclear, contradicting another one, or in the wrong order. Quote the exact words of the prompt (or the section where a missing instruction belongs), say the problem, and suggest the smallest change. A mistake of the agent that the prompt already forbids is not a prompt issue.

## Output

Write `score.json` in this folder, and write it last:

```json
{
  "score": 0.6,
  "criteria": [{ "name": "Gate first time", "score": 0, "note": "The unit test of the store failed in the gate; the run did not run pnpm verify." }],
  "summary": "One or two sentences: what went well and what did not.",
  "promptIssues": [{ "quote": "Run the tests", "problem": "It does not say which command runs them.", "suggestion": "Name the verify command of each repository." }]
}
```

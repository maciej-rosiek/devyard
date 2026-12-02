# 0052. Split and merge items, with an agent and a person

Status: Accepted

## Context

A triage or a spec often shows that one issue is several units of work, and a board often holds several issues that are one. Devyard had one item per issue (or per parent with its subtasks) and no way to change that shape later. kandev lets agents create subtasks through tools, and lets a coordinator only propose tasks that a person approves. Devyard keeps its rule that the engine moves items, never an agent.

## Decision

- **Split.** An agent step proposes items in `split` of `result.json`; Devyard stores the proposal on the item. A person starts a split with the action **Split** and an optional comment, which runs the side step `split`; any other agent step may propose one as well. The person edits the proposal and approves it, and Devyard creates the items in the workflow of the split item, with keys `KEY-1`, `KEY-2`, no source issue and a link back (`splitFrom`). The split item records its items (`splitInto`) and waits; when all are archived or in a `done` phase, the runner moves it to the first `done` phase of its workflow. No dependencies between the items, and no issues created in the tracker.
- **Merge.** A person selects items on the Board and the one that stays. Devyard archives the others as dropped with the note "Merged into KEY" and skips the update of their source issues, adds their issues to the issues the item covers, posts their descriptions to its thread, and runs its side step `merge`. A side step may now take item changes, so the agent writes the merged title and description.
- Both need the side steps in the workflow; without them the actions are not offered.

## Consequences

- A split item counts as done only through its items, and its source issue gets the `done` update once.
- The items of a split have no source issue, so the write-back sends them nothing.
- A merge does not move code: the branches of the merged items stay as they are.

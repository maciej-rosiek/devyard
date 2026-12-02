# 0061. A review guide of the changes, on request

Status: Accepted

## Context

The Changes tab lists the changed files in path order. A large change of an agent is hard to read that way: the file that carries the intent sits next to translations, styles and tests, and nothing says what a hunk is for. Review tools now add a guide: Linear Diffs groups the changes of a pull request into sections with an explanation, in the order of the logic of the change, with supporting changes and glue code apart. Revibe splits a branch into review blocks per file, describes each block with a criticality, and orders the blocks into layers.

## Decision

- The Changes tab gets two views: Files, the tree as before, and Guide. The tree sorts by path or by importance: tests last, then supporting files, then by criticality, then by size.
- A person asks for a guide with "Write the guide", for one review of the item: one pull request, or all changes ([ADR 0062](0062-one-review-per-pull-request-and-sync-the-worktree-on-a-click.md)). An agent of the team reads the diff of that review, and writes `guide.json`: blocks of hunks of one file, each with a title, a description, a criticality from 1 to 5 and a minor flag, and 1 to 6 layers that order the blocks. The prompt is a team file, `reviewGuide.prompt`.
- Devyard numbers the files and hunks in `changes.md` (`F3`, `F3-H2`), and the agent answers with these IDs. Devyard fixes the answer instead of failing it: an unknown or repeated hunk is dropped, a missed hunk joins the last block of its file or a block of its own, a block over several files splits per file, and a block outside every layer joins the last layer.
- Devyard puts a block in Tests by its path, in Minor changes when the agent marked it minor or it changes only whitespace, and else in its layer.
- The guide is a file in the runs folder, `<runs>/_guides/<team>/<item>/<review>/`, not a table, and it stays until a person writes it again: opening the item never runs the agent. It keeps each hunk by a hash of its path and its changed lines. Devyard reads the diff for the view at most every 10 seconds per review.
- The guide is out of date when its code changed: a hunk of the guide is gone or a new hunk is there. The view keeps the blocks whose hunks are unchanged and lists the new hunks under "Changed since the guide". Commits of a pull request that the worktree does not have are a matter of the worktree, not of the guide: ADR 0062 shows them and syncs the worktree.
- An out-of-date guide says why and offers "Update the guide" in the Guide view, in the Files view, in the changes of the code review form, and with a mark on the Guide switch and on the review. The old guide stays readable while the agent writes the new one.
- A guide runs at once, outside the slots of `parallelItems`, one per review at a time. It is off until `reviewGuide.enabled`, and a request fails in view-only mode.

## Consequences

- Nothing runs unless a person asks, so a team pays only for the guides it reads.
- The guide reads the same diff as the Files view of its review.
- A restart forgets a running guide: the view shows it as failed, and a person writes it again.
- An overview of the change (a summary, a readiness verdict, the points that need attention) is a later step with its own prompt.

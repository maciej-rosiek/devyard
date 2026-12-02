# 0053. Show each pull request on the card, and observe them without a trigger

Status: Accepted. Amends [0042](0042-store-pull-request-facts-and-work-out-the-status-on-read.md)

## Context

The board showed one badge per item, the most urgent status of its pull requests, and only for teams with a `pull-request` trigger. A person could not see how many pull requests an item had, which were merged, or which were drafts, and Devyard opens drafts itself. Trackers show the development state on the card: Jira summarizes the pull requests of an issue (open wins over merged) and shows an icon on the board card, GitHub Projects embeds the linked pull requests in the board card, and Linear shows the linked pull requests and moves the issue as a draft becomes ready and then merged. GitHub colors the states: open green, draft gray, merged purple, closed red.

## Decision

- The facts of a pull request keep its title and whether it is a draft. `Draft` is a status between a conflict and a pending review.
- The card and the item page get the list of the pull requests of the item: repository, number, title, state (`open`, `draft`, `merged`, `closed`), status, failed checks and review decision, open ones first.
- The board card shows one chip per pull request in the colors of GitHub, with a mark for failing checks, requested changes or a conflict, and a short summary when there are many.
- A team without an enabled `pull-request` trigger gets the facts of its active items with a branch every 5 minutes, from the same list of open pull requests per repository and one read per pull request that left it.

## Consequences

- Every team sees its pull requests on the board, at the cost of one `gh pr list` per repository every 5 minutes.
- The facts of an archived item stay as they were when it was archived.

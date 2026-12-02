# 0042. Store pull request facts, and work out the status on read

Status: Accepted

## Context

The board showed the phase of an item and nothing about its pull requests. To see that checks failed, that a reviewer requested changes, or that a pull request was approved, a person opened the code host. The `pull-request` trigger already read the checks, the reviews and the state of each watched pull request, turned them into messages and moves, and forgot them.

## Decision

- An item keeps the raw facts of each of its pull requests: url, state, head commit, failed checks, review decision, mergeable, the update time on the code host and when Devyard saw them. It never keeps a status.
- The `pull-request` trigger records the facts of every active item of its workflow on each poll, in any phase, not only in its `from` phases. For an item outside `from` it uses the list of open pull requests it already reads, and reads a single pull request only when one it saw open drops out of that list. A change of the facts writes an `item.changed` event, so the board refetches.
- The status is worked out on read. For one pull request: `merged` or `closed` when it is no longer open, else the first that holds of `checks-failed`, `changes-requested`, `conflict`, `approved`, `review-pending`. For an item: the most urgent of its pull requests, in the order `checks-failed`, `changes-requested`, `conflict`, `review-pending`, `approved`, `merged`, `closed`.
- The board card and the item page show it as a badge, and the board filters by it.

## Consequences

- The phase stays the only state the engine moves. The badge never moves an item.
- A team without a `pull-request` trigger shows no badge. The facts are as fresh as the last poll.
- A new status is a change of one pure function, not of stored rows.

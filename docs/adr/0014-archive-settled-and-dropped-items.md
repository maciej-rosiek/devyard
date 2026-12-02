# 0014. Archive settled and dropped items

Status: Accepted. The worktree part is superseded by [0041](0041-remove-the-worktree-of-an-archived-item-but-never-unsaved-work.md)

## Context

A person must get rid of an item that will not happen, and of one that is done and merged, without losing what happened. A delete loses the decision records and the runs. A new phase like `dropped` in every workflow repeats itself.

## Decision

An archive flag next to the phase: `settled` (done, nothing more to do) or `dropped` (it will not happen), with an optional note. The board hides archived items; the archive page lists them. Restore brings the item back in the phase it had. An archived item gets no step. The source gets the archive status that its plugin names for `settled` or `dropped`; an empty one leaves the source as it is.

## Consequences

- Nothing is deleted: the worktree, the steps and the records stay.
- A restore is exact, because the phase never changed.

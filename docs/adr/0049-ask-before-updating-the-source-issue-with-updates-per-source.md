# 0049. Ask before updating the source issue, with updates per source

Status: Accepted. Narrows [0015](0015-sources-watches-and-an-inbox.md) and [0016](0016-a-source-gets-only-finished-facts.md)

## Context

The write-back set the status of the source issue whenever an item entered a phase with a `sourceStatus`, without asking. A person who takes an issue wants to decide whether the tracker shows it as started, and teams hand finished work to QA by assigning the issue to a QA person. The statuses differ per tracker, and a team with two sources needs two sets of them, while a phase `sourceStatus` is one value for every source.

## Decision

- A source in `sources.yaml` has `updates`: for each moment, a `status`, an `assignee` and `ask` (default `true`). The moments are `start` (a person takes the issue from the inbox), `done` (the item enters a phase of kind `done`) and any phase id (the item enters that phase).
- `assignee` is `me` (the person whose credentials the plugin uses) or a person of the source. The write-back passes it to the plugin as `facts.assignee`; the plugin replaces the current assignee. The source now gets an assignee besides the finished facts of [ADR 0016](0016-a-source-gets-only-finished-facts.md).
- An update that asks is stored on the item as its pending source update, with the name of the source. The web app shows it on the item page, on the board card and in the inbox after an accept. Applying it emits `item.sourceUpdateApproved`, which the write-back sends to the source; skipping it clears it. A newer moment replaces a pending update, and archiving drops it.
- The start update is proposed when the item is created from the entry, so the inbox can ask at once. The other moments are proposed by the write-back when it handles the move.
- A source with `updates` ignores the phase `sourceStatus`. A source without `updates` keeps the behavior of [ADR 0015](0015-sources-watches-and-an-inbox.md).

## Consequences

- No silent status change for a source with `updates`, unless the team sets `ask: false`.
- An item can wait for an answer about its source while it moves on; only the newest question is kept.
- `me` is the owner of the credentials of the plugin, not the person who answers. With one set of credentials per Devyard this is the same person; per-person credentials will change it.

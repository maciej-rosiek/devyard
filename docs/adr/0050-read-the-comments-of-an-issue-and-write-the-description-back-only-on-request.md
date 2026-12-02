# 0050. Read the comments of an issue, and write the description back only on request

Status: Accepted. Amends [0016](0016-a-source-gets-only-finished-facts.md)

## Context

The comments of an issue often hold decisions that the description lacks. The GitHub plugin left them out, and the Linear plugin showed them as a property. Putting them into the body would make them part of the item description, and the write-back of a description replaces the body of the issue: the comments would land in the body. Writing the description back at all surprised people: the body of an issue belongs to its author, and a step that rewrites it (a spec after a change of direction, a triage) changes text that others wrote.

## Decision

- `SourceIssue` gets `comments` (`author`, `createdAt`, `body`, `url`), read by `get`, never mixed into the body. The inbox entry stores them with the body at each read.
- The inbox and the Source issue tab show the comments. The agent gets them in `.devyard/item.md` under "Comments on the issue", after the description.
- While an item works, the poll reads its accepted issue again when the issue changed since the last read, so new comments and an edited body reach the next step.
- A source has `writeBack` in `sources.yaml`: `title` (default `true`) and `description` (default `false`). A step that changes the description changes the item only, unless the source asks for the description.

## Consequences

- A team that wants its specs in the tracker sets `writeBack.description: true` on the source.
- An item with many changes in its issue costs one read of the issue per poll that sees a change.

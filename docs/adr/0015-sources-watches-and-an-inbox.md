# 0015. Sources, watches and an inbox

Status: Accepted

## Context

When an item is a tracker issue, the statuses of one tracker leak into the workflow, and a second tracker is a rewrite. A team also does not want every issue of its tracker to become work at once.

## Decision

A source is a place where work comes from. A watch filters a source into the inbox of a team, with a target workflow. A person accepts an entry into an item, or dismisses it; a watch with `autoAccept` creates the item at once. The item belongs to Devyard and keeps only a link to its source issue. A phase names its `sourceStatus`, and the write-back listener sets it in the source.

## Consequences

- A team can have several sources, and a source can have several watches.
- The workflow does not know the tracker. It only names status strings.
- `manual` is a built-in source with no issues, for items a person creates.

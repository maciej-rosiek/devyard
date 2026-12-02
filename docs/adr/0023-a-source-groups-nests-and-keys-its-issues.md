# 0023. A source groups, nests and keys its issues

Status: Accepted

## Context

The inbox groups entries in lanes by their status in the source. Many trackers have more shape than a status: an issue belongs to a goal, an epic or a project, it has subtasks, and a team gives it its own id in the title, for example `PAY-12-3`. The status alone puts the subtasks of every goal into one lane, and the team cannot see which goal they serve. The item key came only from an external id that looks like `ACME-12`, so a custom id with more parts became a key of the team sequence.

## Decision

A `SourceIssue` may carry four more facts, each optional:

- `key`: the item key that the source proposes. Accepting the entry uses it as the key of the new item. An item with that key already in the team takes the entry instead of a new item.
- `parentId`: the external id of the parent issue in the same source.
- `group`: the lane of the issue, with `key`, `title`, `url`, `open` (the lane starts open) and `rank` (the order of the lanes).
- `owner`: `you` when the person whose credentials the plugin uses owns the issue, `other`, or `none`.

When any entry of the inbox has a group, the lanes are the groups, ordered by rank, and the card shows the status. Otherwise the lanes are the statuses, as before. An entry whose parent is in the same lane shows under its parent, collapsed at first. `lanes()` of an adapter may name `hidden` statuses, which the inbox passes on for its filter.

An accepted item keeps the key of its group in `groupKey`. A prompt gets it as `{groupKey}`.

## Consequences

- A plugin for a tracker with goals, epics or projects can show them without a change of the core.
- The store keeps the four facts on the inbox entry, and the item keeps the group key.
- A plugin without these facts works as before.

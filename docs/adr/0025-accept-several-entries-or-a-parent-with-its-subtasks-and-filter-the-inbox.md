# 0025. Accept several entries, or a parent with its subtasks as one item, and filter the inbox

Status: Accepted

## Context

With groups and subtasks ([0023](0023-a-source-groups-nests-and-keys-its-issues.md)), one goal of a source can have dozens of entries. A person accepted each entry on its own, and saw the entries of every owner and every status, also the ones that someone else works on or that are already done. Some subtasks belong together, and one spec, one branch and one review fit them better than one item each.

## Decision

The inbox has a filter, per viewer, kept in the browser:

- Owner: "Mine, and unassigned under mine" (the default), "Mine" or "Everyone". It shows only when the source gives an `owner`. An entry without an owner passes every choice. An unassigned entry passes the default only when a parent entry, at any depth, or the owner of its group is you: an unassigned task in the backlog of someone else is not yours to start. A group can carry an `owner` for this.
- Status: one check per status. The default hides the `hidden` statuses of the adapters. An entry without a status takes the status of its parent.
- Parents whose subtasks are all items or hidden: hidden by default. Such a parent has at least one accepted subtask, and each other open subtask has a hidden status, so nothing is left to start in it.
- A parent that the filter hides still shows, dimmed, when a subtask of it passes.

A person can check several new entries and accept them together into one workflow: each becomes its own item. A parent offers "Select the subtasks" for that.

A parent also offers "Accept with its N subtasks as one item". The item takes the key of the parent, lists the subtasks under "## Subtasks" in its description, and keeps them in `coveredIssues`. Each subtask entry becomes accepted with the id of that item, so the inbox and a later poll treat it as taken. `.devyard/item.md` lists the issues the item covers.

## Consequences

- The API has `POST .../inbox/accept` with `{ entries, workflow }`, and the accept of one entry takes `withChildren`.
- The item page shows the covered issues. The write-back still writes only to the issue of the item, not to the covered ones.
- The filter lives in the browser. Another viewer, or another browser, has its own.

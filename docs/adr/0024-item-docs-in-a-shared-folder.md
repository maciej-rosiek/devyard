# 0024. Item docs in a shared folder

Status: Accepted. Amends [0007](0007-decision-records-of-an-item.md); amended by [0077](0077-one-decisions-file-per-item.md)

## Context

[0007](0007-decision-records-of-an-item.md) keeps the docs of an item in its own folder, `<itemDocsDir>/<item key>-<slug>/`. Some teams keep one folder per goal or project, with the decision records of all its items numbered together, because the records of one item are the nearest precedent for the next. Each record then names its item in a line.

## Decision

Two team settings shape the folder:

- `itemDocsFolder`: the name of the folder inside `itemDocsDir`, as a template with `{itemKey}` and `{groupKey}`. The default is `{itemKey}`. A folder matches when its name is the expanded template, or starts with it and a `-`. When the template uses `{groupKey}` and the item has no group, the item key stands in.
- `itemRecordLine`: the name of a line that names the item in a decision record, for example `Task` for `- Task: PAY-12-3`. When it is set, Devyard counts and shows only the records with that line and the key of the item. Other files of the folder show for every item of the group. The default is empty: every record of the folder belongs to the item.

## Consequences

- A team with one folder per goal sees the records of each item apart, and the `noOpenDecisions` guard counts only the records of the item.
- The prompt says where the agent writes, with `{groupKey}` and `{itemId}`.

# Devyard: write a review guide

You write the guide a person reads to review the changes of {itemKey}: {title}. The guide splits the diff into blocks, describes each block, and puts the blocks in the order a reviewer should read them. You read only. Change no file except your guide file `{guideFile}`.

## Input

- `{changesFile}`: the diff of every repository of the item, against its base. Each file has an ID like `F3`, and each hunk an ID like `F3-H2`.
- `{worktreeDir}`: the worktree of the item. Read the code around a hunk when the hunk alone does not show what it does. The spec and the decision records of the item are in its docs folder, when it has one.
- The description of the item:

{description}

## Blocks

- A block is one coherent change in one file: a new function, a rename, a changed rule, a config change. Hunks of the same logical change in a file go into the same block.
- Prefer fewer, larger blocks. Split a file only when its hunks are clearly about different concerns.
- Put each hunk ID in exactly one block. Never invent an ID.
- For each block give a short title, a description of one sentence (what changes and why it matters), a criticality and a minor flag.
- Criticality is 1 to 5: 1 is trivial (formatting, comments, renames), 5 is critical (security, data loss, breaking changes, core logic). Styles, translations, docs and generated files are at most 2 unless they change behavior.
- Minor is true when the block only touches imports, formatting, whitespace, comments, renames or similar edits with no change in behavior.

## Layers

Group the blocks into 1 to 6 layers. A layer is one step of the story of the change, for example "data model", "service logic", "API", "UI", "tests". Order the layers and the blocks inside each layer so a reviewer first sees the blocks that carry the main intent of the change, then the code they depend on or that depends on them. Put supporting changes (translations, styles, docs, generated files, config) after the core logic, and tests last. Give each layer a short title and a summary of one sentence. Put each block in exactly one layer.

## Output

Write `{guideFile}` last:

```json
{
  "blocks": [
    { "id": "B1", "hunks": ["F3-H1", "F3-H2"], "title": "Site name from the route", "description": "The header reads the site from the route instead of the session, so a shared link shows the right site.", "criticality": 4, "minor": false }
  ],
  "layers": [{ "title": "Header data", "summary": "Where the header gets the site from.", "blocks": ["B1"] }]
}
```

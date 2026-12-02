# 0031. The Asana plugin reads a goals board, a flat board or My tasks

Status: Accepted

## Context

[ADR 0026](0026-an-asana-source-plugin-over-rest.md) shaped the Asana plugin after one kind of board: goal tasks in some sections, and the work as their subtasks. Many teams keep the work as the tasks of a board whose sections are its columns. Others have tickets in many projects, and a person sees them together only in My tasks.

## Decision

The config of an `asana` source picks one of three shapes:

- **Goals board:** `project` and `groupSections`, as in ADR 0026.
- **Flat board:** `project` without `groupSections`. The tasks of the sections (all, or the `sections` of the config, in that order) are the issues, with their subtasks to `depth` (0 to 2, default 1). The status is `statusField`, or the section. `statusOrder` and `openStatuses` order and open the lanes; without them, the lanes follow `sections`.
- **My tasks:** `myTasks.workspace` in place of `project`. The open tasks of the owner of the token are the issues, wherever they live, with their subtasks to `depth`. The status is `statusField`, or the section of the task in My tasks. `groupBy: project` makes the first project of a task, or of its parent or grandparent, its group.

The config names exactly one of `project` and `myTasks`. `childName` filters the first level of subtasks in every shape. A source with `groupSections` keeps its behavior.

## Consequences

- A team with a plain Asana board or with tickets across projects can use the plugin without goal tasks.
- My tasks has no project, so without a status field Devyard writes no status there, and the status list comes from the custom fields of the workspace.
- A flat board without `statusOrder` and with a status field shows its status lanes in the order they appear, closed at first.

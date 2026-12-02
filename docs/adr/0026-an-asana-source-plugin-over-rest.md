# 0026. An Asana source plugin over REST

Status: Accepted, amended by [0031](0031-the-asana-plugin-reads-a-goals-board-a-flat-board-or-my-tasks.md)

## Context

Many teams keep their work in Asana. An Asana project has no status field of its own: teams use sections, a custom enum field, or both. Work often sits two levels below a parent task that stands for a goal or an epic, and a person reads the board by that parent. The Asana MCP server answers slowly for a board of many subtasks, because it returns the subtasks of a task without their custom fields, and one board needs one agent run per subtask.

## Decision

The `asana` plugin reads and writes Asana over the REST API with a personal access token from `DEVYARD_ASANA_TOKEN`. It has no agent mode.

- The config names the project, the sections whose tasks are the groups (`groupSections`), the groups that start open, the depth of subtasks below a group task (1 or 2), an optional name pattern for the direct subtasks, an optional key pattern, the status field, the hidden statuses, the people fields that make a group yours, the fields to show, the estimate field and the pull request comment. Nothing in the code names a workspace.
- A poll lists the open tasks of the group sections, then their open subtasks to the depth. Each subtask is an issue in the group of its task ([ADR 0023](0023-a-source-groups-nests-and-keys-its-issues.md)). A subtask of a subtask has its parent as `parentId`, and takes the status of its parent when it has none.
- The watch filter `groups: mine` keeps the groups where the owner of the token is the assignee or in one of the `ownerFields`.
- The status of an issue is the value of `statusField`. Without a status field, it is the section of its group task, and setting a status moves the task to the section of that name.
- `get` reads the rich text of a task as markdown; `apply` writes markdown back as rich text, and keeps the key in front of the name.

## Consequences

- A poll of a project with many groups takes a few seconds and many requests. The plugin runs a few requests at a time.
- A team without a token gets an error at the first poll.
- The rich text conversion knows headings, paragraphs, lists, bold, italic, code and links. Other markup of Asana is lost when Devyard writes a description back.

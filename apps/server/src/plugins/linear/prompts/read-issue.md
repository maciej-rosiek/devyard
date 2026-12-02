# Devyard: read a Linear issue

Use your Linear tools to read the issue {identifier}: get the issue with its properties, its full description, its parent and its attachments, and list its comments.

Write the file `{outputFile}` with this JSON and nothing else:

```json
{
  "url": "https://linear.app/...",
  "title": "The title",
  "status": "The status name",
  "assignee": "The assignee as the tool gives it, a name or an email, or an empty string",
  "priority": "The name of the priority, for example High, or an empty string",
  "estimate": "The estimate as text, for example 2 points, or an empty string",
  "labels": ["The label names"],
  "project": "The project name, or an empty string",
  "createdBy": "The creator as the tool gives it",
  "createdAt": "2026-11-11T10:00:00Z",
  "updatedAt": "2026-11-11T10:00:00Z",
  "dueDate": "2026-11-30, or an empty string",
  "description": "The full description in Markdown, as it is",
  "parentIdentifier": "The identifier of the parent issue, or an empty string",
  "parentTitle": "The title of the parent issue, or an empty string",
  "attachments": [{ "title": "The title", "url": "https://..." }],
  "comments": [{ "author": "The name of the author", "createdAt": "2026-11-11T10:00:00Z", "body": "The comment in Markdown" }]
}
```

The comments go oldest first. When the issue does not exist, write `{ "missing": true }` instead. Change nothing in Linear. When a tool fails, write no file and say why in one line.

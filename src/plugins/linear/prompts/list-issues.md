# Devyard: list the issues of a Linear team

Use your Linear tools to list the issues of the team "{team}".

{filter}

Take at most 50 issues, the most recently updated first. Use the list tool only, one call per status or status type, and open no single issue.

Ask the list tool for these fields only: id, title, url, status, assignee, priority, estimate, labels, project, createdBy, createdAt, updatedAt, dueDate. Leave the description out.

Write the file `{outputFile}` with this JSON and nothing else:

```json
{
  "viewer": "the name of your Linear user",
  "viewerEmail": "the email of your Linear user",
  "issues": [
    {
      "identifier": "TEAM-123",
      "title": "The title",
      "url": "https://linear.app/...",
      "status": "The status name",
      "assignee": "The assignee as the list gives it, a name or an email, or an empty string",
      "priority": "The name of the priority, for example High, or an empty string",
      "estimate": "The estimate as text, for example 2 points, or an empty string",
      "labels": ["The label names"],
      "project": "The project name, or an empty string",
      "createdBy": "The creator as the list gives it",
      "createdAt": "2026-11-11T10:00:00Z",
      "updatedAt": "2026-11-11T10:00:00Z",
      "dueDate": "2026-11-30, or an empty string"
    }
  ]
}
```

Change nothing in Linear. When a tool fails, write no file and say why in one line.

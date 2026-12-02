# 0007. Decision records of an item

Status: Accepted; the file per record is superseded by [0077](0077-one-decisions-file-per-item.md)

## Context

A step can run days after the one before it, and no agent session stays alive in between. The next run needs the settled decisions and the open questions in files. A copy of the thread has names and quotes, and spends much agent context on few facts.

## Decision

The agent keeps one record per decision in `<itemDocsDir>/<item key>-<slug>/decisions/NNN-<slug>.md` of the worktree: the question, the options, the decision and why, with a `- Status:` line (`Open`, `Answered`, `Assumed`, `Withdrawn`). Devyard counts the records by status, shows them on the item page, and the `noOpenDecisions` guard stops a move while a record is `Open`.

A record of an earlier item is a precedent, not a rule: it raises the confidence of the agent. The lasting rules of a project stay in its own docs.

## Consequences

- The records reach the repository with the change, and a later item finds them.
- Old records can become wrong. Nothing enforces them.

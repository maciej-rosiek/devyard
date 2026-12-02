# 0051. Ask for a source update in the dialog of the action

Status: Accepted. Amends [0049](0049-ask-before-updating-the-source-issue-with-updates-per-source.md)

## Context

ADR 0049 asked about an update of the source issue after the fact: a question on the item and a badge on the board. Most moments come from a person who acts right then: they accept an entry, mark an item as done, settle or drop it. A question that waits elsewhere for later is easy to miss, and the person was deciding anyway.

## Decision

- A person action that leads to an update that asks shows a dialog first: the action with the update, the action only, or cancel. The request of the action carries the answer, `sourceUpdate: apply` or `skip`: accept, a person action, and archive.
- The views tell the web app what an action would update: `startUpdate` on a new inbox entry, and `sourceUpdatePreviews` on the item (per action, and for settle and drop).
- `settled` and `dropped` are moments too. When a source names them, they replace the archive statuses of the plugin for that kind.
- With an answer, the write-back applies or skips the update and stores no question. Without one, a move keeps the question of ADR 0049, and an archive writes nothing that asks.
- The question on the item stays for the moves the engine makes on its own.

## Consequences

- A client of the API that sends no answer keeps the behavior of ADR 0049.
- Accepting several entries at once sends no answer, so each item gets the question on its page.

# 0039. Pull request cursors from the moment the item got the pull request

Status: Accepted, supersedes the handled events of `pull-request` in [0032](0032-triggers-start-and-steer-items-without-a-ticket.md)

## Context

The `pull-request` trigger kept a set of handled event keys per item, capped at 300, and marked every existing comment handled on its first look at a pull request. It saved its state only at the end of a poll. Three things went wrong:

- One pull request that the code host could not read failed the whole poll. The items before it had their messages and moves, but not their keys, so they got the same message every minute.
- An item with more than 300 notes lost the oldest keys, and the old comments came back on every poll.
- Changes requested while the item was still building were marked handled on the first look, once the item reached code review, so they never moved it.

## Decision

- The trigger keeps a cursor per item and pull request: the time of the newest note it handled (with the ids of the notes at that time), the head commit whose failed checks it reported, and the state it reported. A note is fresh when it is newer than the cursor. The cursor never grows with the number of notes.
- A new cursor starts at the moment the item got the pull request: the take-over time for a taken-over pull request (`takeOver.checkedAt`), the creation of the item for the pull request of its branch. A note from before that moment counts as handled; a later one is fresh whatever phase the item was in.
- The trigger saves its state after each item, right after the message and the move of that item.
- A failure to read one pull request, or the pull requests of one branch, is recorded in the problem of the trigger, and the poll goes on with the rest. A failed poll still waits `pollMinutes` before the next one.
- The state of an archived or deleted item is dropped. A pull request seen open is read until the trigger reports its merge or close.
- A state stored by an older Devyard converts on read: each item it handled gets a `handledBefore` time, its last poll, and keeps the failed checks and the states it reported.

## Consequences

- A message and its move happen at least once: a crash between the move and the save repeats them once.
- A note without a time is never reported.
- Closing or merging the pull request of the item branch is now reported too, since the trigger keeps reading a pull request it saw open.

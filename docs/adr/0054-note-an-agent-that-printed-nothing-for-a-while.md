# 0054. Note an agent that printed nothing for a while

Status: Accepted. Extends [0044](0044-notify-a-person-when-an-item-waits.md)

## Context

A running agent step had only a hard limit, `limits.agentTimeoutMinutes`. An agent that hung on a prompt of its CLI, a network call or a login sat silent until that limit, often an hour, and nobody knew until the step failed. A person who sees it early can steer it or stop it ([0043](0043-steer-a-running-agent.md)).

## Decision

- A stall watch in the notifications module runs in `serve` once a minute. For each team with `limits.stallNoticeMinutes` above `0` (10 by default), it reads the running agent steps from the store and the modification time of `agent.log` in the folder of each step. A step is quiet since the later of that time and its start.
- A step that has been quiet for at least `stallNoticeMinutes` gets one `step.stalled` event in the outbox, with the quiet minutes. The `notifications` listener turns it into a note of kind `stalled`, "the agent of 02-build has printed nothing for 12 minutes. Steer it or stop it.", and the notifiers send it like the other notes when `stalled` is in their `kinds`.
- One note per step and stall: the watch remembers the quiet-since time it noted for each step. When the log grows and then stops again, that is a new stall and a new note. A step that is no longer running when its event is read notes nothing.
- The watch only reads. It does not stop, steer or move the step; the engine and the hard timeout stay as they were.

## Consequences

- The watch reads the step folder and the store, not the step runner, so it needs no change to how agents run.
- The memory of noted stalls is lost on a restart. A restart stops the running agents anyway ([0040](0040-a-restart-stops-the-agents-that-a-crash-left-running.md)), so no stall is noted twice.
- An agent that thinks for a long time without output also gets a note. A team with such agents raises `stallNoticeMinutes` or turns it off.
- A notifier whose `kinds` were written before this kind existed does not send `stalled` until it lists it.

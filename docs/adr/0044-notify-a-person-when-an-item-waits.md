# 0044. Notify a person when an item waits

Status: Accepted, amended by [0071](0071-an-interactive-phase-where-a-person-and-an-agent-iterate.md)

## Context

When an item needed a person, the only signal was its card in the "Waiting for you" lane. Nobody watches the board all day, so items waited longer than they needed to.

## Decision

- A listener of the event outbox, `notifications`, turns the events that need a person into notes, one per event: an item that enters a phase of kind `person`, and an agent step that fails other than on the gate. The engine decides, not text: a failed gate that sends the item back to the build needs nobody.
- A note belongs to the team. Each user has their own read marks; opening the Activity list or the page of an item marks its notes as read. Until login is on, the recipient is the local user.
- The web app shows an Activity entry with the unread count, and a list of the notes with the number of items that wait. It updates from the Server-Sent Events of the board.
- Browser notifications use the Notification API of an open tab, not Web Push: no service worker and no push server, so a local install works. Permission is asked on a click, the choice is kept in the browser, and a notification shows only while the tab is in the background.
- A `Notifier` port, with one adapter per kind and a registry, sends the notes of a team elsewhere. `slack` posts to an incoming webhook whose URL is in an environment variable. Each notifier is its own outbox listener with its own marks, so a failed send retries a few times without blocking the engine, and it skips notes older than 15 minutes.

## Consequences

- A note is derived again from its event when a notifier sends it, so a notifier added later sends the same text.
- Mobile push, digest emails and a note for every step are out of scope. Email and direct messages per person are later notifiers on the same port.

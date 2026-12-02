# 0033. A runs list across items

Status: Accepted

## Context

The board shows items: one card for each piece of work, for days. To see what the agents do right now, or which runs failed this week, a person opens each item and its Steps tab. The dashboard counts failed steps, but does not list them with their item, origin and cost.

## Decision

- A run is one execution of a step: an agent step of a phase, a side step, or a gate run. The Runs page lists the runs of a team across all items, newest first, from the steps that the store already keeps. It needs no new table.
- The state of a run is the state of its step, with two more: `blocked` when it is the newest step of an item that waits for a person, and `cancelled` when Devyard stopped during the step.
- The origin says what started the run: the inbox or a person who made the item (first step), a trigger, a person (a side step, or an answer in the thread before the step), or Devyard after the previous step.
- Each run shows its evidence (images, videos) and the pull requests of its `result.json`. A row opens the item at its Steps tab with that step open.
- Filters: state, kind and text. The API pages with a cursor.

## Consequences

- The dashboard links its failed steps to the runs list.
- Agent drawer chats and the agent runs of source plugins are not runs yet: they have no row in the store.
- The list loads the steps of the whole team for each request. That is fine for one developer; a large team needs a query that filters in the database.

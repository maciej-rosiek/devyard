# 0020. One HTTP API with an event outbox and Server-Sent Events

Status: Accepted

## Context

The web app and the listeners (the source write-back) must learn about changes. A page that polls a file is slow and loses nothing only by luck. A message bus is one more thing to run.

## Decision

A Hono API under `/api` serves the web app and the agent drawer. Each change writes an event row in the same transaction. Listeners keep a cursor of handled events. The API sends Server-Sent Events with the newest event id per team, and the web app refetches.

## Consequences

- The database stays the truth. A listener that fails retries from its cursor.
- No broker to run.
- A client that reconnects sends `Last-Event-ID` and misses nothing.

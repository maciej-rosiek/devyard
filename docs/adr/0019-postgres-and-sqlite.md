# 0019. Postgres and SQLite with one Kysely schema

Status: Accepted

## Context

Several teams and users share the run state. JSON files do not hold up to that. A server database makes tests slow and a quick local run heavy.

## Decision

The state lives in a database through Kysely, with one schema and one set of migrations for Postgres and SQLite. SQLite is the default for a local run and for tests; Postgres runs in Docker Compose and on a server. Step files (prompts, agent logs, evidence) stay files in the step folders.

## Consequences

- Every query must work on both databases.
- Every command migrates the schema first.
- Large logs do not bloat the database.

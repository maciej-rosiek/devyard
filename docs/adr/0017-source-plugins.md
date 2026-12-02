# 0017. Source plugins

Status: Accepted

## Context

Each tracker has its own API, login and status model. Devyard should not grow one branch of code per tracker, and a team should be able to add its tracker without touching the core.

## Decision

Each kind of source is a plugin: a folder in `src/plugins/` and one line in `src/plugins/index.ts`. A plugin gets a context (the environment, a function that runs the coding agent of the team, a runs folder) and returns a `SourceAdapter`. A plugin reads its secrets from `DEVYARD_<KIND>_*` variables. When it has no API key, it can run the coding agent of the team, which reaches the tracker through its own MCP server.

## Consequences

- The `config` of a source and the `filter` of a watch are opaque to Devyard. The plugin checks them with zod.
- A plugin runs in the Devyard process and imports only the ports, the domain and the shared helpers.
- A plugin checks its config at the first poll, not at start. See the roadmap.

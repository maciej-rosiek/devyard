# 0001. Ports with one adapter per kind

Status: Accepted

## Context

Teams use different trackers, different coding agents, different repository layouts and different code hosts, and each of these changes over time. A ready product for one tracker and one agent cannot serve them, and it cannot do an item that changes two repositories.

## Decision

Devyard is a dispatcher with ports: `SourceAdapter` (through `SourcePlugin`), `AgentRuntime`, `Executor`, `CodeHost` and `Store`. Each port has adapters, one per kind, and one registry. The dispatcher knows the phases and the outcomes of a step, and nothing about the work inside a step.

## Consequences

- A new source, agent CLI, executor or code host is one adapter and one line in its registry.
- Adapters run in the same process. There is no plugin process or plugin API version yet.
- The core never names a tracker, a CLI or a host.

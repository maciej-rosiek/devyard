# 0016. A source gets only finished facts

Status: Accepted

## Context

The tracker shows the work to the whole team. Questions of an unfinished spec, every phase and every round are noise there. A tracker also has fewer statuses than a workflow has phases.

## Decision

Devyard keeps the phase, the thread, the questions and the decision records itself. The source gets only finished facts: a status when the item enters a phase with a `sourceStatus`, the title and the description when a step changed them, and the archive status. No comments.

## Consequences

- The exact phase stays in Devyard.
- A write-back that fails is retried and never stops a step.

# 0011. Items in parallel, one worktree each

Status: Accepted

## Context

A step takes minutes. A person often answers one item while another builds. One item at a time wastes that time.

## Decision

`limits.parallelItems` in `team.yaml` sets how many items have a step at the same time. Each developer can change it in the settings dialog, without a restart. Each item has its own worktree from the executor, so the steps of two items do not touch each other. An item that waits for a slot stays in its `ready` phase.

## Consequences

- The work on one git repository runs one at a time, because `git worktree add` locks it.
- The limit protects the CPU and the cost of a laptop. A developer can raise it.

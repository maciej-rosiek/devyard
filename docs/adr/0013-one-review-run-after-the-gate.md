# 0013. One review run after the gate

Status: Accepted

## Context

The build agent reviews its own diff, and it shares its own blind spots. A review loop that sends findings back to the build burns rounds on findings of taste.

## Decision

The example delivery workflow has one fresh review run after the gate, with no loop. It reads the spec, the decision records and the diff, and reports each finding as a review point with a severity. Its points join the code review. The phase has `forbidsChanges`: Devyard fingerprints the worktree before and after the run, and adds a review point when it changed.

## Consequences

- One run costs little and shows over a few items whether its findings are real.
- A loop on blocking findings is a small change of the workflow file, not of the code.

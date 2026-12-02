# 0059. Retry an agent step after a rate limit or a provider error

Status: Accepted, amended by [0063](0063-name-the-error-of-a-failed-agent-retry-a-blocked-provider-and-run-the-step-again.md)

## Context

Devyard classifies the failure of an agent step (`auth`, `rate-limit`, `timeout`, `provider`, `runtime`, `agent`, ...), but only recorded the class: a step that hit a rate limit or an overloaded provider failed like any other, and the workflow sent the item to a person. kandev retries capacity errors with backoff, up to 11 times in 30 minutes. The runner of Devyard retries errors of a run three times within about a minute, then hands the item over, which is too short for a rate limit.

## Decision

- When an agent step fails with `rate-limit` or `provider`, the item stays in its phase and the runner runs the step again after a pause: 1 minute, doubling up to 15 minutes, with its own count that does not hand the item over.
- After 6 such failures in a row in one phase, the workflow treats the step as failed, as before. Any other result resets the count.
- Side steps follow the same rule; their pending action stays until the step runs.

## Consequences

- A rate limit or an outage of a provider of up to about an hour costs a pause, not a person.
- A step that keeps failing this way runs 7 times before a person sees it.

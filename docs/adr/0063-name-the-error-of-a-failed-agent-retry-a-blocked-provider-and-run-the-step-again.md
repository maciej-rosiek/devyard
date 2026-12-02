# 0063. Name the error of a failed agent, retry a blocked provider, and run the step again

Status: Accepted. Amends [0059](0059-retry-an-agent-step-after-a-rate-limit-or-a-provider-error.md)

## Context

An agent CLI can end with an error of its provider and no `.devyard/result.json`. The reason of the step then said only that the agent wrote no result and its exit code; the error was only in the log of the agent. A Cloudflare challenge in front of the provider answers 403 with a page "Attention Required! | Cloudflare". Its 403 made it an `auth` failure, which [ADR 0059](0059-retry-an-agent-step-after-a-rate-limit-or-a-provider-error.md) does not retry, and the workflow handed the item to a person, although the block was over minutes later. That person then had no way to run the failed step again without a text or a change of the workflow file.

## Decision

- An agent run reports the error that its log names, as one line: the last error of the run, an HTML page reduced to its title, at most 200 characters. When the agent wrote no readable `result.json` and the run reported an error, the reason of the step names the error and its class, for example "The agent stopped on an error of its provider: ...". The reason goes to the step, the note of the item and the handover message. The exit code is the reason only when the run reported no error.
- A 403 together with "Attention Required", "cloudflare" or "cf-ray" is a `provider` failure, checked before `auth`, so ADR 0059 retries it. A 401, an invalid key or an expired token stays `auth`.
- When the last step of an item is a failed agent step of a phase of its workflow, and the item waits in a person phase, the item page offers "Run the step again". It moves the item back to the phase of that step, without a text, and the runner runs it. It is the built-in action `run-failed-step-again`, like `redirect`; a workflow needs no change for it.
- The web app names a failure class in words ("The agent could not log in to its provider", "Error of the agent provider; Devyard retries") instead of the class name.

## Consequences

- A person sees the cause of a failed step on the step, the item and in the thread, without opening the log.
- A Cloudflare block of up to about an hour costs a pause, not a person. A permanent block runs 7 times before a person sees it.
- After 6 transient failures in a row, a run of the step again that fails the same way hands over at once: the count of ADR 0059 still sees the earlier failures.
- An agent outcome `failed` that no outcome of the phase maps takes its reason to the `otherwise` phase, instead of a note that the outcome belongs to another step.

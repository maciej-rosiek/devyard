# 0006. Questions in rounds, with hard limits

Status: Accepted

## Context

An agent that specifies an item asks questions. A chain of questions that depend on each other needs one round trip each, and each round trip can wait for hours. Some problems need a person at the keyboard, not another round.

## Decision

An agent phase can end with questions: the agent writes them into `questions.json`, with a recommended option and a confidence each, and reports how many rounds it still expects. The item page shows them as a form. Guards on the move set hard limits: rounds so far, questions per round and expected rounds. Past a limit, the item goes to a fallback phase where a person takes over in a local session. The agent can also pick that phase itself, for a problem a number cannot show.

## Consequences

- A wrong estimate of the agent cannot cause a stream of questions, because the limit does not depend on it.
- The limits live in the workflow file, so each team sets its own.

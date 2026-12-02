# 0027. A person sets the source status, and a source can take an estimate and pull request links

Status: Accepted. Amends [0016](0016-a-source-gets-only-finished-facts.md)

## Context

Some teams set the status of an issue by hand, because the status tells people outside the team what to do next, for example a tester. A phase of a workflow does not know when that is. Some teams also keep an estimate of the work that is left on the issue, and want a link to each pull request in the issue, as the place where reviewers and testers look.

## Decision

- A source adapter may list its statuses (`statuses`). The item page then shows the status of the source issue as a list, and a pick writes that status through the write-back. A workflow that leaves `sourceStatus` out of its phases leaves the status to people.
- An agent step may report `estimateHours` and `pullRequests` (`url`, `title`, and an optional `comment` in markdown) in `.devyard/result.json`. Devyard records them in an event, and the write-back sends an estimate when it changed and each pull request once. The item keeps what it sent.
- A plugin decides what to do with them. The `asana` plugin writes the estimate into a number field when the config names one. With `pullRequestComments: true` it writes one comment per new pull request: the `comment` of the step, or else the template of the config. The `linear` plugin ignores them.

This amends ADR 0016: a source can get a comment, only for a new pull request, and only when the team configures it. Questions, phases and rounds still stay in Devyard.

## Consequences

- How to estimate, and what a pull request comment says, are rules of the team, in its prompts.
- A plugin that has no place for an estimate or a pull request ignores the facts.

# 0012. Draft pull requests on a click

Status: Accepted

## Context

A code review on one laptop has no CI and no second reviewer, and the change never leaves the machine. Opening pull requests as soon as the gate passes pushes agent code before a person looked at it.

## Decision

A build step commits nothing. The code review phase shows the diff, the screenshots and the video first. The person action "Open draft pull requests" starts a side step: the agent runs the verify command of each changed repository, commits, pushes and opens a draft pull request per repository, with the evidence attached. The item stays in code review. After a later build round the same action pushes to the same pull requests.

## Consequences

- A person looks at every change before anything leaves the machine.
- The pull request brings CI and the review of the team.
- How to commit and name things is in the prompt of the team, which follows the conventions of each repository.

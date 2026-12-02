# 0028. Take over the open pull requests of an item

Status: Accepted

## Context

An issue often has open pull requests before Devyard starts on it: a person or an earlier session began the work. Devyard made a new branch, started from the spec, and never saw that work. A branch name does not always carry the issue key, but a pull request body links its issue, as most team rules ask. One issue can also have several pull requests in one repository: a stack, where each one has the branch of the one below it as its base, or separate lines of work.

## Decision

A workflow can name a `takeOver` phase, an agent phase. Before the first step of an item in the `start` phase, the runner asks the code host once for the open pull requests that link the source issue of the item or an issue it covers (`CodeHost.openPullRequestsLinking`). A pull request belongs to the issue that the first link to the source host in its body names.

- Pull requests of one repository where one stacks on another are one stack. The worktree of that repository is on the top branch. Commits go only to the top branch, so each pull request below keeps its own diff.
- When the item covers issues and the pull requests do not fit one worktree (two stacks in one repository), each stack goes to the covered issue that its top pull request links. That issue becomes its own item and leaves the covered issues: a person split the work that way when they opened the pull requests.
- When a repository still has two stacks, the one with the lowest pull request number stays, and each further stack becomes an item `<key>-pr<number>` with the same source issue. It shares the issue of the first item and writes nothing back to the source.
- A pull request of the `root` repository of the `script` executor gives the branch of the worktree itself.

With pull requests found, the item keeps them, moves to the `takeOver` phase, and its agent reads the diffs, the checks and the review comments, and reports an outcome that the workflow maps: back to the code review, on to the build with the work that is left, to a spec review, or to a person. A failed search posts a message and the item starts without a take-over.

## Consequences

- The executors take a branch per repository: `git-worktree` checks it out, and the `script` executor passes it with `{repositoryRefs}` and runs `attach` when a checkout is on another branch.
- `.devyard/item.md` lists the taken-over pull requests with their stacks, and the item page links them.
- The search runs once per item. A pull request opened later is not taken over.
- Before each step, the item drops the taken-over pull requests that are merged or closed (`CodeHost.closedPullRequests`), so a stack whose top was merged into the one below it works on the branch that is left.
- A branching stack (two pull requests on the same base branch of a third) keeps the newest one as its top.

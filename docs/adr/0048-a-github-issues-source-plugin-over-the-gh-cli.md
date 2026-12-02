# 0048. A GitHub issues source plugin over the gh CLI

Status: Accepted

## Context

Many teams keep their work as issues in the GitHub repositories of their code. A GitHub issue has no status field: it is open or closed, and teams mark the work in between with labels such as `in progress`. Devyard already calls the `gh` CLI for pull requests ([ADR 0042](0042-store-pull-request-facts-and-work-out-the-status-on-read.md)), so the machine that runs Devyard has `gh` signed in as a person.

## Decision

The `github` plugin reads and writes issues with the `gh` CLI, as the person `gh` is signed in as. It needs no token in the config and has no agent mode.

- The config names the repositories (`owner/name`). A watch can narrow them, and filter by labels, an assignee (`@me` for the person of `gh`), issue types and a GitHub search query.
- The plugin reads issues with `gh api graphql`, because `gh issue list` and `gh issue view` give neither the issue type nor the parent of a sub-issue. A poll is one search per repository. It writes with `gh issue edit`, `close`, `reopen` and `comment`.
- The statuses are `Open`, the `statusLabels` of the config in their order, and `Closed`. The status of an open issue is the last status label it has, else `Open`. Setting a status label adds it, removes the other status labels and reopens a closed issue. Setting `Closed` closes the issue as completed, or as not planned when the item was dropped. Archiving closes the issue by default.
- The `externalId` is `owner/name#number`, and the plugin proposes the item key from the name of the repository and the number, for example `ACME_WEB-12`, so that keys stay short and readable in branch names.
- `owner` is `you` when the person of `gh` is an assignee.
- An issue whose type is one of the `groupTypes` of the config, for example `Epic`, is a lane, like a goal of the Asana goals board, and no inbox entry. An issue in its tree, up to three levels below it, is in the lane of its nearest such ancestor. Otherwise, with `groupBy: milestone`, the milestone of an issue is its lane.
- A sub-issue whose parent is not of a group type has that parent as its `parentId`.
- `get` returns the body of the issue, and its comments apart, because the write-back of a description replaces the body.
- With `pullRequestComments`, each new pull request of an item gets one comment on the issue.

## Consequences

- A team with issues in several repositories lists them in one source. A poll runs one paged search per repository, of at most 500 open issues each.
- The plugin reads three levels of ancestors. A lane further up is not found.
- A status label must exist in the repository, or the write fails with the error of `gh`.

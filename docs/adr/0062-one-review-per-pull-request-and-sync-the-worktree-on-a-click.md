# 0062. One review per pull request, and sync the worktree on a click

Status: Accepted

## Context

An item can have several open pull requests: one per repository, or a stack in one repository that it took over ([ADR 0028](0028-take-over-the-open-pull-requests-of-an-item.md)), where the worktree is on the top branch. The Changes tab showed one diff per checkout against the default branch, so a stack was one diff, and the review guide ([ADR 0061](0061-a-review-guide-of-the-changes-on-request.md)) covered every pull request at once. A reviewer approves pull requests one by one.

Devyard fetches a repository only when it checks it out, and never brings commits of the pull request into the worktree. A commit that someone pushed from outside Devyard (a person, a suggestion accepted on the code host) is in the pull request but not in the worktree: the review does not show it, and the next push of an agent fails.

## Decision

- The Changes tab lists the reviews of an item: one per open pull request whose repository has a checkout, then "Not published" for the checkouts without a pull request on their branch, then "All changes", the diff of every checkout against the default branch as before. An item without a pull request has only "All changes".
- A review is a diff range per checkout: from the merge base with the base branch of the pull request (`origin/<base>`, the default branch when Devyard opened it) to its head. The pull request on the branch of the worktree reads the worktree, uncommitted work included. A pull request lower in a stack reads its head commit, fetched into the clone, so its review shows only its own changes and the worktree stays as it is.
- The Files view, the importance sort and the guide follow the review. Each review has its own guide, its own out-of-date check and its own "Update the guide".
- Devyard compares the head commit of the pull request on the branch of the worktree with the worktree. When the head is not in the clone, it fetches `origin`, at most once a minute per checkout; a fetch moves remote refs only. The review then says one of: the same, ahead (commits not pushed yet), behind (commits only in the pull request), or diverged.
- Behind offers "Sync the worktree": a fast-forward to the head of the pull request. Devyard refuses it while an agent works on the item, while the worktree has uncommitted changes to tracked files, and when the two diverged. A diverged worktree is left to an agent step or a person, who merge.

## Consequences

- A stack of two pull requests gives two reviews, each with only its own diff and guide.
- The worktree changes only on a click and only by a fast-forward, so no work is lost.
- The pull request facts come from the 5-minute poll ([ADR 0053](0053-show-each-pull-request-on-the-card-and-observe-them-without-a-trigger.md)), so a push from outside shows within that time.
- A pull request of a repository that the item has no checkout of gets no review.

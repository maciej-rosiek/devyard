# 0041. Remove the worktree of an archived item, but never unsaved work

Status: Accepted, supersedes the worktree part of [0014](0014-archive-settled-and-dropped-items.md)

## Context

[0014](0014-archive-settled-and-dropped-items.md) kept everything of an archived item, the worktree too. On a busy team each item kept a full checkout of every repository forever, and the executor `root` only grew. `Executor.release` existed but had no caller, and the `git-worktree` executor deleted the item folder with `rmSync` even when it had skipped `git worktree remove` because the bare clone was missing. That would have deleted uncommitted work without a check.

## Decision

- A cleanup pass in `serve` (not in `--view-only`) runs at start and once an hour. It removes the worktree of each item that was archived at least `limits.removeWorktreeAfterDays` ago (7 by default, `0` turns it off).
- `release` checks before it removes anything and returns the reason when it keeps the worktree. A checkout is kept when it has uncommitted or untracked changes, or a commit that no branch or remote branch holds. The `git-worktree` executor also keeps it when the bare clone of its repository is missing, and the `directory` executor always keeps its folder, since it is not in git.
- A kept worktree shows its reason on the item page. A person can remove it there after a confirmation; that removal is forced.
- Only the worktree goes. The item, its steps, messages, runs folder and attachments stay. The design mock boards are copied to `<runs>/_mocks/<item id>/` first, and the item page shows them from there.
- Restoring an item whose worktree was removed makes the worktree again on the branch of the item.

## Consequences

- Ignored files (`node_modules`, build output) do not keep a worktree; they go with it.
- A worktree that a person keeps working in after the archive stays as long as it has changes.
- A `script` executor's `remove` command runs only after the same checks.

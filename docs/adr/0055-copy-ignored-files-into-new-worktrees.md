# 0055. Copy ignored files into new worktrees

Status: Accepted

## Context

A developer's checkout holds files that git ignores but the build needs: `.env`, `.env.local`, local certificates, a local config. The `git-worktree` executor makes the worktree of an item from a bare clone in `root/.cache/`, so a fresh worktree has none of them, and builds and gates fail there. Devyard has no local checkout of a repository of its own to take them from.

## Decision

- A repository in `team.yaml` takes `copyFiles`, a list of paths relative to the repository, and `copyFrom`, the local checkout to copy them from (absolute, or relative to the team folder). `copyFiles` needs `copyFrom`.
- The config check rejects a path in `copyFiles` that is absolute or has a `..` segment. No globs.
- When the `git-worktree` executor makes the worktree of a repository for an item, it copies each listed file that exists as a regular file in `copyFrom` and does not exist in the worktree, creating its folders. It never overwrites, and it checks again that source and target stay inside their folders.
- The `script` and `directory` executors do not copy; a script makes its own worktree and can copy there.

## Consequences

- A change of a file in the checkout reaches only the worktrees made after it.
- Copied files that git ignores do not count as unsaved work when Devyard removes the worktree ([0041](0041-remove-the-worktree-of-an-archived-item-but-never-unsaved-work.md)). A listed file that git does not ignore shows as an untracked change, keeps the worktree and can end up in a commit of the agent, so `copyFiles` lists only ignored files.
- The checkout must be readable by the user that runs Devyard. Secrets in the copied files reach the worktree and so the agent; the sandbox of a step decides what the agent can send out ([0045](0045-run-steps-in-a-sandbox-with-the-credentials-of-their-phase.md)).

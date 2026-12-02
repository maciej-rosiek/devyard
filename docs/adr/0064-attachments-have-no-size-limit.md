# 0064. Attachments have no size limit

Status: Accepted. Amends [0038](0038-attachments-on-every-message-and-the-agent-reads-them.md)

## Context

[ADR 0038](0038-attachments-on-every-message-and-the-agent-reads-them.md) refused a file larger than `limits.attachmentMegabytes`, 25 MB by default, in the web app and on the server. A person who wanted to give the agent a zip of a design export of more than 25 MB could not attach it, and had to raise a team setting first. Devyard runs for one team on its own machine, and the files land in its runs folder, so the limit protected little.

## Decision

- A person can attach a file of any size. The web app uploads it, and the server writes it to the runs folder from the uploaded body, without a second copy in memory.
- The setting `limits.attachmentMegabytes` is gone, and the settings API no longer reports it. A team config that still sets it loads; Devyard ignores the key.

## Consequences

- A large export, a video or a log uploads like a screenshot.
- The server still holds one upload in memory while it parses the multipart body, so a file of several gigabytes needs that much memory. Node ends a request that takes longer than 5 minutes, which bounds an upload over a slow link.
- The runs folder grows with the files, and each agent step copies the files of its item into its worktree, as before.

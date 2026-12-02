# 0038. Attachments on every message, and the agent reads them

Status: Accepted, amends [0004](0004-the-agent-talks-through-files.md); its size limit is removed by [0064](0064-attachments-have-no-size-limit.md)

## Context

A person often explains a problem best with a screenshot, a log or a document. The thread, the answers to questions, the requested changes, the agent drawer, a new item and an archive note took text only, so the person described the screenshot in words, and the agent never saw it.

## Decision

- Every input where a person writes to Devyard is one composer: a text box with an attach button for several files of any type, paste of images and files from the clipboard, and drop of files on it. A pasted screenshot gets a name such as `screenshot-20261112-143005.png`.
- A file uploads as soon as it is added (`POST .../attachments`, multipart), and the message, the action or the chat turn sends the ids. A message may be attachments only where the text is optional. A file larger than `limits.attachmentMegabytes` (25 by default) is refused.
- Devyard keeps each file in the runs folder: an upload for an item in `<runs>/<organization>/<team>/<item>/attachments/<id>/`, any other in `<runs>/<organization>/<team>/_attachments/<id>/` until a message, an item or a chat takes it. The `attachments` table holds the name, the media type, the size, the path and what it belongs to. An upload that nothing took is deleted a day later, at the next start.
- A message takes the files of its own team only, and only new ones.
- Before an agent step, Devyard copies the attachments of the item into `.devyard/attachments/<message id>/` of the worktree (`item/` for the files of the new item and of an archive note), and `thread.md` lists each file under its message, with its media type and size, after one sentence that tells the agent to look at each image and read each file before it acts on the message. The context file of the agent drawer lists the files of each chat turn the same way, and on an item also the files of the item and of each thread message, with their paths in the runs folder.
- The thread, the item page and the agent drawer show images as thumbnails that open full size, and other files as chips that download.
- Attachments never go to the source ([ADR 0016](0016-a-source-gets-only-finished-facts.md)).

## Consequences

- The agent sees what the person sees. A coding agent that reads images understands a screenshot directly.
- The runs folder grows with the files. Archiving an item keeps them, as it keeps the steps.
- A prompt of a team names `.devyard/attachments/` where it describes `thread.md`, so the agent knows to open the files.

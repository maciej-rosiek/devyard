# 0070. A drawer conversation is one agent session

Status: Accepted, amends [0018](0018-agent-drawer-with-proposals.md); amended by [0075](0075-the-agent-worker-is-the-session-host.md): every profile has a session

## Context

The agent drawer ([0018](0018-agent-drawer-with-proposals.md)) answers each message with a fresh headless run. Each run starts the agent cold, reads a context file with the whole chat again and pays for it again, and a second message is refused while the agent still answers. A person cannot stop an answer.

The session port ([0067](0067-a-session-host-keeps-an-acp-agent-open-behind-a-session-port.md)) keeps an agent open between turns. A conversation may sit for days, so a host per chat that lives as long as the chat would hold an agent process, its MCP servers and its memory for nothing.

The alternatives for a message sent while the agent answers:

- **Refuse it**, as today. The person waits and sends again.
- **Steer** the running turn with it. The answer in flight would mix two questions, and the drawer would have one reply file for two messages.
- **Queue it** as the next turn. The host already queues prompts.

The alternatives for the next message after the first:

- **The team prompt again**, rendered for the new turn. It repeats the instructions the session already has.
- **A short prompt of Devyard** with the message, its attachments, the files of the turn, and a pointer to the refreshed context file when the facts changed.

## Decision

- When the runtime of the chosen profile has a session (`sessionFor(kind)`), a drawer conversation is one session. The first message opens it with the team prompt (`chat-item.md` or `chat-board.md`) and the full context file, as before. Each next message is a `prompt` on the same session with a short prompt of Devyard: the message, its attachments, and the reply and proposal files of the turn. Devyard compares the facts of the context (the context without the chat) with the last turn, and names the refreshed context file only when they changed.
- The agent still answers through files: the reply and the proposal of each turn are read from its turn folder, as before.
- A message sent while the agent answers is queued as the next turn. Its answer is placed after its own message. A person can stop the running turn (**Stop**, a `cancel`); a queued message then runs.
- Lifetime: Devyard keeps no host alive for a conversation. The host ends after its idle limit. The chat keeps `session.json` with the runtime, the profile, the model and the effort, the session id, the log and the process group of the last host, and the turns that wait for an answer. On the next message Devyard attaches to the host when it still runs, else opens a new host that resumes the session, else (no session id, a profile that cannot resume, or a resume that fails before the session opens) opens a fresh session with the full context. A message that a host which just ended never took is sent again the same way.
- Each host has its own folder `sessions/<n>/` in the chat folder, with its log and `control.jsonl`.
- After a restart, Devyard attaches to the hosts of chats with waiting turns and writes their answers when they end. A turn whose host ended while Devyard was down gets the reply file if the agent wrote one, else a note.
- Archiving an item, also by a merge into another item, closes the session of its chat; the host stops its agent and its process group.
- A runtime without a session works as before: one run per message, and a second message is refused while one runs.

## Consequences

- A follow-up costs only its own tokens and the cache of the session, not a cold start with the whole chat.
- Another profile closes the old session and opens a fresh one with the full context. Another model or effort of the same profile closes the host and resumes the session in a new host with the new command line.
- Drawer turns are still not steps: they have no usage rows, so the Runs page, the scores and the usage dashboard do not count them, as before. The log of each host holds the tokens and the cost of its turns.
- Open points:
  - A message that reaches a host in the moment it ends after a turn was taken is lost with a note; the person sends it again.
  - A turn the agent starts on its own is not shown in the drawer.
  - The drawer has no way to clear a chat, so nothing closes a board chat before its idle limit.

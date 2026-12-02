# 0018. Agent drawer with proposals

Status: Accepted, amended by [0070](0070-a-drawer-conversation-is-one-agent-session.md)

## Context

A person often does not know which action fits until they talk about it: a question about the board, a new item from loose requirements, an item that goes in the wrong direction. A form per action cannot do the research that the answer needs.

## Decision

The web app has an agent drawer. On an item page it is a chat about that item; on the board it is a chat about the team. Each message is one headless run of the agent of the developer, with the prompt `chat-item.md` or `chat-board.md` of the team. The agent changes no file. It can write a proposal: start a new item, or redirect an item with a new title, description and repositories. A person applies the proposal with one click.

## Consequences

- Every change is still a click of a person.
- A redirect posts the new direction as a message and moves the item to the first agent phase with `takeItemChanges`, with its round counter reset. That phase takes the new title, description and repositories from its result. The branch keeps its first name.

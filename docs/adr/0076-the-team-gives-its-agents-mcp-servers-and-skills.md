# 0076. The team gives its agents MCP servers and skills

Status: Accepted; the missing OAuth login is amended by [0078](0078-devyard-keeps-the-oauth-logins-of-mcp-servers.md). Extends [0073](0073-the-hosted-agent-is-the-only-agent-runtime.md), [0074](0074-a-team-declares-its-model-providers-and-devyard-keeps-the-provider-logins.md) and the sandbox of [0045](0045-run-steps-in-a-sandbox-with-the-credentials-of-their-phase.md)

## Context

With the CLIs of the vendors, a team got two things from Claude Code that the hosted agent of [0073](0073-the-hosted-agent-is-the-only-agent-runtime.md) does not have: the tools of MCP servers, such as the tools of a tracker that its prompts use with a personal token, and skills, folders with a `SKILL.md` that the agent reads when a task matches. pi-durable has neither an MCP client nor a skills loader. It has deferred tools, which the model is not offered until it loads them, and a `tool_search` tool that loads them, meant for large tool sets such as those of an MCP server.

The alternatives were:

- An MCP server or a skill per agent profile or per phase. Least privilege per phase, but every profile and phase repeats the list, and the prompts of a team already assume the tools everywhere.
- Every MCP tool offered to the model up front. Simple, but a tracker server has dozens of tools, and their schemas would fill every request.
- A rule by size, small servers up front and large ones deferred. Two behaviours to explain, and a server that grows past the line changes how the agent finds its tools.
- Skills inlined into the system prompt. Every request pays for every skill.

## Decision

- **The team declares them in `team.yaml`.** `mcpServers` lists servers with a `name`, a `transport` (`stdio` with `command`, `args` and `env`, or `http` with `url` and `headers`), an optional `token` (a `command` or an `env` variable, as for providers) that goes into `Authorization: Bearer`, a `tokenHeader` or, for `stdio`, the variable `tokenEnv`, and an optional allow-list `tools`. `${NAME}` in a command, an argument, an address or a value is a variable of the environment of the agent, so no secret lives in the team folder. `skills` lists folders of skills, relative to the team folder.
- **Every agent run of the team gets them.** The seed copies them into each profile, as it does a declared provider ([0074](0074-a-team-declares-its-model-providers-and-devyard-keeps-the-provider-logins.md)), and the worker gets them as `--agent-tools <json>`: steps, side steps, the drawer, the scorers, the tuner, the review guide and the source agent runs. No profile or phase changes.
- **The worker is the MCP client.** It connects to every server with the client of the official MCP SDK before the first turn, in parallel, within a minute, lists the tools, and registers each one as a pi-durable tool `mcp__<server>__<tool>` (at most 50 characters, the limit of the `claude-code` provider; a longer name ends in a hash). It closes every client when it ends; a `stdio` server runs in the process group of the worker and ends with it.
- **Every MCP tool is deferred.** The worker installs `tool_search` when a server has tools, and a section of the system prompt names each server and its count of tools. One rule for every server.
- **A server that fails does not fail the run.** A server that does not start, does not answer, or misses a variable or its token gives a `message` line that names the server and the error, and the run goes on without its tools. A missing tool is a problem the agent can report; a failed step for a tracker that is down would block work that may not need it.
- **MCP tool calls are not replayed.** They keep the default replay policy of pi-durable, `unsafe`: a call that a crash or a stop cut off ends with an `interrupted` error result on a resumed session, and is never run twice, since it can change something outside the worktree.
- **Skills are listed, not inlined.** The worker finds the skills of the team folders, and of `.claude/skills/` and `.agents/skills/` of the worktree and of each repository in `repos/`, reads `name` and `description` from the front matter of each `SKILL.md`, and lists them with the path of the file in a section of the system prompt, which tells the agent to read the file before a task that matches.
- **A container sees them.** A `stdio` server runs inside the container; an `http` server goes through the egress proxy, so its host must be in `allowedHosts`. Devyard mounts each skill folder of the team read-only at its own path.

## Consequences

- A team that moved from Claude Code keeps its MCP tools and its skills, for every agent, with one block in `team.yaml`.
- Every run pays the start of each server, also a run that does not use it; a slow `npx` server delays the first turn up to the minute of its timeout.
- Using an MCP tool costs one more model call, the `tool_search`. A loaded tool stays offered for the rest of the session.
- Least privilege per phase does not cover MCP tools: every phase gets every server. A phase in a container reaches an `http` server only when its sandbox profile allows the host.
- No OAuth login for MCP servers: a server that needs one takes a token from a command or a variable. A `stdio` server gets its token once at its start; a token command that expires within a run needs an `http` server, which gets the current token with each request and a new one after a 401.
- A Claude Code `.mcp.json` of a repository is not read; the team declares its servers.

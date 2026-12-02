# 0079. The worker keeps its variables from the tools of the agent

Status: Accepted. Extends [0074](0074-a-team-declares-its-model-providers-and-devyard-keeps-the-provider-logins.md), [0076](0076-the-team-gives-its-agents-mcp-servers-and-skills.md) and [0078](0078-devyard-keeps-the-oauth-logins-of-mcp-servers.md); the boundary stays the sandbox of [0045](0045-run-steps-in-a-sandbox-with-the-credentials-of-their-phase.md)

## Context

Devyard starts the agent worker with its own environment, and the `bash` tool of pi-durable and the `stdio` MCP servers inherited the environment of the worker. So a variable that only the worker reads was there for the agent to read with `env`: the `token: { env }` of a provider or an MCP server ([0074](0074-a-team-declares-its-model-providers-and-devyard-keeps-the-provider-logins.md), [0076](0076-the-team-gives-its-agents-mcp-servers-and-skills.md)), the `clientSecret` of an MCP OAuth app ([0078](0078-devyard-keeps-the-oauth-logins-of-mcp-servers.md)), and `AGENT_LOGINS_FILE`. An agent that prints its environment while it debugs a build puts these secrets into the log of the step and into the conversation with the model.

The alternatives were:

- **Remove the variables from the environment of the worker.** The worker needs them for every request and every refresh, and `claude -p` of `claude-code` and the token commands inherit its environment.
- **Pass the agent an allow-list of variables.** The project of the agent needs variables that Devyard cannot know (`PATH`, toolchains, the credentials of a sandbox profile), so a list would break builds.
- **Remove every variable that looks like a secret, or every key of pi-ai.** Devyard cannot tell the key of the model from a key the project needs, such as the `AWS_*` of a sandbox profile, and pi-ai has no public list of the variables of its providers.

## Decision

- **The worker holds back the variables of the worker.** `bash` and every program it starts run with the environment of the worker without them, and so do the `stdio` MCP servers. The worker itself, the providers, the token commands, the OAuth refresh and `claude -p` keep the whole environment.
- **The config names them.** A variable of the worker is: the `env` of `token` of every provider and MCP server of the team, and of `oauth.clientSecret`; every `${NAME}` in `url`, the values of `headers` and `oauth.clientId` of an `http` MCP server; `AGENT_LOGINS_FILE` and `AGENT_LOGINS_DEVELOPER`; and the names in `workerVariables` of `team.yaml`, for what Devyard cannot see, such as a variable that only a token command reads or the API key of a built-in provider. The seed computes the list per profile, and the worker takes it as `--worker-variables`.
- **A `stdio` server gets what it names.** Its `env`, with `${NAME}` taken from the whole environment, and its token in `tokenEnv`, but no other variable of the worker. A `${NAME}` in `command`, `args` and `env` of a `stdio` server does not make a variable of the worker, since it is often `HOME` or `PATH`.
- **Not a boundary.** On the `host` sandbox the agent runs as the user of Devyard and can still read the files of the user and `/proc/<pid>/environ` of the worker. The boundary is the `container` sandbox of [0045](0045-run-steps-in-a-sandbox-with-the-credentials-of-their-phase.md), where there is only the credentials of the phase and the logins of the developer of the item to read.

## Consequences

- `env` in `bash` no longer shows the secrets of the worker, and a program that the agent starts does not inherit them.
- A new place in the config that names a variable for the worker adds it to the list; a new tool of the agent that starts a process takes the environment of the agent, not that of the worker.
- A project that needs the same value as the worker gets it under a name of its own, for example as a credential of the sandbox profile.
- The API keys of the built-in providers stay in the environment of the agent unless `workerVariables` lists them.

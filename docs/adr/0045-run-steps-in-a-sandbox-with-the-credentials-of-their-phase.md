# 0045. Run steps in a sandbox, with the credentials of their phase

Status: Accepted, supersedes [0009](0009-agents-run-without-a-sandbox-for-now.md); the `sandbox.args` of an agent profile are superseded by [0073](0073-the-hosted-agent-is-the-only-agent-runtime.md)

## Context

The agent profiles turn the permission checks of each CLI off. The agent ran as the developer, with the whole home folder, every credential and the network. A prompt injection in an issue, a comment or a dependency could read or change anything the developer can. That was acceptable for the author on their own machine, not for other people or a shared server. A team still needs access to its own services, and a developer's scripts often act as the developer.

## Decision

- **One seam to run a command.** A `Sandbox` port wraps the command line of an agent or a gate command for the environment of an item. The agent process and the gate go through it, with one adapter per kind and a registry. `host` is the default: the command runs on this machine, optionally behind a wrapper (`agentWrapper`, `gateWrapper`, for example `srt`). `container` runs each command in a Docker or Podman container that sees only the worktree, its step folder, the credential files and a cache volume.
- **Least privilege per phase.** A team defines sandbox profiles; a phase, a command phase or a side step names one with `sandbox:`, else the team default applies. A profile lists the hosts the step may reach, the credentials it gets, and a settings file for the CLI's own sandbox, which an agent profile passes with `sandbox.args`.
- **Network by allow-list.** For a container with `allow-list`, Devyard puts the step on an internal network whose only way out is an egress proxy container for that allow-list. The proxy allows `CONNECT` and plain HTTP to the listed hosts and refuses the rest with 403. No route exists around it.
- **Credentials are kept by Devyard, simply, for now.** A file in the data folder, readable only by the Devyard user, holds values per team and per developer; `devyard credentials` sets them from stdin. One function, `credentialsFor(team, developer, profile)`, gives a step the variables and files its profile names, and fails the step when one is missing. Proxy injection, masking and short-lived tokens can replace that function later without touching the runner.
- **Publish from the host.** The draft pull requests open from the host through the code host port, so a step needs no push token.
- **An environment per item** is two commands of the team, `environment.up` and `environment.down`. What `up` prints reaches the agent as `.devyard/environment.md`.
- The web app shows **Agents run unsandboxed** while a team uses `host`, with the profiles that turn the permission checks off.

## Consequences

- A step in a container needs an image with the agent CLIs and the toolchain of the team, and the CLI needs an API key as a credential, since the logins of the machine are not inside.
- A tool that ignores `HTTPS_PROXY`, or speaks another protocol than HTTP (a database, gRPC without a proxy), reaches nothing under `allow-list`. Such a step uses `network: host`, or a later SOCKS allow-list.
- A credential reaches the step as a value: a prompt injection can use it against the allowed hosts. Proxy injection and masking are the later answer.
- A crash of Devyard can leave a step container running; it carries the label `devyard.run`.

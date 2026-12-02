# 0074. A team declares its model providers, and Devyard keeps the provider logins

Status: Accepted. Extends [0073](0073-the-hosted-agent-is-the-only-agent-runtime.md) and the credentials of [0045](0045-run-steps-in-a-sandbox-with-the-credentials-of-their-phase.md)

## Context

[ADR 0073](0073-the-hosted-agent-is-the-only-agent-runtime.md) made the hosted agent the only runtime, with one registry of providers in the code: the built-in providers of pi-ai and `claude-code`. Teams also reach models in two ways that registry did not cover:

- A company LLM gateway in front of several vendors. It speaks the API of OpenAI (Responses, Chat Completions) or of Anthropic on an address of the company, lists its models at `/models` with a vendor prefix, and takes a short-lived bearer token that a command of the company prints and that expires after about an hour.
- A subscription with an OAuth login, such as GitHub Copilot. pi-ai runs the device code login and the refresh, but keeps the credential in a `CredentialStore` that the app supplies; without one it forgets the login when the process ends, and each agent run is a process of its own.

The alternatives were:

- A provider module of the team, loaded from the team folder, as [0072](0072-a-hosted-agent-on-pi-durable-as-one-more-runtime.md) once allowed. Each team writes and keeps TypeScript against an experimental library, for what is a base URL, a protocol and a token.
- An API key in the environment for the gateway. The token expires within the hour, so a long run fails, and nothing renews it.
- The `auth.json` of pi-ai in the home folder, or the login of a vendor CLI. Not per developer, not in the data folder of Devyard, and not in a container.

## Decision

- **A team declares providers in `team.yaml`.** A `providers` entry has an `id`, an `api` of pi-ai (`openai-responses`, `openai-completions` or `anthropic-messages`), a `baseUrl`, a `token`, and `models`: `discover` (`GET <baseUrl>/models`, filtered by `modelPrefix`) or a list with context window, output limit, thinking and price. A profile names it as `provider`. The seed copies the declaration into each profile that names it, and Devyard passes it to the worker as `--declared-provider <json>`; the worker builds it with `createProvider` of pi-ai. Nothing in the code knows a gateway: one gateway with several vendors is several declarations on the same address, split by `modelPrefix` and `api`.
- **The token is a command or a variable.** `token.command` runs where the worker runs, also inside a container; the worker keeps its output in memory for `refreshMinutes` (default 50), and runs it again when an answer of the provider is a 401, then sends the request once more. `token.env` names a variable. The token never reaches a file or the log.
- **The seed checks every profile.** A `provider` that is neither built in, `claude-code`, a provider of the team nor a test provider fails the seed with the names it could have been.
- **Devyard keeps the provider logins.** `provider-logins.json` in the data folder, mode 600, holds one pi-ai credential per provider for everyone, and per developer one that wins over it, like the credentials of [0045](0045-run-steps-in-a-sandbox-with-the-credentials-of-their-phase.md). `devyard login <provider> [--developer <user>]` runs the login of pi-ai for any provider with an OAuth login, printing the address and the code; `devyard logout` removes it. The file implements the `CredentialStore` of pi-ai, so pi-ai refreshes an expired token and writes it back.
- **The worker finds the logins through two variables.** `AGENT_LOGINS_FILE` and `AGENT_LOGINS_DEVELOPER`. On the host they name the file of the data folder and the developer of the item. In a container Devyard writes only the logins of that developer to a file next to the credential files of the step, mounted read-only; a refresh there lasts for the run.
- **A stored choice that the profile does not offer falls back.** An effort outside the profile or pi-ai becomes the default effort; a model that the provider does not know becomes the default model, in the worker (`--fallback-model`), which says so in the log. The settings dialog shows the fallback.

## Consequences

- A gateway, LiteLLM, vLLM or Ollama is configuration, not code. A protocol other than the three APIs, or a quirk that needs the `compat` flags of pi-ai, still needs code.
- A discovered model has the defaults of its provider for context window, output limit, thinking and price, since `/models` says nothing of them; a team lists its models to set them, else the cost of a step is 0.
- The token command must exist where the worker runs: in the image of a container sandbox, with its own login as a credential of the sandbox profile.
- Logins are per Devyard user and developer, not per team. The settings dialog shows whether a provider is set up for the developer who opens it, and offers **Log in** for a provider with a login, as that developer; the server runs the login while the person enters the code. A login that asks more than an optional domain needs the command.
- Workers change the file under a lock file next to it, so concurrent refreshes do not lose a change. A read-only folder, as in a container, has no lock.
- A provider that rotates its refresh token at each refresh loses the rotation that a container run made, and its next host run needs a new login. Copilot does not rotate it.

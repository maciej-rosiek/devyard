# 0078. Devyard keeps the OAuth logins of MCP servers

Status: Accepted. Amends [0076](0076-the-team-gives-its-agents-mcp-servers-and-skills.md), whose "no OAuth login for MCP servers" it replaces; extends the provider logins of [0074](0074-a-team-declares-its-model-providers-and-devyard-keeps-the-provider-logins.md)

## Context

[0076](0076-the-team-gives-its-agents-mcp-servers-and-skills.md) gave the worker MCP servers with a token from a command or a variable, and no OAuth login. Some remote MCP servers accept only an OAuth access token: the MCP authorization of the protocol, with the authorization code flow and PKCE, a `resource` parameter, discovery through the protected resource metadata (RFC 9728) and the authorization server metadata (RFC 8414), and either a client that the server registers on its own (dynamic client registration) or an app that an admin registered, with a secret and a fixed redirect address on `localhost`. Its access token lasts about an hour, and a refresh token renews it. A token command would have to be a small OAuth client of its own, per team, that keeps the refresh token somewhere.

The alternatives were:

- **A token command per team.** Every team writes and keeps an OAuth client, and its refresh token lives outside Devyard, not per developer, not in a container.
- **The `authProvider` of the MCP SDK on the transport.** The transport refreshes after a 401 by itself, but outside any lock: two workers of one developer refresh at once, and with a server that rotates its refresh token one of them loses the login.
- **Logins in a file of their own.** A second file, a second lock and a second copy for the container, for what is the same thing as a provider login: a token pair per developer.

## Decision

- **An `http` server declares `oauth`.** `clientId` and `clientSecret` (a `command` or an `env` variable) of a registered app, or neither for dynamic client registration; `callbackPort`, the port of the redirect address `http://localhost:<port>/callback` (8739 by default); and an optional `scope`. `oauth` and `token` exclude each other.
- **The login is the flow of the MCP SDK.** `devyard login mcp:<server> [--developer <user>] [--team <team>]` and **Log in** in the settings dialog run `auth()` of the SDK with a client provider of Devyard: discovery, registration when needed, the address to open, then the code from a listener on `127.0.0.1:<callbackPort>` that runs during the login only and checks the `state`, and the exchange with the `resource`. Neither opens a browser: the command prints the address, the dialog shows it.
- **The login lives in `provider-logins.json`.** One entry per developer, as the provider logins, in the shape of an OAuth login of pi-ai (`access`, `refresh`, `expires`) with the issuer and a registered client next to it, under `mcp:<url>`, the address as `team.yaml` writes it. The address, not the name, says which server: two teams that name different servers alike get two logins, and two teams with one server share one. The secret of the app stays where the team names it, never in the file.
- **The worker refreshes under the lock.** The worker sends the access token of the developer of the item, from the logins file that it gets already ([0074](0074-a-team-declares-its-model-providers-and-devyard-keeps-the-provider-logins.md)). A minute before the token expires, and after a 401, it refreshes it inside the change of the file under its lock, with the refresh of the SDK, and writes it back; a worker that finds a token newer than the one that failed uses it. It is the token source of [0076](0076-the-team-gives-its-agents-mcp-servers-and-skills.md), so the retry after a 401 is the one that a token command has.
- **No interactive flow in the worker.** Without a login, or when the refresh fails for good, the server does not start, as any server that fails: a `message` line names it and says to run `bin/devyard login mcp:<server>`.

## Consequences

- A team adds an MCP server with an OAuth login in `team.yaml`, and each developer logs in once, from the shell or the settings dialog.
- The redirect address is on `localhost`, so the browser of the login runs on the machine of Devyard, and the callback port must be free while the login runs; two logins on one port at once fail with a message that names the port.
- In a container, the logins reach it in the read-only copy of [0074](0074-a-team-declares-its-model-providers-and-devyard-keeps-the-provider-logins.md); a refresh there lasts for the run, and a server that rotates its refresh token needs a new login after a container run refreshed it. The host of the authorization server must be in `allowedHosts`, and the variable of the secret a credential of the profile.
- `devyard login` lists the MCP logins next to the provider logins, by their keys.

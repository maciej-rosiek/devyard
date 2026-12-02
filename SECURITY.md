# Security

## Report a vulnerability

Report it privately through [GitHub's private vulnerability reporting](https://github.com/maciej-rosiek/devyard/security/advisories/new), not in a public issue. Say what is affected, how to reproduce it and what an attacker gains.

## What Devyard runs

Devyard runs coding agents and gate commands that execute code from the repositories and prompts of a team.

- By default they run on the machine of Devyard, as the user that started it (the `host` sandbox), with that user's files, network and credentials. Run Devyard this way only on a machine and with repositories you trust.
- A team can run them in containers with a network allow-list and only the credentials each phase needs. See [Sandbox](docs/configuration.md#sandbox).
- The web app has no login yet (`DEVYARD_AUTH=off`: one local user who owns everything). `serve` binds `127.0.0.1` by default; keep it there, or put it behind an authenticating proxy. Do not expose it to a network you do not trust.

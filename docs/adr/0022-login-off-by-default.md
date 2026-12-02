# 0022. Login off by default

Status: Accepted

## Context

A developer runs Devyard on their own machine ([0009](0009-agents-run-without-a-sandbox-for-now.md)). A login there is friction with no gain. A shared server later needs a real login.

## Decision

Login is off by default: one user, `local`, owner of every organization. The `Authenticator` interface is the seam for OIDC. Roles and tenancy are real already: every query filters by the team of the path and the role of the user.

## Consequences

- Turning on a login changes only the authenticator.
- `DEVYARD_AUTH` accepts only `off` until OIDC exists.
- Without a sandbox and a login, Devyard must not be reachable from other machines.

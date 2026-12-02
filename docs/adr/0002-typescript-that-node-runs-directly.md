# 0002. TypeScript that Node runs directly

Status: Accepted

## Context

The ports are interfaces, and their adapters are written by people who did not write the core. A typed contract catches a wrong adapter before it runs. A build step for the server adds a second thing to keep in sync.

## Decision

The server is TypeScript. Node 22.18 or newer runs the `.ts` files directly, with type stripping. `tsc` only checks the types. The web app is built with Vite+ ([0021](0021-react-web-app-with-vite-plus.md)).

## Consequences

- `bin/devyard` runs the source with no build.
- The code uses only erasable TypeScript syntax: no enums, no namespaces, no parameter properties.
- Node 22.18 is the minimum version.

# 0021. React web app built with Vite+

Status: Accepted

## Context

A board, an item page, an inbox, a usage dashboard and a settings dialog do not fit a few plain script files.

## Decision

The web app is React with TanStack Query and Router, Tailwind, Base UI, Recharts and `marked`, built and tested with Vite+. The tests of the server run through Vite+ too. `pnpm dev:web:fixtures` runs the app on sample data, without a server.

## Consequences

- One tool for build, lint, format and tests.
- Every library has a permissive license (MIT or Apache 2.0).
- `serve` serves the built app from `web/dist/`, so a run needs `pnpm build:web` first.

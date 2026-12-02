# AGENTS.md

Devyard runs coding agents on a team's work items through workflows defined in YAML files, and stops where a person must decide.
TypeScript on Node 22.18+, a pnpm workspace: the Hono API and the engine in `apps/server/`, the React web app in `apps/web/`, the homepage in `apps/site/`, the documentation website in `apps/docs/`. Node runs the `.ts` files directly.

## Commands

| Command | Use |
| --- | --- |
| `pnpm verify` | Type check, lint, server tests, web tests, web build, docs build. Run it before you finish. It must pass |
| `pnpm check` | Type check of the server, the web app, the acceptance tests and the docs config |
| `pnpm test` | Server tests. `pnpm test:web` for the web app, `pnpm test:e2e` for the acceptance tests (not in `verify`) |
| `pnpm lint` | Lint |
| `npx vp fmt` | Format |

More scripts, the test helpers and the Postgres tests: [docs/development.md](docs/development.md).

## Code rules

- No comments in code. Name variables, functions and modules so they explain themselves.
- No `any` and no `as` casts. Type the source of a value, or narrow it with a guard.
- Check input with zod or a guard only at the boundaries: config files, workflow files, the files of the agent, request bodies, answers of remote APIs. Code inside trusts the types and does not check again.
- Small modules. A module owns its folder and exports a small surface through its `index.ts`. No file over about 400 lines. `apps/server/src/architecture.test.ts` checks the module rules; fix the code, do not add an exception to it.
- One adapter per kind, one registry per port. A new source, model provider, executor or code host is one file or folder plus one registry line. See [docs/development.md](docs/development.md#add-an-adapter).
- Exact dependency versions in `package.json`, no ranges.
- No emoji in code, logs, messages, docs or commits.
- Change what the task needs, nothing more: no drive-by refactors, renames or reformatting of code you did not touch.
- Never edit a migration that is merged. Add a new one, and its entry in `apps/server/src/store/migrations/ledger.json`.

## Tests

- Few tests: one happy path per feature. Add a test for a specific bug when you fix it.
- Split each test into `// given`, `// when` and `// then`. An acceptance test is a scenario in `e2e/features/`, whose `Given`, `When` and `Then` are the sections.
- Minimal mocks. Use the real implementations and `openStore('sqlite::memory:')`. Mock only at the transport: an injected `fetch`, a recorded CLI output, the scripted models (pi-ai providers) in `apps/server/src/agents/fixtures/`, `apps/server/src/workflow/fixtures/` and `e2e/driver/scripted-model.ts`.
- An acceptance step waits on state, through `until(...)` of `e2e/driver/devyard.ts` or a Playwright expectation, never on a timer. No focused tests or scenarios (`.only`, `@only`).

## Before you finish

1. Run the tests of what you changed first: `npx vp test run <files>`.
2. Run `pnpm verify`. Also run `pnpm test:e2e` when you change the workflow engine, the runner, the agents, the API, the sources or the triggers.
3. Name every check you could not run, and why. Never call a change verified when a check did not run.
4. The git hooks format and lint the staged files. Never bypass them with `--no-verify`. CI runs the same checks and must pass before a merge.

Tests keep the rules of this file true: `apps/server/src/repository-rules.test.ts` (exact versions, no emoji, the ADR index, acceptance steps without timers, no focused tests), `apps/server/src/settings-docs.test.ts` (every setting and environment variable in the docs), `apps/server/src/store/migrations/ledger.test.ts` (merged migrations unchanged) and `apps/server/src/architecture.test.ts` (the module rules).

## Layout

| Path | Content |
| --- | --- |
| `apps/server/src/domain/`, `ports/` | The types of the terms, the interfaces. No I/O |
| `apps/server/src/workflow/` | The workflow schema, the engine, the runner, the gate |
| `apps/server/src/agents/`, `executors/`, `code-hosts/`, `notifiers/`, `sandboxes/`, `plugins/` | The adapters, one per kind, each with its registry. `apps/server/src/agents/` runs the agent worker and its sessions; its model providers are in `apps/server/src/agents/pi-worker/providers.ts` |
| `packages/pi-claude-code/` | The vendored Claude Code provider. Third-party code: do not change its `src/`, see its README |
| `apps/server/src/store/`, `api/`, `sources/`, `triggers/`, `notifications/`, `credentials/`, `attachments/`, `chat/`, `sessions/`, `cli/` | The store, the HTTP API, the inbox and write-back, the triggers, the notifications, the credentials of the sandbox, the attachments, the agent drawer, the turns on one agent session, the commands |
| `apps/web/` | The React app. It imports from the server only what `exports` of `apps/server/package.json` lists |
| `apps/site/` | The homepage, a static page that GitHub Pages publishes |
| `apps/docs/` | The documentation website: VitePress over `docs/`, published under `/docs/` of the homepage. A link that leaves `docs/` becomes a link to GitHub, a broken link between the pages fails the build |
| `example/` | An example config with one team |
| `docs/` | [architecture](docs/architecture.md), [configuration](docs/configuration.md), [plugins](docs/plugins.md), [development](docs/development.md) |

The full table: [docs/development.md](docs/development.md#code-layout).

## Decisions

- The decisions are in [docs/adr/](docs/adr/README.md). Read the ADRs of the area you change.
- A decision gets an ADR when it constrains later work, had real alternatives, and nothing else records why. A simple feature or a local refactor gets none.
- An ADR takes the next free number and a row in the index. A change that conflicts with an ADR needs a new ADR that supersedes it.

## Hard rules

- **The engine moves the item, never a prompt.** An agent reports an outcome in `.devyard/result.json`; the workflow maps it to the next phase. Never let a prompt or an agent move an item.
- **The agent talks through files.** It never calls Devyard or a source.
- **Nothing customer-specific in this repository.** Team specifics (sources, workflows, prompts, repositories, gate commands, agent profiles) live in the config folder of the team. `example/` uses neutral data.
- **Update the docs with the code.** A new setting, key or env var goes into [docs/configuration.md](docs/configuration.md); a new folder into the layout of [docs/development.md](docs/development.md).

# Development

This page is for people who change Devyard itself. To run Devyard for a team, see [configuration.md](configuration.md).

## Setup

You need Node 22.18 or newer (the `engines` field of `package.json`) and pnpm. Node runs the TypeScript files directly, without a build step ([ADR 0002](adr/0002-typescript-that-node-runs-directly.md)). Docker is optional, for the Postgres tests.

```sh
pnpm install
pnpm verify
```

## Scripts

| Script | What it does |
| --- | --- |
| `pnpm check` | Type check of the server, the web app, the acceptance tests and the config of the documentation website |
| `pnpm lint` | Lint with Vite+ |
| `pnpm test` | The tests of the server |
| `pnpm test:web` | The tests of the web app |
| `pnpm test:e2e` | The acceptance tests: the feature files of `e2e/features/` against a real `serve` with a scripted model. Not part of `verify` |
| `pnpm test:e2e:ui` | The same, with the scenarios tagged `@ui` that drive the web app in Chromium. It builds the web app first |
| `pnpm build:web` | Build the web app into `apps/web/dist/`, which `serve` serves |
| `pnpm dev:web` | The web app with hot reload, against `serve` on port 4710 |
| `pnpm dev:web:fixtures` | The web app on sample data, without a server |
| `pnpm dev:site` | The homepage, with hot reload |
| `pnpm build:docs` | Build the documentation website from `docs/` into `apps/docs/.vitepress/dist/`. It fails on a broken link between the pages |
| `pnpm dev:docs` | The documentation website, with hot reload |
| `pnpm db:up` | Start Postgres in Docker Compose, on port 5433 |
| `pnpm verify` | `check`, `lint`, `test`, `test:web`, `build:web` and `build:docs`. It must pass before a pull request |

Format the code with `npx vp fmt`. The repository is fully formatted, and CI checks it with `npx vp fmt --check`.

## Hooks and CI

`pnpm install` points git at `.githooks/` (`core.hooksPath`). Its `pre-commit` formats the staged files that have no unstaged changes and stages them again, checks the format of the others, and lints the staged code. Do not bypass it with `--no-verify`. Claude Code formats each file it edits, through the `PostToolUse` hook in `.claude/settings.json`.

`.github/workflows/ci.yml` runs on every pull request and on `main`:

| Job | What it runs |
| --- | --- |
| Verify | `npx vp fmt --check` and `pnpm verify` |
| Acceptance tests | `pnpm test:e2e`. On a failure it keeps the workspaces of the scenarios, with the server logs, as an artifact for 7 days |
| CI passed | Passes only when both jobs passed. Make this the one required check of the branch |

`.github/workflows/pages.yml` runs on `main` when `apps/site/`, `apps/docs/` or `docs/` change: it builds the documentation website and publishes the homepage at `/` with the documentation under `/docs/` to GitHub Pages.

The actions are pinned to a commit, with their version in a comment; update the commit and the comment together.

## Tests

The tests run with the test runner of Vite+: import `describe`, `it` and `expect` from `vite-plus/test`. A test file sits next to the module it tests, as `<module>.test.ts`.

- Few tests: one test of the main behavior per feature, the happy path. Add a test for a specific bug when you fix it.
- Split each test into three sections with the comments `// given`, `// when` and `// then`.
- Use the real implementations. Mock only at the transport: an injected `fetch`, a recorded CLI output, a scripted model.

The helpers:

| Helper | Use |
| --- | --- |
| `openStore('sqlite::memory:')` | A real store in memory, with the migrations applied |
| `apps/server/src/store/testing.ts` | A test team, a manual source and builders for items and steps |
| `AGENT_TEST_PROVIDERS` | Provider modules for the agent worker, separated by `:`, each with a function `createProvider` that returns a pi-ai provider. Only the worker reads it, and only tests set it: `vi.stubEnv(TEST_PROVIDERS_VARIABLE, <file>)`. Name the id of the provider in the profile |
| `apps/server/src/agents/fixtures/scripted-provider.ts` | A faux pi-ai provider whose answers a test scripts: `scriptedProvider(id, turn)` answers each model request from the prompt and whether the tools ran, with `answer`, `useTools` (`writeFile`, `runCommand`) and `failWith`; `actingProvider(id, act)` does the work of a fake agent in the worker and then answers |
| `apps/server/src/agents/fixtures/scripted-profile.ts` | An agent profile for a scripted provider, with the model `<provider>-model` |
| `apps/server/src/agents/fixtures/numbered-token.ts` | A token command for a provider of the team: prints `token-<n>`, one more each run, counted in the file it gets, for the 401 renewal of the gateway test |
| `apps/server/src/agents/fixtures/fake-model.ts` | The scripted model of the agent tests: a `write` tool call, a hang, an error of the provider, a usage-credit refusal with a rate limit event, and `ask the glossary`: a `tool_search`, then the MCP tool it loaded, then the text of its result as the answer |
| `apps/server/src/agents/fixtures/mcp-server.ts` | A stdio MCP server on the MCP SDK, `glossary`, with the tools `secret_word` (answers with `GLOSSARY_WORD` of its environment) and `word_count` |
| `apps/server/src/agents/fixtures/oauth-mcp-server.ts` | An OAuth authorization server and a protected `http` MCP server in one: the metadata of RFC 9728 and RFC 8414, an `authorize` that redirects to the callback with a code at once, a token endpoint for `authorization_code` with PKCE and `refresh_token`, dynamic client registration, and `glossary` with `secret_word`. An access token stops working once it listed the tools, so a run refreshes it |
| `apps/server/src/workflow/fixtures/fake-agent.ts` | A scripted provider `fake-agent` that writes `.devyard/result.json`, `message.md`, `questions.json` and evidence by the first word of its prompt, for the runner tests |
| `apps/server/src/workflow/fixtures/steer-agent.ts` | A scripted provider `steer-agent` that waits for a control file, records its runs and reads `steer.md`, for the steer tests |
| `apps/server/src/agents/fixtures/session-agent.ts` | A scripted provider `session-agent` for the session tests. It answers in a reply file the prompt names (`new` or `resumed session, turn <n>`), keeps `.devyard/session-record.md` when the prompt names it, and writes evidence for `Show it`. A prompt with a line that starts with `slow` runs a `bash` loop until a file `agent-go` or `.devyard/steer.md` exists, then waits for the steer. `SESSION_AGENT_FLAGS` takes `--contract <outcome>`, which records each turn in `agent-turns.jsonl` and writes `.devyard/result.json`, and `--forgets-result`, which leaves out the first result |
| `apps/server/src/workflow/fixtures/interactive-setup.ts` | A team with one item in an interactive phase on the session agent, an optional `sessionOf` for the path without a session, and a helper that ends the session hosts after a test |
| `apps/server/src/plugins/<kind>/fixtures/` | Recorded answers of a source, with neutral data |

### Postgres tests

The store tests run on SQLite by default. With `DEVYARD_TEST_POSTGRES_URL` set, they also run on Postgres, each test in a fresh schema:

```sh
pnpm db:up
DEVYARD_TEST_POSTGRES_URL=postgres://devyard:devyard@localhost:5433/devyard pnpm test
```

### Acceptance tests

A few acceptance tests run Devyard the way a team runs it, one happy path per flow, written in Gherkin ([ADR 0047](adr/0047-acceptance-tests-in-gherkin-on-a-real-server.md)). They run with QuickPickle, a Vite plugin that turns each `.feature` file into a test of the test runner of Vite+.

| Layer | Folder | Content |
| --- | --- | --- |
| Features | `e2e/features/*.feature` | The flows in the terms of Devyard: item, phase, outcome, inbox entry, trigger, gate. One file per flow |
| Steps | `e2e/steps/index.ts` | The shared vocabulary of steps, each one or two lines of driver code, and the world of a scenario |
| Driver | `e2e/driver/` | `Devyard`: starts and stops `bin/devyard serve` and talks HTTP and Server-Sent Events only. Plain tests can use it too |

The mocks sit at the transport, as everywhere:

- **The config:** a temporary team folder with the workflows of `example/`, short prompts that name their prompt file and round, and SQLite in a temporary data folder.
- **The agent:** the real agent worker, with the scripted model of `e2e/driver/scripted-model.ts` as the provider `scripted` (through `AGENT_TEST_PROVIDERS`). It reads the table of the scenario (`phase`, `round`, `outcome`, `asks`, `writes`, `waits`) and answers with `write` tool calls for `result.json`, `questions.json` and `message.md`, and with a `bash` tool call that commits in each checkout for `writes`. A row that `waits` holds its answer until the scenario releases it. It also answers the prompts of the Linear plugin from a JSON file, so the inbox flow needs no Linear.
- **Git:** local bare repositories. A `GIT_CONFIG_GLOBAL` with `url.<path>.insteadOf https://github.com/acme/` lets the team keep GitHub URLs, so the `git-worktree` executor clones for real without the network.
- **GitHub:** a fake `gh` first on `PATH` (`e2e/driver/fake-gh.cjs`) answers from a JSON file.

A failing step prints the feature line, the end of the server log and the step folders of the items. A feature file needs no `// given`, `// when`, `// then`: its `Given`, `When` and `Then` are the sections.

## The web app without a server

`pnpm dev:web:fixtures` sets `VITE_DEVYARD_FIXTURES=1`, and the web app reads the sample data of `apps/web/src/api/fixtures/` in place of the API. `pnpm dev:web` switches to the same data when `serve` is not running on port 4710. Use it to work on a screen without agents or a database.

## Code layout

The repository is a pnpm workspace. The root `package.json` holds the scripts and the shared tools (TypeScript, Vite+), and each package declares its own dependencies.

| Folder | Owns |
| --- | --- |
| `apps/server/` | `@devyard/server`: the API, the workflow engine, the agents, the store and the command line. Its `exports` give the web app the domain, the contracts and the few pure modules they share, and nothing else |
| `apps/web/` | `@devyard/web`: the React app, built with Vite+ into `apps/web/dist/` |
| `apps/site/` | The homepage, one static `index.html` with its screenshots in `media/`, which `.github/workflows/pages.yml` publishes to GitHub Pages. `pnpm dev:site` serves it |
| `apps/docs/` | `@devyard/docs`: the documentation website, built with VitePress from the Markdown of `docs/`. `.github/workflows/pages.yml` publishes it under `/docs/` of the homepage. Its config in `.vitepress/` builds the sidebar of the decisions from `docs/adr/` and turns a link that leaves `docs/` into a link to the file on GitHub; its theme in `.vitepress/theme/` gives the default theme the colors and fonts of the homepage. `publicHoistPattern` of `pnpm-workspace.yaml` hoists `vue` to the root, because the pages of `docs/` import it from outside the package |
| `packages/pi-claude-code/` | The vendored Claude Code provider of pi. Third-party code: the type check, lint and formatting leave `packages/` out. Its README names the commit and the changes |
| `e2e/` | `@devyard/e2e`: the acceptance tests: features, steps and the driver |
| `bin/` | `devyard`, which runs the command line of the server |
| `example/` | `devyard.yaml` and one team: `team.yaml`, `sources.yaml`, `workflows/*.yaml`, `prompts/*.md` |
| `docker/` | A reference image for the container sandbox |
| `docs/adr/` | The decision records and their index |

The modules of the server, in `apps/server/src/`:

| Folder | Owns |
| --- | --- |
| `domain/` | The types of the terms. No I/O |
| `ports/` | The interfaces: `Store`, `AgentRuntime`, `AgentSession`, `Executor`, `SourceAdapter`, `SourcePlugin`, `EventBus`, `CodeHost`, `NotifierAdapter`, `SandboxAdapter` |
| `store/` | Kysely: the connection for Postgres and SQLite, the migrations in `migrations/`, the repositories, the outbox |
| `workflow/` | The workflow schema and loader, the engine (pure moves), the runner, the step runner, the gate, the files of the agent, the item docs, the turns of an interactive phase (`interactive-*.ts`) |
| `agents/` | The agent runtime and its session: the command line of the worker, its process group, the log it writes, the session handle over the control file and the log, a step through the session, the activity, the usage and the failure class. The profiles and the models of their providers |
| `agents/pi-worker/` | The agent worker: the pi-durable harness with its coding tools, the session host that takes the commands of `control.jsonl`, the registry of the pi-ai providers, the providers that a team declares with their token command, the provider logins, the JSON Lines log |
| `executors/` | `git-worktree`, `directory`, `script`, and the git helpers |
| `code-hosts/` | `github` and the registry |
| `sources/` | The built-in `manual` source, the adapter registry, the watch poller, the inbox service, the write-back listener |
| `plugins/` | The source plugins, one folder each, and the list in `index.ts` |
| `prompt-tuning/` | Prompt proposals: the rule for a prompt that needs tuning, the files of the tuner, the tuner run, the checks of a proposal, apply as a pull request or a file |
| `review-guide/` | The review guide of the changes of an item: the parsed patch, the changes file of the agent, the fix of its answer, the view against the current diff and the service |
| `scoring/` | The scoring of agent runs: the candidates, the follow-up, the files of the scorer, the scorer run and the service |
| `triggers/` | The triggers of `triggers.yaml`: the seed, the registry of the polled kinds, the schedule, the webhook and the pull request watch |
| `notifications/` | The notes of the events that need a person: the derivation from an event, and the outbox listeners that write the notes and feed the notifiers |
| `notifiers/` | One adapter per notifier kind (`slack`) and the registry |
| `sandboxes/` | Where a step's commands run: `host` (with an optional wrapper) and `container` (Docker or Podman), the egress proxy of the allow-list, and the registry |
| `credentials/` | The credentials that Devyard keeps for a team and a developer, and `credentialsFor`, which gives a step the ones its sandbox profile names. The provider logins file, a `CredentialStore` of pi-ai per developer, and `withProviderLogins`, which hands it to the worker of a step |
| `attachments/` | The files that a person attaches: upload, safe names, the move to the item, and the cleanup of unused uploads |
| `chat/` | The agent drawer: one agent session per conversation when the runtime has one, else one headless run per message, and the proposals a person applies |
| `sessions/` | The turns of a conversation on one agent session, which the drawer and the interactive phase share: attach to a running host, resume the session in a new one, or open a fresh one with the full context; the stored session, the queue of turns, the stop and the close, and the log and the live answer of each turn |
| `api/` | The contract types, the Hono app, auth and tenancy middleware, Server-Sent Events |
| `shared/` | Small helpers with no module of their own: running a command, error messages, JSON files, prompts, the cron parser, process groups, a refreshing cache, the command line of the agent worker |
| `cli/` | `serve`, `migrate`, `tick`, `status`, `credentials`, `login`, `logout`, the seed of `devyard.yaml` with the providers of a team, and `agent-worker.ts`, the entry of the agent worker |
| `app/` | The composition root: `index.ts` wires the store, the plugins, the runner, the services and the API; `runner-lease.ts` takes and renews the runner lease that lets one process run the items; `commands.ts` and `wiring.ts` hold its small helpers |
| `preferences/` | The personal preferences of the developer: agent, model, effort, parallel items |
| `workspace/` | The worktree inspector of the API: live activity, checkouts, diffs, links, item docs and mock boards; the reviews of an item, one per pull request, and the sync of the worktree with its pull request |
| `design-mocks/` | The design mock boards of a worktree, and their copy in the runs folder |

## Architecture rules

`apps/server/src/architecture.test.ts` runs with `pnpm test` and keeps the rules of [architecture.md](architecture.md#rules) true ([ADR 0046](adr/0046-the-architecture-rules-are-tests.md)):

- `apps/server/src/domain/` and `apps/server/src/ports/` import only each other and no `node:` module.
- An adapter (`agents`, `code-hosts`, `credentials`, `design-mocks`, `executors`, `notifiers`, `plugins`, `sandboxes`) imports only adapters, `domain`, `ports` and `shared`.
- No cycle between the top-level modules.
- Code outside tests enters another module through its `index.ts`; `domain`, `ports` and `shared` are open to all.
- No file in `apps/server/src/` or `apps/web/src/` over 400 lines.
- The web app imports from `@devyard/server` only the domain, the `*contract.ts` files and the few pure modules that the server shares with its sample data. The `exports` of `apps/server/package.json` list the same.

The test compares each rule with an empty list, so a known exception needs a visible change of the assertion, with a reason in the pull request.

Three more tests keep the rules of [AGENTS.md](../AGENTS.md) true. `apps/server/src/repository-rules.test.ts`: exact dependency versions, no emoji, the ADR index (numbers without gaps, one row each, valid superseding links), acceptance steps that wait on state and never on a timer, and no focused test. `apps/server/src/settings-docs.test.ts`: every `DEVYARD_*` variable and every key of `team.yaml`, `sources.yaml` and `triggers.yaml` appears in [configuration.md](configuration.md), in its section. `apps/server/src/store/migrations/ledger.test.ts`: the merged migrations keep their names, order and code (`apps/server/src/store/migrations/ledger.json`); a new migration adds its line, which the failure prints.

## Add an adapter

Each port has one registry ([ADR 0001](adr/0001-ports-with-one-adapter-per-kind.md)). A new adapter is one file or folder plus one line in its registry.

| Adapter | File | Registry line |
| --- | --- | --- |
| Source plugin | a folder `apps/server/src/plugins/<kind>/` with an `index.ts` that exports a `SourcePlugin` | `SOURCE_PLUGINS` in `apps/server/src/plugins/index.ts`. See [plugins.md](plugins.md) |
| Model provider | a pi-ai provider: a built-in one of pi-ai needs nothing, an endpoint with an OpenAI or Anthropic API is a `providers` entry of the team, not code; another one is a module whose factory returns a `Provider` | `ADDED_PROVIDERS` in `apps/server/src/agents/pi-worker/providers.ts` |
| Agent session | an `AgentSession`: how to start a host that keeps the agent open, send it a command and read its events from the log. The hosted agent has one, `workerSession` in `apps/server/src/agents/worker-session.ts` | `sessionFor` in `apps/server/src/agents/hosted-agent.ts` |
| Code host | `apps/server/src/code-hosts/<kind>.ts` that exports a `CodeHost`. A pull request is the term for a GitLab merge request too: checks are pipeline jobs, the review decision comes from approvals and requested changes, `mergeable` from the merge status | `CODE_HOSTS` in `apps/server/src/code-hosts/registry.ts` |
| Trigger kind | `apps/server/src/triggers/<kind>.ts`, a config schema in `configSchemas` of `apps/server/src/triggers/schemas.ts`, and its poll in `POLLED_TRIGGERS` of `apps/server/src/triggers/registry.ts` (`null` for a kind that only receives) | `TRIGGER_KINDS` in `apps/server/src/domain/triggers.ts` |
| Executor | `apps/server/src/executors/<kind>.ts` that returns an `Executor` | a case in `executorFor` of `apps/server/src/executors/registry.ts` |
| Notifier | `apps/server/src/notifiers/<kind>.ts` that exports a `NotifierAdapter`: how to check its config and how to send a note | `NOTIFIERS` in `apps/server/src/notifiers/registry.ts` |
| Sandbox | `apps/server/src/sandboxes/<kind>.ts` that exports a `SandboxAdapter`: how to wrap a command line so it runs inside | `SANDBOXES` in `apps/server/src/sandboxes/registry.ts` |

An executor also has settings: add its shape to `ExecutorSettings` in `apps/server/src/domain/tenancy.ts` and to the executor schema in `apps/server/src/cli/team-seed.ts`. Then document its keys in [configuration.md](configuration.md#executors).

Add a recorded output to the `fixtures/` folder of the adapter and one test for its main behavior.

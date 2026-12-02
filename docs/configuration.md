# Configuration

This page lists the files and settings that a team writes to run Devyard. The concepts behind them are in [architecture.md](architecture.md).

## Commands

| Command | What it does |
| --- | --- |
| `bin/devyard serve [port] [--view-only]` | The API and the web app, and, without `--view-only`, the workflow runner, the watches and the source write-back. The port is `DEVYARD_PORT`, or 4710. While another Devyard runs the items of the same store, `serve` serves the board only until that one stops |
| `bin/devyard migrate` | Bring the database schema up to date and seed `devyard.yaml`, without starting anything |
| `bin/devyard tick` | One pass over the items of every team, without the web app. It does nothing while another Devyard runs the items of the same store |
| `bin/devyard status` | The phase of each item |
| `bin/devyard login [<provider>] [--developer <user>]` | Log in to a model provider with a login of pi-ai, such as `github-copilot`; without a provider, list the logins. See [Provider logins](#provider-logins) |
| `bin/devyard login mcp:<server> [--developer <user>] [--team <team>]` | Log in to an MCP server of a team with `oauth`. See [MCP servers](#mcp-servers) |
| `bin/devyard logout <provider> \| mcp:<server> [--developer <user>] [--team <team>]` | Remove a login |

Every command first brings the database schema up to date and seeds the organizations, teams, sources and watches of `devyard.yaml`. A new team needs no setup step.

`serve` stops on Ctrl-C or `SIGTERM` without stopping the agents that run: each agent writes its output straight into the log of its step and keeps working. The next start picks each one up and finishes its step from its log and `.devyard/result.json`, also when the agent ended while Devyard was down; the timeout of the step counts from its start. When agents run, `serve` waits 3 seconds before it exits: a second Ctrl-C in that time kills the agents and records their steps as stopped, like the Stop button of the web app; without it they keep running ([ADR 0058](adr/0058-agents-survive-a-restart-of-devyard-which-picks-them-up-again.md)). A step whose agent hit a rate limit or an error of its provider runs again after a pause of 1 minute, doubling up to 15 minutes, at most 6 times in a row; only then does the workflow treat it as failed ([ADR 0059](adr/0059-retry-an-agent-step-after-a-rate-limit-or-a-provider-error.md)). A Cloudflare challenge (a 403 with "Attention Required") counts as an error of the provider. When the agent wrote no `.devyard/result.json`, the reason of the step names the error from the log of the agent ([ADR 0063](adr/0063-name-the-error-of-a-failed-agent-retry-a-blocked-provider-and-run-the-step-again.md)).

One Devyard runs the items of a database at a time ([ADR 0057](adr/0057-one-devyard-runs-the-items-of-a-store-under-a-lease.md)). Before `serve` starts the runner, the watches, the triggers, the write-back, the notifications, the scoring, the prompt tuning and the worktree cleanup (everything that `--view-only` turns off), it takes the runner lease in the database, and renews it every 10 seconds for 30 seconds. A second `serve` on the same database, on this host or another, serves the API and the web app only, logs `devyard: another Devyard (<host>, pid <pid>) runs the items of this store; this one serves the board only until it stops`, and starts the loops once it gets the lease: when the first one stops, or 30 seconds after it was last seen. A holder on the same host whose process is gone hands over at once. A `serve` that loses the lease stops its loops at once and says so; on shutdown it releases the lease. `tick` takes the lease too, and does nothing while another Devyard holds it. Servers on different hosts need clocks that agree within a few seconds and distinct host names.

## Settings

Devyard reads `devyard.yaml` in the current folder, and `.env` next to it when it exists. Copy [.env.example](../.env.example) to `.env` and keep it out of git. A variable set in the shell wins over the file.

| Variable | Meaning | Default |
| --- | --- | --- |
| `DEVYARD_CONFIG` | Another config file in place of `./devyard.yaml` | `devyard.yaml` |
| `DEVYARD_DATA_DIR` | The data folder, relative to the folder of the config file | `.devyard` |
| `DEVYARD_DATABASE_URL` | `postgres://...`, `sqlite:<file>` or `sqlite::memory:` | `sqlite:<data folder>/devyard.db` |
| `DEVYARD_RUNS_DIR` | The step folders: prompts, agent logs, results, evidence, chats | `<data folder>/runs` |
| `DEVYARD_AUTH` | `off`: one local user, owner of every organization. Any other value fails at start. OIDC is a seam, not an implementation yet | `off` |
| `DEVYARD_HOST` | The address that `serve` binds | `127.0.0.1` |
| `DEVYARD_PORT` | The port of `serve` when the command names none | `4710` |
| `DEVYARD_AGENT` | An agent profile for one command, with the default model and effort of the profile | the choice in the settings dialog |
| `DEVYARD_LINEAR_API_KEY` | A personal Linear API key for the `linear` source plugin | none: the plugin runs the coding agent |
| `DEVYARD_ASANA_TOKEN` | A personal Asana access token for the `asana` source plugin | none: a poll fails |
| `DEVYARD_TRIGGER_SECONDS` | How often `serve` checks the triggers. Lower it for tests and demos | `60` |
| `DEVYARD_PUBLIC_URL` | The address people open Devyard at, for the item links that a notifier sends, for example `https://devyard.example.com` | none: no link |

An agent and a gate command do not get the `DEVYARD_*` variables.

Every agent worker, so the `claude -p` that the `claude-code` provider starts, and every gate command get two Claude Code variables, also inside a container ([ADR 0066](adr/0066-label-claude-code-runs-devyard.md)). A value set in the environment of Devyard wins:

| Variable | Value | Why |
| --- | --- | --- |
| `CLAUDE_CODE_ENTRYPOINT` | `devyard` | Claude Code sends this label with each request, so the runs of Devyard name themselves. Without it the `claude -p` of the `claude-code` provider sends `sdk-cli`. Set another name to override the label, or `sdk-cli` to get the default of `claude -p` back. `cli` does not work: `claude -p` rewrites it to `sdk-cli` |
| `CLAUDE_CODE_DISABLE_ARTIFACT` | `1` | Claude Code turns its Artifact tools off by default only for an `sdk-*` label. This keeps them off, so each request does not carry three more tools. Set `0` to keep them |

When Devyard itself runs inside a Claude Code session (`CLAUDECODE` is set), the `CLAUDE_CODE_ENTRYPOINT` it inherits is the label of that session, so the agents get `devyard`. They also do not get the variables of that session: `CLAUDECODE`, `CLAUDE_CODE_SESSION_ID`, `CLAUDE_CODE_HOST_SESSION_ID`, `CLAUDE_CODE_CHILD_SESSION`, `CLAUDE_CODE_SESSION_ATTENDED`, `CLAUDE_CODE_MESSAGING_SOCKET`, `CLAUDE_CODE_MESSAGING_TOKEN`, `CLAUDE_CODE_EXECPATH`, `CLAUDE_CODE_DESKTOP_APP_VERSION`, `CLAUDE_EFFORT`, `CLAUDE_PID` and `CLAUDE_AGENT_SDK_VERSION`. With them a `claude` would act as a part of that session.

The data folder also holds `preferences.json`: the agent, model, effort and items at a time that a developer picks in the settings dialog of the web app. It is personal; keep it out of git. A stored model or effort that the profile does not offer, such as a CLI name from before [ADR 0073](adr/0073-the-hosted-agent-is-the-only-agent-runtime.md), does not fail a run: an effort outside `efforts` or the thinking levels of pi-ai becomes the default effort of the profile, and a model that the provider does not know becomes the default model. The settings dialog says so under the choice.

The data folder also holds `credentials.json` (see [Sandbox](#sandbox)) and `provider-logins.json` (see [Provider logins](#provider-logins)), both readable only by the user that runs Devyard.

The layout of the runs folder is in [architecture.md](architecture.md#store).

## Postgres

Without `DEVYARD_DATABASE_URL` the database is SQLite in `.devyard/devyard.db` next to `devyard.yaml`. For Postgres, start the container of [docker-compose.yml](../docker-compose.yml) and point Devyard at it:

```sh
pnpm db:up
DEVYARD_DATABASE_URL=postgres://devyard:devyard@localhost:5433/devyard bin/devyard serve
```

## devyard.yaml

The organizations and their teams. Each team names the folder of its settings, relative to `devyard.yaml`. A slug uses lowercase letters, digits and dashes.

```yaml
organizations:
  - slug: acme
    name: Acme
    teams:
      - slug: web
        name: Acme Web
        dir: teams/web
```

To add a team, add it here and give it a folder; the next start creates it. A team that leaves the file keeps its data in the database.

## The team folder

| File | Content |
| --- | --- |
| `team.yaml` | The settings of the team |
| `sources.yaml` | The sources and their watches. Optional |
| `triggers.yaml` | The triggers: schedules, webhooks and pull request events. Optional |
| `workflows/*.yaml` | The workflows of the team |
| `prompts/*.md` | The prompts that the workflows name, and `chat-board.md` and `chat-item.md` for the agent drawer |

### The example team

The example team is in [example/teams/web/](../example/teams/web/). It reads a Linear team named `Acme Web`. Without a Linear workspace of that name, set `enabled: false` on its watches in `sources.yaml`, and create items by hand with the `manual` source. The example repositories do not exist either: point `repositories`, `gate` and `links` in `team.yaml` at your own.

For a team of your own, put a `devyard.yaml` and the team folders in a folder of your own, and run `bin/devyard serve` from there.

## team.yaml

All keys sit under `settings:`. `workflowDir`, `promptRoot`, `homeDir` and `executor.root` are relative to the team folder.

| Key | Meaning | Default |
| --- | --- | --- |
| `homeDir` | The home folder of the team. Source agent runs and the agent drawer run there. Prompts get it as `{homeDir}` | required |
| `workflowDir` | The folder of the workflow files | `workflows` |
| `promptRoot` | The folder of the prompts | `prompts` |
| `itemDocsDir` | The folder inside a worktree where an agent writes the docs of an item: `<itemDocsDir>/<itemDocsFolder>-<slug>/`, with the decision records as the `## NNN:` sections of `decisions.md`, where a `.`, `-`, `–`, `)` or a space after the number counts as well (the record files of an older item, `decisions/NNN-*.md`, still count). The item page shows these files | `docs/items` |
| `itemDocsFolder` | The name of the docs folder of an item, with `{itemKey}` and `{groupKey}`. With `{groupKey}`, the items of one group share a folder | `{itemKey}` |
| `itemRecordLine` | A line of a decision record that names its item, for example `Task` for `- Task: PAY-12-3`. When set, an item counts only its own records: the sections of `decisions.md` and the old record files with that line. It shows `decisions.md` for every item of the folder, and an old record file only for its item | empty |
| `codeHost` | The code host of the repositories | `github` |
| `branchTemplate` | The branch of an item. `{slug}` is the slug of the title, `{itemId}` the item key in lower case | required |
| `repositories` | The repositories an item can change: `name`, `cloneUrl`, `defaultBranch`, and optionally `copyFiles` and `copyFrom` | `[]` |
| `repositories[].copyFiles` | Files that git ignores but a build needs, such as `.env` or `config/local.json`, relative to the repository. The `git-worktree` executor copies each one from `copyFrom` into a new worktree of the repository. No globs, no `..`, no absolute paths. See [Executors](#executors) | `[]` |
| `repositories[].copyFrom` | The local checkout of the repository that `copyFiles` come from. Absolute, or relative to the team folder. Required with `copyFiles` | none |
| `repositoriesFrom` | A file with more repositories, in git config syntax: a `[repo "<name>"]` section with `url` and `branch` for each. Relative to the team folder. Its repositories come after `repositories` | none |
| `executor` | Where an item gets its worktree. See [Executors](#executors) | required |
| `limits.parallelItems` | How many items have a step at the same time. The settings dialog can change it per developer | required |
| `limits.agentTimeoutMinutes` | The time an agent step may take | required |
| `limits.removeWorktreeAfterDays` | Devyard removes the worktree of an item this many days after the item was archived, when it holds no unsaved work. `0` turns it off. See [Executors](#executors) | `7` |
| `limits.stallNoticeMinutes` | Devyard notes, once per stall, an agent step whose agent log has not grown for this many minutes, and sends the note to the notifiers. The step keeps running. `0` turns it off. See [Notifications](#notifications) | `10` |
| `limits.quietAfterResultMinutes` | Devyard finishes an agent step when the agent wrote `.devyard/result.json` and then printed nothing for this many minutes. `0` turns it off. See [ADR 0030](adr/0030-a-step-ends-with-the-process-group-of-its-agent.md) | `5` |
| `gate` | The gate commands: `name`, `dir` in the worktree, `command`. The gate runs each entry whose `dir` exists | `[]` |
| `links` | Links that the settings dialog shows: `label`, `url` | `[]` |
| `notifiers` | Where Devyard also sends the notifications of the team. See [Notifications](#notifications) | `[]` |
| `sandbox` | Where the agent and the gate commands of a step run, and what they may reach. See [Sandbox](#sandbox) | `kind: host` |
| `environment.up`, `environment.down` | Commands that start and stop an environment for an item, such as a preview namespace. See [Sandbox](#sandbox) | `[]` |
| `providers` | Model providers of the team, such as a company gateway. See [Model providers](#model-providers) | `[]` |
| `mcpServers` | MCP servers whose tools every agent of the team gets. See [MCP servers](#mcp-servers) | `[]` |
| `skills` | Folders of skills that every agent of the team sees, relative to the team folder. See [Skills](#skills) | `[]` |
| `workerVariables` | More environment variables that only the agent worker reads, which the tools of the agent do not get, such as a variable that only a token command reads or `OPENAI_API_KEY`. See [Worker variables](#worker-variables) | `[]` |
| `defaultAgent` | The agent when a developer picked none: `profile`, `model`, `effort`. An empty model or effort is the default of the profile | required |
| `agents` | The agent profiles. At least one | required |
| `scoring` | Scorers that grade each finished agent run. See [Scoring](#scoring) | off |
| `promptTuning` | Proposals that change a prompt with low scores. See [Prompt tuning](#prompt-tuning) | off |
| `reviewGuide` | An agent splits the changes of an item into described blocks in reading order: `enabled`, `prompt`, and the agent with `profile`, `model` and `effort`. See [Review guide](#review-guide) | off |

### Agent profiles

A profile names a model provider and its models. Devyard runs every agent itself, on the hosted agent of [The agent](#the-agent); a profile has no command line ([ADR 0073](adr/0073-the-hosted-agent-is-the-only-agent-runtime.md)).

```yaml
agents:
  - name: claude
    provider: claude-code
    default: { model: claude-sonnet-5-5, effort: medium }
    fast: { model: claude-haiku-5-5, effort: low }
    models: [claude-opus-5-5, claude-sonnet-5-5, claude-haiku-5-5]
    efforts: [low, medium, high, xhigh, max]
  - name: openai
    provider: openai
    default: { model: gpt-5.6-terra, effort: medium }
```

| Key | Meaning | Default |
| --- | --- | --- |
| `name` | The name of the profile | required |
| `provider` | The model provider: `claude-code` (a Claude plan through the `claude` CLI), a built-in provider of pi-ai such as `anthropic`, `openai`, `google`, `openrouter`, `amazon-bedrock` or `github-copilot`, or the `id` of a provider of the team under `providers`. The seed fails on a name that none of these has. See [Providers](#providers) | required |
| `default.model`, `default.effort` | The model and effort when the choice of a developer, `defaultAgent` or `DEVYARD_AGENT` leaves them empty. An empty effort is the default of the model | required, `''` |
| `fast.model`, `fast.effort` | The model and effort of a fast run: a phase with `fastAgent: true`, and source agent runs. Empty keeps the choice of the developer | `''` |
| `models` | The models the settings dialog offers, with `default.model` first. Empty: the catalog of the provider | `[]` |
| `efforts` | The efforts the settings dialog offers: thinking levels of pi-ai, `off`, `minimal`, `low`, `medium`, `high`, `xhigh` or `max`. Empty: the levels the models of the provider support | `[]` |

### Model providers

A team declares its own providers next to the built-in ones, for an endpoint that speaks the API of OpenAI or of Anthropic, such as a company LLM gateway, LiteLLM, vLLM or Ollama. A profile names one by its `id` ([ADR 0074](adr/0074-a-team-declares-its-model-providers-and-devyard-keeps-the-provider-logins.md)).

```yaml
providers:
  - id: gateway-openai
    name: Company gateway (OpenAI models)
    api: openai-responses
    baseUrl: https://llm-gateway.example.com/v1
    token: { command: [token-cli, token, -n, devyard], refreshMinutes: 50 }
    models: discover
    modelPrefix: openai/
    excludeModels: ['embedding', '^gpt-image']
    contextWindow: 272000
    maxTokens: 128000
  - id: local-llama
    api: openai-completions
    baseUrl: http://localhost:11434/v1
    models:
      - llama-3.3
      - { id: qwen3-coder, contextWindow: 131072, reasoning: false }
agents:
  - name: gateway
    provider: gateway-openai
    default: { model: openai/gpt-5.6-terra, effort: medium }
```

| Key | Meaning | Default |
| --- | --- | --- |
| `id` | The name a profile gives as `provider`: lower case letters, digits and dashes. An `id` of a built-in provider replaces it for this team | required |
| `name` | The name in messages | the `id` |
| `api` | The wire protocol: `openai-responses` (the Responses API of OpenAI), `openai-completions` (Chat Completions, which most compatible servers speak) or `anthropic-messages` (the Messages API of Anthropic) | required |
| `baseUrl` | The address of the API. For the OpenAI APIs it ends in `/v1`; for `anthropic-messages` it is the root, without `/v1` | required |
| `token` | The bearer token. `command`: a command that prints it, run where the agent runs, again after `refreshMinutes` and again after a 401. `env`: the name of an environment variable that holds it. Without `token` the provider takes no key | none |
| `models` | `discover`: the models of `GET <baseUrl>/models` (`/v1/models` for `anthropic-messages`), asked by each worker. Or a list of model ids, or of objects with `id`, `contextWindow`, `maxTokens`, `reasoning`, `images`, `efforts` and `cost` that replace the defaults below for that model | required |
| `models.cost`, `cost` | The price in US dollars per million tokens: `input`, `output`, `cacheRead`, `cacheWrite`. The usage of a step shows this cost | `0` each |
| `modelPrefix` | With `discover`: only the models whose id starts with it | `''` |
| `excludeModels` | With `discover`: regular expressions of models to leave out, such as the embedding and image models of a gateway, and the models that the gateway lists but refuses. Each is matched against the id without the `modelPrefix`, so `^gpt-image` leaves out `openai/gpt-image-1` | `[]` |
| `contextWindow` | The context window of a model, in tokens | `200000` |
| `maxTokens` | The most output tokens of a response | `32000` |
| `reasoning` | The models think, so an effort applies | `true` |
| `efforts` | The efforts the models take, of `off`, `minimal`, `low`, `medium`, `high`, `xhigh` and `max`. The settings dialog offers these, and the worker runs an effort outside them at the closest one it takes, a higher one first. Empty: `off` to `high` | `[]` |
| `images` | The models take images | `false` |

The token command runs in the folder of the worker with the environment of the worker, so in a `container` sandbox it must be in the image, and what it needs (a login file, a variable) must reach the container as a credential of the sandbox profile. Its output, trimmed, is the token; Devyard keeps it in the memory of the worker only. The variable of `token: { env }` is one of the [worker variables](#worker-variables): the tools of the agent do not get it.

**A company gateway** in front of several vendors, of the kind that LiteLLM runs, usually serves every model on one OpenAI-compatible address and lists them with a vendor prefix, for example `openai/gpt-5.6-terra`, `bedrock/anthropic.claude-sonnet-4-6` or `gemini/gemini-3-pro`. Declare one provider per wire protocol, all on the same `baseUrl` and `token`, and split the models with `modelPrefix`:

- the OpenAI models with `api: openai-responses` and `modelPrefix: openai/`, when the gateway serves the Responses API (`wire_api = responses` in a Codex config);
- the other vendors with `api: openai-completions` and the prefix of each vendor, such as `gemini/` or `bedrock/`, since the gateway translates Chat Completions for them;
- the Claude models of Bedrock also with `api: anthropic-messages` and `baseUrl` at the root of the gateway, when the gateway serves the Messages API of Anthropic (it does when Claude Code runs on it with `ANTHROPIC_BASE_URL`); that path keeps the thinking and the prompt cache of Claude.

The model id is the full id of the gateway, prefix included. A `/models` answer has no context window, price or thinking, so `contextWindow`, `maxTokens`, `reasoning`, `efforts` and `cost` of the provider apply to every discovered model; declare a list of models to set them per model.

**Efforts.** pi-ai knows the thinking levels of its own models only. For a model of a declared provider it takes `off` to `high`, and runs `xhigh` and `max` at `high`; the worker says so in a `message` line. List `xhigh` or `max` under `efforts` to send them as they are. The effort reaches the gateway as:

| `api` | `minimal` to `high` | `xhigh`, `max` listed in `efforts` |
| --- | --- | --- |
| `openai-responses` | `reasoning: { effort: <level> }` | `reasoning: { effort: "xhigh" }`, `reasoning: { effort: "max" }` |
| `openai-completions` | `reasoning_effort: <level>` | `reasoning_effort: "xhigh"`, `reasoning_effort: "max"` |
| `anthropic-messages` | `thinking: { type: enabled, budget_tokens }`: up to 1024, 2048, 8192 or 16384 tokens | not allowed: pi-ai sends the budget of `high` for both, so the seed refuses them |

**Refused models.** A gateway can list a model in `/models` and refuse every request for it, for example with a 400 that says its policy restricts the model. Leave such models out with `excludeModels`. When a declared provider answers the request of a model with a 400 or a 403 before any output, the worker names the provider and the model in the `error` line (`the gateway of the provider <id> refused the model <model>: ...`), and the step fails as a `runtime` failure, which Devyard does not retry.

The settings dialog asks each provider for its models once and keeps the answer until Devyard restarts or a provider login changes. A listing that failed, such as a `/models` that did not answer or a token command that failed, is not kept: the next opening of the dialog asks again.

The settings dialog shows a profile whose provider has no login or API key as not set up, for the developer who opens it: a provider login of that developer counts (see [Provider logins](#provider-logins)). An empty model or effort shows as the default of the profile. The agent runs its tools without asking for permission. With the `host` sandbox it can do what you can do on your machine, with your credentials, and the sidebar shows **Agents run unsandboxed**. See [Sandbox](#sandbox).

Devyard labels the Claude Code runs of the `claude-code` provider `devyard` and keeps the Artifact tools of Claude Code off; see [Settings](#settings).

#### Check a gateway

Run the agent worker by hand with the provider as JSON, the way Devyard passes it. The JSON has every key of the provider, with the defaults filled in:

```sh
PROVIDER='{"id":"gateway-openai","name":"Company gateway","api":"openai-completions","baseUrl":"https://llm-gateway.example.com/v1",
  "token":{"kind":"command","command":["token-cli","token"],"refreshMinutes":50},"discover":true,"modelPrefix":"openai/","excludeModels":[],
  "discovered":{"contextWindow":200000,"maxTokens":32000,"reasoning":true,"images":false,"efforts":[],"cost":{"input":0,"output":0,"cacheRead":0,"cacheWrite":0}},"models":[]}'

node --experimental-transform-types apps/server/src/cli/agent-worker.ts models --provider gateway-openai --declared-provider "$PROVIDER"
node --experimental-transform-types apps/server/src/cli/agent-worker.ts --provider gateway-openai --model openai/gpt-5.6-terra --declared-provider "$PROVIDER" \
  --effort high --prompt 'List the files here' --cwd /tmp/try
```

- `models` prints the models and efforts the settings dialog would offer, as JSON. `listed: false` means that `/models` failed.
- A prompt runs one step and prints the log lines of [The agent](#the-agent): the tool calls, a `thinking` line when the model thought, the `usage` with the cache tokens, and an `error` that names a refused model.
- `--control control.jsonl` keeps the worker open as a session host; append `{"id":"1","command":{"type":"steer","text":"..."}}` to the file to steer the running turn, and `{"id":"2","command":{"type":"close"}}` to end it. See [The session host](#the-session-host).
- A gateway may refuse some of the models it lists. Try each model you plan to offer, and leave the refused ones out with `excludeModels`.
- For Claude models, the Messages API (`anthropic-messages`) keeps the thinking and the prompt cache. Chat Completions (`openai-completions`) keeps the prompt cache, but not the thinking.

### MCP servers

Every agent run of the team (the steps, the side steps, the agent drawer, the scorers, the tuner, the review guide and the source agent runs) gets the tools of the MCP servers of the team, whatever its profile or phase ([ADR 0076](adr/0076-the-team-gives-its-agents-mcp-servers-and-skills.md)). The worker connects to each server when it starts, lists its tools and offers each one as `mcp__<server>__<tool>`.

```yaml
mcpServers:
  - name: tracker
    transport: http
    url: https://mcp.tracker.example.com/mcp
    token: { command: [tracker-cli, token], refreshMinutes: 50 }
    tools: [search_tasks, get_task, add_comment]
  - name: notes
    transport: stdio
    command: npx
    args: [-y, example-notes-mcp@1.2.3]
    env: { NOTES_URL: '${NOTES_URL}' }
    token: { env: NOTES_TOKEN }
    tokenEnv: NOTES_API_KEY
```

| Key | Meaning | Default |
| --- | --- | --- |
| `name` | The name of the server in the names of its tools: lower case letters, digits and dashes | required |
| `transport` | `stdio`: Devyard starts `command` and speaks to it on stdin and stdout. `http`: the Streamable HTTP transport of MCP at `url` | required |
| `command`, `args` | `stdio`: the program and its arguments. It runs in the worktree with the environment of the worker without the [worker variables](#worker-variables), as `bash` does, with `env` and the token on top | required for `stdio` |
| `env` | `stdio`: more environment variables of the server | `{}` |
| `url` | `http`: the address of the server | required for `http` |
| `headers` | `http`: more headers of each request | `{}` |
| `token` | The token of the server. `command`: a command that prints it, run where the agent runs, again after `refreshMinutes` and, for `http`, again after a 401. `env`: the name of an environment variable that holds it. As for [Model providers](#model-providers) | none |
| `tokenHeader` | `http`: the header that carries the token as it is. Empty: `Authorization: Bearer <token>` | `''` |
| `oauth` | `http`: the server takes an OAuth login of the developer instead of a `token`. See [OAuth login](#oauth-login) | none |
| `oauth.clientId` | The client id of the OAuth app that the authorization server knows, or `${NAME}` to take it from a variable, so the id of a team app stays out of `team.yaml`. Empty: Devyard registers itself with dynamic client registration, when the server offers it | `''` |
| `oauth.clientSecret` | The secret of that app: `command`, a command that prints it, or `env`, the name of an environment variable that holds it. None: a public client | none |
| `oauth.callbackPort` | The port of `http://localhost:<port>/callback`, where Devyard takes the answer of the login | `8739` |
| `oauth.scope` | The scope to ask for. Empty: the scope that the server names | `''` |
| `tokenEnv` | `stdio`: the variable that the server reads the token from. Required with `token` | none |
| `tools` | Only these tools of the server, by their MCP names. Empty: all of them | `[]` |

`${NAME}` in `command`, `args`, the values of `env`, `url`, the values of `headers` and `oauth.clientId` is the variable `NAME` of the environment of the agent, so no secret lives in `team.yaml`. A `stdio` server gets its token once, when it starts; an `http` server gets the current one with each request.

The tools of the servers are deferred: the model is not offered them up front. The system prompt names each server and how many tools it has, and the agent loads the ones it needs with `tool_search`, which searches their names and descriptions; a loaded tool stays offered for the rest of the session. A server with many tools so costs no prompt until the agent needs it, and a server with few costs one more call. The text of a result reaches the model as text, an image as an image; audio and binary resources show as a placeholder.

A server that does not start, does not answer within a minute, or misses a variable or a token does not fail the run: the worker writes a `message` line that names the server and the error (with the end of its stderr for `stdio`), and the agent runs without its tools. The worker closes every server when it ends; a `stdio` server runs in the process group of the worker, so a stop of the step ends it too. A tool call that a crash or a stop cut off is not run again on a resumed session: the model gets an `interrupted` error result for it, since an MCP tool can change something outside the worktree. A tool call times out after 10 minutes without progress. A server with an OAuth login takes it from Devyard (see [OAuth login](#oauth-login)); another server that needs a token takes it from a command or a variable.

In a `container` sandbox, a `stdio` server runs inside the container, so its command must be in the image, and an `http` server is reached through the egress proxy: its host must be in `allowedHosts` of the sandbox profile, and a variable or a file that a token needs must be a credential of the profile.

#### OAuth login

An `http` server with `oauth` takes the OAuth login of the developer, kept by Devyard like a [provider login](#provider-logins) ([ADR 0078](adr/0078-devyard-keeps-the-oauth-logins-of-mcp-servers.md)). A server of the team whose app needs no registration of its own:

```yaml
mcpServers:
  - name: tracker
    transport: http
    url: https://mcp.tracker.example.com/mcp
    oauth:
      clientId: '${TRACKER_CLIENT_ID}'
      clientSecret: { env: TRACKER_CLIENT_SECRET }
      callbackPort: 8750
      scope: default
```

```sh
bin/devyard login mcp:tracker --developer ada
# Open https://auth.tracker.example.com/authorize?response_type=code&client_id=...
# saved the login to the MCP server tracker (mcp:https://mcp.tracker.example.com/mcp) for ada in .devyard/provider-logins.json
bin/devyard logout mcp:tracker --developer ada
```

The login is the authorization code flow with PKCE of the MCP SDK. Devyard finds the authorization server of the server (the protected resource metadata of RFC 9728, then the metadata of RFC 8414), registers itself when there is no `clientId` and the server offers dynamic client registration, prints the address to open, and takes the answer on `http://localhost:<callbackPort>/callback`, which it listens on at `127.0.0.1` during the login only. Register exactly that address as the redirect URI of the app, and keep the port free; the browser must run on the machine of Devyard. Devyard checks the `state` of the answer, exchanges the code with the `resource` of the server, and keeps the access token, the refresh token and a registered client in `provider-logins.json` under `mcp:<url>`, per developer with `--developer`. The key is the `url` as `team.yaml` writes it, so two teams that declare the same address share the login, and `--team <team>` (`<organization>/<team>` or the team alone) picks the server when two teams give different servers the same name. A login waits 10 minutes for the answer.

The worker sends the access token of the developer of the item. It refreshes it with the refresh token a minute before it expires, and after a 401, under the lock of the file, and writes it back; a worker that finds a token another one refreshed uses it. The `clientSecret`, and a variable that `clientId` names, must be there where the worker runs. Without a login, or once the refresh token stops working, the run goes on without the tools of the server, and its log says to run `bin/devyard login mcp:<server>`. The settings dialog lists each server with `oauth` that has no login of the developer who opens it, with **Log in**: Devyard listens on the callback port, shows the address to open, and updates the dialog once the answer came; the requests are `POST /api/orgs/<organization>/teams/<team>/mcp-servers/<server>/login` and `GET` of the same path, which answer as those of a provider login.

In a `container` sandbox, the copy of the logins of the developer reaches the container read-only with the provider logins, so a refresh there lasts for that run only, and a server that rotates its refresh token needs a new login after it. The host of the authorization server must be in `allowedHosts` too, and the variables of `clientSecret` and `clientId` credentials of the sandbox profile.

### Skills

A skill is a folder with a `SKILL.md`, in the [Agent Skills](https://agentskills.io) format: YAML front matter with `name` and `description`, then the instructions. The worker finds the skills of the folders under `skills` in `team.yaml` (a folder of skill folders, or one skill folder), and of `.claude/skills/` and `.agents/skills/` of the worktree and of each repository in `repos/` of the worktree. The system prompt lists each one with its name, its description and the path of its `SKILL.md`, and tells the agent to read the file before a task that matches. A skill without a `description` is left out, and the log says so.

```yaml
skills: [skills]
```

```markdown
---
name: release-notes
description: Writes the release notes of a change. Read it before you write release notes.
---

1. Read the merged pull requests of the item ...
```

Every agent run of the team sees them, as for [MCP servers](#mcp-servers). In a `container` sandbox, Devyard mounts each folder under `skills` read-only at its own path, so the paths in the prompt work there too; the skills of the repositories are in the worktree.

## sources.yaml

```yaml
sources:
  - id: linear
    kind: linear
    name: Linear
    config: { team: Acme Web, statusOrder: [Triage, Todo, Backlog], openStatuses: [Triage, Todo] }
    watches:
      - id: linear-triage
        name: Triage of Acme Web
        workflow: triage
        filter: { statuses: [Triage] }
  - id: manual
    kind: manual
    name: Manual
```

| Key | Meaning | Default |
| --- | --- | --- |
| `id`, `name` | The source | required |
| `kind` | The plugin that reads it. `manual` is built in | required |
| `config` | The settings of the plugin. The plugin checks them | `{}` |
| `watches[].id`, `watches[].name` | The watch | required |
| `watches[].workflow` | The workflow an accepted entry starts in | required |
| `watches[].filter` | Which issues the watch takes. The plugin checks it | `{}` |
| `watches[].autoAccept` | Create the item at once, without the inbox | `false` |
| `watches[].enabled` | Poll this watch | `true` |
| `watches[].pollMinutes` | Minutes between two polls | `15` |
| `writeBack.title` | Write the title back when a step changes it | `true` |
| `writeBack.description` | Write the description back when a step changes it. It replaces the body of the issue | `false` |
| `updates.<moment>.status` | The status to set in the source at that moment. See [Updates of the source issue](#updates-of-the-source-issue) | `''`: no change |
| `updates.<moment>.assignee` | The person to assign the issue to: `me` (the person whose credentials the plugin uses) or a person of the source (a GitHub login, a Linear name or email, an Asana email) | `''`: no change |
| `updates.<moment>.ask` | Ask a person in the web app before the update | `true` |

A plugin checks `config` and `filter` at the first poll, not at start. The keys of the `linear` plugin are in [plugins.md](plugins.md#worked-example-linear), of the `asana` plugin in [plugins.md](plugins.md#asana), and of the `github` plugin, which reads GitHub issues with the `gh` CLI, in [plugins.md](plugins.md#github).

The inbox groups the entries in lanes by their status in the source, or by their group (a goal, an epic, a project, a section) when the plugin gives one. With groups, the lanes follow the order of the sources in `sources.yaml`, then the order of the groups of each source; the entries of a source without groups get one lane named after the source. A subtask shows under its parent, collapsed at first. When the plugin proposes a key for an issue, the item takes it. A poll may list the issues without their description; the inbox reads the full issue when a person opens the entry, and again after it changed. An issue that leaves a source stays in the inbox until a person dismisses it. The read also takes the comments of the issue, when the plugin gives them: the inbox and the Source issue tab show them under the description, and the agent finds them in `.devyard/item.md`, after the description. While an item works, each poll reads its issue again when the issue changed, so new comments reach the next step ([ADR 0050](adr/0050-read-the-comments-of-an-issue-and-write-the-description-back-only-on-request.md)).

The filter above the lanes picks the owner (by default mine, and unassigned under mine: an unassigned entry counts only when a parent entry or its group belongs to you; shown when the plugin gives an owner), the statuses (the plugin may hide some by default) and whether to show parents whose subtasks are all items or hidden. Each viewer keeps their own filter in the browser. The number next to Inbox in the sidebar counts the new entries that pass this filter and that nobody opened yet. A person can check several new entries and accept them together, each as its own item, or accept a parent with its subtasks as one item ([ADR 0025](adr/0025-accept-several-entries-or-a-parent-with-its-subtasks-and-filter-the-inbox.md)).

When an item enters a phase with a `sourceStatus`, the write-back sets that status in the source. Archiving an item sets the archive status of the source. A step of a phase with `takeItemChanges` can change the title and the description of the item; the write-back sends a new title, and a new description only with `writeBack.description: true`.

### Updates of the source issue

A source can set the status and the assignee of its issue at given moments, and ask a person first ([ADR 0049](adr/0049-ask-before-updating-the-source-issue-with-updates-per-source.md)):

```yaml
sources:
  - id: linear
    kind: linear
    name: Linear
    config: { team: Acme Web }
    updates:
      start: { status: In Progress, assignee: me }
      code-review: { status: In Review, ask: false }
      done: { status: Done, assignee: qa@acme.example }
```

| Moment | When |
| --- | --- |
| `start` | A person takes the issue from the inbox |
| `done` | The item enters a phase of kind `done` |
| a phase id | The item enters that phase. It wins over `done` for a done phase of that id |
| `settled`, `dropped` | A person archives the item as settled or dropped. It replaces the `archiveStatuses` of the plugin for that kind |

When a person acts (accepts the entry, clicks an action of a person phase, settles or drops the item) and the action leads to an update that asks, the web app asks in the dialog of the action: the action with the update, the action only, or cancel ([ADR 0051](adr/0051-ask-for-a-source-update-in-the-dialog-of-the-action.md)). The API takes the answer as `sourceUpdate: apply` or `skip` on the request. When the engine moves the item on its own, for example an agent outcome that leads to a done phase, the update becomes a question on the item: the item page shows it and the board card has a badge. **Update** writes it to the source, **Skip** drops it. A newer moment replaces a question nobody answered, and archiving the item drops it. An update with `ask: false` is written at once.

A source with `updates` takes its status changes only from them: the `sourceStatus` of the phases no longer applies to it. A source without `updates` keeps the `sourceStatus` of the phases.

## triggers.yaml

A trigger starts an item without a ticket, or moves an item when its pull requests change ([ADR 0032](adr/0032-triggers-start-and-steer-items-without-a-ticket.md)). Triggers run in `serve` without `--view-only`, once a minute. The settings dialog lists them with their last activity and their problem.

```yaml
triggers:
  - id: weekly-dependencies
    name: Weekly dependency check
    kind: schedule
    workflow: delivery
    cron: '0 9 * * 1'
    timeZone: Europe/Berlin
    title: Update the dependencies, week of {date}

  - id: crashes
    name: Crashes from the error tracker
    kind: webhook
    workflow: triage
    secretEnv: DEVYARD_HOOK_SECRET_CRASHES
    match:
      - { path: level, in: [fatal, error] }
    title: 'Crash: {body.title}'
    dedupe: '{body.issue_id}'

  - id: pull-request-feedback
    name: Failed checks and requested changes
    kind: pull-request
    events: [checks-failed, changes-requested]
    from: [code-review]
    to: building
    resetCounters: [buildRounds]
```

| Key | Meaning | Default |
| --- | --- | --- |
| `id`, `name` | The trigger | required |
| `kind` | `schedule`, `webhook` or `pull-request` | required |
| `workflow` | The workflow of a new item. For `pull-request`, only the items of this workflow; empty is every workflow | required for `schedule` and `webhook` |
| `enabled` | Run this trigger | `true` |

`schedule`:

| Key | Meaning | Default |
| --- | --- | --- |
| `cron` | Minute, hour, day of month, month, day of week: numbers, `*`, lists, ranges and steps | required |
| `timeZone` | The time zone of `cron` | the time zone of the machine |
| `title`, `description`, `key` | The new item. `{date}` and `{time}` are the due time | `title` required |

It fires at most once per check, for the newest due minute, so a restart never fires missed times one by one. Its first check after it is added only records the time.

`webhook`: Devyard answers `POST /api/hooks/<organization>/<team>/<trigger id>` with a JSON body.

| Key | Meaning | Default |
| --- | --- | --- |
| `secretEnv` | The environment variable (in `.env`) whose value the header `X-Devyard-Secret` must have. Without it the hook answers 404 | required |
| `match` | Rules on the body that must all hold: `path` (dot separated) with `equals`, `contains` or `in`. A delivery that fails them gets 202 and creates nothing | `[]` |
| `title`, `description`, `key` | The new item. `{body.a.b}` is a value of the body | `title` required |
| `dedupe` | A value of the body, for example an issue id. A delivery with the same value creates nothing while the earlier item is not archived | `''` |

The hook answers 201 with the new item key, 200 for a duplicate, 401 for a wrong secret. A laptop has no public address: send the hook through a tunnel to `DEVYARD_HOST`.

`pull-request`: watches the pull requests of the active items every `pollMinutes`: the taken-over ones, the open ones of the item branch, and the ones it saw open before, until it reports their merge or close.

| Key | Meaning | Default |
| --- | --- | --- |
| `events` | `checks-failed`, `changes-requested`, `review-comment`, `merged`, `closed` | required |
| `from` | The phases whose items it watches. Empty watches every phase | `[]` |
| `to` | The phase an item moves to on an event, when it waits in a person phase of `from` and no step runs | `''`: no move |
| `resetCounters` | The counters to reset on that move, for example `buildRounds` | `[]` |
| `pollMinutes` | Minutes between two polls | `5` |

Each event posts a Devyard message on the item: the failed checks, or the comment with its author and link. An event is handled once: the trigger keeps a cursor per pull request, with the time of the newest note it handled, the head commit whose failed checks it reported and the state it reported. A note counts from the moment the item got the pull request: the take-over for a taken-over pull request, the creation of the item for the pull request of its branch. So a review written while the item was still building moves it back once it reaches a `from` phase. A pull request that the code host cannot read is named in the problem of the trigger and skipped; the other items go on, and the trigger tries again after `pollMinutes`. A poll that reads nothing waits `pollMinutes`, then twice as long each time it fails again, up to an hour (or `pollMinutes` when that is longer). A rate limit stops the poll at once, and the next one waits until the reset time that the code host reports ([ADR 0039](adr/0039-pull-request-cursors-from-the-moment-the-item-got-the-pull-request.md)).

Each poll also keeps the facts of the pull requests of every active item of the trigger's workflow, in any phase: the title, the state, whether it is a draft, the head commit, the failed checks, the review decision and whether it merges cleanly. They come from the same list of open pull requests, so they cost no extra call. A team without a `pull-request` trigger gets the same facts every 5 minutes, for the active items with a branch ([ADR 0053](adr/0053-show-each-pull-request-on-the-card-and-observe-them-without-a-trigger.md)). The board card shows each pull request of the item as a chip: its repository and number, colored by its state (open, draft, merged, closed), with a mark for failing checks, requested changes or a conflict; the item page lists them with their titles. The card and the item page also show the most urgent status, worked out on read: `Checks failing`, `Changes requested`, `Merge conflict`, `Draft`, `Review pending`, `Approved`, `Merged`, `Closed`. The board can filter by it ([ADR 0042](adr/0042-store-pull-request-facts-and-work-out-the-status-on-read.md)).

An item that a trigger creates has no source issue. The board and the item page show the trigger.

## Workflows

A workflow file has a `name` (lowercase letters, digits and dashes), a `title`, an optional `description`, the `start` phase, an optional `takeOver` phase, the `phases` and the `sideSteps`. Each phase has an `id`, a `kind`, a `title`, a board `lane` (`ready`, `working`, `waiting`, `review`, `done`) and the moves out of it.

| Kind | What happens |
| --- | --- |
| `agent` | Devyard runs the coding agent with the `prompt` of the phase. The agent reports an outcome in `.devyard/result.json`; `outcomes` maps it to the next phase, and `otherwise` takes any other outcome. Guards (`maxRounds`, `maxQuestions`, `maxExpectedRounds`, `noOpenDecisions`) send the item to the `fallback` phase. `counter` and `incrementCounter` count rounds |
| `command` | The gate: the gate commands of the team, then `onPass` or `onFail`. `checks: none` runs nothing and passes; a `ready` phase uses it to wait for a free slot |
| `person` | The item waits for a person. `form` picks the panel of the item page (`questions`, `session`, `spec-review`, `code-review`). The panel is in the **Overview** tab, the first tab of the item page, which opens on it while the item waits for a person. `actions` are its buttons: `to` moves the item, `description` says in one line what the button does, in the tooltip of the button, `runs` starts a side step, `workflow` moves it into another workflow. `onMessage` wakes the item on a new message. When a failed agent step moved the item here, the panel also has **Run the step again**, which runs the phase of that step again without a text; it needs no action in the workflow file |
| `interactive` | A person and an agent iterate in the worktree of the item, with no gate, no review and no limit of rounds, until the person takes an action. The agent runs the `prompt` of the phase on entry; each message of a person on the item page is a turn of one agent session. `actions` are the buttons, as on a `person` phase, and each must move the item with `to` or `workflow`. See [Interactive phases](#interactive-phases) |
| `done` | The end |

More keys of an agent phase: `sandbox` names the sandbox profile of the phase (also on a `command` phase and a side step); `fastAgent` uses the fast model; `takeItemChanges` takes the title, description and repositories from the result; `readsQuestions` reads `questions.json`; `keepsEvidence` keeps the screenshots and video; `usesEvidence` gets the evidence of the last step that kept some in `.devyard/evidence/`; `forbidsChanges` adds a review point when the agent changed the worktree; `continuesSession` (off by default) lets the next step of the phase, after a person answered its questions, resume the session of the step before with a short prompt instead of a fresh run with the full prompt ([ADR 0069](adr/0069-a-question-round-continues-the-session-of-its-phase.md)). It continues only when that step is the newest agent step of the item, of the same phase, finished, run by the same agent profile with the same prompt template; otherwise the step runs fresh. When the resumed step writes no `result.json`, Devyard runs the phase again at once as a fresh step. No agent process stays alive while the item waits.

`sourceStatus` on a phase is the status the source gets when the item enters the phase, for a source without [updates](#updates-of-the-source-issue). `sideSteps` are agent runs that a person action starts and that do not move the item, for example opening draft pull requests. A side step with `usesEvidence` gets the evidence of an earlier step, and one with `takeItemChanges` takes the title, description and repositories from its result. The side steps `split` and `merge` have a meaning of their own: see [Split and merge items](#split-and-merge-items).

`takeOver` names an `agent` phase. Before the first step of an item in the `start` phase, Devyard asks the code host once for the open pull requests that link the source issue of the item or an issue it covers. When it finds some, the item takes them over: the checkout of each repository is on the branch of its pull request, or on the top branch of a stack, and the item moves to the `takeOver` phase, whose agent finds where the work stands. Before each later step, Devyard asks the code host which of those pull requests are merged or closed, drops them, and works on the top branch of what is left; the thread names the dropped ones. Without `takeOver`, or for an item without a source issue, Devyard does not search. See [ADR 0028](adr/0028-take-over-the-open-pull-requests-of-an-item.md):

- Pull requests in one repository where one has the branch of another as its base are one stack. The top of a stack is the pull request that no other one stacks on.
- When the item covers issues and a repository has more than one stack, each stack goes to the covered issue that its top pull request links first. That issue becomes its own item, with its own worktree, and the item stops covering it.
- When a repository still has more than one stack, the stack with the lowest pull request number stays; each further stack becomes an item `<key>-pr<number>` with the same source issue. Such an item writes nothing back to the source.
- A pull request of the `root` repository of the `script` executor gives the branch of the worktree itself.

A workflow prompt gets `{itemId}`, `{groupKey}` (the group of its source issue, or empty), `{round}` and `{homeDir}`. The prompts of the agent drawer get `{homeDir}` and the values of the source plugins, for example `{linearTeam}`.

The agent drawer answers through files: its prompts also get `{contextFile}` (the item or the board, and the chat so far), `{replyFile}` and `{proposalFile}`, and an item chat gets `{itemId}`. A conversation is one session of the agent worker ([ADR 0070](adr/0070-a-drawer-conversation-is-one-agent-session.md), [ADR 0075](adr/0075-the-agent-worker-is-the-session-host.md)): the first message runs the team prompt, and each next message is a turn with a short prompt of Devyard that names the message, its attachments, the reply and proposal files of the turn, and the refreshed context file when the item or the board changed. A message sent while the agent answers waits for its turn, and **Stop** cancels the answer. The host of the session ends after its idle limit; the next message resumes the session, or opens a fresh one with the full context when the agent cannot resume it. Archiving an item, also by a merge into another item, closes its chat session. The chat folder `<runs>/_chats/<team>/<chat>/` holds `chat.json`, `session.json`, one folder per message and `sessions/<n>/` with the log and `control.jsonl` of each host.

The example team has four workflows:

- [discovery](../example/teams/web/workflows/discovery.yaml): shape the item live with an agent until a person says "this is it", then an agent writes the spec from the diff and the record of the session and adds tests, the gate, one review run, code review, and the draft pull requests on a click.
- [delivery](../example/teams/web/workflows/delivery.yaml): take over the open pull requests of the issue when there are some, specify with inline questions, spec review, build until the gate passes, one review run, code review, and the draft pull requests on a click.
- [triage](../example/teams/web/workflows/triage.yaml): read an incoming issue, write an assessment and propose a workflow. A person accepts it into delivery or mocks, or drops it.
- [mocks](../example/teams/web/workflows/mocks.yaml): three design mocks, then a review.

### Interactive phases

```yaml
- id: shaping
  kind: interactive
  title: Shaping
  lane: waiting
  prompt: shape.md
  sandbox: ''
  actions:
    - { id: settle, label: This is it, style: primary, to: recording }
```

| Key | Meaning | Default |
| --- | --- | --- |
| `prompt` | The brief of the first turn: the goal, the constraints, how to work with the person. It gets the variables of a workflow prompt | required |
| `actions` | The buttons, as on a `person` phase: `id`, `label`, `description`, `style`, `requiresText`, and `to` or `workflow`. `runs` is not allowed. At least one | required |
| `sandbox` | The sandbox profile of the turns | the team default |

When the item enters the phase, the agent runs the brief. On the **Overview** tab of the item page a person then reads the answers and the live answer and activity of the running turn, writes the next message with attachments, stops a turn, copies the path of the worktree to run the apps, and takes an action. Each message is a turn; a message sent while a turn runs waits for the next turn. An action that leaves the phase cancels a running turn, closes the session, ends its process group, and then moves the item ([ADR 0071](adr/0071-an-interactive-phase-where-a-person-and-an-agent-iterate.md)).

- **Lifetime.** With the `host` sandbox, the turns run on one session host of the agent worker ([ADR 0075](adr/0075-the-agent-worker-is-the-session-host.md)). It ends after its idle limit; the next message attaches to the host, resumes the session in a new host, or opens a fresh session with the brief, a note that the worktree holds the earlier work, and the newest message. With a `container` sandbox each message is one run of the worker that resumes the session of the turn before.
- **Steps.** Each turn is one agent step of the phase, with its usage, its process, its agent log and its answer, on the item page and the Runs page. The first turn and a fresh fallback carry the prompt file, so a scorer grades them; the shorter turns that only carry a message do not. `limits.agentTimeoutMinutes` limits a running turn, not the wait between turns.
- **Files.** Before each turn Devyard writes the files of `.devyard/` again. Each turn asks the agent to keep `.devyard/session-record.md`: a short record of what was decided and what was tried and dropped. Devyard keeps it in the item folder after each turn and writes it into `.devyard/` for every later step of the item. On the resume path the agent writes its answer to `.devyard/reply.md`. Devyard keeps the screenshots and videos that a turn writes to `.devyard/evidence/` with the step of the turn, so a link to `.devyard/evidence/<file>` in the answer shows the image in the conversation. The answers and the messages of the person are part of the thread.
- **Board and notes.** The card is in the `working` lane while a turn runs, and in the lane of the phase otherwise. A turn that ends notes that the item waits.
- **Requests.** `GET /api/orgs/<organization>/teams/<team>/items/<key>/conversation` answers the messages of the phase, the running turn and the waiting messages; `POST` to it with `{ "text", "attachments" }` sends a message; `POST .../conversation/stop` stops the running turn.
- The folder `<runs>/<organization>/<team>/<item>/conversation/` holds `conversation.json`, `session.json` and `sessions/<n>/` with the log and `control.jsonl` of each host; when the item leaves the phase it moves to `conversations/<n>-<phase>/`.

### Split and merge items

A person can split an item into several, or merge several items into one ([ADR 0052](adr/0052-split-and-merge-items-with-an-agent-and-a-person.md)). An agent does the work, a person decides.

- **Split.** The item page has **Split** when the workflow of the item has a side step `split`. The person may add a comment, for example "one item per format"; Devyard posts it to the thread and runs the side step. The agent proposes the items in `split` of `result.json`. Any agent step may propose a split this way, for example a triage that finds two units of work. The item page shows the proposal; the person edits, removes or adds items, then creates them or discards the proposal. Each new item starts in the same workflow, has the key of the item with `-1`, `-2` and so on, takes its repositories (or those of the item), and has no source issue. The split item waits; when every new item is archived or in a `done` phase, Devyard moves it to the first `done` phase of its workflow, so the update of its source issue at `done` happens once.
- **Merge.** On the Board, a person selects several items, picks the one that stays and may add a comment. Devyard archives the others as dropped with the note "Merged into KEY", without an update of their source issues; the item that stays covers their issues. It posts their descriptions to the thread of the item that stays and runs its side step `merge`, usually with `takeItemChanges`, so the agent writes one title and description. The workflow of the item that stays needs a side step `merge`. Code on the branches of the merged items stays there: merge items before they build.

The example team has both side steps in each workflow, with the prompts `split.md` and `merge.md`.

## Attachments

Every text box where a person writes to Devyard takes attachments: the thread, the answers to questions, the requested changes, the local session answer, the agent drawer, a new item and an archive note. Attach several files with the button, paste a screenshot or a file, or drop files on the box. The file uploads at once; the message sends it. A message can be files only where the text is optional. A file of any size uploads; the server writes it to the runs folder ([ADR 0064](adr/0064-attachments-have-no-size-limit.md)). Devyard keeps the files in the runs folder, copies the files of an item into `.devyard/attachments/` of its worktree before each agent step, and lists them in `thread.md`. The agent drawer lists the files of its chat, and on an item also the files of the item and of each thread message, in its context file. A team prompt should tell the agent to open them ([ADR 0038](adr/0038-attachments-on-every-message-and-the-agent-reads-them.md)).

## Notifications

Devyard notes each event that needs a person, from the engine, not from text:

- an item enters a phase of kind `person`: it asks questions, it is ready for a spec or code review, it needs a local session (also after the retries of a failing phase), or it waits in another person phase;
- an agent step fails, other than on the gate, for example on `auth`, `rate-limit` or `timeout`;
- a running agent has printed nothing for `limits.stallNoticeMinutes`: its agent log has not grown. Devyard checks once a minute and notes each stall once; the agent keeps running until a person steers or stops it, or `limits.agentTimeoutMinutes` ends it ([ADR 0054](adr/0054-note-an-agent-that-printed-nothing-for-a-while.md)).

A gate that fails and sends the item back to the build notes nothing. The **Activity** bell at the top right of each page counts the unread notes and opens a dropdown list of them, newest first, with the number of items that wait for you. Opening the list, or the page of an item, marks its notes as read for you. The list updates live. The title of the browser tab starts with the number of unread notes, for example `(3) Devyard`.

**Browser notifications** turn on from a click in the Activity dropdown, never on page load. While Devyard is open in a tab in the background, a new note shows a notification of the browser; a click on it opens the item. It needs no service worker and works for a local install. The choice is kept in the browser.

A team can also send the notes elsewhere, with `notifiers` in `team.yaml`. Each notifier runs as a listener of the event outbox with its own marks, so a failed send retries, a few times, without blocking the engine. A notifier does not send a note older than 15 minutes, so a new notifier, or one after a long stop, sends no backlog.

```yaml
notifiers:
  - id: team-slack
    kind: slack
    webhookEnv: DEVYARD_SLACK_WEBHOOK_URL
    kinds: [waiting, failed, stalled]
```

| Key | Meaning | Default |
| --- | --- | --- |
| `id` | The name of the notifier in the team | required |
| `kind` | `slack`: a message to a Slack incoming webhook | required |
| `kinds` | `waiting` (an item waits for a person), `failed` (an agent step failed), `stalled` (a running agent printed nothing for `limits.stallNoticeMinutes`) | all |
| `webhookEnv` | `slack`: the environment variable with the URL of the incoming webhook | required |

The message names the item, links to it when `DEVYARD_PUBLIC_URL` is set, and says what happened ([ADR 0044](adr/0044-notify-a-person-when-an-item-waits.md)).

## Sandbox

The `sandbox` key of `team.yaml` decides where the agent and the gate commands of a step run ([ADR 0045](adr/0045-run-steps-in-a-sandbox-with-the-credentials-of-their-phase.md)).

```yaml
sandbox:
  kind: container
  defaultProfile: build
  profiles:
    - name: build
      allowedHosts: [api.anthropic.com, registry.npmjs.org, github.com, '*.githubusercontent.com']
      credentials: [ANTHROPIC_API_KEY, NPM_TOKEN]
    - name: investigate
      allowedHosts: [api.anthropic.com, grafana.internal.example.com]
      credentials: [ANTHROPIC_API_KEY, GRAFANA_TOKEN]
      credentialFiles: [KUBECONFIG]
  container:
    image: devyard-agent:local
    cpus: 2
    memory: 4g
```

| Key | Meaning | Default |
| --- | --- | --- |
| `kind` | `host`: on this machine, as you. `container`: in a Docker or Podman container per command | `host` |
| `defaultProfile` | The profile of a phase without `sandbox` | `''`: no profile |
| `profiles[].name` | A name that a phase or a side step names with `sandbox: <name>` in its workflow | required |
| `profiles[].allowedHosts` | `container`: the only hosts a step may reach, exact or `*.domain` | `[]`: no network |
| `profiles[].credentials` | The names of the credentials the step gets as environment variables | `[]` |
| `profiles[].credentialFiles` | The names of the credentials the step gets as files: the variable holds the path of a file with the value, for example `KUBECONFIG` | `[]` |
| `profiles[].settingsFile` | A file of the team folder that a wrapper gets as `{sandboxSettings}`, mounted read-only in a container | `''` |
| `agentWrapper`, `gateWrapper` | `host`: a command that Devyard puts in front of each agent or gate command, with `{sandboxSettings}` and `{worktree}`, for example `[srt, --settings, '{sandboxSettings}']` | `[]` |
| `container.runtime` | `docker` or `podman` | `docker` |
| `container.image` | The image with Node 22.18 or later, git, pnpm, the toolchain of the team and, for `claude-code`, the `claude` CLI. Devyard mounts its own folder into the container for the agent. `docker/agent.Dockerfile` is a reference | required for `container` |
| `container.network` | `allow-list`: an internal network whose only way out is an egress proxy that allows the hosts of the profile. `none`: no network. `host`: the network of the machine, no allow-list | `allow-list` |
| `container.proxyImage` | The image that runs the egress proxy | `node:22-alpine` |
| `container.cpus`, `container.memory`, `container.pids` | Limits of each container | none |
| `container.cacheVolume` | A volume for package caches and the session folders of the agent, at `/cache`. Before the first step after a start, Devyard opens it to every user (mode 1777) with a root container of the image, since the steps run as your user id | `devyard-cache` |

A workflow phase or side step names its profile with `sandbox: investigate`, so each phase gets least privilege: an investigation reaches the internal hosts with the developer's token, a build only the registries.

In a container, a step sees only the worktree of the item (read-write, at the same path), its step folder, the credential files and the skill folders of the team (read-only), and the cache volume. An MCP server of the team runs inside the container or behind the proxy; see [MCP servers](#mcp-servers). It does not see the home folder, the SSH keys or the logins of the machine. It runs as your user id, with `--init` and `--rm`, and the container is removed when the step ends or stops. A crash of Devyard can leave a step container running; `docker ps --filter label=devyard.run` lists them. With `allow-list`, Devyard creates one internal network and one proxy container per allow-list, named `devyard-egress-<hash>`, and sets `HTTPS_PROXY` and `HTTP_PROXY` in the step. A host outside the list answers 403. A tool that ignores the proxy variables, or needs another protocol than HTTP, cannot reach anything.

The agent needs the login of its provider inside a container: give it an API key as a credential, for example `ANTHROPIC_API_KEY`, or `CLAUDE_CODE_OAUTH_TOKEN` (made with `claude setup-token`) for `claude-code`. A provider login of `bin/devyard login` reaches the container on its own (see [Provider logins](#provider-logins)). For `amazon-bedrock`, list `AWS_REGION` with `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY` and `AWS_SESSION_TOKEN`, or `AWS_BEARER_TOKEN_BEDROCK`, under `credentials`, or `AWS_PROFILE` under `credentials` with `AWS_CONFIG_FILE` and `AWS_SHARED_CREDENTIALS_FILE` under `credentialFiles`, and `bedrock-runtime.<region>.amazonaws.com` in `allowedHosts`. A provider of the team with a token `command` runs that command inside the container. Under `allow-list`, `allowedHosts` needs the host of the provider, such as `api.anthropic.com`. The agent runs on the `node` of the image with the Devyard folder mounted read-only at its own path, and with `NODE_USE_ENV_PROXY=1`, so Node sends the calls of the provider through the egress proxy (Node 22.21 or later). The cache volume keeps the session folders of the agent, so a steer resumes in a new container; with `cacheVolume: ''` a resumed run fails.

**Credentials** are kept by Devyard, never in the team folder: in `credentials.json` of the data folder, readable only by the user that runs Devyard. A value per team, and a value per developer that wins over it; the developer of an item is the person who created it. A step gets only the names its profile lists, and fails with a clear problem when one is missing. A credential that is a [worker variable](#worker-variables), such as the variable of `oauth.clientSecret`, reaches the worker but not the tools of the agent. Set them on the command line; the value comes from stdin, so it is not in the shell history:

```sh
bin/devyard credentials set acme/web NPM_TOKEN < token.txt
bin/devyard credentials set acme/web GRAFANA_TOKEN --developer local
bin/devyard credentials list acme/web
```

**An environment per item**: `environment.up` runs before the first step of an item, in its worktree, with `ITEM_KEY`, `ITEM_BRANCH` and `ITEM_WORKTREE` set. What it prints, such as URLs or routing headers, reaches the agent as `.devyard/environment.md`. `environment.down` runs when the item is archived. Devyard knows nothing about Kubernetes or any platform; the commands do.

## Steer a running agent

While an agent runs on an item, the composer of the item page steers it, and a **Stop step** button ends the run ([ADR 0043](adr/0043-steer-a-running-agent.md)). The composer is on the **Thread** tab, and on the **Overview** tab in a card of the running step with its agent, model and newest activity:

- **Steer now** goes into the running session of the agent worker, in the same step and the same process ([ADR 0068](adr/0068-agent-steps-run-through-the-session-host-and-a-steer-goes-in-live.md), [ADR 0075](adr/0075-the-agent-worker-is-the-session-host.md)): Devyard writes the steers into `.devyard/steer.md`, removes `.devyard/result.json`, and tells the agent to read `steer.md` and continue. The worker places the steer after the tool round that runs, so a long command delays it until the command ends. When a turn of a step ends cleanly without a `result.json` (the agent started a command in the background and ended its turn, for example), Devyard asks the agent once, on the same session, to wait for its background commands and write the result.
- **Steer now** in a step with a `container` sandbox stops the agent and runs the same phase again in the same worktree. Devyard resumes the session of the stopped run, whose id is in the first line of its log, with a short prompt that points at `.devyard/steer.md`; without a session id it starts a fresh run of the phase, whose prompt points at the same file.
- **Queue for after this run** lets the agent finish, then sends the queued steers as one more prompt on the same session, in the same step; in a `container` step it runs the phase once more with them. Only the `result.json` of the last run counts.
- While no agent runs (a gate, a `command` phase, the wait between steps), a steer is queued for the next agent run of the item, whatever its phase. If the item reaches a person phase first, the steer stays in the thread as a normal message.
- A steer does not count as a round and does not reset counters. `forbidsChanges` compares with the worktree before the first run of the phase. A queued steer can be cancelled until it is delivered.
- **Stop step** ends the agent and its process group and hands the item over to a person, as a failure after the retries does.
- The Runs page shows a steered run with the origin `Steered`, the steer and its mode. The scorer reads the steer in `follow-up.md`: a steer that went into a running session in the one of that run, any other in the one of the run before.

## The files between Devyard and the agent

The agent never calls Devyard or a source. Before a step, Devyard writes into `.devyard/` of the worktree:

| File | Content |
| --- | --- |
| `item.md` | The item: key, title, URL, repositories, branch, the issues it covers, the pull requests it took over with their stacks, description |
| `thread.md` | The messages of the item, with the attachments of each message listed under it |
| `attachments/` | The files that a person attached: `attachments/<message id>/<file>`, and `attachments/item/` for the files of the new item and of an archive note ([ADR 0038](adr/0038-attachments-on-every-message-and-the-agent-reads-them.md)) |
| `gate.md` | The log of the failed gate, after a failed gate |
| `previous-step.md` | The agent step before this one: its name, phase, round, outcome, summary, review points and message. A build after a review reads the findings here, a build after a take-over the work that is left ([ADR 0029](adr/0029-the-next-step-reads-the-previous-step.md)) |
| `evidence/` | The evidence of an earlier step, for a phase or a side step with `usesEvidence` |
| `environment.md` | What `environment.up` printed for the item: URLs, routing headers |
| `steer.md` | The steers of a person for this run, newest last, when a person steered the agent |

After the step, Devyard reads:

| File | Content |
| --- | --- |
| `result.json` | `outcome`, and optionally `summary`, `reviewPoints`, `reason`, `expectedRounds`, `questions`, `title`, `description`, `repositories`, `split` (proposed items: `title`, `description`, `repositories`), `estimateHours` (the hours of work that are left) and `pullRequests` (`url`, `title` and an optional `comment` in markdown for each pull request of the item). The source gets the estimate when it changed and each pull request once ([ADR 0027](adr/0027-a-person-sets-the-source-status-and-a-source-takes-an-estimate-and-pull-request-links.md)) |
| `message.md` | The message to the person, in Markdown. A link to a path of the worktree opens on the item page: an item doc or a file of a checkout (`repos/<repository>/<path>`, with an optional `:<line>`) in the Changes tab, as its diff when it changed; `.devyard/evidence/<file>` from the step; `.devyard/attachments/<message>/<file>` as the attachment. The item page shows only files that git tracks or new files that git does not ignore. A link in an item doc is relative to the folder of the doc. A relative link in the description or a comment of a source issue is relative to the issue in its tracker |
| `questions.json` | The questions of a round: `id`, `title`, `question`, `options`, `recommended`, `confidence`, `why` |
| `evidence/` | Screenshots and video |

A missing or broken `result.json` is the outcome `failed`. The step folder in the runs folder keeps the prompt, the agent log, the result, the message, the questions and the evidence.

## Executors

The `kind` of the `executor` key of `team.yaml` picks the executor that gives each item its own worktree. `root` is relative to the team folder.

| Kind | What it does |
| --- | --- |
| `git-worktree` | A folder per item under `root/<organization>/<team>/<item>/`, with one git worktree per repository in `repos/<name>/`, on the branch of the item. It keeps a bare clone of each repository in `root/.cache/` |
| `directory` | An empty folder per item under `root/<organization>/<team>/<item>/`. For work without repositories |
| `script` | Your own commands, for a workspace with its own tooling. `root` is a git repository; the worktree of an item is the git worktree of `root` on the branch of the item |

Once an item has been archived for `limits.removeWorktreeAfterDays`, Devyard removes its worktree, checked once an hour. Only the worktree goes; the item, its steps, messages, runs folder and attachments stay, and the design mock boards are copied to the runs folder first. It keeps a worktree, and shows the reason on the item page, when:

- a checkout has uncommitted or untracked changes, or commits that no branch holds;
- the `git-worktree` executor misses the bare clone of a repository;
- the executor is `directory`, whose folder is not in git.

A person can remove a kept worktree from the item page, after a confirmation. Restoring an item whose worktree was removed makes it again on the same branch ([ADR 0041](adr/0041-remove-the-worktree-of-an-archived-item-but-never-unsaved-work.md)).

The `script` executor:

```yaml
executor:
  kind: script
  root: ../..
  create: [bin/new-worktree, '{branch}', '{repositories}']
  attach: [bin/attach, '{branch}', '{repositories}']
  prepare: [bin/fetch, '{repositories}']
  remove: [bin/remove-worktree, '{worktree}']
```

| Command | When it runs | Default |
| --- | --- | --- |
| `create` | The item has no worktree yet. It must make a git worktree of `root` on `{branch}` | required |
| `attach` | The worktree exists but misses repositories, or a repository is not on the branch it needs (the branch of a pull request that the item took over). It runs inside the worktree, with those repositories | `[]`: skip |
| `prepare` | Before `create` and `attach`, in `root` | `[]`: skip |
| `remove` | Release the worktree, once Devyard checked that it holds no unsaved work | `[]`: `git worktree remove --force` |

`{repositories}` expands to one argument per repository. `{repositoryRefs}` does the same, as `name:branch` for a repository with a branch of its own (from a taken-over pull request) and `name` for the others. `{branch}` and `{worktree}` are replaced inside an argument.

The `git-worktree` executor checks out the branch of a taken-over pull request in its repository, and the branch of the item in the others.

A fresh worktree lacks the files that git ignores, such as `.env`, so a build there can fail. List them per repository, with the checkout to copy them from:

```yaml
repositories:
  - name: acme-web
    cloneUrl: git@github.com:acme/acme-web.git
    defaultBranch: main
    copyFiles: [.env, config/local.json]
    copyFrom: /home/dev/src/acme-web
```

When the `git-worktree` executor makes the worktree of a repository for an item, it copies each file of `copyFiles` that exists in `copyFrom`, creating its folders. It never overwrites a file of the worktree and skips a file the checkout lacks. It copies only when it makes the worktree, so a later change of the checkout does not reach existing worktrees. A path with `..` or a leading `/` fails the config check ([ADR 0055](adr/0055-copy-ignored-files-into-new-worktrees.md)).

## Code hosts

The `codeHost` key of `team.yaml` picks the code host. Devyard ships `github`, which uses the `gh` CLI; `gh` must be on your `PATH` and logged in.

For a take-over, `github` searches the open pull requests of each owner of the team repositories with `gh search prs`, by the last numeric part of the issue URL, or by the issue id when the URL has none. It keeps a pull request when the first link in its body to the host of the source is a link to an issue of the item, and only in a repository of the team or the `root` repository of the `script` executor. Before each step it reads the state of each taken-over pull request with `gh pr view --json state`; a pull request whose state it cannot read stays. The `pull-request` trigger lists the open pull requests of each team repository once per poll with `gh pr list --state open --limit 500`, with their branch, head commit, checks and update time, and keeps the ones of the watched branches; when a repository has 500 or more open pull requests, it asks `gh pr list --head` for each branch it did not find. It reads the reviews and the comments of a pull request with `gh pr view` only when its update time changed, and every poll for a pull request outside that list, for example a merged or taken-over one. When `gh` reports a rate limit, it reads the reset time with `gh api rate_limit`.

## The agent

Devyard hosts the loop of every agent itself, on [pi-durable](https://www.npmjs.com/package/@earendil-works/pi-durable), with the models of [pi-ai](https://www.npmjs.com/package/@earendil-works/pi-ai) ([ADR 0073](adr/0073-the-hosted-agent-is-the-only-agent-runtime.md)). For each agent run it starts a worker with the Node of Devyard, in the worktree, in a process group of its own:

```
node --experimental-transform-types apps/server/src/cli/agent-worker.ts --provider <provider> --model <model> --prompt-file <prompt> [--effort <level>] [--fallback-model <default model>] [--declared-provider <json>] [--agent-tools <json>] [--worker-variables <NAME,...>] [--session <id>] [--control <file> [--after <command id>] [--idle-minutes <n>]]
```

The worker opens a session in a folder of its own under `$XDG_CACHE_HOME/devyard/pi-sessions` (`~/.cache/devyard/pi-sessions` without `XDG_CACHE_HOME`), gives the agent the coding tools of pi-durable (`read`, `write`, `edit` and `bash`) in the worktree, adds the `AGENTS.md` of the worktree to the system prompt, sends the prompt and ends when the run settles. `--session` resumes an existing session: it reopens its folder and adds the prompt to the same conversation. A new session takes no `--session`; it gets its id from the worker, in the first `session` line of the log. So a question round of a phase with `continuesSession`, a drawer chat or an interactive phase whose host ended, and a steer that stopped a run in a container go on with their session; a session whose folder is gone fails the resumed run. Devyard never removes a session folder. `--declared-provider` carries a provider of the team, as JSON. `--agent-tools` carries the MCP servers and the skill folders of the team, as JSON; the worker connects to the servers and finds the skills before the first turn, and adds `tool_search`, a section that names the servers and a section that lists the skills (see [MCP servers](#mcp-servers) and [Skills](#skills)). `--worker-variables` names the variables that the tools of the agent do not get (see [Worker variables](#worker-variables)). With `--fallback-model`, a model that the provider does not know gives way to the default model of the profile, and the worker says so in a `message` line. A model that the provider does not have, also after a refresh of its models, fails the run with an `error` line that names it, a `runtime` failure. The worker exits 0 when the run ends with an answer, and 1 otherwise. When Devyard stops the worker (a timeout, **Stop step**, a quiet agent after its result), the worker closes its session first, which ends the commands its `bash` tool started, since those run in process groups of their own. Its output is the log of the step, one JSON line per event:

| `type` | Line |
| --- | --- |
| `session` | First: `sessionId` and `resumed` |
| `message` | A text of the agent |
| `tool` | A tool call: `name` and `input` |
| `tool-error` | A tool call that failed: `name` and the `text` of its result |
| `usage` | One model response: `model`, the tokens and `costUsd` |
| `thinking` | A model response with thinking: `model`, and `tokens`, the thinking tokens, or `null` when the provider does not count them apart. The text of the thinking stays in the session files |
| `rate-limit` | A rate limit event that the provider reported: `status` and `resetsAt` |
| `turn` | A turn starts: the `id` of its command (`null` for the prompt of the command line) and its `origin`, `prompt` or `steer` |
| `stop` | A turn ends: its `id`, `status` (`done` or `unanswered`) and the `reason`, `aborted` for a cancelled turn |
| `error` | What went wrong: an error of the model, of the provider or of the harness |
| `control` | Session host: it took the command `command` with the id `id` |
| `steered` | Session host: the steer `id` went into the running turn |
| `idle` | Session host: it waits for a command |
| `exit` | Session host, last: its exit `code` and why it ended (`close`, `idle` or `error`) |

Devyard reads the activity, the turns (one per model response), the usage and the failures from these lines. An `error` with a 429, a rate limit or a refusal to charge usage credits, and a `rate-limit` line with a status other than `allowed`, are a `rate-limit` failure; a 5xx, a lost connection or a cut stream are a `provider` failure. pi-durable retries such an error a few times within the run; when the run still fails, Devyard runs the step again later ([ADR 0059](adr/0059-retry-an-agent-step-after-a-rate-limit-or-a-provider-error.md)).

### The session host

With `--control`, the worker is a session host ([ADR 0075](adr/0075-the-agent-worker-is-the-session-host.md)): it keeps its session open between turns and takes commands from the control file until a `close` command, an error, or `--idle-minutes` without a turn and without a command (60 by default, 0 for no limit). Devyard runs every agent step on the `host` sandbox, every turn of an interactive phase and every drawer conversation through one, and writes the commands; a step in a `container` sandbox runs one prompt per worker. The control file is `control.jsonl` next to the log, one JSON line `{"id": "...", "command": {...}}` per command, appended only. `--after <id>` skips the commands up to and including that id, so a new host for the same log takes no command twice. A `--prompt` or `--prompt-file` is the first turn.

| Command | Effect |
| --- | --- |
| `{"type": "prompt", "text": "..."}` | A turn with this text, after the turns before it |
| `{"type": "cancel"}` | Aborts the running turn; the queued prompts run after it |
| `{"type": "steer", "text": "..."}` | Puts the text into the running turn after its current tool round; when no turn runs, runs it as the next turn |
| `{"type": "close"}` | Aborts the running turn, ends the commands of its tools and exits 0 |

A turn ends when every input that went into it is answered, so the `stop` line comes after the answer to the last steer. The usage of a turn is the sum of its `usage` lines. When the host exits it ends its process group.

An agent step keeps the host open for the whole step, sends the steers of the step as commands, and sends `close` when the step is done. The timeout, `quietAfterResultMinutes`, **Stop step** and the stop of Devyard act on the process group of the host, and a restart attaches to a host that still runs. A step in a `container` sandbox runs the one-prompt form, since the host in a container is not verified yet.

### Providers

| `provider` | What it needs |
| --- | --- |
| `claude-code` | A Claude Pro or Max plan: the `claude` CLI on the `PATH`, logged in (`claude auth login`). The provider sends each model request through `claude -p`, as a transport only; Claude Code runs no tools. It discovers the models of the plan; Devyard leaves out its `default` alias, so a profile names a model |
| a built-in provider of pi-ai, such as `anthropic`, `openai`, `google`, `mistral`, `groq` or `openrouter` | Its API key in the environment of Devyard, for example `ANTHROPIC_API_KEY` or `OPENAI_API_KEY`, or a login (see [Provider logins](#provider-logins)) |
| `amazon-bedrock` | AWS credentials in the environment of Devyard: `AWS_PROFILE` (also for the `default` profile, which pi-ai does not pick up without it), `AWS_ACCESS_KEY_ID` and `AWS_SECRET_ACCESS_KEY`, or `AWS_BEARER_TOKEN_BEDROCK`, and `AWS_REGION`. The AWS SDK then runs its credential chain, with the SSO cache and `~/.aws` of the machine. The models are the Bedrock catalog of pi-ai, such as `us.anthropic.claude-sonnet-4-6` |
| `github-copilot` | A GitHub Copilot subscription: `bin/devyard login github-copilot` once (see [Provider logins](#provider-logins)), or `COPILOT_GITHUB_TOKEN`. The settings dialog offers the models that the subscription enables |
| the `id` of a provider of the team | What its `token` names. See [Model providers](#model-providers) |

The `claude-code` provider is the [pi-claude-code](https://github.com/earendil-works/pi-claude-code) package of the pi maintainers, which Devyard keeps in `packages/pi-claude-code` at a fixed commit. The cost in its `usage` lines is the price of the tokens at the list price, not a bill. It stops a request that Anthropic would charge to usage credits instead of the plan limits, unless `PI_CLAUDE_CODE_ALLOW_USAGE_CREDITS=1`. It starts each `claude` in a process group of its own, so the group stop of a step ([ADR 0030](adr/0030-a-step-ends-with-the-process-group-of-its-agent.md)) does not reach it; a `claude` ends a few seconds after the worker ends, when its input closes. Devyard passes its environment to the agent, so a Devyard started from inside a Claude Code session passes the `CLAUDECODE` and `CLAUDE_CODE_*` variables of that session to that `claude`; start Devyard from a plain shell to keep them apart.

### Provider logins

A provider of pi-ai with a login, such as `github-copilot` (a device code), takes its login from Devyard, not from the environment:

```sh
bin/devyard login github-copilot
# GitHub Enterprise URL/domain (blank for github.com)
# >
# Open https://github.com/login/device and enter the code WXYZ-1234
bin/devyard login                      # lists the logins
bin/devyard logout github-copilot
```

Any provider of pi-ai with an OAuth login works the same way. `anthropic` is refused: the terms of Anthropic allow a Claude plan only in Claude Code, so a plan goes through `claude-code`. A prompt of the login reads a line from stdin.

Devyard keeps the logins in `provider-logins.json` of the data folder, readable only by the user that runs Devyard, with the OAuth logins of MCP servers under `mcp:<url>` (see [OAuth login](#oauth-login)): one login per provider for everyone, and with `--developer <user>` one for a developer, which wins over it for the items that developer created. pi-ai refreshes an expired access token with the refresh token when the worker needs it and writes it back. The worker finds the file through `AGENT_LOGINS_FILE` and the developer through `AGENT_LOGINS_DEVELOPER`, which Devyard sets: in a `host` sandbox they name the file of the data folder; in a `container` sandbox Devyard writes the logins of the developer of the item, and only those, to a file next to the credential files of the step, mounted read-only, so a refresh inside the container lasts for that run only. Under `allow-list`, a Copilot step needs `api.github.com` and `api.individual.githubcopilot.com` (or the address of its business plan) in `allowedHosts`. A login of a process waits for a change of another (the lock file `provider-logins.json.lock`), so two workers that refresh at once do not lose a change; where the folder is read-only, as in a container, there is no lock.

The settings dialog lists each profile of the team whose provider is not set up for you and has a login, with **Log in**: Devyard starts the login of pi-ai for you as the developer, shows the address and the code, and updates the dialog once the provider confirms it. The optional enterprise domain answers the question of a login for its domain, such as the GitHub Enterprise domain of `github-copilot`; a login that asks anything else needs the command. The requests are `POST /api/orgs/<organization>/teams/<team>/providers/<provider>/login` with `{ "domain" }` and `GET` of the same path, which answer `{ "state": "none" | "waiting" | "done" | "failed" }` with `url` and `code` while it waits. `claude-code` and `anthropic` have no login here: `claude-code` uses the login of the `claude` CLI.

### Worker variables

The worker reads some variables of its environment that the agent must not see: the tokens and secrets that `team.yaml` names, and the logins file. It keeps them for itself ([ADR 0079](adr/0079-the-worker-keeps-its-variables-from-the-tools-of-the-agent.md)): `bash`, every program it starts, and the `stdio` MCP servers get the environment of the worker without them. They are:

- the `env` of `token` of every provider and MCP server of the team, and of `oauth.clientSecret`;
- every `${NAME}` in `url`, the values of `headers` and `oauth.clientId` of an `http` MCP server;
- `AGENT_LOGINS_FILE` and `AGENT_LOGINS_DEVELOPER`;
- the names in `workerVariables` of `team.yaml`.

```yaml
workerVariables: [TOKEN_CLI_PROFILE, OPENAI_API_KEY]
```

The worker itself, the providers, the token commands, the OAuth refresh and the `claude -p` of `claude-code` keep the whole environment. A `stdio` MCP server gets its `env`, whose `${NAME}` come from the whole environment, and its token in `tokenEnv`, but no other variable of the worker; a `${NAME}` in `command`, `args` or `env` of a `stdio` server is not a variable of the worker, since it is often `HOME` or `PATH`. The gate commands and the command phases are not the agent and run as before. A variable that the project of the agent needs as well, such as a token of a registry, reaches the agent only under another name, for example as a credential of the sandbox profile.

Devyard does not hold back the API keys of the built-in providers of pi-ai on its own, such as `ANTHROPIC_API_KEY`, `OPENAI_API_KEY`, `COPILOT_GITHUB_TOKEN` or the `AWS_*` of `amazon-bedrock`: it cannot tell the key of the model from a key that the project needs, such as AWS credentials of a sandbox profile. List them under `workerVariables` to hold them back, or use a [provider login](#provider-logins), which lives in a file.

This keeps the secrets out of `env` in `bash`, out of the programs that the agent starts, and out of what it prints into the log; it is not a boundary. With the `host` sandbox the agent runs as you and can still read your files, among them `provider-logins.json`, and the environment of the worker in `/proc/<pid>/environ`. The boundary is the `container` sandbox (see [Sandbox](#sandbox)), where there is only the credentials of the phase and the logins of the developer of the item to read.

## Usage

Each agent step records tokens (input, output, cache read, cache write), turns, time and cost per model, as the provider reports them through pi-ai; the dashboard groups them by provider and model. A failed step gets a class: `auth`, `rate-limit`, `timeout`, `provider`, `runtime`, `agent`, `gate` or `other`. The item page shows the usage of each step and of the item; the dashboard shows it per day, model, workflow and item, with the failed steps by class.

The Runs page lists every run of the team across items, newest first: the agent steps, the side steps and the gate runs. A run is `running`, `finished`, `failed`, `blocked` (the item waits for a person after it) or `cancelled` (Devyard stopped during it). Each row shows what started it, the agent and model, tokens, cost, time, and its screenshots, videos and pull requests. Filter by state, kind and text; a row opens the step on the item page ([ADR 0033](adr/0033-a-runs-list-across-items.md)).

## Scoring

A scorer is a prompt of the team that grades one finished agent run: a workflow step or a side step. Devyard runs it once the follow-up of the run is known: the next step of the item ended (the gate, the review), a person wrote to the item, the item was archived, or `waitForFollowUpMinutes` passed. Scoring takes only the slots of `parallelItems` that no item needs, so it never delays a step ([ADR 0034](adr/0034-score-each-agent-run-with-a-prompt-of-the-team.md)).

```yaml
settings:
  scoring:
    enabled: true
    waitForFollowUpMinutes: 1440
    scorers:
      - id: quality
        prompt: score.md
        phases: [specifying, building, reviewing]
        sample: 1
```

| Key | Meaning | Default |
| --- | --- | --- |
| `enabled` | Score runs | `false` |
| `waitForFollowUpMinutes` | Score a run without a follow-up after this many minutes | `1440` |
| `batchSize` | How many requested scores of one scorer and prompt file one scorer run takes | `8` |
| `scorers[].id` | The name of the scorer | required |
| `scorers[].prompt` | The prompt of the scorer, in `promptRoot`. It gets `{phase}`, `{promptFile}` and `{homeDir}` | required |
| `scorers[].phases` | The agent phases and side steps it scores. Empty scores every agent run | `[]` |
| `scorers[].sample` | The share of runs it scores, from 0 to 1. The choice per run is stable | `1` |
| `scorers[].profile`, `scorers[].model`, `scorers[].effort` | The agent of the scorer. Empty uses the choice of the developer | `''` |

The scorer runs in `steps/<step>/scores/<scorer>/` of the runs folder, not in the worktree. It reads `prompt.md` (the prompt as the agent got it), `result.json`, `message.md`, `activity.md` (what the agent did, shortened) and `follow-up.md` (what happened next), and writes `score.json`:

| Field | Content |
| --- | --- |
| `score` | The overall score, from 0 to 1 |
| `criteria` | `name`, `score` from 0 to 1, `note` |
| `summary` | One or two sentences |
| `promptIssues` | `quote` of the prompt, `problem`, `suggestion`: only where the wording of the prompt caused a problem |

A person scores runs at once from the Runs page: check the runs, or "Select all N in this filter", and press "Score N". The chip "Not scored" lists the covered runs without a score. The request is `POST /api/orgs/<organization>/teams/<team>/runs/score` with `{ "stepIds": [...] }` or `{ "filter": { "state", "kind", "q", "prompt", "maxScore", "unscored" } }`, and answers `queued` (the new scores) and `alreadyScoring` (runs whose score is already queued or running). A requested score skips the wait and the sample, runs while `enabled` is false as long as a scorer covers the phase, and goes before the automatic scores. A run that has a score gets a new one; the item page shows the newest. In view-only mode, and while another Devyard runs the items, no agent runs, so a request fails ([ADR 0036](adr/0036-score-a-run-on-request.md)).

Devyard runs up to `batchSize` requested scores of one scorer and prompt file in one scorer run, in `<runs>/<organization>/<team>/_scores/<batch>/`. Each run gets the folder `runs/<step id>/` with the files above, and the scorer writes `scores/<step id>.json` in the shape of `score.json`. Devyard adds these batch instructions to the scorer prompt itself. The usage of the batch is split evenly over its scores, and the Runs page lists the batch once as "Scored N runs" ([ADR 0037](adr/0037-score-runs-in-bulk-from-the-runs-list.md)).

Each agent step records its prompt file and the sha256 of the prompt template, so a score belongs to one version of a prompt. The Runs page shows the score of each run and lists the scoring runs as the kind `score`, and filters by prompt and by a highest score. The item page shows the scores of a step with their criteria and prompt issues. The Scores tab of the dashboard shows the average per day, per prompt version, per phase and per model of the run; a score under 0.6 counts as low.

## Review guide

The Changes tab of an item lists its reviews: one per open pull request, "Not published" for the checkouts without one, and "All changes". A pull request lower in a stack shows only its own diff against its base branch; the pull request on the branch of the worktree shows the worktree, uncommitted work included ([ADR 0062](adr/0062-one-review-per-pull-request-and-sync-the-worktree-on-a-click.md)). When that pull request has commits the worktree does not have, the review says so and offers "Sync the worktree", a fast-forward that Devyard refuses while an agent works on the item, while tracked files have uncommitted changes, or when the two diverged. The request is `POST /api/orgs/<organization>/teams/<team>/items/<key>/sync` with `{ "scope" }`.

Each review has two views. Files is the tree of the changed files, sorted by path or by importance: tests last, then supporting files (docs, translations, lock files, images), then by the criticality of the guide, then by size. Guide shows the changes as a guide for the reviewer: layers in reading order, each with a summary and its blocks, and after them the minor changes and the tests. A block is one coherent change in one file, with a title, a description, a criticality and the diff of its hunks ([ADR 0061](adr/0061-a-review-guide-of-the-changes-on-request.md)).

```yaml
settings:
  reviewGuide:
    enabled: true
    prompt: review-guide.md
```

| Key | Meaning | Default |
| --- | --- | --- |
| `enabled` | Let a person write the guide of an item | `false` |
| `prompt` | The prompt of the guide, in `promptRoot`. It gets `{itemKey}`, `{title}`, `{description}`, `{worktreeDir}`, `{changesFile}`, `{guideFile}` and `{homeDir}` | `review-guide.md` |
| `profile`, `model`, `effort` | The agent of the guide. Empty uses the choice of the developer | `''` |

"Write the guide" runs the agent at once in `<runs>/_guides/<team>/<item>/<review>/run/`. It reads `changes.md`, the diff of the review with an ID per file (`F3`) and per hunk (`F3-H2`), and writes `guide.json`:

| Field | Content |
| --- | --- |
| `blocks` | `id`, `hunks` (hunk IDs of one file), `title`, `description`, `criticality` from 1 (trivial) to 5 (critical), `minor` (no change in behavior) |
| `layers` | `title`, `summary`, `blocks` (block IDs in reading order) |

Devyard fixes the answer: it drops unknown and repeated hunks, gives a missed hunk to the last block of its file, splits a block over several files, and adds a block outside every layer to the last layer. A block of a test file goes to Tests, a minor or whitespace-only block to Minor changes.

Each review keeps its guide in `review-guide.json` until a person writes it again; opening the item never runs the agent. A guide is out of date when the code of its review changed. It then lists the changed files and offers "Update the guide" in the Guide view, the Files view and the code review form, and the Guide switch and the review get a mark. It keeps the blocks whose hunks did not change and lists the new hunks under "Changed since the guide". The requests are `GET /api/orgs/<organization>/teams/<team>/items/<key>/guide?scope=<review>` and `POST` with `{ "scope" }`. In view-only mode no agent runs, so a request fails.

## Prompt tuning

Devyard turns the scores into prompt changes that a person approves ([ADR 0035](adr/0035-propose-prompt-changes-from-the-scores-and-let-a-person-apply-them.md)). On the `cron` of `promptTuning`, it checks each prompt file that has scores. A prompt qualifies when its current version (the sha256 of the file as it is now) has at least `minRuns` finished scores, and either its average is under `threshold` or more than `1 - threshold` of its runs score under 0.6. Devyard then runs the tuner prompt, which reads the prompt, its lowest scored runs, its best runs and `history.md`, and writes `proposal.json`. `history.md` lists the last 5 applied or rejected proposals of the prompt with their rationale, the note of the person, the words before and after, and the scores of the version before and after each one ([ADR 0065](adr/0065-the-tuner-sees-its-earlier-proposals-and-keeps-a-prompt-short.md)). A prompt with an open proposal for its current version is not tuned again. "Tune now" on the Prompts page tunes a prompt at once, without the threshold.

```yaml
settings:
  promptTuning:
    enabled: true
    cron: '0 7 * * 1'
    minRuns: 5
    threshold: 0.7
    prompt: tune-prompt.md
    apply: pull-request
    branchPrefix: devyard/prompt-
```

| Key | Meaning | Default |
| --- | --- | --- |
| `enabled` | Tune on the cron. Needs `scoring` | `false` |
| `cron`, `timeZone` | When to look for prompts to tune | `0 7 * * 1`, the zone of the machine |
| `minRuns` | Finished scores of the current version before a prompt can qualify | `5` |
| `threshold` | The average under which a prompt qualifies, from 0 to 1 | `0.7` |
| `prompt` | The tuner prompt, in `promptRoot`. It gets `{promptFile}` and `{homeDir}` | `tune-prompt.md` |
| `apply` | `pull-request`: Apply opens a draft pull request with the change. `write`: Apply writes the file in place | `pull-request` |
| `branchPrefix` | The prefix of the branch of a pull request | `devyard/prompt-` |

`proposal.json` holds `promptFile`, `newContent` (the whole new prompt), `rationale`, `expectedEffect` and `evidence` (the step ids of the runs behind it). Devyard rejects a proposal that does not change the prompt, removes most of it, or adds or removes a placeholder in braces.

The Prompts page lists each scored prompt with its versions, their average and their low runs, and its proposals with the diff, the rationale, the words that each one adds or removes (marked when the prompt grows by more than a fifth) and links to the runs behind it. Apply with `pull-request` makes a branch in a temporary worktree of the git repository that holds the prompt, from the branch of origin that has the prompt as the proposal saw it (the default branch, else the upstream of the checkout), commits, pushes and opens a draft pull request. It never touches the checkout you work in. A proposal whose prompt changed since it was made becomes `superseded`.


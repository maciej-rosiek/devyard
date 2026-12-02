# Devyard

Devyard takes work items from a team's sources, runs coding agents on each item through workflows defined in YAML files, and stops where a person must decide. The engine moves the item; a prompt never does. A team brings its sources, workflows, prompts, repositories and agents as files in its own config folder.

Status: early. By default agents and gate commands run on your machine, as you (the `host` sandbox), and the sidebar says so. A team can run them in containers with a network allow-list and only the credentials each phase needs: see [Sandbox](docs/configuration.md#sandbox).

## How it works

- **Sources and the inbox.** A watch polls a source, for example Linear, and puts its issues into the inbox of the team. A person accepts an entry into a workflow, or dismisses it. The write-back sets the status of the issue as the item moves.
- **Workflows.** A workflow is a YAML file of phases. A phase has a kind: `agent` runs a coding agent, `command` runs the gate commands, `person` waits for a person, `done` ends the item.
- **Agents in worktrees.** Each item gets its own worktree, so items run in parallel. The agent reads and writes files in `.devyard/` of the worktree and reports an outcome; the workflow maps the outcome to the next phase.
- **The person in the loop.** An item waits in a `person` phase for answers, a spec review or a code review, and moves on a button.
- **The web app.** The board, the item page, the inbox, the archive, the usage dashboard (tokens, cost and failures per model, workflow and item) and the settings.

## Quick start

You need Node 22.18 or newer and pnpm. Devyard hosts the agent itself and reaches the model through a provider: for a Claude Pro or Max plan, the `claude` CLI of Claude Code on your `PATH` and logged in (`claude auth login`); for another provider, its API key in the environment, such as `ANTHROPIC_API_KEY` or `OPENAI_API_KEY`; for GitHub Copilot, `bin/devyard login github-copilot`; for AWS Bedrock, `AWS_PROFILE` and `AWS_REGION`; for a company LLM gateway, a `providers` entry in the team file with its address and token command. See [Providers](docs/configuration.md#providers).

```sh
pnpm install
pnpm build:web
DEVYARD_CONFIG=example/devyard.yaml bin/devyard serve
```

The web app is on `http://127.0.0.1:4710/`. The example team reads a Linear team and repositories that do not exist; [docs/configuration.md](docs/configuration.md#the-example-team) says what to change.

To see the web app on sample data, without a server:

```sh
pnpm dev:web:fixtures
```

## Documentation

- [Configuration](docs/configuration.md): `devyard.yaml`, the team folder, workflows, settings, Postgres, executors, the agent and its providers, usage.
- [Architecture](docs/architecture.md): the shape, the flow of an item, the terms and the rules.
- [Source plugins](docs/plugins.md): how to write a plugin for a new source.
- [Development](docs/development.md): setup, scripts, tests and the code layout.
- [Decisions](docs/adr/README.md): the architecture decision records.
- [Roadmap](ROADMAP.md), [Contributing](CONTRIBUTING.md) and [Security](SECURITY.md).

## License

[MIT](LICENSE)

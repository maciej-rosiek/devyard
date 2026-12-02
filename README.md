# Devyard

Devyard runs coding agents on your team's issues, through workflows you define in YAML, and stops where a person must decide.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="apps/site/media/board-dark.png">
  <img src="apps/site/media/board-light.png" alt="The Devyard board: items in the lanes Ready, Working, Waiting for you, Review and Done">
</picture>

> [!WARNING]
> Devyard is early. By default the agents run on your machine, as you. Use the [container sandbox](docs/configuration.md#sandbox) for repositories you do not trust.

- **Issues in, pull requests out.** It reads Linear, GitHub issues or Asana and writes the status back as the item moves.
- **Workflows as files.** Phases run an agent, run your gate commands or wait for a person. The engine moves the item, never a prompt.
- **A person decides.** Answers, spec reviews and code reviews wait on a button in the web app.
- **Parallel and isolated.** Each item gets its own git worktree; the agents can run in containers with a network allow-list.
- **Any model.** A Claude plan, GitHub Copilot, an API key, AWS Bedrock or your company's LLM gateway.

## Quick start

You need Node 22.18+, pnpm and a [model provider](docs/configuration.md#providers), for example the `claude` CLI logged in to a Claude plan.

```sh
git clone https://github.com/maciej-rosiek/devyard.git && cd devyard
pnpm install && pnpm build:web
DEVYARD_CONFIG=example/devyard.yaml bin/devyard serve
```

Open `http://127.0.0.1:4710/`, then point [the example team](docs/configuration.md#the-example-team) at your own tracker and repositories. To browse the web app with sample data only: `pnpm dev:web:fixtures`.

## Documentation

[Configuration](docs/configuration.md) · [Architecture](docs/architecture.md) · [Source plugins](docs/plugins.md) · [Development](docs/development.md) · [Decisions](docs/adr/README.md) · [Roadmap](ROADMAP.md) · [Contributing](CONTRIBUTING.md) · [Security](SECURITY.md)

## License

[MIT](LICENSE)

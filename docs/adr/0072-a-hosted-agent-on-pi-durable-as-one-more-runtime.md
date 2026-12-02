# 0072. A hosted agent on pi-durable as one more runtime

Status: Accepted; the hosted agent as one runtime among others, `devyard pi` with `--provider` modules and the profile command are superseded by [0073](0073-the-hosted-agent-is-the-only-agent-runtime.md)

## Context

Devyard runs every agent as a CLI of a vendor (`claude`, `codex`, `opencode`, `copilot`, or an ACP agent through `devyard acp`), and one log adapter reads its output ([0001](0001-ports-with-one-adapter-per-kind.md), [0056](0056-run-acp-agents-through-a-bridge-command.md)). The loop of the agent, its tools, its system prompt and its session store belong to the CLI, and each CLI changes its flags, its output and its session format on its own schedule.

pi-durable (`@earendil-works/pi-durable`) is an agent harness as a library: a conversation in a durable store, the coding tools `read`, `write`, `edit` and `bash`, extensions that add sections to the system prompt, and the models of pi-ai, with one interface for many providers. A run that a crash cut off continues from its store.

A team with a Claude Pro or Max plan reaches Claude through Claude Code. pi-ai has its own Anthropic OAuth login, but the terms of Anthropic allow a plan only in Claude Code and the apps of Anthropic, not in a third-party client. The Claude Code provider of the pi maintainers (`pi-claude-code`) runs `claude -p` with stream JSON once per model response, as a model transport: pi-durable keeps the loop and runs the tools, and Claude Code only answers.

The alternatives were:

- Replace the CLIs with the hosted agent. It throws away what the CLIs do well and what teams already run, for a library that is new.
- The Claude Agent SDK. It hosts the loop of Claude Code in our process, for Claude only, with an API key; it does not reach the other providers, and a plan is not meant for it.
- The Anthropic OAuth of pi-ai. Simplest, and excluded by the terms of Anthropic.

## Decision

- `devyard pi --model <provider>/<model> [--prompt | --prompt-file] [--effort] [--session] [--sessions <dir>] [--cwd] [--provider <module>[#<export>]]...` hosts one run of a pi-durable harness, as a command of its own, like `devyard acp`. It opens a session in its own folder under `--sessions` on the JSONL storage of pi-durable, installs the coding tools and a `devyard` extension (a preamble, the working folder, the `AGENTS.md` of the working folder), sets the model, the thinking level and the working folder, submits the prompt and waits until the run settles.
- It prints a JSON Lines log on its stdout: a `session` line, a `message` line per text of the agent, a `tool` line per tool call, a `tool-error` line per failed tool call, a `usage` line per model response, a `stop` line with the status of the run, and an `error` line when something fails. It exits 0 when the run ends with an answer.
- `--session` reopens the folder of a session; the prompt joins the same conversation.
- The models are the built-in providers of pi-ai. `--provider` loads one more provider from a module of the team, outside this repository. A Claude plan uses the Claude Code provider that way, from a clone, with `NODE_OPTIONS=--experimental-transform-types` in the profile command, since the provider uses TypeScript that Node does not only strip.
- The runtime `pi` is one more log adapter. It reads the session id, the activity, the turns (one per model response), the usage with the cost the provider reports, and the failures from the log.

## Consequences

- The model "one process, whose output is the log" holds: the process group, the timeout ([0030](0030-a-step-ends-with-the-process-group-of-its-agent.md)), the pick-up after a restart ([0058](0058-agents-survive-a-restart-of-devyard-which-picks-them-up-again.md)) and the log file work as for any CLI. The file contract holds ([0004](0004-the-agent-talks-through-files.md)): the agent writes `.devyard/result.json`, and the engine moves the item.
- Model and effort stay a choice per developer ([0010](0010-agent-model-and-effort-per-developer.md)), with `<provider>/<model>` as the model.
- Devyard owns the tools and the system prompt of this runtime. A team that wants the tools of Claude Code or Codex keeps their CLI profile.
- pi-durable, pi-ai and chord are experimental packages at 1.5.2; their interfaces can change in a minor release. Only `src/agents/pi-worker/` and its test fixture import them.
- The Claude Code provider is not on npm, so a team keeps a clone and its version. It relays each model response through `claude -p`; when Anthropic changes how `claude -p` counts against a plan, or what it allows, this path changes or ends. The cost it reports for a plan is the list price of the tokens, not a bill.
- A steer resumes the session of the run it stopped, as for the CLIs ([0043](0043-steer-a-running-agent.md)); a message to a person phase starts a fresh run that reads the previous step ([0029](0029-the-next-step-reads-the-previous-step.md)). Measured on a Claude plan: the resumed run printed `resumed: true` with the same session id, read the earlier turns from the prompt cache, and quoted the first command of the stopped run from memory.
- The session folders live in the cache folder (`XDG_CACHE_HOME`, else `~/.cache`). A container step sets `XDG_CACHE_HOME` to the cache volume of the sandbox, the one writable mount that outlives the container of a run, so a steer resumes there too; the worktree is no place for them, since `.devyard/` is emptied before each run and the `script` executor keeps the worktree in git. Devyard never removes them.
- The Claude Code provider starts each `claude` in a process group of its own and keeps the one of the last answer warm. The group stop of [0030](0030-a-step-ends-with-the-process-group-of-its-agent.md) does not reach it, but it ends within about two seconds after `devyard pi` ends, also when Devyard stops the group in the middle of a model response, since its input closes and the relay of the provider is gone. `devyard pi` exits explicitly after the `stop` line, so the warm process does not hold it for its five minutes.
- Devyard passes its environment to every agent, so the `claude` of the provider inherits the `CLAUDECODE` and `CLAUDE_CODE_*` variables of a Claude Code session that started Devyard, as the `claude` runtime does. It still runs; stripping them belongs to all runtimes at once, not to this one.
- In a container, the provider calls `api.anthropic.com` from the `devyard pi` process with the `https` module of Node, which honours the egress proxy only with `NODE_USE_ENV_PROXY=1`, and Claude Code needs its login as a credential (`CLAUDE_CODE_OAUTH_TOKEN`).

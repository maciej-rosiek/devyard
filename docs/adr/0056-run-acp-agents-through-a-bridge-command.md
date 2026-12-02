# 0056. Run ACP agents through a bridge command

Status: Superseded by [0073](0073-the-hosted-agent-is-the-only-agent-runtime.md)

## Context

Devyard runs an agent as one CLI process and sends its stdout and stderr to the log file of the step. The runtime adapter of the profile reads that log afterwards: the session id for a resume ([0043](0043-steer-a-running-agent.md)), the live activity, the usage and the failure class. Each adapter knows the output format of one CLI ([0001](0001-ports-with-one-adapter-per-kind.md)).

Many agents speak the Agent Client Protocol (ACP): JSON-RPC 2.0 over stdio, between an editor as the client and the agent. Gemini CLI speaks it, and adapters make Claude Code, Codex and others speak it. An ACP agent prints nothing useful on its own: it waits for a client to send `initialize`, `session/new` and `session/prompt`, streams `session/update` notifications, and asks the client for permission before a tool call. A runtime adapter that only reads a log cannot drive it.

Devyard could speak ACP inside its own process. Then the agent would live as long as the Devyard process, its output would no longer be the log, a restart would lose the conversation in flight, and the runtime port would get a second, interactive way to run an agent.

## Decision

- `devyard acp [--prompt <text> | --prompt-file <path>] [--session <id>] [--cwd <dir>] -- <agent command>` is the ACP client, as a command of its own. It spawns the agent, sends `initialize` (protocol version 1, no file system and no terminal capability, so the agent uses its own tools), `session/new` or, with `--session`, `session/load`, and one `session/prompt` with the prompt as a text block.
- It prints a JSON Lines log on its stdout: a `session` line with the session id, an `update` line per `session/update`, a `permission` line per permission request, a `stop` line with the stop reason and the usage the agent reports, and an `error` line when something fails. It joins the streamed chunks of one message into one line. It leaves out the history that an agent replays on `session/load`. The stderr of the agent passes through.
- It answers every permission request with the first option of the kinds `allow_always`, `allow_once`, `reject_once`, `reject_always`, in that order, and logs the choice. Devyard runs agents without a person at the keyboard; the sandbox of the phase ([0045](0045-run-steps-in-a-sandbox-with-the-credentials-of-their-phase.md)) is what limits an agent, as for the other runtimes. It answers any other request of the agent with "method not found".
- It exits 0 when the turn ends with `end_turn`, and 1 otherwise: a JSON-RPC error, an agent that ends early, a refusal or another stop reason. It forwards SIGTERM and SIGINT to the agent, and stops the agent when it ends.
- The runtime `acp` is one more log adapter. An agent profile runs the bridge as its command; the adapter reads the session id, the activity (agent messages, tool calls with their kind and title, the plan step in progress, permissions, errors), the turns, the usage and the failures from the bridge log.
- A resume uses `resume.command`, a whole command line with `--session '{session}'` before `--`, since `resume.args` would land on the agent command after `--`. `model.args` do land there, so the model flag of the agent works as for the other runtimes.

## Consequences

- The model "one process, whose output is the log" holds: the bridge is the process, and the steps, the timeout, the process group ([0030](0030-a-step-ends-with-the-process-group-of-its-agent.md)), the restart handling ([0040](0040-a-restart-stops-the-agents-that-a-crash-left-running.md)) and the log file work as for any CLI.
- The file contract holds ([0004](0004-the-agent-talks-through-files.md)): the agent still writes `.devyard/result.json`, and the engine still moves the item.
- A new ACP agent needs a profile, not code.
- The usage depends on the agent: the `usage` of the prompt answer is not in the stable protocol yet, and the cost comes from the last `usage_update` in US dollars, which is the cost of the whole session. An agent that reports neither gives no tokens, and Devyard prices nothing.
- Live steering through ACP, which [0043](0043-steer-a-running-agent.md) left for later, still needs a channel into a running bridge. The bridge is the place for it.

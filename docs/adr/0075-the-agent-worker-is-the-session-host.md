# 0075. The agent worker is the session host

Status: Accepted. Supersedes the ACP host of [0067](0067-a-session-host-keeps-an-acp-agent-open-behind-a-session-port.md); amends [0068](0068-agent-steps-run-through-the-session-host-and-a-steer-goes-in-live.md), [0070](0070-a-drawer-conversation-is-one-agent-session.md), [0071](0071-an-interactive-phase-where-a-person-and-an-agent-iterate.md) and [0073](0073-the-hosted-agent-is-the-only-agent-runtime.md)

## Context

Two lines of work met. One kept an ACP agent open behind a session port ([0067](0067-a-session-host-keeps-an-acp-agent-open-behind-a-session-port.md)), and built on it a live steer inside a step ([0068](0068-agent-steps-run-through-the-session-host-and-a-steer-goes-in-live.md)), a question round that continues its session ([0069](0069-a-question-round-continues-the-session-of-its-phase.md)), the drawer conversation as one session ([0070](0070-a-drawer-conversation-is-one-agent-session.md)) and the interactive phase ([0071](0071-an-interactive-phase-where-a-person-and-an-agent-iterate.md)). The other replaced every agent CLI, the ACP runtime and `devyard acp` with one worker that hosts the agent loop on pi-durable ([0073](0073-the-hosted-agent-is-the-only-agent-runtime.md)). That worker ran one prompt and exited, so a steer stopped it and resumed its session in a new process.

pi-durable has the queues the host needs: an input sent to a busy conversation is a follow-up, placed when the run answers, or with `whenBusy: "steer"` a steer, placed after the current tool round and answered with the run; `abort()` stops the running work and withdraws its queued inputs. A steer always goes in live, since Devyard runs the loop.

The alternatives:

- **Keep ACP as a second runtime** for the session features. Two runtimes, two log formats, and the CLIs that 0073 removed would come back.
- **Steer by stop and resume** in the worker. Simple, but it loses the work in flight and pays a start for each steer, as 0043 did.
- **A host process next to the worker** that speaks to it over a socket or stdin. One more process, one more protocol, and a host that dies with Devyard unless it is detached as well.

## Decision

- **The worker is the host.** `agent-worker.ts --control <file> [--after <id>] [--idle-minutes <n>]` keeps its pi-durable session open and takes the commands of the port of 0067 from the append-only `control.jsonl` next to its log, as the ACP host did: `prompt`, `cancel`, `steer`, `close`. Without `--control` it runs one prompt and exits, as before. `workerSession` in `src/agents/worker-session.ts` is the `AgentSession`, and `sessionFor` in `src/agents/hosted-agent.ts` returns it for the hosted runtime.
- **One turn is one input.** The worker queues the prompts itself and submits one at a time, so a `cancel` (`abort()`) stops only the running turn and the queued prompts run after it. A `steer` while a turn runs is submitted with `whenBusy: "steer"`, `whenIdle: "reject"`; the worker logs `steered` when pi-durable admits it, and the turn ends only when every input admitted during it has settled, also a steer that missed the last tool round and starts the next run. A steer while no turn runs, or one that pi-durable refuses as idle, runs as the next turn with the origin `steer`.
- **The log is the journal.** The worker writes the lines of 0067 in its own format: `session`, `control` (a command taken), `turn` with its id and origin, `steered`, `stop` with the id of its turn, `idle` and `exit` with its code and why, next to the `message`, `tool`, `usage`, `rate-limit` and `error` lines of 0073. The usage of a turn is the sum of its `usage` lines, with the cost pi-ai reports. The one-prompt form writes `turn` and `stop` too.
- **The port loses what only ACP had.** The `mode` and `config` commands, turns the agent starts on its own (origin `agent`), and the `cost` event are gone: pi-durable starts no run on its own, and every response carries its cost.
- **Every runtime has a session, every profile can resume.** The runtime is the hosted agent ([0073](0073-the-hosted-agent-is-the-only-agent-runtime.md)), so the conditions "a runtime with a session" of 0068, 0070 and 0071 and "a profile that can resume" of 0069 always hold; "a runtime without a session" now means only a step in a sandbox other than `host`, which keeps one `run()` per turn or step and resumes its session with `--session`. An interactive turn that could run nowhere no longer exists.
- **The process rules stay.** The worker is detached into its own process group, which it ends when it exits; the step records it, and the timeout, the quiet-result rule, **Stop step**, the stop of Devyard and the pick-up after a restart act on it as on a one-prompt run ([0030](0030-a-step-ends-with-the-process-group-of-its-agent.md), [0058](0058-agents-survive-a-restart-of-devyard-which-picks-them-up-again.md)). A step picks up a running host by `attach` when its folder has `control.jsonl`. The worker gets `childEnvironment()`, so the `claude -p` children of the Claude Code provider carry the label of [0066](0066-label-claude-code-runs-devyard.md).
- **Text of an answer.** The worker writes each assistant message as one `message` line when pi-durable commits it, not as a stream of chunks; the answer of a turn joins them with a blank line.

## Consequences

- A steer in a step goes in after the tool round that runs, on every provider, without a new process: [0043](0043-steer-a-running-agent.md)'s stop and resume is left for steps in a container and for a steer that arrives while a step closes.
- The live answer of an interactive turn and the drawer grows one message at a time, not one token at a time.
- A long tool call delays a steer until it ends: pi-durable places a steer after the tool round. A person who needs it at once stops the step instead.
- Steps in a container still run one prompt per process; a host in a container is not verified yet, as in 0068.
- `close` aborts the running turn; work it cut off may have changed the worktree, as with any stop.

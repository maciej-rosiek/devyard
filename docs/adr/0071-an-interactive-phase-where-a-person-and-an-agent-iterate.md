# 0071. An interactive phase where a person and an agent iterate

Status: Accepted, amends [0005](0005-workflows-are-files-and-the-engine-moves-the-item.md) and [0044](0044-notify-a-person-when-an-item-waits.md); amended by [0075](0075-the-agent-worker-is-the-session-host.md): the session runs on the agent worker

## Context

A workflow that specifies everything in words first, then builds, gates and reviews, took over twenty steps for one item and produced something its owner did not want. Iterating live with an agent on the running software got there much faster. The spec is then a record of what was decided, not a forecast. Devyard had no place for that: an agent phase runs once and reports an outcome, a person phase waits without an agent, and the agent drawer ([0070](0070-a-drawer-conversation-is-one-agent-session.md)) changes no file.

The alternatives:

- **A person phase with a hand-off** to an external tool, such as a local agent session. The work happens outside Devyard: no thread, no usage, no record, and the next phase starts from a worktree it knows nothing about.
- **A static preview** of screenshots after each build round. The person reacts to pictures, every reaction is a full agent step with its prompt, gate and review, and nothing can be tried on the running app.
- **The drawer as it is.** It talks, but changes no file and is not part of the workflow.

## Decision

- A phase of kind `interactive` has a `prompt`, an optional `sandbox`, and `actions` like a person phase, each of which moves the item (`to` or `workflow`, no `runs`). It has no outcomes, counters or guards. The engine still moves the item, on a person's action only; the agent never does.
- When the item enters the phase, the agent runs the brief. Each message of a person is a turn of one agent session in the worktree of the item. A message sent while a turn runs is **queued** as the next turn, not a steer: each message gets its own turn, step and answer in the thread, a steer would mix two messages into one answer, and an agent without the steering extension cancels its turn on a steer anyway. **Stop** cancels the running turn; the queued messages then run.
- Lifetime as in the drawer: no process stays alive for days. A runtime with a session (`acp`) keeps a host between turns until its idle limit, through the turn sessions the drawer uses, now in `src/sessions/`. The next message attaches, resumes, or opens a fresh session with the brief, a note that the worktree holds earlier work, and the message. A runtime without a session runs each message as one `run()` that resumes the stored session with the `resume` of its profile. With neither, the turn fails with the reason in the thread: the agent profile is the choice of each developer, so the loader cannot check it. A step in a `container` sandbox keeps to the resume path, as in [0068](0068-agent-steps-run-through-the-session-host-and-a-steer-goes-in-live.md).
- **One step per turn.** Each turn is an agent step of the phase, with its own usage row, its process, its log (the part of the host log that belongs to the turn) and its answer. This keeps the step model, the usage sums, the Runs page and the restart pick-up of [0058](0058-agents-survive-a-restart-of-devyard-which-picks-them-up-again.md): a running turn step records the host, and a restart attaches to it, or adopts the run of the resume path. A step per host would stay running while the person thinks and count its usage only when the host ends; a step per visit would mix many prompts in one run. The cost of a turn is the difference of the cumulative cost that the agent reports. Only the first turn and a fresh fallback carry the prompt file, so the scorer grades the brief and not the short prompts of Devyard. The timeout of the profile applies to a running turn; the wait between turns has none.
- The messages of the person and the answers of the agent are thread messages, so later phases read them in `thread.md` with their attachments. The agent talks through files and writes no `result.json`; each turn asks it to keep `.devyard/session-record.md`, a short record of what was decided and what was tried and dropped. Devyard keeps it in the item folder and writes it into the contract of every later step.
- **Leaving the phase.** An action first cancels a running turn, then closes the session, waits for the host, and ends what is left of its process group; then it moves the item. A turn that the agent starts on its own after a close was asked ([0067](0067-a-session-host-keeps-an-acp-agent-open-behind-a-session-port.md) left it open) ends the same way: cancel, then close, then end the group. Archiving or merging the item closes the session too.
- **Live view.** A running turn writes the message chunks of the agent to the answer file of its step and appends `step.output` events on the outbox, so the item page follows the live answer and activity over the existing Server-Sent Events ([0020](0020-one-http-api-with-an-event-outbox-and-server-sent-events.md)). No second transport.
- **Waiting.** The item waits for the person when a turn ends, not while the agent works: the card is in the `working` lane while a turn runs and in the lane of the phase otherwise, and a turn that ends notes that the item waits ([0044](0044-notify-a-person-when-an-item-waits.md)).

## Consequences

- A team can put discovery before the spec: the example workflow `discovery` shapes the item live, then an agent phase writes the spec from the diff and the record and adds tests, and the usual gate, review and publishing follow.
- The turns cost tokens like any step and show on the Runs page; the follow-up turns are not scored.
- The phase never finishes on its own. An item can wait in it for days without a process; the next message resumes the session or starts a fresh one.
- A message that reaches a host in the moment it ends at its idle limit is sent again to a new host, as in the drawer.

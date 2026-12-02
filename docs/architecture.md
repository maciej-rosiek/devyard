# Architecture

Devyard is one Node process. It takes work from sources, runs coding agents on each item through the phases of a workflow, and stops where a person must decide. Nothing in the code is specific to one team: a team brings its sources, workflows, prompts, repositories, gate commands and agent profiles as files. The decisions behind this shape are in [adr/](adr/README.md).

## Shape

```
 Sources (manual, plugins: linear, asana, github)  one adapter per kind
      │  watch: filter → team + workflow
      ▼
   Inbox  ── accept / dismiss ──►  Item  ──►  Workflow engine ──► phases from YAML
   (one entry per issue)            │                             agent │ person │ command │ interactive │ done
      ▲                             │
      └── facts back: source status ◄┘  (outbox event → write-back listener)
                                                   │
                  The agent: a worker per run on pi-durable, models of pi-ai providers
                  → live activity, result, usage per model, failure class
                                                   │
                  Executors (git-worktree, directory, script): one worktree per item
                                                   │
                  Code hosts (github): branch and pull request links

 Store: Postgres or SQLite, one Kysely schema and one set of migrations
 API:   Hono under /api, with Server-Sent Events, used by the web app and the agent drawer
 Web:   React, TanStack Query and Router, Tailwind, Base UI, Recharts, built with Vite+
        board, item page, inbox, archive, usage dashboard, settings, agent drawer
```

### Flow of an item

1. A watch polls its source every `pollMinutes` and upserts one inbox entry per issue.
2. A person accepts the entry into a workflow, or the watch has `autoAccept`. The item is created in the `start` phase of the workflow. A person can also create an item by hand, and a `schedule` or `webhook` trigger creates one without a ticket.
3. The runner picks items that need a step, up to `parallelItems` at a time. When the workflow has a `takeOver` phase, the runner first asks the code host for the open pull requests that link the issue of the item, and takes them over. The executor makes the worktree of the item.
4. In an `agent` phase, the runner writes the files of `.devyard/`, runs the agent of the developer with the prompt of the phase, and reads `result.json`. The engine maps the outcome to the next phase and checks the guards.
5. In a `command` phase, the runner runs the gate commands and moves on `onPass` or `onFail`.
6. In a `person` phase, the item waits for an action or a message from the web app. A `pull-request` trigger can move it on a failed check or a review of its pull requests.
7. In an `interactive` phase, the agent runs the brief of the phase, and each message of a person is a turn of one agent session in the worktree, until a person takes an action. Each turn is a step ([ADR 0071](adr/0071-an-interactive-phase-where-a-person-and-an-agent-iterate.md)).
8. Each change writes an event in the same transaction. The write-back listener sets the source status of the new phase; the API sends a Server-Sent Event, and the web app refetches.

## Terms

| Term | Meaning |
| --- | --- |
| Organization | The top tenant. It holds teams and members |
| Team | Owns sources, watches, workflows, items, repositories and agent profiles |
| Member | A user with a role in an organization or a team: `owner`, `admin`, `member` |
| Source | A place where work comes from, with a kind (`manual`, `linear`, `asana`, `github`). Its plugin reads issues and writes facts back |
| Watch | A filter on a source that feeds the inbox of a team, with a target workflow and an optional auto-accept |
| Trigger | A schedule, a webhook or a pull request watch of a team. It creates an item without a ticket, or moves an item when its pull requests change |
| Inbox entry | One issue of a source, seen by a watch: `new`, `accepted` (it became an item) or `dismissed`. It may have a parent issue and a group |
| Group | The lane of an issue in the inbox, for example a goal or an epic of the source. An item keeps the key of its group |
| Attachment | A file that a person added to a message, a chat turn, a new item or an archive note. The agent finds it in `.devyard/attachments/` of the worktree |
| Covered issue | A subtask that a person accepted together with its parent, as part of one item |
| Taken-over pull request | An open pull request that links the issue of an item. The item works on its branch, or on the top branch of its stack |
| Item | One unit of work. It has a workflow, a phase, repositories, a branch, a worktree and an optional link to its source issue |
| Workflow | A YAML file of phases. Each phase has a kind and the moves out of it |
| Phase | The place of an item in its workflow. Each phase sits in a board lane |
| Outcome | What an agent step reports in `result.json`. The workflow maps it to a move |
| Guard | A check on a move: rounds, questions, expected rounds, open decisions. A failed guard sends the item to the fallback phase |
| Step | One run in a phase: an agent run or a gate run. Its folder keeps its files |
| Side step | An agent run that a person action starts and that does not move the item |
| Interactive phase | A phase where a person and an agent iterate in the worktree, one turn per message, on one agent session, until a person takes an action |
| Turn | One prompt and answer of an agent session: a message of a person in an interactive phase, or of the agent drawer |
| Run | One execution of a step, as the Runs page lists it: its state, origin, agent, usage and artifacts. A click opens its details in a side panel, with its score, its files and a link to the step in its item |
| Score | The grade that a scorer prompt of the team gives one finished agent run, with criteria and the issues of its prompt. It belongs to one prompt version: the prompt file and the sha256 of its template |
| Prompt proposal | A change to a prompt that the tuner made from the scores of its runs. A person applies it as a draft pull request, or rejects it |
| Gate | The commands of the team that check a build |
| Usage | Tokens, cost, turns and time of one step, per model |
| Archive | A flag next to the phase: `settled` (done, nothing more to do) or `dropped` (it will not happen) |
| Event | A row of the outbox, written in the same transaction as the change |
| Agent profile | A model provider with its default and fast model and effort, and the models and efforts a developer can pick |
| Executor | The adapter that makes and removes the worktree of an item |

## Rules

1. **The engine moves the item.** An agent reports an outcome in `.devyard/result.json`. The workflow maps each outcome to the next phase, with guards. A prompt never moves an item.
2. **The agent talks through files.** `.devyard/item.md`, `thread.md`, `gate.md`, `previous-step.md` and `session-record.md` go in; `result.json`, `message.md`, `questions.json` and `evidence/` come out. The agent never calls Devyard or a source.
3. **The database is the truth.** Events fan out after the commit. A listener keeps a cursor in the database, so a restart loses no event, and a failed event is retried.
4. **One adapter per kind, one registry per port.** A new source is a plugin folder and one line in `apps/server/src/plugins/index.ts`. A new model provider, executor or code host is one adapter file and one line in its registry. Plugins run in the same process.
5. **Every row has a team or an organization.** Every query of the API filters by the team of the path and the role of the user. No global lists.
6. **Login is off by default.** A local run has one user, `local`, owner of every organization. The `Authenticator` is the seam for OIDC.
7. **Input is checked at the edge.** zod checks the config files, the workflow files, the files of the agent, the request bodies and every answer of a remote API. The code inside trusts the types.
8. **Small modules.** A module owns its folder and exports a small surface through its `index.ts`. No file over about 400 lines. `apps/server/src/architecture.test.ts` checks these rules and the dependency direction on every `pnpm test`.
9. **Store facts, not display status.** The phase is the state that the engine moves. Everything shown next to it, such as the status of the pull requests of an item, is worked out on read from the facts that Devyard stored.

## Store

One Kysely schema and one set of migrations serve Postgres and SQLite. SQLite is the default for a local run and for tests; Postgres runs in Docker Compose. Every command migrates the schema first. Several servers can share one store, but only the one that holds the runner lease in the store runs the items; the others serve the board only ([ADR 0057](adr/0057-one-devyard-runs-the-items-of-a-store-under-a-lease.md)).

The database holds organizations, teams, users, memberships, sources, watches, inbox entries, items, messages, steps, usage, scores, prompt proposals, triggers, attachments, events and the runner lease. Step files stay files: the prompt, the agent log, the result, the message, the questions, the gate logs and the evidence sit in `<runs>/<organization>/<team>/<item>/steps/<step>/`. The attachments of an item sit in `<runs>/<organization>/<team>/<item>/attachments/`, the others in `<runs>/<organization>/<team>/_attachments/`. The chats of the agent drawer sit in `<runs>/_chats/`, the review guides in `<runs>/_guides/<team>/<item>/<review>/`, the runs of source plugins in `<runs>/_sources/<kind>/`.

## Events and live updates

Each change of an item, message, step, inbox entry, setting or chat appends an event row in the same transaction. An in-process bus wakes the listeners after the commit:

- The runner wakes and looks for work.
- The source write-back reads the events it has not handled, applies the facts to the source, and marks each event handled. A failed event retries a few times, then it is skipped with a problem in the log.
- The Server-Sent Events stream of `/api` sends the newest event id per team the user can see. The web app refetches the queries of that team. A client that reconnects sends `Last-Event-ID`.

## The agent

Devyard hosts the loop of every agent itself ([ADR 0073](adr/0073-the-hosted-agent-is-the-only-agent-runtime.md)). For each run it starts a worker, `apps/server/src/cli/agent-worker.ts` on the Node of Devyard, that runs one prompt on pi-durable with its coding tools (`read`, `write`, `edit`, `bash`) in the worktree, keeps the conversation in a session folder in the cache folder, and talks to the model through a pi-ai provider: `claude-code` for a Claude plan, which sends each model request through `claude -p`, a built-in provider of pi-ai with an API key, AWS credentials (`amazon-bedrock`) or a login that `devyard login` keeps per developer (`github-copilot`), or a provider that the team declares in `team.yaml`, such as a company gateway with an OpenAI or Anthropic API and a token command ([ADR 0074](adr/0074-a-team-declares-its-model-providers-and-devyard-keeps-the-provider-logins.md)). The providers sit in one registry, `apps/server/src/agents/pi-worker/providers.ts`; the seed fails on a profile whose provider is in none of them. An agent profile in `team.yaml` names the provider, the default and fast model and effort, and what the settings dialog offers. The worker prints one JSON line per event, and Devyard turns that log into live activity lines, usage per model with the cost that pi-ai reports, the session id for a resume, and a failure class (`auth`, `rate-limit`, `timeout`, `provider`, `runtime`, `agent`, `gate`, `other`). Each agent runs in its own process group and session, and writes its output straight into the log file of its step; the group stops with the step, so nothing an agent started outlives it. Devyard does not stop an agent when it stops itself: the step records the group, and the next start picks the agent up, waits for it, and finishes the step from its log and `result.json`, also when the agent ended while Devyard was down ([ADR 0058](adr/0058-agents-survive-a-restart-of-devyard-which-picks-them-up-again.md)). A rate-limit or provider failure of an agent runs the step again after a pause, up to 6 times, before the workflow treats it as failed ([ADR 0059](adr/0059-retry-an-agent-step-after-a-rate-limit-or-a-provider-error.md)). The run also reports the error that the log names, which becomes the reason of a step without a result, and a person can run a failed step again from the item page ([ADR 0063](adr/0063-name-the-error-of-a-failed-agent-retry-a-blocked-provider-and-run-the-step-again.md)).

The team gives every agent run the same extras, whatever the profile or the phase: the tools of its MCP servers and its skills ([ADR 0076](adr/0076-the-team-gives-its-agents-mcp-servers-and-skills.md)). The seed copies them into each profile, as it does a declared provider, and the worker gets them as `--agent-tools`. It connects to each server with the MCP client of the official SDK before the first turn and registers each tool as a deferred pi-durable tool `mcp__<server>__<tool>`, which the agent loads with `tool_search`; a server that does not start leaves the run without its tools and a line in the log. A server with an OAuth login takes the access token of the developer from the logins file of the provider logins, and the worker refreshes it there under the lock; `devyard login mcp:<server>` and the settings dialog run the login with the client auth of the SDK ([ADR 0078](adr/0078-devyard-keeps-the-oauth-logins-of-mcp-servers.md)). It lists the skills of the team folders and of `.claude/skills/` and `.agents/skills/` of the worktree and its repositories in a section of the system prompt, and the agent reads a `SKILL.md` with `read` when its task matches.

A run is one worker for one prompt. A second port, `AgentSession`, keeps an agent open between turns: it opens a session host, sends it commands (a prompt, a cancel, a steer, a close), and reads its events from the log, also after a restart of Devyard, when it attaches to the host by its log and process group ([ADR 0067](adr/0067-a-session-host-keeps-an-acp-agent-open-behind-a-session-port.md)). The host is the worker itself with `--control`: it keeps its pi-durable session open, takes its commands from `control.jsonl` next to its log, queues the prompts, puts a steer into the running turn after its tool round, and writes its log like any run, so the log stays the journal ([ADR 0075](adr/0075-the-agent-worker-is-the-session-host.md)). Agent steps on the `host` sandbox run through the host: the host is the process group of the step, so the timeout, the quiet-result rule and the pick-up after a restart act on it as on a one-prompt run, and **Steer now** sends a `steer` into the running session instead of stopping the agent ([ADR 0068](adr/0068-agent-steps-run-through-the-session-host-and-a-steer-goes-in-live.md)); a step in a `container` keeps one prompt per worker and steers by a stop and a resume ([ADR 0043](adr/0043-steer-a-running-agent.md)). A phase with `continuesSession` resumes the session of its previous step for the next question round, with no process alive while the item waits ([ADR 0069](adr/0069-a-question-round-continues-the-session-of-its-phase.md)). The agent drawer uses the same port: a drawer conversation is one session, each message a turn, and the host ends after its idle limit and is resumed with the next message ([ADR 0070](adr/0070-a-drawer-conversation-is-one-agent-session.md)). An interactive phase uses the same turn sessions (`apps/server/src/sessions/`), one turn per message, each turn a step with its own usage; in a `container` it resumes the stored session with one run per message ([ADR 0071](adr/0071-an-interactive-phase-where-a-person-and-an-agent-iterate.md)).

Each developer picks the profile, model and effort in the settings dialog. The choice lives in `preferences.json` of the data folder, not in the team files. A phase with `fastAgent` and the runs of source plugins use the `fast` model and effort of the profile.

## Scoring

A scorer prompt of the team grades each finished agent run once its follow-up is known: the next step ended, a person wrote, or a wait passed. The scoring service runs the scorer in a folder of the step, outside the worktree, and keeps the score with the prompt version of the run. It takes only the slots that no item needs. A person scores the runs selected on the Runs page, several runs in one scorer run, also runs from before Devyard recorded prompt versions: its prompt file comes from its workflow phase, and its version stays unknown. The scores are the input for better prompts: the Runs page and the dashboard show them per prompt version ([ADR 0034](adr/0034-score-each-agent-run-with-a-prompt-of-the-team.md)).

## Prompt tuning

On a cron of the team, Devyard looks for prompts whose current version scores low, and runs a tuner prompt that reads the prompt and its scored runs and proposes a new version. A person reviews the diff on the Prompts page and applies it: Devyard opens a draft pull request in the repository of the team config, or writes the file. Nothing changes a prompt without a person ([ADR 0035](adr/0035-propose-prompt-changes-from-the-scores-and-let-a-person-apply-them.md)).

## Executors

An executor makes one worktree per item, so items run in parallel without touching each other. `git-worktree` checks out the repositories of the item from a bare cache; `directory` makes an empty folder; `script` calls the commands of the team. The executor also fingerprints a worktree, so a step with `forbidsChanges` can tell when the agent changed files. Work on one git repository runs one at a time, because `git worktree add` locks it.

## Code hosts

A code host turns the remote URL of a checkout into a repository path, a branch URL and the newest pull request of the branch. The item page shows them. It also finds the open pull requests that link the issues of an item, for a take-over, and tells which of them are merged or closed. `github` uses the `gh` CLI.

## Code layout

The folders of `apps/server/src/` and what each owns are in [development.md](development.md#code-layout).

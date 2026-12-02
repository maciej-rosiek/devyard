# Architecture decision records

One file per decision: the title, the status, the context, the decision and the consequences. A new record takes the next number. A record that a later one replaces gets the status `Superseded by NNNN`.

| ADR | Decision |
| --- | --- |
| [0001](0001-ports-with-one-adapter-per-kind.md) | Ports with one adapter per kind |
| [0002](0002-typescript-that-node-runs-directly.md) | TypeScript that Node runs directly |
| [0003](0003-a-platform-for-many-organizations-and-teams.md) | A platform for many organizations and teams |
| [0004](0004-the-agent-talks-through-files.md) | The agent talks through files |
| [0005](0005-workflows-are-files-and-the-engine-moves-the-item.md) | Workflows are files, and the engine moves the item |
| [0006](0006-questions-in-rounds-with-hard-limits.md) | Questions in rounds, with hard limits |
| [0007](0007-decision-records-of-an-item.md) | Decision records of an item (the record files superseded by 0077) |
| [0008](0008-the-gate-is-a-list-of-commands.md) | The gate is a list of commands |
| [0009](0009-agents-run-without-a-sandbox-for-now.md) | Agents run on the developer's machine without a sandbox, for now |
| [0010](0010-agent-model-and-effort-per-developer.md) | Agent, model and effort per developer |
| [0011](0011-items-in-parallel.md) | Items in parallel, one worktree each |
| [0012](0012-draft-pull-requests-on-a-click.md) | Draft pull requests on a click |
| [0013](0013-one-review-run-after-the-gate.md) | One review run after the gate |
| [0014](0014-archive-settled-and-dropped-items.md) | Archive settled and dropped items |
| [0015](0015-sources-watches-and-an-inbox.md) | Sources, watches and an inbox |
| [0016](0016-a-source-gets-only-finished-facts.md) | A source gets only finished facts |
| [0017](0017-source-plugins.md) | Source plugins |
| [0018](0018-agent-drawer-with-proposals.md) | Agent drawer with proposals |
| [0019](0019-postgres-and-sqlite.md) | Postgres and SQLite with one Kysely schema |
| [0020](0020-http-api-with-an-event-outbox-and-sse.md) | One HTTP API with an event outbox and Server-Sent Events |
| [0021](0021-react-web-app-with-vite-plus.md) | React web app built with Vite+ |
| [0022](0022-login-off-by-default.md) | Login off by default |
| [0023](0023-a-source-groups-nests-and-keys-its-issues.md) | A source groups, nests and keys its issues |
| [0024](0024-item-docs-in-a-shared-folder.md) | Item docs in a shared folder |
| [0025](0025-accept-several-entries-or-a-parent-with-its-subtasks-and-filter-the-inbox.md) | Accept several entries, or a parent with its subtasks as one item, and filter the inbox |
| [0026](0026-an-asana-source-plugin-over-rest.md) | An Asana source plugin over REST |
| [0027](0027-a-person-sets-the-source-status-and-a-source-takes-an-estimate-and-pull-request-links.md) | A person sets the source status, and a source can take an estimate and pull request links |
| [0028](0028-take-over-the-open-pull-requests-of-an-item.md) | Take over the open pull requests of an item |
| [0029](0029-the-next-step-reads-the-previous-step.md) | The next step reads the previous step |
| [0030](0030-a-step-ends-with-the-process-group-of-its-agent.md) | A step ends with the process group of its agent |
| [0031](0031-the-asana-plugin-reads-a-goals-board-a-flat-board-or-my-tasks.md) | The Asana plugin reads a goals board, a flat board or My tasks |
| [0032](0032-triggers-start-and-steer-items-without-a-ticket.md) | Triggers start and steer items without a ticket |
| [0033](0033-a-runs-list-across-items.md) | A runs list across items |
| [0034](0034-score-each-agent-run-with-a-prompt-of-the-team.md) | Score each agent run with a prompt of the team |
| [0035](0035-propose-prompt-changes-from-the-scores-and-let-a-person-apply-them.md) | Propose prompt changes from the scores, and let a person apply them |
| [0036](0036-score-a-run-on-request.md) | Score a run on request |
| [0037](0037-score-runs-in-bulk-from-the-runs-list.md) | Score runs in bulk from the runs list |
| [0038](0038-attachments-on-every-message-and-the-agent-reads-them.md) | Attachments on every message, and the agent reads them |
| [0039](0039-pull-request-cursors-from-the-moment-the-item-got-the-pull-request.md) | Pull request cursors from the moment the item got the pull request |
| [0040](0040-a-restart-stops-the-agents-that-a-crash-left-running.md) | A restart stops the agents that a crash left running (superseded by 0058) |
| [0041](0041-remove-the-worktree-of-an-archived-item-but-never-unsaved-work.md) | Remove the worktree of an archived item, but never unsaved work |
| [0042](0042-store-pull-request-facts-and-work-out-the-status-on-read.md) | Store pull request facts, and work out the status on read |
| [0043](0043-steer-a-running-agent.md) | Steer a running agent |
| [0044](0044-notify-a-person-when-an-item-waits.md) | Notify a person when an item waits |
| [0045](0045-run-steps-in-a-sandbox-with-the-credentials-of-their-phase.md) | Run steps in a sandbox, with the credentials of their phase |
| [0046](0046-the-architecture-rules-are-tests.md) | The architecture rules are tests |
| [0047](0047-acceptance-tests-in-gherkin-on-a-real-server.md) | Acceptance tests in Gherkin, on a real server with fake agents |
| [0048](0048-a-github-issues-source-plugin-over-the-gh-cli.md) | A GitHub issues source plugin over the gh CLI |
| [0049](0049-ask-before-updating-the-source-issue-with-updates-per-source.md) | Ask before updating the source issue, with updates per source |
| [0050](0050-read-the-comments-of-an-issue-and-write-the-description-back-only-on-request.md) | Read the comments of an issue, and write the description back only on request |
| [0051](0051-ask-for-a-source-update-in-the-dialog-of-the-action.md) | Ask for a source update in the dialog of the action |
| [0052](0052-split-and-merge-items-with-an-agent-and-a-person.md) | Split and merge items, with an agent and a person |
| [0053](0053-show-each-pull-request-on-the-card-and-observe-them-without-a-trigger.md) | Show each pull request on the card, and observe them without a trigger |
| [0054](0054-note-an-agent-that-printed-nothing-for-a-while.md) | Note an agent that printed nothing for a while |
| [0055](0055-copy-ignored-files-into-new-worktrees.md) | Copy ignored files into new worktrees |
| [0056](0056-run-acp-agents-through-a-bridge-command.md) | Run ACP agents through a bridge command (superseded by 0073) |
| [0057](0057-one-devyard-runs-the-items-of-a-store-under-a-lease.md) | One Devyard runs the items of a store, under a lease |
| [0058](0058-agents-survive-a-restart-of-devyard-which-picks-them-up-again.md) | Agents survive a restart of Devyard, which picks them up again |
| [0059](0059-retry-an-agent-step-after-a-rate-limit-or-a-provider-error.md) | Retry an agent step after a rate limit or a provider error |
| [0060](0060-verify-every-change-in-ci-with-hooks-and-the-rules-as-tests.md) | Verify every change in CI, with hooks, and with the rules as tests |
| [0061](0061-a-review-guide-of-the-changes-on-request.md) | A review guide of the changes, on request |
| [0062](0062-one-review-per-pull-request-and-sync-the-worktree-on-a-click.md) | One review per pull request, and sync the worktree on a click |
| [0063](0063-name-the-error-of-a-failed-agent-retry-a-blocked-provider-and-run-the-step-again.md) | Name the error of a failed agent, retry a blocked provider, and run the step again |
| [0064](0064-attachments-have-no-size-limit.md) | Attachments have no size limit |
| [0065](0065-the-tuner-sees-its-earlier-proposals-and-keeps-a-prompt-short.md) | The tuner sees its earlier proposals and keeps a prompt short |
| [0066](0066-label-claude-code-runs-devyard.md) | Label Claude Code runs devyard |
| [0067](0067-a-session-host-keeps-an-acp-agent-open-behind-a-session-port.md) | A session host keeps an ACP agent open, behind a session port (the ACP host superseded by 0075) |
| [0068](0068-agent-steps-run-through-the-session-host-and-a-steer-goes-in-live.md) | Agent steps run through the session host, and a steer goes in live |
| [0069](0069-a-question-round-continues-the-session-of-its-phase.md) | A question round continues the session of its phase |
| [0070](0070-a-drawer-conversation-is-one-agent-session.md) | A drawer conversation is one agent session |
| [0071](0071-an-interactive-phase-where-a-person-and-an-agent-iterate.md) | An interactive phase where a person and an agent iterate |
| [0072](0072-a-hosted-agent-on-pi-durable-as-one-more-runtime.md) | A hosted agent on pi-durable as one more runtime (partly superseded by 0073) |
| [0073](0073-the-hosted-agent-is-the-only-agent-runtime.md) | The hosted agent is the only agent runtime |
| [0074](0074-a-team-declares-its-model-providers-and-devyard-keeps-the-provider-logins.md) | A team declares its model providers, and Devyard keeps the provider logins |
| [0075](0075-the-agent-worker-is-the-session-host.md) | The agent worker is the session host |
| [0076](0076-the-team-gives-its-agents-mcp-servers-and-skills.md) | The team gives its agents MCP servers and skills (no OAuth login amended by 0078) |
| [0077](0077-one-decisions-file-per-item.md) | One decisions file per item |
| [0078](0078-devyard-keeps-the-oauth-logins-of-mcp-servers.md) | Devyard keeps the OAuth logins of MCP servers |
| [0079](0079-the-worker-keeps-its-variables-from-the-tools-of-the-agent.md) | The worker keeps its variables from the tools of the agent |

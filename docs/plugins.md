# Source plugins

A source is where a team keeps its work: an issue tracker, a project board. Devyard reads issues from a source into the inbox, and writes the progress of an item back to it. Each kind of source is a plugin. Devyard ships the `linear`, `asana` and `github` plugins. The `manual` source is built in: it has no issues and takes no write-back.

A plugin is one folder in `apps/server/src/plugins/` and one line in `apps/server/src/plugins/index.ts`.

## The contract

The contract is in `apps/server/src/ports/source-plugin.ts`:

```ts
export type RunSourceAgent = (source: Source, prompt: string, logFile: string) => Promise<void>;

export interface SourcePluginContext {
  env: Readonly<Record<string, string | undefined>>;
  runAgent: RunSourceAgent;
  runsDir: string;
}

export interface SourcePlugin {
  kind: string;
  create(context: SourcePluginContext): SourceAdapter;
}
```

`kind` is the name that a source in `sources.yaml` uses in its `kind` field. `create` runs once, when Devyard starts. It returns the `SourceAdapter` that serves every source of that kind, in every team. The adapter has the same `kind` as the plugin.

## The context

The context gives a plugin what it needs from Devyard. A plugin imports nothing from the rest of the app, only the types in `apps/server/src/ports/`, `apps/server/src/domain/` and the helpers in `apps/server/src/shared/`.

| Field | What it is |
| --- | --- |
| `env` | The environment of the process, with the `.env` file next to `devyard.yaml` loaded. A plugin reads its own settings from it, named `DEVYARD_<KIND>_*`, for example `DEVYARD_LINEAR_API_KEY`. Keep secrets here, never in `sources.yaml` |
| `runAgent` | Runs the coding agent of the team on a prompt, on the fast model of the agent profile, in the home folder of the team. It writes the log of the run to `logFile` and fails when the agent fails. Use it when the agent can reach the source through its own tools, for example an MCP server, and the plugin has no API key |
| `runsDir` | A folder of the plugin for the files of its runs: prompts, logs, output files. It may not exist yet |

## The adapter

The port is `SourceAdapter` in `apps/server/src/ports/source.ts`. Every method gets the `Source` it works on: its `id`, `teamId`, `name` and the `config` from `sources.yaml`.

| Method | What it does |
| --- | --- |
| `poll(source, watch)` | Lists the issues that the watch takes. The `filter` of the watch says which ones. Return them without their description (`body: ''`) when that makes the poll faster: the inbox reads the full issue with `get` when a person opens it. Devyard calls `poll` every `pollMinutes` of the watch, and when a person refreshes the inbox |
| `get(source, externalId)` | Reads one issue, with its description. Returns `undefined` when the issue does not exist |
| `apply(source, externalId, facts)` | Writes facts back to the issue. `facts.status` is a status name to set. `facts.archived` is set when the item was archived. `facts.title` and `facts.description` are set when a step of a workflow changed them. `facts.assignee` is the person to assign: `me` is the person whose credentials the plugin uses, any other value is a person of the source. The new assignee replaces the old ones. `facts.estimateHours` and `facts.pullRequests` are set when a step reported them; a plugin without a place for them ignores them. Apply only the facts that are present. Do nothing when the issue already has them |
| `archiveStatus(source, kind)` | The status to set when an item is archived as `settled` or `dropped`. An empty string sets no status |
| `lanes(source)` | The status lanes of the inbox. `order` is the order of the lanes, `open` the lanes that start open, `hidden` the statuses that the inbox filter hides by default |
| `promptValues(sourcesOfKind)` | Values for the prompt templates of the team, for example the name of the tracker team. Devyard passes the sources of the team that have this kind. Return an empty object when there are none to give |
| `statuses(source)` | Optional. The statuses a person can pick on the item page. Without it, the item page shows the status as text |

A `SourceIssue` has an `externalId` (the key of the issue in the source, for example `ACME-12`), a `url`, a `title`, a `body`, the `sourceStatus` (a status name), the `sourceUpdatedAt` time, free `properties`, and from `get` the `comments` (`author`, `createdAt`, `body` in Markdown, `url`), oldest first. Keep the comments out of the `body`. The inbox shows each property as a name and a value: assignee, priority, labels and so on.

A plugin may add the shape of its tracker ([ADR 0023](adr/0023-a-source-groups-nests-and-keys-its-issues.md)):

| Field | What it is |
| --- | --- |
| `key` | The item key that the source proposes, for example a custom id in the title. Accepting the entry gives the item this key. Without it, an `externalId` like `ACME-12` is the key, and any other issue gets a key of the team sequence |
| `parentId` | The `externalId` of the parent issue. The inbox shows the issue under its parent |
| `group` | The lane of the issue: `key`, `title`, `url`, `open` (the lane starts open) `rank` (the order of the lanes) and an optional `owner` (who owns the goal or epic behind the lane). When any issue has a group, the inbox groups by group and shows the status on each card. The item keeps the group key, and prompts get it as `{groupKey}` |
| `owner` | `you` when the person whose credentials the plugin uses owns the issue, `other`, or `none`. The default inbox filter shows an unassigned issue only when a parent issue or the group is yours |

When `sourceUpdatedAt` of a polled issue is later than the last read, the inbox reads the issue again with `get`.

## Config and filter

The `config` of a source and the `filter` of a watch come from `sources.yaml` as plain objects. Devyard does not know their shape. The plugin checks them with zod each time it uses them, and throws a clear error when they do not match. Keep the schemas in a `schemas.ts` of the plugin.

```ts
export const linearSourceConfigSchema = z.object({
  team: z.string().min(1),
  label: text,
  statusOrder: texts,
  openStatuses: texts,
  archiveStatuses: z
    .object({ settled: text, dropped: text })
    .nullish()
    .transform((value) => value ?? { settled: '', dropped: '' }),
});

export function configOf(source: Source): LinearSourceConfig {
  return linearSourceConfigSchema.parse(source.config);
}
```

Check every answer of a remote API with zod too, at the edge where it comes in.

## Register a plugin

Add the plugin to the list in `apps/server/src/plugins/index.ts`:

```ts
export const SOURCE_PLUGINS: SourcePlugin[] = [linearPlugin, asanaPlugin, githubPlugin];
```

At start, `apps/server/src/app/index.ts` calls `create` of each plugin with the context and registers the adapter it returns. A source whose `kind` has no plugin fails when Devyard first polls or writes it.

## Tests

Test the main behavior of each adapter: a poll that turns the answer of the source into source issues. Mock at the transport: inject a `fetch` function into the API client, or a `runAgent` that copies a recorded output file. Keep recorded answers in `fixtures/` of the plugin, with neutral data.

## Worked example: Linear

The folder `apps/server/src/plugins/linear/`:

| File | What it holds |
| --- | --- |
| `index.ts` | The plugin. It picks the adapter from the environment |
| `config.ts` | The kind, `configOf`, and the parts that both adapters share: `archiveStatus`, `lanes`, `promptValues` |
| `schemas.ts` | The zod schemas of the config, the watch filter and the files the agent writes |
| `api-adapter.ts`, `graphql.ts` | The adapter that calls the Linear GraphQL API, and its small client |
| `adapter.ts`, `prompts.ts`, `prompts/*.md` | The adapter that runs the coding agent with its Linear MCP server, and its prompts |
| `fixtures/`, `*.test.ts` | A recorded agent output and one test per adapter |

The plugin:

```ts
export const linearPlugin: SourcePlugin = {
  kind: LINEAR_KIND,
  create({ env, runAgent, runsDir }) {
    const apiKey = env['DEVYARD_LINEAR_API_KEY']?.trim();
    return apiKey ? createLinearApiSourceAdapter(linearGraphql(apiKey)) : createLinearSourceAdapter({ runAgent, runsDir });
  },
};
```

With `DEVYARD_LINEAR_API_KEY` set, the plugin calls the API: a poll takes well under a second and costs nothing. Without it, the plugin runs the coding agent. Each run gets a prompt from `prompts/`, writes a JSON file into a folder under `runsDir`, and the adapter checks that file with zod. The runs of one source go one at a time.

How Linear maps to the adapter:

| Adapter | Linear |
| --- | --- |
| `config.team` | The Linear team, for example `Acme Web` |
| `config.label` | A label that Devyard adds to an issue when it sets a status, so the team sees which issues Devyard works on |
| `filter` | `team`, `statuses`, `labels`, `assignee`. Without `statuses`, the issues with the status type backlog or unstarted |
| `poll` | The issues of the team that match the filter, up to 500 |
| `get` | One issue by its identifier, with the description. Linear answers "Entity not found" for a missing one |
| `apply` | `issueUpdate` with the state, the labels, the assignee, the title and the description. `me` is the `viewer`. Any other assignee is the person whose name, display name or email matches it, ignoring case; the write fails when nobody matches. Without an API key, the agent gets one line per change |
| `archiveStatus` | `config.archiveStatuses.settled` or `.dropped`, for example `Canceled` |
| `lanes` | `config.statusOrder` and `config.openStatuses` |
| `promptValues` | `linearTeam` and `linearLabel`, for prompts such as "create the issue in {linearTeam}" |

A goals board in `sources.yaml`:

```yaml
sources:
  - id: linear
    kind: linear
    name: Linear
    config:
      team: Acme Web
      label: devyard
      statusOrder: [Triage, Todo, Backlog]
      openStatuses: [Triage, Todo]
      archiveStatuses:
        dropped: Canceled
    watches:
      - id: linear-triage
        name: Triage of Acme Web
        workflow: triage
        filter:
          statuses: [Triage]
```

## Asana

The folder `apps/server/src/plugins/asana/` reads and writes Asana over the REST API with a personal access token in `DEVYARD_ASANA_TOKEN` ([ADR 0026](adr/0026-an-asana-source-plugin-over-rest.md)). It has no agent mode.

| File | What it holds |
| --- | --- |
| `index.ts`, `adapter.ts` | The plugin and the adapter |
| `config.ts`, `schemas.ts` | The kind, `configOf`, `archiveStatus`, `lanes`, `promptValues`, and the zod schemas of the config, the filter and the answers of Asana |
| `rest.ts` | The REST client, with pages through `next_page.offset` and an injected `fetch` |
| `poll.ts`, `poll-goals.ts`, `poll-board.ts`, `poll-my-tasks.ts`, `poll-tree.ts` | The poll of each shape, and the tree of a task and its subtasks |
| `apply.ts` | The write |
| `task-fields.ts`, `task-names.ts` | Custom fields, owners, and the key in a task name |
| `html-to-markdown.ts`, `markdown-to-html.ts` | The rich text of a task as markdown, and back |

The plugin reads one of three shapes ([ADR 0031](adr/0031-the-asana-plugin-reads-a-goals-board-a-flat-board-or-my-tasks.md)):

| Shape | Config | Issues |
| --- | --- | --- |
| Goals board | `project` and `groupSections` | The subtasks of the tasks in the group sections, up to `depth`. The group task is the lane: a goal or an epic |
| Flat board | `project`, no `groupSections` | The tasks of the sections, with their subtasks up to `depth` under them. The lanes are statuses, or the sections with `groupBy: section` |
| My tasks | `myTasks.workspace` | The open tasks of the owner of the token, wherever they live, with their subtasks up to `depth`. `groupBy: project` makes the first project of each task, or of its parent or grandparent, its lane |

How Asana maps to the adapter:

| Adapter | Asana |
| --- | --- |
| `config.project` | The project gid. Name `project` or `myTasks`, not both |
| `config.myTasks.workspace` | The workspace gid of the My tasks list of the owner of the token |
| `config.groupSections` | The sections whose tasks are the groups, for example goals or epics. Their order is the order of the lanes. Empty: a flat board |
| `config.sections` | Flat board: the sections to read, in this order. Empty: every section, in the order of the project |
| `config.groupBy` | My tasks: `project` groups each task by its first project, or the first project of its parent or grandparent. Flat board: `section` makes each section a lane, in the order of `sections`. Default `none` |
| `config.statusOrder`, `config.openStatuses` | Flat board and My tasks: the order of the status lanes, and the lanes that start open. Default order: `sections` when there is no `statusField`. Default open: every lane of the order |
| `config.openSections` | Goals board: the groups of these sections start open. Flat board with `groupBy: section`: these section lanes start open |
| `config.depth` | Goals board: `1` the subtasks of a group task are the issues, `2` (default) their subtasks too. Flat board and My tasks: the levels of subtasks under a task, `0`, `1` (default) or `2` |
| `config.childName` | A regular expression for the first level of subtasks: a direct subtask of a group task, or of a task of a flat board or My tasks, is an issue only when its name matches. Empty: every subtask |
| `config.keyPattern` | A regular expression. Its first group in a task name is the `key` of the issue, and the title is the rest of the name after ` - ` |
| `config.statusField` | An enum custom field that holds the status. Empty: the section is the status (of the group task, of the task on a flat board, of the task in My tasks), and on a project a status moves the task to that section. My tasks without a status field writes no status |
| `config.hiddenStatuses` | The statuses that the inbox filter hides by default |
| `config.ownerFields` | People fields that make a group task yours, besides its assignee. They also set the `owner` of the group, so unassigned subtasks of your goals stay in your inbox |
| `config.shownFields` | Custom fields the inbox shows as properties, besides the assignee. A field without a value is left out |
| `config.estimateField` | A number field for `facts.estimateHours`. Empty: no estimate |
| `config.pullRequestComments` | `true`: one comment for each new pull request. Default `false` |
| `config.pullRequestComment` | The text of that comment when the step gave none, with `{url}` and `{title}`. Empty: only a pull request with a `comment` from the step gets one |
| `config.archiveStatuses` | `settled` and `dropped`: the status to set when an item is archived |
| `config.apiUrl` | The API, `https://app.asana.com/api/1.0` by default |
| `filter` | `groups`: `mine` or `all` (default), for a goals board. `sections`: a subset of the sections to read (of `groupSections`, of the board, or of My tasks) |
| `poll` | The open tasks of the shape, then their open subtasks to `depth`. The task gid is the `externalId`, `modified_at` the `sourceUpdatedAt`. A subtask without a status takes the status of its parent |
| `get` | One task, with its rich text as markdown |
| `apply` | The status, the name (with its key in front), the rich text, the estimate, the assignee (`me`, an email or a user gid, as Asana takes them) and, with `pullRequestComments`, one comment per new pull request: the `comment` of the step as rich text, with the link added when it is missing, else the template |
| `statuses` | The enabled options of `statusField` (of the project, or of the workspace for My tasks), or the sections of the project |
| `promptValues` | `asanaProject` |

A source in `sources.yaml`:

```yaml
sources:
  - id: asana
    kind: asana
    name: Asana
    config:
      project: '1200000000000000'
      groupSections: [Epics, Later]
      openSections: [Epics]
      childName: '\[[^\]]+\]'
      keyPattern: '^(ACME-\d+(?:-\d+)*)'
      statusField: Status
      hiddenStatuses: [Done]
      ownerFields: [Owner]
      shownFields: [Estimate, Priority]
      estimateField: Estimate
      pullRequestComments: true
      pullRequestComment: 'Pull request: {title} {url}'
    watches:
      - id: asana-epics
        name: My epics
        workflow: delivery
        filter:
          groups: mine
```

A flat board, with the sections as the statuses:

```yaml
sources:
  - id: asana-bugs
    kind: asana
    name: Bugs
    config:
      project: '1200000000000001'
      sections: [Inbox, Next, Doing]
      openStatuses: [Inbox, Next]
      depth: 1
    watches:
      - id: asana-bugs
        name: Bugs
        workflow: delivery
```

The same board with one lane per section, next to the status filter of the inbox:

```yaml
    config:
      project: '1200000000000001'
      sections: [Bugs, Features]
      groupBy: section
      openSections: [Bugs, Features]
      statusField: Status
```

My tasks, grouped by project:

```yaml
sources:
  - id: asana-mine
    kind: asana
    name: My tasks
    config:
      myTasks:
        workspace: '1100000000000000'
      groupBy: project
      depth: 0
    watches:
      - id: asana-mine
        name: My tasks
        workflow: delivery
```

## GitHub

The folder `apps/server/src/plugins/github/` reads and writes GitHub issues with the `gh` CLI, as the person `gh` is signed in as ([ADR 0048](adr/0048-a-github-issues-source-plugin-over-the-gh-cli.md)). It needs no token of its own: run `gh auth login` on the machine of Devyard. On GitHub Enterprise, sign `gh` in to that host.

| File | What it holds |
| --- | --- |
| `index.ts`, `adapter.ts` | The plugin, and the adapter with the poll and the read |
| `config.ts`, `schemas.ts` | The kind, `configOf`, the statuses, the keys, `archiveStatus`, `lanes`, `promptValues`, `statuses`, and the zod schemas of the config, the filter and the answers of `gh` |
| `queries.ts` | The GraphQL queries of the search and the read, and the search query of a watch |
| `issues.ts` | An issue of GitHub as a source issue: its group, its parent, its owner and its comments |
| `apply.ts` | The write |
| `gh.ts` | The `gh` runner, injected into the adapter so the tests record its answers |

How GitHub maps to the adapter:

| Adapter | GitHub |
| --- | --- |
| `config.repositories` | The repositories to read, as `owner/name`. Required |
| `config.statusLabels` | Labels that stand for statuses, in the order of the lanes, for example `[ready, in progress, in review]`. The statuses are `Open`, these labels, and `Closed` |
| `config.openStatuses` | The lanes that start open. Default: `Open` and the status labels |
| `config.label` | A label to add when Devyard first sets a status, for example `devyard`. Empty: none |
| `config.groupBy` | `milestone` makes the milestone of an issue its lane, when no ancestor of a group type gives it one. Default `none`: the lanes are statuses |
| `config.groupTypes` | Issue types whose issues are lanes, for example `[Epic]`. Such an issue is no inbox entry but a lane: an issue up to three levels below it is in its lane, unless a nearer ancestor is of a group type too. The lanes are ordered by the number of their issue, and a lane is yours when the person of `gh` is an assignee of its issue. Default empty |
| `config.pullRequestComments` | `true`: one comment for each new pull request of the item, with the `comment` of the step or `Pull request: {title} {url}`. Default `false` |
| `config.archiveStatuses` | `settled` and `dropped`: the status to set when an item is archived. Default `Closed` for both |
| `filter` | `repositories`: a subset of the repositories of the source. `labels`: the issue has each of them. `assignee`: a login, or `@me`. `types`: the issue has one of these issue types. `search`: more of a GitHub search query, for example `no:assignee sort:created-asc` |
| `poll` | `gh api graphql` with a search of the open issues of each repository, `repo:owner/name is:issue is:open label:"bug" assignee:@me type:"Bug"` and the `search` of the filter, in pages of 100, at most 500 each, without their bodies. `owner/name#number` is the `externalId`, `updatedAt` the `sourceUpdatedAt`. The issue type is the property `type` |
| `parentId` | The parent of a sub-issue, when the parent is not of a group type. The inbox shows the sub-issue under its parent, or alone when the watch does not take the parent, and a person can accept the parent with its sub-issues |
| `key` | The name of the repository in capitals and the number: `acme/acme-web#12` gives `ACME_WEB-12` |
| `owner` | `you` when the person of `gh` is an assignee, `other` when someone else is, `none` without an assignee |
| `get` | `gh api graphql`: the issue with its body, and its last 100 comments, oldest first, in `comments`. The comments stay out of the body, because a description written back replaces the body |
| `apply` | A status label is added, the other status labels go, and a closed issue opens again. `Open` removes the status labels. `Closed` closes the issue as completed, or as not planned when the item was dropped. The title and the description replace those of the issue. The assignee is a login, and `me` is the person of `gh`: `gh issue edit` adds it and removes the other assignees |
| `statuses` | `Open`, the status labels, `Closed` |
| `promptValues` | `githubRepositories`: the repositories of the GitHub sources of the team |

A source in `sources.yaml`:

```yaml
sources:
  - id: github
    kind: github
    name: GitHub
    config:
      repositories: [acme/acme-web, acme/acme-api]
      statusLabels: [ready, in progress, in review]
      label: devyard
      groupBy: milestone
      groupTypes: [Epic]
      pullRequestComments: true
    watches:
      - id: github-ready
        name: Ready issues
        workflow: delivery
        filter: { labels: [ready], types: [Bug, Feature] }
```

A workflow phase with `sourceStatus: in progress` then moves the label of the issue when the item enters it.


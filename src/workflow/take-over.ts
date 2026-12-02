import type { Team } from '../domain/tenancy.ts';
import { NO_TAKE_OVER, proposedItemKey } from '../domain/work.ts';
import type { CoveredIssue, Item, OpenPullRequest } from '../domain/work.ts';
import type { Workflow } from '../domain/workflow.ts';
import type { CodeHost, LinkedIssue, NamedRemote } from '../ports/code-host.ts';
import type { Executor } from '../ports/runtime.ts';
import type { Store } from '../ports/store.ts';
import { outputOf } from '../shared/command.ts';
import { errorMessage } from '../shared/errors.ts';
import { lowestNumber, planTakeOver, stacksOf, topBranches } from './pull-request-stacks.ts';
import type { TakeOverShare } from './pull-request-stacks.ts';

interface PullRequestTakeOverDependencies {
  store: Store;
  codeHostFor(team: Team): CodeHost;
  now(): Date;
}

export class PullRequestTakeOver {
  private readonly deps: PullRequestTakeOverDependencies;

  constructor(deps: PullRequestTakeOverDependencies) {
    this.deps = deps;
  }

  async check(team: Team, workflow: Workflow, executor: Executor, item: Item): Promise<Item> {
    if (workflow.takeOver === null || item.phase !== workflow.start || item.takeOver.checked || item.source === null) {
      return item;
    }
    const codeHost = this.deps.codeHostFor(team);
    const root = await rootRepositoryOf(codeHost, executor);
    const rootName = root?.name ?? '';
    const remotes = [...team.settings.repositories.map(({ name, cloneUrl }) => ({ name, remoteUrl: cloneUrl })), ...(root ? [root] : [])];
    let found: OpenPullRequest[];
    try {
      found = await codeHost.openPullRequestsLinking(remotes, linkedIssuesOf(item));
    } catch (error) {
      await this.say(item, `Devyard could not search the open pull requests of this item, so it starts without them: ${errorMessage(error)}`);
      return this.deps.store.work.changeItem(
        item.id,
        { takeOver: { ...item.takeOver, checked: true, checkedAt: this.deps.now().toISOString(), rootRepository: rootName } },
        null,
      );
    }
    const plan = planTakeOver(
      found,
      item.coveredIssues.map(({ externalId }) => externalId),
    );
    const splitOff = new Set<string>();
    for (const { externalId, share } of plan.issues) {
      const issue = item.coveredIssues.find((covered) => covered.externalId === externalId);
      if (issue) {
        await this.splitOffIssue(team, workflow, item, issue, share, rootName);
        splitOff.add(externalId);
      }
    }
    const remaining =
      splitOff.size === 0
        ? item
        : await this.deps.store.work.changeItem(
            item.id,
            { coveredIssues: item.coveredIssues.filter(({ externalId }) => !splitOff.has(externalId)) },
            { type: 'item.changed', itemId: item.id },
          );
    return this.takeOverShare(team, workflow, remaining, plan.own, rootName);
  }

  async dropClosed(team: Team, item: Item): Promise<Item> {
    const { pullRequests } = item.takeOver;
    if (pullRequests.length === 0) {
      return item;
    }
    let closed: Set<string>;
    try {
      closed = new Set(await this.deps.codeHostFor(team).closedPullRequests(pullRequests.map(({ url }) => url)));
    } catch (error) {
      console.error(`problem: Devyard could not check the pull requests of ${item.key}: ${errorMessage(error)}`);
      return item;
    }
    const dropped = pullRequests.filter(({ url }) => closed.has(url));
    if (dropped.length === 0) {
      return item;
    }
    const changed = await this.deps.store.work.changeItem(
      item.id,
      { takeOver: { ...item.takeOver, pullRequests: pullRequests.filter(({ url }) => !closed.has(url)) } },
      { type: 'item.changed', itemId: item.id },
    );
    await this.say(changed, droppedMessage(dropped));
    return changed;
  }

  private async takeOverShare(team: Team, workflow: Workflow, item: Item, share: TakeOverShare, rootName: string): Promise<Item> {
    for (const extra of share.extras) {
      await this.extraItem(team, workflow, item, extra, rootName);
    }
    const branches = topBranches(share.pullRequests);
    const rootBranch = rootName === '' ? undefined : branches[rootName];
    const teamRepositories = new Set(team.settings.repositories.map(({ name }) => name));
    const repositories = [
      ...new Set([
        ...item.repositories,
        ...share.pullRequests.map(({ repository }) => repository).filter((name) => name !== rootName && teamRepositories.has(name)),
      ]),
    ];
    const changed = await this.deps.store.work.changeItem(
      item.id,
      {
        takeOver: {
          ...item.takeOver,
          checked: true,
          checkedAt: this.deps.now().toISOString(),
          rootRepository: rootName,
          pullRequests: share.pullRequests,
        },
        branch: rootBranch ?? item.branch,
        repositories,
      },
      { type: 'item.changed', itemId: item.id },
    );
    if (share.pullRequests.length === 0 || workflow.takeOver === null) {
      return changed;
    }
    await this.say(changed, takeOverMessage(share.pullRequests));
    return this.deps.store.work.moveItem(changed.id, workflow.takeOver, `Took over ${share.pullRequests.length} open pull requests`);
  }

  private async splitOffIssue(
    team: Team,
    workflow: Workflow,
    parent: Item,
    issue: CoveredIssue,
    share: TakeOverShare,
    rootName: string,
  ): Promise<void> {
    const { store } = this.deps;
    const source = parent.source;
    if (source === null) {
      return;
    }
    const entries = await store.intake.inbox(parent.teamId, ['new', 'accepted', 'dismissed']);
    const entry = entries.find((candidate) => candidate.sourceId === source.sourceId && candidate.externalId === issue.externalId);
    const key = (entry && proposedItemKey(entry)) ?? `${parent.key}-${issue.externalId}`;
    const created = await store.work.createItem({
      ...newItemFrom(parent, workflow),
      key,
      title: issue.title,
      description: entry?.body ?? '',
      source: { sourceId: source.sourceId, externalId: issue.externalId, url: issue.url },
    });
    if (entry) {
      await store.intake.setInboxState(entry.id, 'accepted', created.id);
    }
    await this.say(
      parent,
      `Devyard moved ${issue.title} to its own item ${key}, because its open pull requests do not fit the worktree of ${parent.key}.`,
    );
    await this.takeOverShare(team, workflow, created, share, rootName);
  }

  private async extraItem(team: Team, workflow: Workflow, base: Item, pullRequests: OpenPullRequest[], rootName: string): Promise<void> {
    const [stack] = stacksOf(pullRequests);
    const number = stack ? lowestNumber(stack) : 0;
    const created = await this.deps.store.work.createItem({
      ...newItemFrom(base, workflow),
      key: `${base.key}-pr${number}`,
      title: `${base.title} (#${number})`,
      description: base.description,
      source: base.source,
      takeOver: { ...NO_TAKE_OVER, sharesSourceOf: base.takeOver.sharesSourceOf ?? base.key },
      pullRequestFacts: [],
    });
    await this.takeOverShare(team, workflow, created, { pullRequests, extras: [] }, rootName);
  }

  private async say(item: Item, body: string): Promise<void> {
    await this.deps.store.work.postMessage({ itemId: item.id, author: 'devyard', userId: null, body });
  }
}

function newItemFrom(base: Item, workflow: Workflow): Omit<Item, 'id' | 'createdAt' | 'updatedAt'> {
  return {
    key: base.key,
    teamId: base.teamId,
    workflow: base.workflow,
    phase: workflow.start,
    title: base.title,
    description: base.description,
    repositories: [],
    branch: '',
    worktreeDir: '',
    worktreeKeptBecause: '',
    source: base.source,
    groupKey: base.groupKey,
    coveredIssues: [],
    takeOver: NO_TAKE_OVER,
    pullRequestFacts: [],
    counters: {},
    decisions: { open: 0, answered: 0, assumed: 0 },
    note: '',
    pendingAction: null,
    pendingSourceUpdate: null,
    proposedSplit: null,
    splitInto: null,
    splitFrom: null,
    lastSeenMessageId: '',
    archived: null,
    createdBy: base.createdBy,
  };
}

function linkedIssuesOf(item: Item): LinkedIssue[] {
  const own = item.source ? [{ externalId: item.source.externalId, url: item.source.url }] : [];
  return [...own, ...item.coveredIssues.map(({ externalId, url }) => ({ externalId, url }))];
}

async function rootRepositoryOf(codeHost: CodeHost, executor: Executor): Promise<NamedRemote | undefined> {
  if (executor.repositoryRoot === null) {
    return undefined;
  }
  const remoteUrl = await outputOf('git', ['-C', executor.repositoryRoot, 'remote', 'get-url', 'origin']);
  const hosted = remoteUrl === '' ? undefined : codeHost.repositoryOf(remoteUrl);
  return hosted ? { name: hosted.name, remoteUrl } : undefined;
}

function droppedMessage(pullRequests: OpenPullRequest[]): string {
  return [
    'Devyard no longer works on these pull requests, because they are merged or closed:',
    '',
    ...pullRequests.map(({ repository, number, url }) => `- ${repository} #${number}: ${url}`),
  ].join('\n');
}

function takeOverMessage(pullRequests: OpenPullRequest[]): string {
  return [
    'Devyard took over the open pull requests of this item:',
    '',
    ...pullRequests.map(({ repository, number, url, branch }) => `- ${repository} #${number} (${branch}): ${url}`),
  ].join('\n');
}

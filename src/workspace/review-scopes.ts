import { ALL_CHANGES, DEFAULT_BRANCH, UNPUBLISHED, WORKTREE_HEAD } from '../domain/review-scopes.ts';
import type { DiffRange, ReviewScope } from '../domain/review-scopes.ts';
import type { Team } from '../domain/tenancy.ts';
import type { Item } from '../domain/work.ts';
import { branchCheckoutsOf, fastForward, fetchOrigin, hasCommit, syncOf } from '../executors/index.ts';
import type { BranchCheckout } from '../executors/index.ts';

const FETCH_PAUSE_MS = 60_000;
const SCOPES_FRESH_MS = 5_000;

interface PullRequestScope {
  scope: ReviewScope;
  dir: string;
  headSha: string;
}

function ownerAndName(url: string): { path: string; name: string; number: number } | undefined {
  const [, owner = '', name = '', number = '0'] = /:\/\/[^/]+\/([^/]+)\/([^/]+)\/pull\/(\d+)/.exec(url) ?? [];
  return name === '' ? undefined : { path: `${owner}/${name}`, name, number: Number(number) };
}

function repositoryOf(team: Team, path: string, name: string): string {
  const matching = team.settings.repositories.find((repository) => {
    const clone = repository.cloneUrl.replace(/\.git$/, '');
    return clone.endsWith(`/${path}`) || clone.endsWith(`:${path}`);
  });
  return matching?.name ?? name;
}

function scopeId(repository: string, number: number): string {
  return `pr-${repository.replace(/[^A-Za-z0-9._-]/g, '-')}-${number}`;
}

function defaultRange(checkout: BranchCheckout): DiffRange {
  return { repository: checkout.name, baseBranch: DEFAULT_BRANCH, headSha: WORKTREE_HEAD };
}

export class ReviewScopes {
  private readonly fetchedAt = new Map<string, number>();
  private readonly fresh = new Map<string, { at: number; heads: string; scopes: Promise<PullRequestScope[]> }>();

  async scopesOf(team: Team, item: Item): Promise<ReviewScope[]> {
    const checkouts = await branchCheckoutsOf(item.worktreeDir, item.repositories);
    const pullRequests = await this.pullRequestScopes(team, item, checkouts);
    const all: ReviewScope = {
      id: ALL_CHANGES,
      kind: 'all',
      label: 'All changes',
      title: '',
      url: '',
      draft: false,
      ranges: checkouts.map(defaultRange),
      sync: null,
    };
    if (pullRequests.length === 0) {
      return [all];
    }
    const published = new Set(pullRequests.filter(({ scope }) => scope.sync !== null).map(({ scope }) => scope.ranges[0]?.repository));
    const unpublished = checkouts.filter((checkout) => !published.has(checkout.name));
    const rest: ReviewScope[] =
      unpublished.length === 0
        ? []
        : [
            {
              id: UNPUBLISHED,
              kind: 'unpublished',
              label: 'Not published',
              title: '',
              url: '',
              draft: false,
              ranges: unpublished.map(defaultRange),
              sync: null,
            },
          ];
    return [...pullRequests.map(({ scope }) => scope), ...rest, all];
  }

  async scopeOf(team: Team, item: Item, id: string): Promise<ReviewScope> {
    const scope = (await this.scopesOf(team, item)).find((candidate) => candidate.id === id);
    if (!scope) {
      throw new Error(`${item.key} has no review ${id}`);
    }
    return scope;
  }

  async sync(team: Team, item: Item, id: string): Promise<string> {
    this.fresh.delete(item.id);
    const checkouts = await branchCheckoutsOf(item.worktreeDir, item.repositories);
    const found = (await this.pullRequestScopes(team, item, checkouts)).find(({ scope }) => scope.id === id);
    const sync = found?.scope.sync;
    if (!found || !sync) {
      throw new Error(`${id} is not a pull request on the branch of the worktree of ${item.key}`);
    }
    const label = found.scope.label;
    if (sync.state === 'missing') {
      throw new Error(`Devyard could not fetch the head commit of ${label}.`);
    }
    if (sync.state === 'same' || sync.state === 'ahead') {
      return `The worktree already has every commit of ${label}.`;
    }
    if (sync.state === 'diverged') {
      throw new Error(
        `The worktree and ${label} diverged: ${sync.ahead} commits are only in the worktree and ${sync.behind} only in the pull request. An agent step or a person must merge them.`,
      );
    }
    if (sync.uncommitted) {
      throw new Error(`The worktree has uncommitted changes, so Devyard does not move it to ${label}. Commit or discard them first.`);
    }
    await fastForward(found.dir, found.headSha);
    this.fresh.delete(item.id);
    return `The worktree has the ${sync.behind} new commits of ${label} now.`;
  }

  private pullRequestScopes(team: Team, item: Item, checkouts: BranchCheckout[]): Promise<PullRequestScope[]> {
    const key = item.id;
    const heads = item.pullRequestFacts.map((facts) => `${facts.url}@${facts.headSha}:${facts.state}`).join(' ');
    const cached = this.fresh.get(key);
    if (cached && cached.heads === heads && Date.now() - cached.at < SCOPES_FRESH_MS) {
      return cached.scopes;
    }
    const scopes = this.loadPullRequestScopes(team, item, checkouts);
    this.fresh.set(key, { at: Date.now(), heads, scopes });
    scopes.catch(() => this.fresh.delete(key));
    return scopes;
  }

  private async loadPullRequestScopes(team: Team, item: Item, checkouts: BranchCheckout[]): Promise<PullRequestScope[]> {
    const open = item.pullRequestFacts.filter((facts) => facts.state === 'open' && facts.headSha !== '');
    const scopes = await Promise.all(
      open.map(async (facts): Promise<PullRequestScope[]> => {
        const named = ownerAndName(facts.url);
        const repository = named ? repositoryOf(team, named.path, named.name) : '';
        const checkout = checkouts.find((candidate) => candidate.name === repository);
        if (!named || !checkout) {
          return [];
        }
        const taken = item.takeOver.pullRequests.find((pullRequest) => pullRequest.url === facts.url);
        const branch = taken?.branch ?? item.branch;
        const onWorktree = checkout.branch === branch;
        await this.fetchWhenMissing(checkout.dir, facts.headSha);
        if (!onWorktree && !(await hasCommit(checkout.dir, facts.headSha))) {
          return [];
        }
        const scope: ReviewScope = {
          id: scopeId(repository, named.number),
          kind: 'pull-request',
          label: `${repository}#${named.number}`,
          title: facts.title,
          url: facts.url,
          draft: facts.draft,
          ranges: [{ repository, baseBranch: taken?.baseBranch ?? DEFAULT_BRANCH, headSha: onWorktree ? WORKTREE_HEAD : facts.headSha }],
          sync: onWorktree ? await syncOf(checkout.dir, facts.headSha) : null,
        };
        return [{ scope, dir: checkout.dir, headSha: facts.headSha }];
      }),
    );
    return scopes.flat().sort((first, second) => first.scope.label.localeCompare(second.scope.label, undefined, { numeric: true }));
  }

  private async fetchWhenMissing(dir: string, sha: string): Promise<void> {
    if ((await hasCommit(dir, sha)) || Date.now() - (this.fetchedAt.get(dir) ?? 0) < FETCH_PAUSE_MS) {
      return;
    }
    this.fetchedAt.set(dir, Date.now());
    await fetchOrigin(dir).catch(() => undefined);
  }
}

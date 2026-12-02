import { z } from 'zod';
import type { OpenPullRequest } from '../domain/work.ts';
import type { LinkedIssue, NamedRemote } from '../ports/code-host.ts';

export type RunGh = (args: string[]) => Promise<string>;

const SEARCH_LIMIT = '50';
const GITHUB_REMOTE = /github\.com[:/]([^/]+)\/([^/]+?)(?:\.git)?\/?$/;
const LINK_IN_TEXT = /https?:\/\/[^\s)\]>"'<]+/g;
const PATH_PARTS = /[/?#]/;
const NUMBER = /^\d+$/;
const CLOSED_STATES = new Set(['MERGED', 'CLOSED']);

const searchHitsSchema = z.array(z.object({ number: z.number(), url: z.string(), repository: z.object({ nameWithOwner: z.string() }) }));

const pullRequestViewSchema = z.object({
  title: z.string(),
  headRefName: z.string(),
  baseRefName: z.string(),
  updatedAt: z.string(),
  body: z.string(),
});

const pullRequestStateSchema = z.object({ state: z.string() });

interface SearchHit {
  repository: string;
  number: number;
  url: string;
}

export function githubPathOf(remoteUrl: string): { owner: string; name: string } | undefined {
  const [, owner, name] = GITHUB_REMOTE.exec(remoteUrl) ?? [];
  return owner && name ? { owner, name } : undefined;
}

export function searchNeedleOf(issue: LinkedIssue): string {
  return (
    issue.url
      .split(PATH_PARTS)
      .filter((part) => NUMBER.test(part))
      .at(-1) ?? issue.externalId
  );
}

export function linkedIssueOf(body: string, issues: LinkedIssue[]): string | undefined {
  const hosts = new Set(issues.map((issue) => hostOf(issue.url)).filter((host) => host !== ''));
  const firstLink = [...body.matchAll(LINK_IN_TEXT)].map(([link]) => link).find((link) => hosts.has(hostOf(link)));
  if (firstLink === undefined) {
    return undefined;
  }
  const parts = firstLink.split(PATH_PARTS);
  return issues.find((issue) => parts.includes(searchNeedleOf(issue)))?.externalId;
}

export async function openPullRequestsLinking(runGh: RunGh, repositories: NamedRemote[], issues: LinkedIssue[]): Promise<OpenPullRequest[]> {
  const nameOfPath = new Map(
    repositories.flatMap(({ name, remoteUrl }) => {
      const path = githubPathOf(remoteUrl);
      return path ? [[`${path.owner}/${path.name}`.toLowerCase(), name] as const] : [];
    }),
  );
  const owners = [...new Set([...nameOfPath.keys()].map((path) => path.split('/')[0] ?? ''))].filter((owner) => owner !== '');
  const linkable = issues.filter((issue) => issue.url !== '');
  const hits = new Map<string, SearchHit>();
  for (const issue of linkable) {
    for (const owner of owners) {
      for (const hit of await search(runGh, searchNeedleOf(issue), owner)) {
        const repository = nameOfPath.get(hit.repository.nameWithOwner.toLowerCase());
        if (repository !== undefined) {
          hits.set(hit.url, { repository, number: hit.number, url: hit.url });
        }
      }
    }
  }
  const pullRequests = await Promise.all([...hits.values()].map((hit) => withView(runGh, hit, linkable)));
  return pullRequests.flat().sort((first, second) => first.repository.localeCompare(second.repository) || first.number - second.number);
}

async function search(runGh: RunGh, needle: string, owner: string): Promise<z.infer<typeof searchHitsSchema>> {
  const output = await runGh([
    'search',
    'prs',
    needle,
    '--owner',
    owner,
    '--state',
    'open',
    '--match',
    'body',
    '--limit',
    SEARCH_LIMIT,
    '--json',
    'repository,number,url',
  ]);
  return parsedGhOutput(searchHitsSchema, output, `gh search prs ${needle}`);
}

async function withView(runGh: RunGh, hit: SearchHit, issues: LinkedIssue[]): Promise<OpenPullRequest[]> {
  const output = await runGh(['pr', 'view', hit.url, '--json', 'title,headRefName,baseRefName,updatedAt,body']);
  const view = parsedGhOutput(pullRequestViewSchema, output, `gh pr view ${hit.url}`);
  const linkedIssue = linkedIssueOf(view.body, issues);
  if (linkedIssue === undefined) {
    return [];
  }
  return [{ ...hit, title: view.title, branch: view.headRefName, baseBranch: view.baseRefName, updatedAt: view.updatedAt, linkedIssue }];
}

export async function closedPullRequests(runGh: RunGh, urls: string[]): Promise<string[]> {
  const states = await Promise.all(urls.map((url) => stateOf(runGh, url)));
  return urls.filter((_, index) => CLOSED_STATES.has(states[index] ?? ''));
}

async function stateOf(runGh: RunGh, url: string): Promise<string> {
  try {
    return parsedGhOutput(pullRequestStateSchema, await runGh(['pr', 'view', url, '--json', 'state']), `gh pr view ${url}`).state;
  } catch {
    return 'UNKNOWN';
  }
}

function parsedGhOutput<T>(schema: z.ZodType<T>, output: string, command: string): T {
  const parsed = schema.safeParse(JSON.parse(output));
  if (!parsed.success) {
    throw new Error(`${command} gave an answer that Devyard cannot read: ${parsed.error.message}`);
  }
  return parsed.data;
}

function hostOf(link: string): string {
  try {
    return new URL(link).host;
  } catch {
    return '';
  }
}

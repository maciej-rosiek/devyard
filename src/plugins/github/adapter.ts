import type { Source, Watch } from '../../domain/work.ts';
import type { SourceAdapter, SourceIssue } from '../../ports/source.ts';
import { applyFacts } from './apply.ts';
import { configOf, githubSourceBasics, issueRefOf } from './config.ts';
import { ghJson, isMissingIssue } from './gh.ts';
import type { RunGh } from './gh.ts';
import { commentsOf, isGroupIssue, sourceIssueOf } from './issues.ts';
import { issueArgs, searchArgs, searchQueryOf } from './queries.ts';
import { githubWatchFilterSchema, issueAnswerSchema, searchAnswerSchema, viewerSchema } from './schemas.ts';
import type { GithubSourceConfig, GithubWatchFilter, ListedIssue } from './schemas.ts';

const MAX_POLLED_ISSUES = 500;

export function createGithubSourceAdapter(gh: RunGh): SourceAdapter {
  let viewer: Promise<string> | undefined;

  function viewerLogin(): Promise<string> {
    viewer ??= ghJson(gh, viewerSchema, ['api', 'user'])
      .then((answer) => answer.login)
      .catch((error: unknown) => {
        viewer = undefined;
        throw error;
      });
    return viewer;
  }

  async function searchIssues(searchQuery: string): Promise<ListedIssue[]> {
    const issues: ListedIssue[] = [];
    let after: string | undefined;
    do {
      const { search } = (await ghJson(gh, searchAnswerSchema, searchArgs(searchQuery, after))).data;
      issues.push(...search.nodes);
      after = search.pageInfo.hasNextPage ? (search.pageInfo.endCursor ?? undefined) : undefined;
    } while (after !== undefined && issues.length < MAX_POLLED_ISSUES);
    return issues.slice(0, MAX_POLLED_ISSUES);
  }

  return {
    ...githubSourceBasics,

    async poll(source: Source, watch: Watch): Promise<SourceIssue[]> {
      const config = configOf(source);
      const filter = githubWatchFilterSchema.parse(watch.filter);
      const login = await viewerLogin();
      const lists = await Promise.all(
        repositoriesOf(config, filter).map(async (repository) => {
          const issues = await searchIssues(searchQueryOf(repository, filter));
          return issues
            .filter((issue) => !isGroupIssue(issue, config) && hasWantedType(issue, filter))
            .map((issue) => sourceIssueOf(repository, issue, login, config));
        }),
      );
      return lists.flat();
    },

    async get(source: Source, externalId: string): Promise<SourceIssue | undefined> {
      const ref = issueRefOf(externalId);
      try {
        const { issue } = (await ghJson(gh, issueAnswerSchema, issueArgs(ref))).data.repository;
        if (!issue) {
          return undefined;
        }
        const read = sourceIssueOf(ref.repository, issue, await viewerLogin(), configOf(source));
        return { ...read, body: issue.body, comments: commentsOf(issue.comments) };
      } catch (error) {
        if (isMissingIssue(error)) {
          return undefined;
        }
        throw error;
      }
    },

    apply: (source, externalId, facts) => applyFacts(gh, configOf(source), issueRefOf(externalId), facts, viewerLogin),
  };
}

function repositoriesOf(config: GithubSourceConfig, filter: GithubWatchFilter): string[] {
  const unknown = filter.repositories.filter((repository) => !config.repositories.includes(repository));
  if (unknown.length > 0) {
    throw new Error(`the watch reads ${unknown.join(', ')}, which the source does not list in its repositories`);
  }
  return filter.repositories.length > 0 ? filter.repositories : config.repositories;
}

function hasWantedType({ issueType }: ListedIssue, { types }: GithubWatchFilter): boolean {
  const wanted = new Set(types.map((name) => name.toLowerCase()));
  return wanted.size === 0 || wanted.has((issueType?.name ?? '').toLowerCase());
}

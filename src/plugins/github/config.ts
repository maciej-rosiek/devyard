import type { ArchiveKind, Source } from '../../domain/work.ts';
import type { SourceAdapter } from '../../ports/source.ts';
import { githubSourceConfigSchema } from './schemas.ts';
import type { GithubSourceConfig, ListedIssue } from './schemas.ts';

export const GITHUB_KIND = 'github';
export const OPEN = 'Open';
export const CLOSED = 'Closed';

const ISSUE_ID = /^([\w.-]+\/[\w.-]+)#(\d+)$/;

export interface IssueRef {
  repository: string;
  number: number;
}

export function configOf(source: Source): GithubSourceConfig {
  return githubSourceConfigSchema.parse(source.config);
}

export function externalIdOf(repository: string, number: number): string {
  return `${repository}#${number}`;
}

export function issueRefOf(externalId: string): IssueRef {
  const [, repository = '', number = ''] = ISSUE_ID.exec(externalId) ?? [];
  if (repository === '') {
    throw new Error(`"${externalId}" is not a GitHub issue of the form owner/name#number`);
  }
  return { repository, number: Number(number) };
}

export function itemKeyOf(repository: string, number: number): string {
  const name = repository.split('/')[1] ?? repository;
  const prefix = name
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
  return `${prefix}-${number}`;
}

export function statusesOf({ statusLabels }: GithubSourceConfig): string[] {
  return [OPEN, ...statusLabels, CLOSED];
}

export function statusOf(issue: Pick<ListedIssue, 'state' | 'labels'>, { statusLabels }: GithubSourceConfig): string {
  if (issue.state.toUpperCase() === 'CLOSED') {
    return CLOSED;
  }
  const names = new Set(issue.labels.map((label) => label.name.toLowerCase()));
  return statusLabels.findLast((status) => names.has(status.toLowerCase())) ?? OPEN;
}

export const githubSourceBasics: Pick<SourceAdapter, 'kind' | 'archiveStatus' | 'lanes' | 'promptValues' | 'statuses'> = {
  kind: GITHUB_KIND,

  archiveStatus(source: Source, kind: ArchiveKind): string {
    return configOf(source).archiveStatuses[kind];
  },

  lanes(source: Source) {
    const config = configOf(source);
    return { order: statusesOf(config), open: config.openStatuses ?? [OPEN, ...config.statusLabels], hidden: [CLOSED] };
  },

  promptValues(sources: Source[]): Record<string, string> {
    return { githubRepositories: [...new Set(sources.flatMap((source) => configOf(source).repositories))].join(', ') };
  },

  statuses(source: Source): Promise<string[]> {
    return Promise.resolve(statusesOf(configOf(source)));
  },
};

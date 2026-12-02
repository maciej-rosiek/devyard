import type { IssueRef } from './config.ts';
import type { GithubWatchFilter } from './schemas.ts';

const ANCESTOR_FIELDS = `fragment AncestorFields on Issue {
  number
  title
  url
  state
  repository { nameWithOwner }
  issueType { name }
  assignees(first: 10) { nodes { login } }
}`;

const ISSUE_FIELDS = `fragment IssueFields on Issue {
  number
  title
  url
  state
  updatedAt
  createdAt
  labels(first: 100) { nodes { name } }
  assignees(first: 20) { nodes { login } }
  author { login }
  milestone { number title }
  issueType { name }
  parent { ...AncestorFields parent { ...AncestorFields parent { ...AncestorFields } } }
}`;

export const SEARCH_QUERY = `query($searchQuery: String!, $after: String) {
  search(type: ISSUE, query: $searchQuery, first: 100, after: $after) {
    nodes { ... on Issue { ...IssueFields } }
    pageInfo { hasNextPage endCursor }
  }
}
${ISSUE_FIELDS}
${ANCESTOR_FIELDS}`;

export const ISSUE_QUERY = `query($owner: String!, $name: String!, $number: Int!) {
  repository(owner: $owner, name: $name) {
    issue(number: $number) {
      ...IssueFields
      body
      comments(last: 100) { nodes { author { login } body createdAt url } }
    }
  }
}
${ISSUE_FIELDS}
${ANCESTOR_FIELDS}`;

export function searchQueryOf(repository: string, { labels, assignee, types, search }: GithubWatchFilter): string {
  return [
    `repo:${repository}`,
    'is:issue',
    'is:open',
    ...labels.map((name) => `label:"${name}"`),
    ...(assignee === '' ? [] : [`assignee:${assignee}`]),
    ...(types.length === 1 ? types.map((name) => `type:"${name}"`) : []),
    ...(search === '' ? [] : [search]),
  ].join(' ');
}

export function searchArgs(searchQuery: string, after: string | undefined): string[] {
  return [
    'api',
    'graphql',
    '-f',
    `query=${SEARCH_QUERY}`,
    '-f',
    `searchQuery=${searchQuery}`,
    ...(after === undefined ? [] : ['-f', `after=${after}`]),
  ];
}

export function issueArgs({ repository, number }: IssueRef): string[] {
  const [owner = '', name = ''] = repository.split('/');
  return ['api', 'graphql', '-f', `query=${ISSUE_QUERY}`, '-f', `owner=${owner}`, '-f', `name=${name}`, '-F', `number=${number}`];
}

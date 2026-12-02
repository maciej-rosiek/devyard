const { readFileSync, writeFileSync } = require('node:fs');

const args = process.argv.slice(2);
const state = JSON.parse(readFileSync(process.env.E2E_GH, 'utf8'));
const issues = state.issues ?? [];
const flag = (name) => {
  const at = args.indexOf(name);
  return at === -1 ? undefined : args[at + 1];
};
const flags = (name) => args.flatMap((arg, at) => (arg === name ? [args[at + 1]] : []));
const repositoryOf = (url) => url.replace('https://github.com/', '').split('/pull/')[0];
const save = () => writeFileSync(process.env.E2E_GH, JSON.stringify({ ...state, issues }));
const issueOf = () => {
  const issue = issues.find((candidate) => candidate.repository === flag('--repo') && String(candidate.number) === args[2]);
  if (!issue) {
    process.stderr.write(`GraphQL: Could not resolve to an issue with the number of ${args[2]}.\n`);
    process.exit(1);
  }
  return issue;
};
const listed = (issue) => ({
  number: issue.number,
  title: issue.title,
  url: `https://github.com/${issue.repository}/issues/${issue.number}`,
  state: issue.state,
  labels: issue.labels.map((name) => ({ name })),
  assignees: issue.assignees.map((login) => ({ login })),
  author: { login: 'grace' },
  createdAt: '2026-11-11T10:00:00Z',
  updatedAt: issue.updatedAt,
  milestone: null,
});
const urlOf = (issue) => `https://github.com/${issue.repository}/issues/${issue.number}`;
const variable = (name) => {
  const at = args.findIndex((arg, index) => (args[index - 1] === '-f' || args[index - 1] === '-F') && arg.startsWith(`${name}=`));
  return at === -1 ? undefined : args[at].slice(name.length + 1);
};
const issueNamed = (externalId) => issues.find((issue) => `${issue.repository}#${issue.number}` === externalId);
const ancestorOf = (issue, levels) => {
  const parent = issue.parent === undefined ? undefined : issueNamed(issue.parent);
  if (!parent || levels === 0) {
    return null;
  }
  return {
    number: parent.number,
    title: parent.title,
    url: urlOf(parent),
    state: parent.state,
    repository: { nameWithOwner: parent.repository },
    issueType: parent.type ? { name: parent.type } : null,
    assignees: { nodes: parent.assignees.map((login) => ({ login })) },
    parent: ancestorOf(parent, levels - 1),
  };
};
const searched = (issue) => ({
  number: issue.number,
  title: issue.title,
  url: urlOf(issue),
  state: issue.state,
  updatedAt: issue.updatedAt,
  createdAt: '2026-11-11T10:00:00Z',
  labels: { nodes: issue.labels.map((name) => ({ name })) },
  assignees: { nodes: issue.assignees.map((login) => ({ login })) },
  author: { login: 'grace' },
  milestone: null,
  issueType: issue.type ? { name: issue.type } : null,
  parent: ancestorOf(issue, 3),
});
const commentNodeOf = (issue, comment, index) => ({
  author: { login: comment.author ?? 'ada' },
  body: comment.body,
  createdAt: comment.createdAt ?? issue.updatedAt,
  url: `${urlOf(issue)}#issuecomment-${index + 1}`,
});

if (args[0] === 'api' && args[1] === 'rate_limit') {
  process.stdout.write(JSON.stringify({ resources: {} }));
} else if (args[0] === 'api' && args[1] === 'user') {
  process.stdout.write(JSON.stringify({ login: 'ada' }));
} else if (args[0] === 'api' && args[1] === 'graphql' && variable('searchQuery') !== undefined) {
  const repository = /repo:(\S+)/.exec(variable('searchQuery'))?.[1];
  const open = issues.filter((issue) => issue.repository === repository && issue.state === 'OPEN');
  process.stdout.write(JSON.stringify({ data: { search: { nodes: open.map(searched), pageInfo: { hasNextPage: false, endCursor: null } } } }));
} else if (args[0] === 'api' && args[1] === 'graphql' && variable('number') !== undefined) {
  const issue = issueNamed(`${variable('owner')}/${variable('name')}#${variable('number')}`);
  if (!issue) {
    process.stderr.write(`GraphQL: Could not resolve to an Issue with the number of ${variable('number')}. (repository.issue)\n`);
    process.exit(1);
  }
  const comments = issue.comments.map((comment, index) => commentNodeOf(issue, comment, index));
  process.stdout.write(JSON.stringify({ data: { repository: { issue: { ...searched(issue), body: issue.body, comments: { nodes: comments } } } } }));
} else if (args[0] === 'issue' && args[1] === 'view') {
  const issue = issueOf();
  process.stdout.write(JSON.stringify({ ...listed(issue), body: issue.body, comments: issue.comments }));
} else if (args[0] === 'issue' && args[1] === 'edit') {
  const issue = issueOf();
  const removed = flags('--remove-label');
  issue.labels = [...issue.labels.filter((name) => !removed.includes(name)), ...flags('--add-label')];
  const unassigned = flags('--remove-assignee');
  const assigned = flags('--add-assignee').map((login) => (login === '@me' ? 'ada' : login));
  issue.assignees = [...issue.assignees.filter((login) => !unassigned.includes(login)), ...assigned];
  issue.title = flag('--title') ?? issue.title;
  issue.body = flag('--body') ?? issue.body;
  save();
} else if (args[0] === 'issue' && (args[1] === 'close' || args[1] === 'reopen')) {
  issueOf().state = args[1] === 'close' ? 'CLOSED' : 'OPEN';
  save();
} else if (args[0] === 'issue' && args[1] === 'comment') {
  issueOf().comments.push({ body: flag('--body') });
  save();
} else if (args[0] === 'pr' && args[1] === 'list') {
  const repository = flag('--repo');
  const head = flag('--head');
  const open = state.pullRequests.filter(
    (pullRequest) =>
      pullRequest.state === 'OPEN' && repositoryOf(pullRequest.url) === repository && (head === undefined || pullRequest.headRefName === head),
  );
  process.stdout.write(JSON.stringify(flag('--state') === 'all' ? [] : open));
} else if (args[0] === 'pr' && args[1] === 'view') {
  const pullRequest = state.pullRequests.find((candidate) => candidate.url === args[2]);
  if (!pullRequest) {
    process.stderr.write(`no pull request ${args[2]}\n`);
    process.exit(1);
  }
  process.stdout.write(JSON.stringify(pullRequest));
} else {
  process.stdout.write('[]');
}

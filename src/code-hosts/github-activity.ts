import { z } from 'zod';
import type { Mergeable, ReviewDecision } from '../domain/pull-requests.ts';
import type { NamedRemote, OpenPullRequestSnapshot, PullRequestActivity, PullRequestNote } from '../ports/code-host.ts';
import { githubPathOf } from './github-pull-requests.ts';
import type { RunGh } from './github-pull-requests.ts';

const FAILED_CONCLUSIONS = new Set(['FAILURE', 'TIMED_OUT', 'CANCELLED', 'ACTION_REQUIRED', 'STARTUP_FAILURE', 'ERROR']);
const OPEN_LIST_LIMIT = 500;

const author = z.object({ login: z.string() }).nullish();

const checksSchema = z
  .array(
    z.object({
      name: z.string().nullish(),
      context: z.string().nullish(),
      conclusion: z.string().nullish(),
      state: z.string().nullish(),
    }),
  )
  .nullish();

const activitySchema = z.object({
  title: z.string().default(''),
  isDraft: z.boolean().default(false),
  state: z.string(),
  headRefOid: z.string(),
  updatedAt: z.string().default(''),
  reviewDecision: z.string().nullish(),
  mergeable: z.string().nullish(),
  statusCheckRollup: checksSchema,
  reviews: z.array(z.object({ id: z.string(), author, body: z.string().nullish(), state: z.string(), submittedAt: z.string().nullish() })).nullish(),
  comments: z
    .array(z.object({ id: z.string(), author, body: z.string().nullish(), createdAt: z.string().nullish(), url: z.string().nullish() }))
    .nullish(),
});

const openPullRequestsSchema = z.array(
  z.object({
    url: z.string(),
    title: z.string().default(''),
    isDraft: z.boolean().default(false),
    headRefName: z.string(),
    headRefOid: z.string(),
    updatedAt: z.string(),
    reviewDecision: z.string().nullish(),
    mergeable: z.string().nullish(),
    statusCheckRollup: checksSchema,
  }),
);

const SNAPSHOT_FIELDS = 'url,title,isDraft,headRefName,headRefOid,updatedAt,reviewDecision,mergeable,statusCheckRollup';

function reviewDecisionOf(decision: string | null | undefined): ReviewDecision {
  if (decision === 'APPROVED') {
    return 'approved';
  }
  if (decision === 'CHANGES_REQUESTED') {
    return 'changes-requested';
  }
  return decision === 'REVIEW_REQUIRED' ? 'review-required' : '';
}

function mergeableOf(mergeable: string | null | undefined): Mergeable {
  if (mergeable === 'MERGEABLE') {
    return 'mergeable';
  }
  return mergeable === 'CONFLICTING' ? 'conflicting' : 'unknown';
}

function failedChecksOf(checks: z.infer<typeof checksSchema>): string[] {
  return (checks ?? [])
    .filter((check) => FAILED_CONCLUSIONS.has(check.conclusion ?? check.state ?? ''))
    .map((check) => check.name ?? check.context ?? 'a check');
}

function stateOf(state: string): PullRequestActivity['state'] {
  if (state === 'MERGED') {
    return 'merged';
  }
  return state === 'CLOSED' ? 'closed' : 'open';
}

function reviewKindOf(state: string): PullRequestNote['kind'] {
  if (state === 'CHANGES_REQUESTED') {
    return 'changes-requested';
  }
  return state === 'COMMENTED' ? 'comment' : 'other';
}

export async function pullRequestActivity(runGh: RunGh, url: string): Promise<PullRequestActivity> {
  const output = await runGh([
    'pr',
    'view',
    url,
    '--json',
    'title,isDraft,state,headRefOid,updatedAt,reviewDecision,mergeable,statusCheckRollup,reviews,comments',
  ]);
  const parsed = activitySchema.safeParse(JSON.parse(output));
  if (!parsed.success) {
    throw new Error(`gh pr view ${url} gave an answer that Devyard cannot read: ${parsed.error.message}`);
  }
  const { title, isDraft, state, headRefOid, updatedAt, reviewDecision, mergeable, statusCheckRollup, reviews, comments } = parsed.data;
  const notes: PullRequestNote[] = [
    ...(reviews ?? []).map((review) => ({
      id: review.id,
      kind: reviewKindOf(review.state),
      author: review.author?.login ?? '',
      body: review.body ?? '',
      url,
      at: review.submittedAt ?? '',
    })),
    ...(comments ?? []).map((comment) => ({
      id: comment.id,
      kind: 'comment' as const,
      author: comment.author?.login ?? '',
      body: comment.body ?? '',
      url: comment.url ?? url,
      at: comment.createdAt ?? '',
    })),
  ];
  return {
    url,
    title,
    draft: isDraft,
    state: stateOf(state),
    headSha: headRefOid,
    failedChecks: failedChecksOf(statusCheckRollup),
    reviewDecision: reviewDecisionOf(reviewDecision),
    mergeable: mergeableOf(mergeable),
    updatedAt,
    notes,
  };
}

async function openList(runGh: RunGh, path: string, extra: string[]): Promise<OpenPullRequestSnapshot[]> {
  const output = await runGh(['pr', 'list', '--repo', path, '--state', 'open', ...extra, '--json', SNAPSHOT_FIELDS]);
  const parsed = openPullRequestsSchema.safeParse(JSON.parse(output));
  if (!parsed.success) {
    throw new Error(`gh pr list --repo ${path} gave an answer that Devyard cannot read: ${parsed.error.message}`);
  }
  return parsed.data.map((pullRequest) => ({
    url: pullRequest.url,
    title: pullRequest.title,
    draft: pullRequest.isDraft,
    branch: pullRequest.headRefName,
    headSha: pullRequest.headRefOid,
    failedChecks: failedChecksOf(pullRequest.statusCheckRollup),
    reviewDecision: reviewDecisionOf(pullRequest.reviewDecision),
    mergeable: mergeableOf(pullRequest.mergeable),
    updatedAt: pullRequest.updatedAt,
  }));
}

async function openOfRepository(runGh: RunGh, path: string, branches: Set<string>): Promise<OpenPullRequestSnapshot[]> {
  const all = await openList(runGh, path, ['--limit', String(OPEN_LIST_LIMIT)]);
  const found = all.filter((pullRequest) => branches.has(pullRequest.branch));
  if (all.length < OPEN_LIST_LIMIT) {
    return found;
  }
  const seen = new Set(found.map((pullRequest) => pullRequest.branch));
  const missing = [...branches].filter((branch) => !seen.has(branch));
  const more = await Promise.all(missing.map((branch) => openList(runGh, path, ['--head', branch])));
  return [...found, ...more.flat()];
}

export async function openPullRequestsOfBranches(runGh: RunGh, repositories: NamedRemote[], branches: string[]): Promise<OpenPullRequestSnapshot[]> {
  const wanted = new Set(branches.filter((branch) => branch !== ''));
  if (wanted.size === 0) {
    return [];
  }
  const paths = [
    ...new Set(
      repositories.flatMap(({ remoteUrl }) => {
        const path = githubPathOf(remoteUrl);
        return path ? [`${path.owner}/${path.name}`] : [];
      }),
    ),
  ];
  const lists = await Promise.all(paths.map((path) => openOfRepository(runGh, path, wanted)));
  return lists.flat();
}

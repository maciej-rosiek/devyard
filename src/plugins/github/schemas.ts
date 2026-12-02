import { z } from 'zod';
import { text, texts, trimmedText, trimmedTexts } from '../../shared/zod-fields.ts';

const REPOSITORY = /^[\w.-]+\/[\w.-]+$/;

export const githubSourceConfigSchema = z.object({
  repositories: z.array(z.string().regex(REPOSITORY, 'a repository is owner/name')).min(1),
  statusLabels: trimmedTexts,
  openStatuses: z.array(z.string()).nullish(),
  label: trimmedText,
  groupBy: z.enum(['none', 'milestone']).default('none'),
  groupTypes: trimmedTexts,
  pullRequestComments: z.boolean().default(false),
  archiveStatuses: z
    .object({ settled: text, dropped: text })
    .nullish()
    .transform((value) => value ?? { settled: 'Closed', dropped: 'Closed' }),
});

export type GithubSourceConfig = z.infer<typeof githubSourceConfigSchema>;

export const githubWatchFilterSchema = z.object({
  repositories: texts,
  labels: trimmedTexts,
  assignee: trimmedText,
  types: trimmedTexts,
  search: trimmedText,
});

export type GithubWatchFilter = z.infer<typeof githubWatchFilterSchema>;

const login = z.object({ login: z.string() });

const label = z.object({ name: z.string() });

function nodesOf<T extends z.ZodType>(node: T) {
  return z.object({ nodes: z.array(node) }).transform((connection) => connection.nodes);
}

const issueType = z.object({ name: z.string() }).nullish();

const ancestorFields = z.object({
  number: z.number(),
  title: z.string(),
  url: z.string(),
  repository: z.object({ nameWithOwner: z.string() }),
  issueType,
  assignees: nodesOf(login),
});

export type Ancestor = z.infer<typeof ancestorFields>;

const grandparent = ancestorFields.extend({ parent: ancestorFields.nullish() });

const parent = ancestorFields.extend({ parent: grandparent.nullish() });

export const listedIssueSchema = z.object({
  number: z.number(),
  title: z.string(),
  url: z.string(),
  state: z.string(),
  labels: nodesOf(label),
  assignees: nodesOf(login),
  author: login.nullish(),
  createdAt: z.string(),
  updatedAt: z.string(),
  milestone: z.object({ number: z.number(), title: z.string() }).nullish(),
  issueType,
  parent: parent.nullish(),
});

export type ListedIssue = z.infer<typeof listedIssueSchema>;

export const searchAnswerSchema = z.object({
  data: z.object({
    search: z.object({
      nodes: z.array(listedIssueSchema),
      pageInfo: z.object({ hasNextPage: z.boolean(), endCursor: z.string().nullish() }),
    }),
  }),
});

const commentSchema = z.object({
  author: login.nullish(),
  body: z.string(),
  createdAt: z.string(),
  url: z.string(),
});

export const issueAnswerSchema = z.object({
  data: z.object({
    repository: z.object({
      issue: listedIssueSchema.extend({ body: text, comments: nodesOf(commentSchema) }).nullish(),
    }),
  }),
});

export const issueTargetSchema = z.object({
  state: z.string(),
  title: z.string(),
  body: text,
  labels: z.array(label),
  assignees: z.array(login),
  comments: z.array(z.object({ body: z.string() })),
});

export type IssueTarget = z.infer<typeof issueTargetSchema>;

export const TARGET_FIELDS = 'state,title,body,labels,assignees,comments';

export const viewerSchema = z.object({ login: z.string() });

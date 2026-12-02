import { z } from 'zod';
import { text, texts } from '../../shared/zod-fields.ts';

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

export type LinearSourceConfig = z.infer<typeof linearSourceConfigSchema>;

export const linearWatchFilterSchema = z.object({
  team: text,
  statuses: texts,
  labels: texts,
  assignee: text,
});

export type LinearWatchFilter = z.infer<typeof linearWatchFilterSchema>;

const issueProperties = {
  status: text,
  assignee: text,
  priority: text,
  estimate: text,
  labels: texts,
  project: text,
  createdBy: text,
  createdAt: text,
  updatedAt: text,
  dueDate: text,
};

export const issueListFileSchema = z.object({
  viewer: text,
  viewerEmail: text,
  issues: z.array(z.object({ identifier: z.string().min(1), title: z.string(), url: z.string(), ...issueProperties })),
});

export type IssueListFile = z.infer<typeof issueListFileSchema>;

export type ListedIssue = IssueListFile['issues'][number];

export const issueFileSchema = z.union([
  z.object({ missing: z.literal(true) }),
  z.object({
    url: text,
    title: z.string(),
    description: text,
    parentIdentifier: text,
    parentTitle: text,
    attachments: z
      .array(z.object({ title: text, url: z.string() }))
      .nullish()
      .transform((value) => value ?? []),
    comments: z
      .array(z.object({ author: text, createdAt: text, body: text }))
      .nullish()
      .transform((value) => value ?? []),
    ...issueProperties,
  }),
]);

export const updateFileSchema = z.object({ done: z.literal(true) });

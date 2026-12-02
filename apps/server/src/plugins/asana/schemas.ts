import { z } from 'zod';
import { text, texts } from '../../shared/zod-fields.ts';

const DEFAULT_API_URL = 'https://app.asana.com/api/1.0';

const pattern = text.refine(
  (value) => {
    try {
      new RegExp(value);
      return true;
    } catch {
      return false;
    }
  },
  { message: 'is not a valid regular expression' },
);

const DEFAULT_DEPTH_OF_GOALS = 2;
const DEFAULT_DEPTH_OF_TASKS = 1;

export type AsanaShape = 'goals' | 'board' | 'my-tasks';

export const asanaSourceConfigSchema = z
  .object({
    project: text,
    myTasks: z
      .object({ workspace: z.string().min(1) })
      .nullish()
      .transform((value) => value ?? null),
    groupSections: texts,
    openSections: texts,
    sections: texts,
    statusOrder: texts,
    openStatuses: texts,
    groupBy: z.enum(['none', 'project', 'section']).default('none'),
    depth: z.union([z.literal(0), z.literal(1), z.literal(2)]).nullish(),
    childName: pattern,
    keyPattern: pattern,
    statusField: text,
    hiddenStatuses: texts,
    ownerFields: texts,
    shownFields: texts,
    estimateField: text,
    pullRequestComments: z
      .boolean()
      .nullish()
      .transform((value) => value ?? false),
    pullRequestComment: text,
    archiveStatuses: z
      .object({ settled: text, dropped: text })
      .nullish()
      .transform((value) => value ?? { settled: '', dropped: '' }),
    apiUrl: z
      .string()
      .nullish()
      .transform((value) => (value ?? DEFAULT_API_URL).replace(/\/+$/, '')),
  })
  .superRefine((config, context) => {
    if ((config.project === '') === (config.myTasks === null)) {
      context.addIssue({ code: 'custom', message: 'name exactly one of project and myTasks' });
    }
    if (config.groupSections.length > 0 && config.project === '') {
      context.addIssue({ code: 'custom', path: ['groupSections'], message: 'needs a project' });
    }
    if (config.groupSections.length > 0 && config.depth === 0) {
      context.addIssue({ code: 'custom', path: ['depth'], message: 'must be 1 or 2 with groupSections' });
    }
    if (config.groupBy === 'project' && config.myTasks === null) {
      context.addIssue({ code: 'custom', path: ['groupBy'], message: 'project needs myTasks' });
    }
    if (config.groupBy === 'section' && (config.project === '' || config.groupSections.length > 0)) {
      context.addIssue({ code: 'custom', path: ['groupBy'], message: 'section needs a project without groupSections' });
    }
  })
  .transform((config) => {
    const shape: AsanaShape = config.myTasks !== null ? 'my-tasks' : config.groupSections.length > 0 ? 'goals' : 'board';
    return { ...config, shape, depth: config.depth ?? (shape === 'goals' ? DEFAULT_DEPTH_OF_GOALS : DEFAULT_DEPTH_OF_TASKS) };
  });

export type AsanaSourceConfig = z.infer<typeof asanaSourceConfigSchema>;

export const asanaWatchFilterSchema = z.object({
  groups: z.enum(['mine', 'all']).default('all'),
  sections: texts,
});

export type AsanaWatchFilter = z.infer<typeof asanaWatchFilterSchema>;

const named = z.object({
  gid: z.string(),
  name: z
    .string()
    .nullish()
    .transform((value) => value ?? ''),
});

export const userSchema = named;

export const sectionSchema = named;

export const projectSchema = z.object({
  gid: z.string(),
  permalink_url: z
    .string()
    .nullish()
    .transform((value) => value ?? ''),
});

const enumOptionSchema = z.object({ gid: z.string(), name: z.string(), enabled: z.boolean().nullish() });

export const customFieldSchema = z.object({
  gid: z.string(),
  name: z.string(),
  resource_subtype: z.string().nullish(),
  display_value: z.string().nullish(),
  enum_value: enumOptionSchema.nullish(),
  enum_options: z.array(enumOptionSchema).nullish(),
  number_value: z.number().nullish(),
  people_value: z.array(z.object({ gid: z.string() })).nullish(),
});

export type AsanaCustomField = z.infer<typeof customFieldSchema>;

const projectsSchema = z
  .array(
    z.object({
      gid: z.string(),
      name: z
        .string()
        .nullish()
        .transform((value) => value ?? ''),
      permalink_url: z
        .string()
        .nullish()
        .transform((value) => value ?? ''),
    }),
  )
  .nullish()
  .transform((value) => value ?? []);

export const taskSchema = z.object({
  gid: z.string(),
  name: z.string(),
  permalink_url: z
    .string()
    .nullish()
    .transform((value) => value ?? ''),
  modified_at: z
    .string()
    .nullish()
    .transform((value) => value ?? null),
  completed: z
    .boolean()
    .nullish()
    .transform((value) => value ?? false),
  assignee: named
    .extend({ email: z.string().nullish() })
    .nullish()
    .transform((value) => value ?? null),
  custom_fields: z
    .array(customFieldSchema)
    .nullish()
    .transform((value) => value ?? []),
  html_notes: z.string().nullish(),
  assignee_section: named.nullish().transform((value) => value ?? null),
  projects: projectsSchema,
  parent: z
    .object({ projects: projectsSchema, parent: z.object({ projects: projectsSchema }).nullish() })
    .nullish()
    .transform((value) => value ?? null),
  memberships: z
    .array(z.object({ project: z.object({ gid: z.string() }).nullish(), section: named.nullish() }))
    .nullish()
    .transform((value) => value ?? []),
});

export type AsanaTask = z.infer<typeof taskSchema>;

export const storySchema = z.object({
  gid: z.string(),
  resource_subtype: z.string().nullish(),
  text: z
    .string()
    .nullish()
    .transform((value) => value ?? ''),
});

export const customFieldSettingSchema = z.object({ custom_field: customFieldSchema });

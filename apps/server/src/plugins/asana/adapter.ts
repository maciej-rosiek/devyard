import type { Source, Watch } from '../../domain/work.ts';
import type { SourceAdapter, SourceFacts, SourceIssue } from '../../ports/source.ts';
import { applyAsana } from './apply.ts';
import { asanaSourceBasics, configOf } from './config.ts';
import { asanaHtmlToMarkdown } from './html-to-markdown.ts';
import { pollAsana } from './poll.ts';
import { AsanaError, asanaRest } from './rest.ts';
import type { AsanaRest, FetchFunction } from './rest.ts';
import { customFieldSchema, customFieldSettingSchema, sectionSchema, taskSchema } from './schemas.ts';
import type { AsanaSourceConfig } from './schemas.ts';
import { displayOf, fieldNamed, shownProperties, TASK_FIELDS } from './task-fields.ts';
import { taskNameOf } from './task-names.ts';

const STATUSES_TTL_MS = 10 * 60_000;

export function createAsanaSourceAdapter(token: string, fetchFunction: FetchFunction = fetch): SourceAdapter {
  const statusesOfSource = new Map<string, { at: number; statuses: Promise<string[]> }>();

  function restOf(config: AsanaSourceConfig): AsanaRest {
    if (token === '') {
      throw new Error('the asana source plugin needs a personal access token in DEVYARD_ASANA_TOKEN');
    }
    return asanaRest(config.apiUrl, token, fetchFunction);
  }

  return {
    ...asanaSourceBasics,

    poll(source: Source, watch: Watch): Promise<SourceIssue[]> {
      const config = configOf(source);
      return pollAsana(restOf(config), config, watch);
    },

    async get(source: Source, externalId: string): Promise<SourceIssue | undefined> {
      const config = configOf(source);
      try {
        const task = await restOf(config).get(`/tasks/${externalId}`, [...TASK_FIELDS, 'html_notes'], taskSchema);
        const { key, title } = taskNameOf(task.name, config.keyPattern);
        return {
          externalId: task.gid,
          url: task.permalink_url,
          title,
          body: asanaHtmlToMarkdown(task.html_notes ?? ''),
          sourceStatus: config.statusField === '' ? '' : displayOf(fieldNamed(task, config.statusField)),
          sourceUpdatedAt: task.modified_at,
          properties: shownProperties(task, config.shownFields),
          ...(key === '' ? {} : { key }),
        };
      } catch (error) {
        if (error instanceof AsanaError && error.status === 404) {
          return undefined;
        }
        throw error;
      }
    },

    apply(source: Source, externalId: string, facts: SourceFacts): Promise<void> {
      const config = configOf(source);
      return applyAsana(restOf(config), config, externalId, facts);
    },

    statuses(source: Source): Promise<string[]> {
      const cached = statusesOfSource.get(source.id);
      if (cached && Date.now() - cached.at < STATUSES_TTL_MS) {
        return cached.statuses;
      }
      const config = configOf(source);
      const statuses = statusesOf(restOf(config), config);
      statusesOfSource.set(source.id, { at: Date.now(), statuses });
      statuses.catch(() => statusesOfSource.delete(source.id));
      return statuses;
    },
  };
}

async function statusesOf(rest: AsanaRest, config: AsanaSourceConfig): Promise<string[]> {
  if (config.myTasks !== null) {
    return config.statusField === '' ? [] : workspaceFieldOptions(rest, config.myTasks.workspace, config.statusField);
  }
  if (config.statusField === '') {
    const sections = await rest.list(`/projects/${config.project}/sections`, ['name'], sectionSchema);
    return sections.map((section) => section.name);
  }
  const settings = await rest.list(
    `/projects/${config.project}/custom_field_settings`,
    ['custom_field.name', 'custom_field.enum_options.name', 'custom_field.enum_options.enabled'],
    customFieldSettingSchema,
  );
  const field = settings
    .map((setting) => setting.custom_field)
    .find((candidate) => candidate.name.toLowerCase() === config.statusField.toLowerCase());
  if (!field) {
    throw new Error(`the Asana project ${config.project} has no field "${config.statusField}"`);
  }
  return (field.enum_options ?? []).filter((option) => option.enabled !== false).map((option) => option.name);
}

async function workspaceFieldOptions(rest: AsanaRest, workspace: string, fieldName: string): Promise<string[]> {
  const fields = await rest.list(`/workspaces/${workspace}/custom_fields`, ['name', 'enum_options.name', 'enum_options.enabled'], customFieldSchema);
  const field = fields.find((candidate) => candidate.name.toLowerCase() === fieldName.toLowerCase());
  if (!field) {
    throw new Error(`the Asana workspace ${workspace} has no field "${fieldName}"`);
  }
  return (field.enum_options ?? []).filter((option) => option.enabled !== false).map((option) => option.name);
}

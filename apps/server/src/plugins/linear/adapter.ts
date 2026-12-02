import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { z } from 'zod';
import type { Source, Watch } from '../../domain/work.ts';
import type { SourceAdapter, SourceFacts, SourceIssue } from '../../ports/source.ts';
import type { RunSourceAgent } from '../../ports/source-plugin.ts';
import { describeChanges, describeFilter, LIST_ISSUES_PROMPT, READ_ISSUE_PROMPT, UPDATE_ISSUE_PROMPT } from './prompts.ts';
import { configOf, linearSourceBasics } from './config.ts';
import { issueFileSchema, issueListFileSchema, linearWatchFilterSchema, updateFileSchema } from './schemas.ts';
import type { IssueListFile, LinearWatchFilter, ListedIssue } from './schemas.ts';
import { readJsonFile } from '../../shared/json-file.ts';
import { renderPrompt } from '../../shared/prompt.ts';

interface LinearSourceAdapterOptions {
  runAgent: RunSourceAgent;
  runsDir: string;
}

export const OUTPUT_FILE = 'output.json';

export function createLinearSourceAdapter({ runAgent, runsDir }: LinearSourceAdapterOptions): SourceAdapter {
  const queueOfSource = new Map<string, Promise<unknown>>();
  let runCount = 0;

  function oneAtATime<T>(sourceId: string, task: () => Promise<T>): Promise<T> {
    const previous = queueOfSource.get(sourceId) ?? Promise.resolve();
    const next = previous.then(task, task);
    queueOfSource.set(
      sourceId,
      next.catch(() => undefined),
    );
    return next;
  }

  function askForFile<T extends z.ZodType>(
    source: Source,
    runName: string,
    template: string,
    values: Record<string, string>,
    schema: T,
  ): Promise<z.output<T>> {
    return oneAtATime(source.id, async () => {
      runCount += 1;
      const runDir = join(
        runsDir,
        sanitizedFileName(source.id),
        `${new Date().toISOString().replaceAll(':', '-')}-${sanitizedFileName(runName)}-${runCount}`,
      );
      mkdirSync(runDir, { recursive: true });
      const outputFile = join(runDir, OUTPUT_FILE);
      const logFile = join(runDir, 'agent.log');
      const prompt = renderPrompt(template, { outputFile, ...values });
      writeFileSync(join(runDir, 'prompt.md'), prompt);
      await runAgent(source, prompt, logFile);
      const parsed = readJsonFile(outputFile, schema);
      if (!parsed) {
        throw new Error(`the Linear run "${runName}" of the source ${source.name} wrote no file. Log: ${logFile}`);
      }
      if (!parsed.success) {
        throw new Error(`${outputFile} does not match the expected JSON: ${parsed.error.message}`);
      }
      return parsed.data;
    });
  }

  return {
    ...linearSourceBasics,

    async poll(source: Source, watch: Watch): Promise<SourceIssue[]> {
      const config = configOf(source);
      const filter = linearWatchFilterSchema.parse(watch.filter);
      const values = { team: filter.team || config.team, filter: describeFilter(filter) };
      const list = await askForFile(source, `poll-${watch.id}`, LIST_ISSUES_PROMPT, values, issueListFileSchema);
      return list.issues
        .filter((issue) => matchesFilter(issue, filter))
        .toSorted((first, second) => statusRank(first.status, config.statusOrder) - statusRank(second.status, config.statusOrder))
        .map((issue) => listedIssueToSourceIssue(issue, list));
    },

    async get(source: Source, externalId: string): Promise<SourceIssue | undefined> {
      const issue = await askForFile(source, `read-${externalId}`, READ_ISSUE_PROMPT, { identifier: externalId }, issueFileSchema);
      if ('missing' in issue) {
        return undefined;
      }
      const { url, title, description, status, updatedAt, comments, ...properties } = issue;
      return {
        externalId,
        url,
        title,
        body: description,
        comments: comments.map(({ author, createdAt, body }) => ({ author, createdAt, body, url: '' })),
        sourceStatus: status,
        sourceUpdatedAt: updatedAt || null,
        properties,
      };
    },

    async apply(source: Source, externalId: string, facts: SourceFacts): Promise<void> {
      const changes = describeChanges(facts, configOf(source).label);
      if (changes.length === 0) {
        return;
      }
      const values = { identifier: externalId, changes: changes.join('\n') };
      await askForFile(source, `update-${externalId}`, UPDATE_ISSUE_PROMPT, values, updateFileSchema);
    },
  };
}

function listedIssueToSourceIssue(issue: ListedIssue, list: IssueListFile): SourceIssue {
  const { identifier, url, title, status, updatedAt, ...properties } = issue;
  const assignedToViewer = properties.assignee !== '' && [list.viewer, list.viewerEmail].includes(properties.assignee);
  return {
    externalId: identifier,
    url,
    title,
    body: '',
    sourceStatus: status,
    sourceUpdatedAt: updatedAt || null,
    properties: { ...properties, assignedToViewer },
  };
}

function matchesFilter(issue: ListedIssue, { statuses, labels }: LinearWatchFilter): boolean {
  const statusMatches = statuses.length === 0 || statuses.some((status) => sameName(status, issue.status));
  const labelsMatch = labels.every((label) => issue.labels.some((issueLabel) => sameName(label, issueLabel)));
  return statusMatches && labelsMatch;
}

function statusRank(status: string, statusOrder: string[]): number {
  const index = statusOrder.findIndex((ordered) => sameName(ordered, status));
  return index < 0 ? statusOrder.length : index;
}

function sameName(first: string, second: string): boolean {
  return first.toLowerCase() === second.toLowerCase();
}

function sanitizedFileName(name: string): string {
  return name.replaceAll(/[^A-Za-z0-9._-]/g, '_');
}

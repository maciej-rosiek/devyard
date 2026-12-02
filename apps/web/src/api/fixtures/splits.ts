import type { ItemDetail, SplitChildView } from '@devyard/server/api/contract.ts';
import type { Archived, ProposedSplit, SplitChild } from '@devyard/server/domain/work.ts';
import type { MutationBodies, RouteCall } from '../client.ts';
import { itemDetail, opus, step } from './builders.ts';
import { ME } from './team.ts';
import { hoursAgo, minutesAgo, phaseOf } from './workflows.ts';

const SIDE_STEP_MS = 2500;

type ShapingRoute = 'split' | 'approveSplit' | 'discardSplit' | 'merge';

export interface FixtureItems {
  list: () => ItemDetail[];
  replace: (items: ItemDetail[]) => void;
  later: (change: () => void, delayMs: number) => void;
}

const THEME_TOKENS: SplitChild = {
  title: 'Dark theme tokens in acme-web',
  description: 'Add the dark values of the color tokens and the theme switch in the user menu.',
  repositories: ['acme-web'],
};

const THEME_REPORTS: SplitChild = {
  title: 'Dark theme for the report pages',
  description: 'The charts and the tables of the reports read the tokens, so they follow the theme.',
  repositories: ['acme-web'],
};

const THEME_ADMIN: SplitChild = {
  title: 'Dark theme for acme-admin',
  description: 'The admin frontend takes the same tokens and the same switch.',
  repositories: ['acme-admin'],
};

function proposalStep(name: string, phase: string, startedAt: string) {
  return step({
    name,
    phase,
    startedAt,
    minutes: 1.4,
    outcome: 'proposed',
    summary: ['Read the description and the repositories, and cut the item where the parts can ship on their own.'],
    usage: opus(0.21, 18_000, 3_200, 240_000),
  });
}

function childOf(parent: ItemDetail, child: SplitChild, index: number, createdAt: string): ItemDetail {
  return itemDetail({
    key: `${parent.key}-${index + 1}`,
    title: child.title,
    description: `${child.description.trim()}\n\nSplit from ${parent.key}: ${parent.title}`.trim(),
    workflow: parent.workflow.name,
    phase: 'ready',
    repositories: child.repositories,
    splitFrom: { key: parent.key, title: parent.title },
    createdAt,
    updatedAt: createdAt,
  });
}

export function seedSplitItems(): ItemDetail[] {
  const parent = itemDetail({
    key: 'ACME-175',
    title: 'Dark theme for the reports and the admin',
    description: 'Users who work at night ask for a dark theme, in the report pages and in the admin.',
    workflow: 'feature',
    phase: 'ready',
    repositories: ['acme-web', 'acme-admin'],
    steps: [proposalStep('01-split', 'ready', hoursAgo(30))],
    createdAt: hoursAgo(31),
    updatedAt: hoursAgo(29),
  });
  const tokens = childOf(parent, THEME_TOKENS, 0, hoursAgo(29));
  const reports = childOf(parent, THEME_REPORTS, 1, hoursAgo(29));
  const children = [
    { ...tokens, phase: { ...tokens.phase, ...phaseOf(tokens.workflow, 'done') }, updatedAt: hoursAgo(4) },
    {
      ...reports,
      phase: { ...reports.phase, ...phaseOf(reports.workflow, 'building') },
      agentRunning: true,
      steps: [step({ name: '01-build', phase: 'building', startedAt: minutesAgo(7.5), minutes: null, outcome: '', usage: [] })],
      updatedAt: minutesAgo(7.5),
    },
    childOf(parent, THEME_ADMIN, 2, hoursAgo(29)),
  ];
  const proposed = itemDetail({
    key: 'ACME-190',
    title: 'Audit log export and a filter API',
    description: 'Admins want to export the audit log as CSV, and the integrations team wants to read it filtered by user and date through the API.',
    workflow: 'feature',
    phase: 'ready',
    repositories: ['acme-web', 'acme-api'],
    steps: [proposalStep('01-split', 'ready', minutesAgo(26))],
    proposedSplit: {
      proposedAt: minutesAgo(24),
      children: [
        {
          title: 'Audit log filter endpoint',
          description: 'A `GET /audit-log` endpoint with filters for **user** and **date range**, paged like the other list endpoints.',
          repositories: ['acme-api'],
        },
        {
          title: 'CSV export of the audit log',
          description: 'An *Export* button in the audit log list that downloads the filtered entries as CSV.',
          repositories: ['acme-web', 'acme-api'],
        },
      ],
    },
    createdAt: hoursAgo(1),
    updatedAt: minutesAgo(24),
  });
  return [{ ...parent, splitInto: children.map(viewOf) }, ...children, proposed];
}

function isFinished(item: ItemDetail): boolean {
  return item.archived !== null || item.phase.kind === 'done';
}

function viewOf(item: ItemDetail): SplitChildView {
  return { key: item.key, title: item.title, phaseTitle: item.phase.title, finished: isFinished(item) };
}

function finishedParent(parent: ItemDetail, children: SplitChildView[]): ItemDetail {
  const done = parent.workflow.phases.find((phase) => phase.kind === 'done');
  if (!done || isFinished(parent) || !children.every((child) => child.finished)) return { ...parent, splitInto: children };
  return { ...parent, splitInto: children, phase: { ...done, form: 'none', actions: [] }, updatedAt: new Date().toISOString() };
}

export function withSplitProgress(items: ItemDetail[]): ItemDetail[] {
  const byKey = new Map(items.map((item) => [item.key, item]));
  return items.map((item) => {
    if (item.splitInto.length === 0) return item;
    const children = item.splitInto.map((child) => {
      const current = byKey.get(child.key);
      return current ? viewOf(current) : child;
    });
    return finishedParent(item, children);
  });
}

function withMessage(item: ItemDetail, author: 'person' | 'devyard', body: string): ItemDetail {
  if (body.trim() === '') return item;
  const message = {
    id: `m${item.messages.length + 1}-${Date.now()}`,
    author,
    userName: author === 'person' ? ME.user.name : null,
    steer: null,
    body: body.trim(),
    attachments: [],
    createdAt: new Date().toISOString(),
  };
  return { ...item, messages: [...item.messages, message] };
}

function withSideStep(item: ItemDetail, sideStep: string): ItemDetail {
  const name = `${String(item.steps.length + 1).padStart(2, '0')}-${sideStep}`;
  const running = step({ name, phase: item.phase.id, startedAt: new Date().toISOString(), minutes: null, outcome: '', usage: [] });
  return { ...item, steps: [...item.steps, running], agentRunning: true, updatedAt: running.startedAt };
}

function withSideStepDone(item: ItemDetail, outcome: string): ItemDetail {
  const endedAt = new Date().toISOString();
  return {
    ...item,
    agentRunning: false,
    steps: item.steps.map((candidate) => (candidate.state === 'running' ? { ...candidate, state: 'finished', outcome, endedAt } : candidate)),
    updatedAt: endedAt,
  };
}

function proposalOf(item: ItemDetail): ProposedSplit {
  const repositories = item.repositories.length >= 2 ? item.repositories : ['', ''];
  return {
    proposedAt: new Date().toISOString(),
    children: repositories.map((repository, index) => ({
      title: repository === '' ? `${item.title}, part ${index + 1}` : `${item.title} in ${repository}`,
      description: repository === '' ? `Part ${index + 1} of ${item.key}.` : `The part of ${item.key} that changes **${repository}**.`,
      repositories: repository === '' ? [] : [repository],
    })),
  };
}

function mergedDescription(into: ItemDetail, others: ItemDetail[]): string {
  return [into.description, ...others.map((other) => `From ${other.key}: ${other.description}`)].join('\n\n');
}

export function shapingHandlers(items: FixtureItems): { [K in ShapingRoute]: (call: RouteCall, body: MutationBodies[K]) => void } {
  const find = (key: string | undefined): ItemDetail => {
    const item = items.list().find((candidate) => candidate.key === key);
    if (!item) throw new Error(`No fixture item ${key ?? ''}`);
    return item;
  };
  const replace = (next: ItemDetail) => items.replace(items.list().map((item) => (item.key === next.key ? next : item)));
  const finishLater = (key: string, finish: (item: ItemDetail) => ItemDetail) => items.later(() => replace(finish(find(key))), SIDE_STEP_MS);

  return {
    split: (call, body) => {
      const item = find(call.params.key);
      replace(withSideStep(withMessage(item, 'person', body.comment), 'split'));
      finishLater(item.key, (current) => ({ ...withSideStepDone(current, 'proposed'), proposedSplit: proposalOf(current) }));
    },
    approveSplit: (call, body) => {
      const parent = find(call.params.key);
      const now = new Date().toISOString();
      const children = body.children.map((child, index) => childOf(parent, child, index, now));
      const keys = children.map((child) => child.key).join(', ');
      const split = {
        ...withMessage(parent, 'devyard', `Split into ${keys}.`),
        proposedSplit: null,
        splitInto: children.map(viewOf),
        updatedAt: now,
      };
      items.replace([...children, ...items.list().map((item) => (item.key === parent.key ? split : item))]);
    },
    discardSplit: (call) => replace({ ...find(call.params.key), proposedSplit: null }),
    merge: (_call, body) => {
      const into = find(body.into);
      const others = body.keys.filter((key) => key !== body.into).map(find);
      const at = new Date().toISOString();
      const archived = new Map(
        others.map((other): [string, Archived] => [other.key, { kind: 'dropped', note: `Merged into ${into.key}`, at, phase: other.phase.id }]),
      );
      items.replace(items.list().map((item) => ({ ...item, archived: archived.get(item.key) ?? item.archived })));
      replace(withSideStep(withMessage(into, 'person', body.comment), 'merge'));
      finishLater(into.key, (current) => ({
        ...withSideStepDone(current, 'merged'),
        description: mergedDescription(current, others),
        coveredIssues: [
          ...current.coveredIssues,
          ...others.flatMap((other) => (other.source ? [{ externalId: other.source.externalId, url: other.source.url, title: other.title }] : [])),
        ],
      }));
    },
  };
}

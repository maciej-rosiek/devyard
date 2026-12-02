import { itemPullRequestStatus } from '../domain/pull-requests.ts';
import type { Team, User } from '../domain/tenancy.ts';
import type { Attachment } from '../domain/attachments.ts';
import type { Item, Message } from '../domain/work.ts';
import type { Store } from '../ports/store.ts';
import { failedAgentPhase, isFinished, stackedOn } from '../workflow/index.ts';
import type { Phase, Workflow } from '../domain/workflow.ts';
import type { BoardResponse, ItemCard, ItemDetail, MessageView, SplitChildView, TeamRef } from './contract.ts';
import { attachmentsOfItem, attachmentsOfMessage } from './attachment-views.ts';
import type { ApiDeps } from './deps.ts';
import { evidenceOf, stepFiles } from './item-files.ts';
import {
  itemCard,
  personPhase,
  pullRequestViews,
  phaseForDisplay,
  phaseSummary,
  reviewPointsOf,
  sourceUpdatePreviewsOf,
  actionsOf,
  sourceUpdateView,
  stepView,
  triggerOfItem,
  usageTotals,
  workflowForDisplay,
  workflowSummary,
} from './summaries.ts';

function itemPath(teamRef: TeamRef, key: string): string {
  return `/api/orgs/${encodeURIComponent(teamRef.organization)}/teams/${encodeURIComponent(teamRef.team)}/items/${encodeURIComponent(key)}`;
}

async function splitChildrenOf(store: Store, workflows: Workflow[], item: Item): Promise<SplitChildView[]> {
  if (item.splitInto === null) {
    return [];
  }
  const children = await Promise.all(item.splitInto.children.map((key) => store.work.itemByKey(item.teamId, key)));
  return children.flatMap((child) => {
    if (child === undefined) {
      return [];
    }
    const workflow = workflowForDisplay(workflows, child.workflow);
    return [{ key: child.key, title: child.title, phaseTitle: phaseForDisplay(workflow, child.phase).title, finished: isFinished(child, workflow) }];
  });
}

async function splitFromOf(store: Store, item: Item): Promise<ItemDetail['splitFrom']> {
  if (item.splitFrom === null) {
    return null;
  }
  const parent = await store.work.itemByKey(item.teamId, item.splitFrom);
  return { key: item.splitFrom, title: parent?.title ?? '' };
}

export async function itemCardOf(deps: Pick<ApiDeps, 'store' | 'workflows' | 'liveWork'>, team: Team, item: Item): Promise<ItemCard> {
  const [workflows, steps, usages] = await Promise.all([
    deps.workflows.workflowsOf(team),
    deps.store.steps.steps(item.id),
    deps.store.steps.usageOfItem(item.id),
  ]);
  const working = deps.liveWork.isWorkingOn(item.id);
  return itemCard(item, workflowForDisplay(workflows, item.workflow), steps, usages, working, await splitChildrenOf(deps.store, workflows, item));
}

async function boardItems(deps: Pick<ApiDeps, 'store' | 'workflows' | 'liveWork'>, team: Team): Promise<ItemCard[]> {
  const [workflows, active, archived] = await Promise.all([
    deps.workflows.workflowsOf(team),
    deps.store.work.items(team.id, { archived: false }),
    deps.store.work.items(team.id, { archived: true }),
  ]);
  return Promise.all(
    [...active, ...archived].map(async (item) => {
      const [steps, usages, splitChildren] = await Promise.all([
        deps.store.steps.steps(item.id),
        deps.store.steps.usageOfItem(item.id),
        splitChildrenOf(deps.store, workflows, item),
      ]);
      return itemCard(item, workflowForDisplay(workflows, item.workflow), steps, usages, deps.liveWork.isWorkingOn(item.id), splitChildren);
    }),
  );
}

export async function boardOf(deps: Pick<ApiDeps, 'store' | 'workflows' | 'liveWork'>, team: Team): Promise<BoardResponse> {
  const [workflows, items] = await Promise.all([deps.workflows.workflowsOf(team), boardItems(deps, team)]);
  return { workflows: workflows.map(workflowSummary), items };
}

function failedPhaseOf(phase: Phase | null): ItemDetail['failedPhase'] {
  return phase === null ? null : { id: phase.id, title: phase.title };
}

export async function itemDetailOf(deps: ApiDeps, team: Team, teamRef: TeamRef, item: Item, viewer: User): Promise<ItemDetail> {
  const attachments = await deps.attachments.ofItem(item.id);
  const [workflows, steps, usages, messages, links, source, scores] = await Promise.all([
    deps.workflows.workflowsOf(team),
    deps.store.steps.steps(item.id),
    deps.store.steps.usageOfItem(item.id),
    deps.store.work.messages(item.id),
    deps.inspector.links(team, item),
    sourceOf(deps.store, team, item),
    deps.store.scores.scoresOfItem(item.id),
  ]);
  const linkedSource =
    item.source === null || item.takeOver.sharesSourceOf !== null ? undefined : await deps.store.intake.source(item.source.sourceId);
  const workflow = workflowForDisplay(workflows, item.workflow);
  const phase = phaseForDisplay(workflow, item.phase);
  const waitingForPerson = personPhase(phase);
  const lastQuestions = steps.findLast((step) => step.kind === 'agent' && step.state !== 'running');
  const filesUrl = `${itemPath(teamRef, item.key)}/files/`;
  return {
    key: item.key,
    title: item.title,
    description: item.description,
    workflow: workflowSummary(workflow),
    phase: { ...phaseSummary(phase), form: waitingForPerson?.form ?? 'none', actions: actionsOf(phase) },
    failedPhase: failedPhaseOf(waitingForPerson === undefined || item.archived !== null ? null : failedAgentPhase(workflow, steps)),
    repositories: item.repositories,
    branch: item.branch,
    worktreeDir: item.worktreeDir,
    worktreeKeptBecause: item.worktreeKeptBecause,
    sourceUpdate: sourceUpdateView(item),
    sourceUpdatePreviews: sourceUpdatePreviewsOf(linkedSource, workflow, actionsOf(phase)),
    proposedSplit: item.proposedSplit,
    splitInto: await splitChildrenOf(deps.store, workflows, item),
    splitFrom: await splitFromOf(deps.store, item),
    source,
    trigger: triggerOfItem(item),
    coveredIssues: item.coveredIssues,
    takenOver: item.takeOver.pullRequests.map((pullRequest, _, all) => ({
      repository: pullRequest.repository,
      number: pullRequest.number,
      url: pullRequest.url,
      title: pullRequest.title,
      branch: pullRequest.branch,
      stackedOn: stackedOn(pullRequest, all)?.number ?? null,
    })),
    agentRunning: deps.liveWork.isRunningAgent(item.id),
    pullRequestStatus: itemPullRequestStatus(item.pullRequestFacts),
    pullRequests: pullRequestViews(item.pullRequestFacts),
    note: item.note,
    decisions: item.decisions,
    archived: item.archived,
    questions: waitingForPerson?.form === 'questions' ? (lastQuestions?.questions ?? []) : [],
    reviewPoints: reviewPointsOf(workflow, phase, steps),
    evidence: steps
      .flatMap(evidenceOf)
      .map((file) => ({ name: file.path.split('/').at(-1) ?? file.path, url: filesUrl + file.path, kind: file.kind })),
    steps: steps.map((step) => stepView(step, usages, stepFiles(step), scores, team.settings.scoring.scorers)),
    messages: messages.map((message) => messageView(teamRef, attachments, viewer, message)),
    attachments: attachmentsOfItem(teamRef, attachments),
    links,
    usage: usageTotals(usages, steps),
    itemDocFiles: deps.inspector.itemDocFiles(team, item),
    mockBoards: deps.inspector.mockBoards(item).map((board) => ({ name: board.name, url: filesUrl + board.path })),
    createdAt: item.createdAt,
    updatedAt: item.updatedAt,
  };
}

async function sourceOf(store: Store, team: Team, item: Item): Promise<ItemDetail['source']> {
  if (!item.source) {
    return null;
  }
  const { sourceId, externalId, url } = item.source;
  const [source, entries] = await Promise.all([store.intake.source(sourceId), store.intake.inbox(team.id, ['accepted'])]);
  const entry = entries.find((candidate) => candidate.sourceId === sourceId && candidate.externalId === externalId);
  return { kind: source?.kind ?? '', name: source?.name ?? '', externalId, url, status: entry?.sourceStatus ?? '', comments: entry?.comments ?? [] };
}

export function messageView(teamRef: TeamRef, attachments: Attachment[], viewer: User, message: Message): MessageView {
  return {
    id: message.id,
    author: message.author,
    userName: message.userId === null ? null : message.userId === viewer.id ? viewer.name : message.userId,
    body: message.body,
    steer: message.steer,
    attachments: attachmentsOfMessage(teamRef, attachments, message.id),
    createdAt: message.createdAt,
  };
}

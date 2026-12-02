import { ANALYTICS_RANGES } from '../../../../src/api/contract.ts';
import type { AcceptRequest, AttachmentView, InboxEntryView, InboxResponse, ItemDetail } from '../../../../src/api/contract.ts';
import type { RunsScoreRequest } from '../../../../src/api/score-contract.ts';
import { INBOX_STATES } from '../../../../src/domain/work.ts';
import type { Steer, SteerState } from '../../../../src/domain/work.ts';
import type { JsonResponses, MutationBodies, RouteCall, TextRoute } from '../client.ts';
import { analyticsOf } from './analytics.ts';
import { cardOf, itemDetail } from './builders.ts';
import { conversationHandlers, conversationOf } from './conversation.ts';
import { diffOf, fileTextOf, liveOf } from './files.ts';
import { finishFixtureGuide, FIXTURE_GUIDE_MS, fixtureGuide, fixtureGuideStatus, startFixtureGuide } from './guide.ts';
import { fixtureChanges, syncFixture } from './scopes.ts';
import { groupLanes } from '../../../../src/api/inbox-lanes.ts';
import { FIXTURE_DESCRIPTION, INBOX_HIDDEN_STATUSES, seedInbox } from './inbox.ts';
import { seedItems } from './items.ts';
import { runsOf } from './runs.ts';
import { scoresOf } from './scores.ts';
import { seedSplitItems, shapingHandlers, withSplitProgress } from './splits.ts';
import { answeredSourceUpdate, withSourceAnswer } from './source-updates.ts';
import { FIXTURE_SCORING_MS, withFinishedScores, withRequestedScoresOf } from './score-requests.ts';
import { initialPrompts } from './prompts.ts';
import { loginHandlers, mcpServerLoginOf, providerLoginOf } from './provider-logins.ts';
import { ME, seedActivity, seedChats, seedSettings } from './team.ts';
import { ACTIONS_OF_FORM, minutesAgo, phaseOf, WORKFLOWS } from './workflows.ts';

const state = {
  items: withSplitProgress([...seedItems(), ...seedSplitItems()]),
  inbox: seedInbox(),
  settings: seedSettings(),
  chats: seedChats(),
  inboxRefreshedAt: minutesAgo(6),
  prompts: initialPrompts(),
  activity: seedActivity(),
};

const uploads = new Map<string, AttachmentView>();
let uploadCount = 0;

export function fixtureUpload(files: File[]): AttachmentView[] {
  return files.map((file) => {
    uploadCount += 1;
    const view: AttachmentView = {
      id: `upload-${uploadCount}`,
      name: file.name.replace(/[^A-Za-z0-9._-]+/g, '-'),
      mediaType: file.type || 'application/octet-stream',
      size: file.size,
      url: URL.createObjectURL(file),
    };
    uploads.set(view.id, view);
    return view;
  });
}

const FIXTURE_SOURCE_STATUSES = ['Todo', 'In Progress', 'In Review', 'Done'];

const FORM_OF_PHASE: Record<string, ItemDetail['phase']['form']> = {
  'needs-input': 'questions',
  'needs-session': 'session',
  'spec-review': 'spec-review',
  'code-review': 'code-review',
};

function itemOf(call: RouteCall): ItemDetail {
  const item = state.items.find((candidate) => candidate.key === call.params.key);
  if (!item) throw new Error(`No fixture item ${call.params.key ?? ''}`);
  return item;
}

function replaceItem(next: ItemDetail): void {
  state.items = state.items.map((item) => (item.key === next.key ? next : item));
}

function moveTo(item: ItemDetail, phaseId: string): ItemDetail {
  const form = FORM_OF_PHASE[phaseId] ?? 'none';
  return { ...item, phase: { ...phaseOf(item.workflow, phaseId), form, actions: ACTIONS_OF_FORM[form] }, updatedAt: new Date().toISOString() };
}

const CANCELLED: SteerState = 'cancelled';

function withMessage(item: ItemDetail, body: string, attachmentIds: string[] = []): ItemDetail {
  if (body.trim() === '' && attachmentIds.length === 0) return item;
  const message = {
    id: `m${item.messages.length + 1}-${Date.now()}`,
    author: 'person' as const,
    userName: ME.user.name,
    steer: null,
    body,
    attachments: attachmentIds.flatMap((id) => uploads.get(id) ?? []),
    createdAt: new Date().toISOString(),
  };
  return { ...item, messages: [...item.messages, message] };
}

function inboxOf(call: RouteCall): InboxResponse {
  const wanted = INBOX_STATES.find((candidate) => candidate === call.query.state);
  const byExternalId = new Map(state.inbox.map((entry) => [entry.externalId, entry]));
  const ancestorOwnedByYou = (entry: InboxEntryView): boolean => {
    if (entry.group?.owner === 'you') {
      return true;
    }
    const parent = entry.parentId === null ? undefined : byExternalId.get(entry.parentId);
    return parent !== undefined && (parent.owner === 'you' || ancestorOwnedByYou(parent));
  };
  const acceptedChildren = (parent: InboxEntryView) =>
    state.inbox.filter((entry) => entry.state === 'accepted' && entry.parentId === parent.externalId).length;
  const entries = state.inbox
    .filter((entry) => wanted === undefined || entry.state === wanted)
    .map((entry) => ({ ...entry, acceptedChildren: acceptedChildren(entry), ancestorOwnedByYou: ancestorOwnedByYou(entry) }));
  return {
    entries,
    lanes: groupLanes(
      entries.map((entry) => ({ sourceId: entry.sourceKind, group: entry.group, sourceStatus: entry.sourceStatus })),
      [{ id: 'linear', name: 'Linear' }],
    ),
    hiddenStatuses: INBOX_HIDDEN_STATUSES,
    refreshedAt: state.inboxRefreshedAt,
  };
}

function acceptEntry(entryId: string, { workflow, withChildren, sourceUpdate }: AcceptRequest): void {
  const entry = state.inbox.find((candidate) => candidate.id === entryId);
  if (!entry) return;
  const children = withChildren ? state.inbox.filter((candidate) => candidate.state === 'new' && candidate.parentId === entry.externalId) : [];
  const accepted = new Set([entry, ...children]);
  state.inbox = state.inbox.map((candidate) =>
    accepted.has(candidate) ? { ...candidate, state: 'accepted', itemKey: entry.externalId } : candidate,
  );
  const now = new Date().toISOString();
  const item = itemDetail({
    key: entry.externalId,
    title: entry.title,
    description: entry.body,
    workflow,
    phase: 'ready',
    repositories: [],
    sourceStatus: entry.sourceStatus,
    coveredIssues: children.map((child) => ({ externalId: child.externalId, url: child.url, title: child.title })),
    createdAt: now,
    updatedAt: now,
  });
  state.items = [withSourceAnswer(item, entry.startUpdate, sourceUpdate), ...state.items];
}

type JsonHandlers = { [K in keyof JsonResponses]: (call: RouteCall) => JsonResponses[K] };

const jsonHandlers: JsonHandlers = {
  me: () => ME,
  board: () => ({ workflows: WORKFLOWS, items: state.items.map(cardOf) }),
  item: (call) => itemOf(call),
  live: (call) => liveOf(itemOf(call)),
  changes: (call) => fixtureChanges(itemOf(call), call.query.scope ?? '', (scope) => fixtureGuideStatus(itemOf(call), scope)),
  guide: (call) => fixtureGuide(itemOf(call), call.query.scope ?? ''),
  inbox: inboxOf,
  runs: (call) => runsOf(state.items, call),
  scores: () => scoresOf(state.items),
  prompts: () => state.prompts,
  activity: () => ({
    unread: state.activity.filter((entry) => !entry.read).length,
    waiting: state.items.filter((item) => !item.archived && item.phase.kind === 'person').length,
    notifications: state.activity,
  }),
  analytics: (call) => analyticsOf(ANALYTICS_RANGES.find((range) => range === call.query.range) ?? '30d'),
  settings: () => state.settings,
  providerLogin: providerLoginOf,
  mcpServerLogin: mcpServerLoginOf,
  sourceStatuses: (call) => ({ statuses: itemOf(call).source ? FIXTURE_SOURCE_STATUSES : [] }),
  conversation: (call) => conversationOf(state.items.find((item) => item.key === call.params.key)),
  chat: (call) => state.chats.get(call.params.scope ?? '') ?? { scope: call.params.scope ?? '', running: false, stoppable: false, messages: [] },
};

export function fixtureJson<K extends keyof JsonResponses>(name: K, call: RouteCall): JsonResponses[K] {
  return structuredClone(jsonHandlers[name](call));
}

export function fixtureText(name: TextRoute, call: RouteCall): string {
  return name === 'diff' ? diffOf(call.query.repository ?? '', call.query.path ?? '') : fileTextOf(call.rest);
}

function answersText(body: MutationBodies['action']): string {
  const answers = (body.answers ?? []).map((answer) => `${answer.questionId}: ${answer.option}${answer.note ? ` (${answer.note})` : ''}`);
  return [...answers, body.text ?? ''].filter((line) => line !== '').join('\n');
}

function changeProposal(proposalId: string, proposalState: 'applied' | 'rejected', note: string, pullRequestUrl: string): void {
  state.prompts = {
    ...state.prompts,
    prompts: state.prompts.prompts.map((prompt) => ({
      ...prompt,
      proposals: prompt.proposals.map((proposal) =>
        proposal.id === proposalId ? { ...proposal, state: proposalState, note, pullRequestUrl, updatedAt: new Date().toISOString() } : proposal,
      ),
    })),
  };
}

const fixtureItems = {
  list: () => state.items,
  replace: (items: ItemDetail[]) => {
    state.items = items;
  },
};

type MutationHandlers = { [K in keyof MutationBodies]: (call: RouteCall, body: MutationBodies[K]) => void };

const dataListeners = new Set<() => void>();

export function onFixtureDataChange(listener: () => void): () => void {
  dataListeners.add(listener);
  return () => dataListeners.delete(listener);
}

function finishScoresLater(keys: string[]): void {
  setTimeout(() => {
    for (const key of keys) {
      const item = state.items.find((candidate) => candidate.key === key);
      if (item) replaceItem(withFinishedScores(item));
    }
    dataListeners.forEach((listener) => listener());
  }, FIXTURE_SCORING_MS);
}

function changeLater(change: () => void, delayMs: number): void {
  setTimeout(() => {
    change();
    state.items = withSplitProgress(state.items);
    dataListeners.forEach((listener) => listener());
  }, delayMs);
}

function requestRunScores(body: RunsScoreRequest): void {
  const stepIds =
    'stepIds' in body
      ? new Set(body.stepIds)
      : new Set(
          runsOf(state.items, {
            params: {},
            rest: '',
            query: {
              state: body.filter.state,
              kind: body.filter.kind,
              q: body.filter.q,
              prompt: body.filter.prompt,
              maxScore: body.filter.maxScore === null ? '' : String(body.filter.maxScore),
              unscored: String(body.filter.unscored),
              limit: '2000',
            },
          })
            .runs.filter((run) => run.kind !== 'score' && run.scorable)
            .map((run) => run.stepId),
        );
  const touched = state.items.filter((item) => item.steps.some((step) => stepIds.has(step.id)));
  touched.forEach((item) => replaceItem(withRequestedScoresOf(item, stepIds)));
  finishScoresLater(touched.map((item) => item.key));
}

const mutationHandlers: MutationHandlers = {
  createItem: (_call, body) => {
    const key = `ACME-${200 + state.items.length}`;
    state.items = [
      itemDetail({
        key,
        title: body.title,
        description: body.description,
        workflow: body.workflow,
        phase: 'ready',
        repositories: body.repositories,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      }),
      ...state.items,
    ];
  },
  action: (call, body) => {
    const acted = itemOf(call);
    const preview = acted.sourceUpdatePreviews.actions[call.params.action ?? ''];
    const item = withSourceAnswer(withMessage(acted, answersText(body), body.attachments ?? []), preview, body.sourceUpdate);
    const action = item.phase.actions.find((candidate) => candidate.id === call.params.action);
    if (action?.runs === 'publish') {
      replaceItem({
        ...item,
        links: item.links.map((link, index) => ({
          ...link,
          pullRequestUrl: `${link.branchUrl.split('/tree/')[0] ?? ''}/pull/${420 + index}`,
          pullRequestLabel: `#${420 + index}`,
          pullRequestTitle: `[${item.key}] ${item.title}`,
        })),
      });
      return;
    }
    replaceItem(action?.to ? moveTo(item, action.to) : item);
  },
  message: (call, body) => replaceItem(withMessage(itemOf(call), body.text, body.attachments ?? [])),
  steer: (call, body) => {
    const item = withMessage(itemOf(call), body.text, body.attachments ?? []);
    const steer: Steer = { mode: body.mode, state: 'queued' };
    const steered = item.messages.map((message, index) => (index === item.messages.length - 1 ? { ...message, steer } : message));
    replaceItem({ ...item, messages: steered });
  },
  cancelSteer: (call) => {
    const item = itemOf(call);
    replaceItem({
      ...item,
      messages: item.messages.map((message) =>
        message.id === call.params.message && message.steer ? { ...message, steer: { ...message.steer, state: CANCELLED } } : message,
      ),
    });
  },
  stopStep: (call) => replaceItem({ ...itemOf(call), agentRunning: false }),
  archive: (call, body) => {
    const item = itemOf(call);
    const preview = body.sourceUpdate ? item.sourceUpdatePreviews[body.kind] : null;
    const answered = withSourceAnswer(item, preview, body.sourceUpdate);
    replaceItem({ ...answered, archived: { kind: body.kind, note: body.note, at: new Date().toISOString(), phase: item.phase.id } });
  },
  restore: (call) => replaceItem({ ...itemOf(call), archived: null }),
  readActivity: (_call, body) => {
    state.activity = state.activity.map((entry) => (body.itemKey === undefined || entry.itemKey === body.itemKey ? { ...entry, read: true } : entry));
  },
  removeWorktree: (call) => replaceItem({ ...itemOf(call), worktreeDir: '', worktreeKeptBecause: '' }),
  refreshInbox: () => {
    state.inboxRefreshedAt = new Date().toISOString();
  },
  accept: (call, body) => acceptEntry(call.params.entry ?? '', body),
  acceptSeveral: (_call, body) => body.entries.forEach((entryId) => acceptEntry(entryId, { workflow: body.workflow })),
  restoreInboxEntry: (call) => {
    state.inbox = state.inbox.map((candidate) => (candidate.id === call.params.entry ? { ...candidate, state: 'new' } : candidate));
  },
  tunePrompt: (_call, body) => {
    state.prompts = {
      ...state.prompts,
      prompts: state.prompts.prompts.map((prompt) => (prompt.promptFile === body.promptFile ? { ...prompt, tuning: true } : prompt)),
    };
  },
  applyProposal: (call) =>
    changeProposal(
      call.params.proposal ?? '',
      'applied',
      'Devyard opened a draft pull request from devyard/prompt-build-proposal.',
      'https://github.com/acme/acme-config/pull/57',
    ),
  rejectProposal: (call, body) => changeProposal(call.params.proposal ?? '', 'rejected', body.note, ''),
  readInboxEntry: (call) => {
    const readAt = new Date().toISOString();
    state.inbox = state.inbox.map((candidate) =>
      candidate.id === call.params.entry ? { ...candidate, body: candidate.body || FIXTURE_DESCRIPTION, readAt } : candidate,
    );
  },
  dismiss: (call) => {
    state.inbox = state.inbox.map((candidate) => (candidate.id === call.params.entry ? { ...candidate, state: 'dismissed' } : candidate));
  },
  changeSettings: (_call, body) => {
    state.settings = {
      ...state.settings,
      agent: body.agent ?? state.settings.agent,
      parallelItems: body.parallelItems ?? state.settings.parallelItems,
    };
  },
  ...loginHandlers({ get: () => state.settings, set: (settings) => (state.settings = settings), later: changeLater }),
  scoreRuns: (_call, body) => requestRunScores(body),
  requestGuide: (call, body) => {
    const item = itemOf(call);
    startFixtureGuide(item, body.scope);
    changeLater(() => finishFixtureGuide(item, body.scope), FIXTURE_GUIDE_MS);
  },
  syncWorktree: (call, body) => syncFixture(itemOf(call), body.scope),
  sourceStatus: (call, body) => {
    const item = itemOf(call);
    if (item.source) replaceItem({ ...item, source: { ...item.source, status: body.status } });
  },
  sourceUpdate: (call, body) => replaceItem(answeredSourceUpdate(itemOf(call), body.apply)),
  ...shapingHandlers({ ...fixtureItems, later: changeLater }),
  ...conversationHandlers(fixtureItems),
  say: (call, body) => {
    const scope = call.params.scope ?? '';
    const chat = state.chats.get(scope) ?? { scope, running: false, stoppable: false, messages: [] };
    const at = new Date().toISOString();
    const reply = 'This is the fixture mode of the page, so no agent runs. With the Devyard API on port 4710, your coding agent answers here.';
    state.chats.set(scope, {
      ...chat,
      messages: [
        ...chat.messages,
        {
          role: 'person',
          text: body.text,
          at,
          proposal: null,
          attachments: (body.attachments ?? []).flatMap((id) => {
            const upload = uploads.get(id);
            return upload ? [{ id: upload.id, name: upload.name, mediaType: upload.mediaType, size: upload.size, path: '' }] : [];
          }),
        },
        { role: 'agent', text: reply, at, proposal: null, attachments: [] },
      ],
    });
  },
  stopChat: () => undefined,
};

export function fixtureMutation<K extends keyof MutationBodies>(name: K, call: RouteCall, body: MutationBodies[K]): void {
  mutationHandlers[name](call, body);
  state.items = withSplitProgress(state.items);
}

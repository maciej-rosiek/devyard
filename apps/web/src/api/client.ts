import { ROUTES } from '@devyard/server/api/contract.ts';
import type { PromptsResponse, RejectProposalRequest, TuneRequest } from '@devyard/server/api/prompt-contract.ts';
import type { RunsScoreRequest } from '@devyard/server/api/score-contract.ts';
import type { ScoresResponse } from '@devyard/server/api/score-contract.ts';
import type {
  ActivityResponse,
  AcceptRequest,
  ApproveSplitRequest,
  AcceptSeveralRequest,
  ActionRequest,
  AnalyticsResponse,
  ArchiveRequest,
  AttachmentView,
  BoardResponse,
  ChangesView,
  ChatView,
  ConversationView,
  CreateItemRequest,
  InboxResponse,
  ItemDetail,
  LiveView,
  MergeRequest,
  MeResponse,
  MessageRequest,
  ProviderLoginRequest,
  ProviderLoginState,
  ReadActivityRequest,
  ReviewGuideView,
  ScopeRequest,
  SteerRequest,
  RunsResponse,
  SettingsRequest,
  SettingsResponse,
  SourceStatusesResponse,
  SourceStatusRequest,
  SourceUpdateRequest,
  SplitRequest,
} from '@devyard/server/api/contract.ts';

export interface JsonResponses {
  me: MeResponse;
  board: BoardResponse;
  item: ItemDetail;
  live: LiveView;
  changes: ChangesView;
  guide: ReviewGuideView;
  inbox: InboxResponse;
  analytics: AnalyticsResponse;
  settings: SettingsResponse;
  providerLogin: ProviderLoginState;
  mcpServerLogin: ProviderLoginState;
  chat: ChatView;
  conversation: ConversationView;
  sourceStatuses: SourceStatusesResponse;
  runs: RunsResponse;
  scores: ScoresResponse;
  prompts: PromptsResponse;
  activity: ActivityResponse;
}

export type TextRoute = 'diff' | 'file';

export type EmptyBody = Record<string, never>;

export interface MutationBodies {
  createItem: CreateItemRequest;
  action: ActionRequest;
  message: MessageRequest;
  steer: SteerRequest;
  cancelSteer: EmptyBody;
  stopStep: EmptyBody;
  archive: ArchiveRequest;
  restore: EmptyBody;
  readActivity: ReadActivityRequest;
  removeWorktree: EmptyBody;
  refreshInbox: EmptyBody;
  accept: AcceptRequest;
  acceptSeveral: AcceptSeveralRequest;
  dismiss: EmptyBody;
  readInboxEntry: EmptyBody;
  restoreInboxEntry: EmptyBody;
  changeSettings: SettingsRequest;
  logIn: ProviderLoginRequest;
  logInToMcpServer: EmptyBody;
  say: MessageRequest;
  stopChat: EmptyBody;
  talk: MessageRequest;
  stopTurn: EmptyBody;
  sourceStatus: SourceStatusRequest;
  sourceUpdate: SourceUpdateRequest;
  split: SplitRequest;
  approveSplit: ApproveSplitRequest;
  discardSplit: EmptyBody;
  merge: MergeRequest;
  tunePrompt: TuneRequest;
  scoreRuns: RunsScoreRequest;
  requestGuide: ScopeRequest;
  syncWorktree: ScopeRequest;
  applyProposal: EmptyBody;
  rejectProposal: RejectProposalRequest;
}

export type RouteName = keyof typeof ROUTES;

export interface RouteCall {
  params: Record<string, string>;
  query: Record<string, string>;
  rest: string;
}

class ApiError extends Error {
  readonly status: number;

  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

const UNREACHABLE_HEADER = 'x-devyard-api-unreachable';
const fixturesForced = import.meta.env.VITE_DEVYARD_FIXTURES === '1';
let fixturesActive = fixturesForced;
const fixtureListeners = new Set<() => void>();

export function usesFixtures(): boolean {
  return fixturesActive;
}

export function onFixtureModeChange(listener: () => void): () => void {
  fixtureListeners.add(listener);
  return () => fixtureListeners.delete(listener);
}

function switchToFixtures(): void {
  if (fixturesActive) return;
  fixturesActive = true;
  fixtureListeners.forEach((listener) => listener());
}

export function routeUrl(name: RouteName, call: Partial<RouteCall>): string {
  const [, template = ''] = ROUTES[name].split(' ');
  const [path = ''] = template.split('?');
  const params = call.params ?? {};
  const filled = path
    .replace(/:(\w+)/g, (_, key: string) => encodeURIComponent(params[key] ?? ''))
    .replace('*', (call.rest ?? '').split('/').map(encodeURIComponent).join('/'));
  const query = new URLSearchParams(call.query ?? {}).toString();
  return query === '' ? filled : `${filled}?${query}`;
}

function methodOf(name: RouteName): string {
  return ROUTES[name].split(' ')[0] ?? 'GET';
}

function fullCall(call: Partial<RouteCall>): RouteCall {
  return { params: call.params ?? {}, query: call.query ?? {}, rest: call.rest ?? '' };
}

async function send(name: RouteName, call: Partial<RouteCall>, body?: unknown): Promise<Response | null> {
  try {
    const response = await fetch(routeUrl(name, call), {
      method: methodOf(name),
      headers: body === undefined ? { accept: 'application/json' } : { 'content-type': 'application/json', accept: 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
      cache: 'no-store',
    });
    if (import.meta.env.DEV && response.headers.has(UNREACHABLE_HEADER)) return null;
    if (!response.ok) throw new ApiError(response.status, (await response.text()) || response.statusText);
    return response;
  } catch (error) {
    if (error instanceof ApiError || !import.meta.env.DEV) throw error;
    return null;
  }
}

function contractJson<Body>(response: Response): Promise<Body> {
  return response.json();
}

function loadFixtures() {
  return import('./fixtures/index.ts');
}

export async function onFixtureDataChange(listener: () => void): Promise<() => void> {
  const fixtures = await loadFixtures();
  return fixtures.onFixtureDataChange(listener);
}

export async function getJson<K extends keyof JsonResponses>(name: K, call: Partial<RouteCall> = {}): Promise<JsonResponses[K]> {
  if (!fixturesActive) {
    const response = await send(name, call);
    if (response) return contractJson<JsonResponses[K]>(response);
    switchToFixtures();
  }
  const fixtures = await loadFixtures();
  return fixtures.fixtureJson(name, fullCall(call));
}

export async function getText(name: TextRoute, call: Partial<RouteCall> = {}): Promise<string> {
  if (!fixturesActive) {
    const response = await send(name, call);
    if (response) return response.text();
    switchToFixtures();
  }
  const fixtures = await loadFixtures();
  return fixtures.fixtureText(name, fullCall(call));
}

export async function mutate<K extends keyof MutationBodies>(name: K, call: Partial<RouteCall>, body: MutationBodies[K]): Promise<void> {
  if (!fixturesActive) {
    const response = await send(name, call, body);
    if (response) return;
    switchToFixtures();
  }
  const fixtures = await loadFixtures();
  fixtures.fixtureMutation(name, fullCall(call), body);
}

const fixtureAttachmentUrls = new Map<string, string>();

export function attachmentUrl(call: Partial<RouteCall>, attachmentId: string): string {
  return fixtureAttachmentUrls.get(attachmentId) ?? routeUrl('attachment', { ...call, params: { ...call.params, attachment: attachmentId } });
}

export async function uploadAttachments(call: Partial<RouteCall>, files: File[], itemKey: string | null): Promise<AttachmentView[]> {
  if (!fixturesActive) {
    const form = new FormData();
    files.forEach((file) => form.append('files', file));
    if (itemKey !== null) form.append('item', itemKey);
    try {
      const response = await fetch(routeUrl('upload', call), {
        method: 'POST',
        body: form,
        headers: { accept: 'application/json' },
        cache: 'no-store',
      });
      if (!(import.meta.env.DEV && response.headers.has(UNREACHABLE_HEADER))) {
        if (!response.ok) throw new ApiError(response.status, (await response.text()) || response.statusText);
        return contractJson<AttachmentView[]>(response);
      }
    } catch (error) {
      if (error instanceof ApiError || !import.meta.env.DEV) throw error;
    }
    switchToFixtures();
  }
  const fixtures = await loadFixtures();
  const views = fixtures.fixtureUpload(files);
  views.forEach((view) => fixtureAttachmentUrls.set(view.id, view.url));
  return views;
}

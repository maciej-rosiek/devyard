import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { createContext, useContext } from 'react';
import type { AnalyticsRange, RunsQuery, TeamRef } from '@devyard/server/api/contract.ts';
import type { InboxState } from '@devyard/server/domain/work.ts';
import { getJson, getText, mutate } from './client.ts';
import type { MutationBodies } from './client.ts';

export const TeamContext = createContext<TeamRef | null>(null);

export function useTeamRef(): TeamRef {
  const team = useContext(TeamContext);
  if (!team) throw new Error('useTeamRef needs a team route');
  return team;
}

export function teamParams(team: TeamRef): Record<string, string> {
  return { org: team.organization, team: team.team };
}

export function teamKey(team: TeamRef): readonly string[] {
  return ['team', team.organization, team.team];
}

const LIVE_REFRESH_MS = 2000;
const CHANGES_REFRESH_MS = 15_000;
const CHAT_REFRESH_MS = 1500;

export function useMe() {
  return useQuery({ queryKey: ['me'], queryFn: () => getJson('me'), staleTime: 60_000 });
}

export function useBoard() {
  const team = useTeamRef();
  return useQuery({ queryKey: [...teamKey(team), 'board'], queryFn: () => getJson('board', { params: teamParams(team) }) });
}

function itemQuery(team: TeamRef, key: string) {
  return { queryKey: [...teamKey(team), 'item', key], queryFn: () => getJson('item', { params: { ...teamParams(team), key } }) };
}

export function useItem(key: string) {
  const team = useTeamRef();
  return useQuery({ ...itemQuery(team, key), enabled: key !== '' });
}

export function useItemFetcher() {
  const team = useTeamRef();
  const queryClient = useQueryClient();
  return (key: string) => queryClient.fetchQuery(itemQuery(team, key));
}

export function useSourceStatuses(key: string, enabled: boolean) {
  const team = useTeamRef();
  return useQuery({
    queryKey: [...teamKey(team), 'source-statuses', key],
    queryFn: () => getJson('sourceStatuses', { params: { ...teamParams(team), key } }),
    enabled,
    staleTime: 5 * 60_000,
  });
}

export function useLive(key: string, enabled: boolean) {
  const team = useTeamRef();
  return useQuery({
    queryKey: [...teamKey(team), 'live', key],
    queryFn: () => getJson('live', { params: { ...teamParams(team), key } }),
    enabled,
    refetchInterval: enabled ? LIVE_REFRESH_MS : false,
  });
}

export function useChanges(key: string, scope = '') {
  const team = useTeamRef();
  return useQuery({
    queryKey: [...teamKey(team), 'changes', key, scope],
    queryFn: () => getJson('changes', { params: { ...teamParams(team), key }, query: { scope } }),
    refetchInterval: CHANGES_REFRESH_MS,
  });
}

export function useReviewGuide(key: string, scope: string) {
  const team = useTeamRef();
  return useQuery({
    queryKey: [...teamKey(team), 'guide', key, scope],
    queryFn: () => getJson('guide', { params: { ...teamParams(team), key }, query: { scope } }),
    enabled: scope !== '',
    refetchInterval: CHANGES_REFRESH_MS,
  });
}

export function useDiff(key: string, scope: string, repository: string, path: string) {
  const team = useTeamRef();
  return useQuery({
    queryKey: [...teamKey(team), 'diff', key, scope, repository, path],
    queryFn: () => getText('diff', { params: { ...teamParams(team), key }, query: { scope, repository, path } }),
    enabled: path !== '',
  });
}

export function useItemFile(key: string, path: string) {
  const team = useTeamRef();
  return useQuery({
    queryKey: [...teamKey(team), 'file', key, path],
    queryFn: () => getText('file', { params: { ...teamParams(team), key }, rest: path }),
    enabled: path !== '',
  });
}

export function useActivity() {
  const team = useTeamRef();
  return useQuery({ queryKey: [...teamKey(team), 'activity'], queryFn: () => getJson('activity', { params: teamParams(team) }) });
}

export function useInbox(state: InboxState) {
  const team = useTeamRef();
  return useQuery({
    queryKey: [...teamKey(team), 'inbox', state],
    queryFn: () => getJson('inbox', { params: teamParams(team), query: { state } }),
  });
}

export function useRuns(query: Omit<RunsQuery, 'cursor' | 'item'>) {
  const team = useTeamRef();
  return useQuery({
    queryKey: [...teamKey(team), 'runs', query],
    queryFn: () =>
      getJson('runs', {
        params: teamParams(team),
        query: {
          state: query.state,
          kind: query.kind,
          q: query.q,
          prompt: query.prompt,
          maxScore: query.maxScore === null ? '' : String(query.maxScore),
          unscored: query.unscored ? 'true' : '',
          limit: String(query.limit),
        },
      }),
    placeholderData: (previous) => previous,
  });
}

export function useAnalytics(range: AnalyticsRange) {
  const team = useTeamRef();
  return useQuery({
    queryKey: [...teamKey(team), 'analytics', range],
    queryFn: () => getJson('analytics', { params: teamParams(team), query: { range } }),
    placeholderData: (previous) => previous,
  });
}

export function useSettings() {
  const team = useTeamRef();
  return useQuery({ queryKey: [...teamKey(team), 'settings'], queryFn: () => getJson('settings', { params: teamParams(team) }) });
}

export function useChat(scope: string) {
  const team = useTeamRef();
  return useQuery({
    queryKey: [...teamKey(team), 'chat', scope],
    queryFn: () => getJson('chat', { params: { ...teamParams(team), scope } }),
    refetchInterval: (query) => (query.state.data?.running ? CHAT_REFRESH_MS : false),
  });
}

export function useConversation(key: string) {
  const team = useTeamRef();
  return useQuery({
    queryKey: [...teamKey(team), 'conversation', key],
    queryFn: () => getJson('conversation', { params: { ...teamParams(team), key } }),
    refetchInterval: (query) => (query.state.data?.turn ? CHAT_REFRESH_MS : false),
  });
}

export interface TeamMutationInput<K extends keyof MutationBodies> {
  params?: Record<string, string>;
  body: MutationBodies[K];
}

export function useTeamMutation<K extends keyof MutationBodies>(name: K) {
  const team = useTeamRef();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ params, body }: TeamMutationInput<K>) => mutate(name, { params: { ...teamParams(team), ...params } }, body),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: teamKey(team) }),
  });
}

export function useProviderLogin(provider: string) {
  const team = useTeamRef();
  return useQuery({
    queryKey: [...teamKey(team), 'provider-login', provider],
    queryFn: () => getJson('providerLogin', { params: { ...teamParams(team), provider } }),
    refetchInterval: (query) => (query.state.data?.state === 'waiting' ? LIVE_REFRESH_MS : false),
  });
}

export function useMcpServerLogin(server: string) {
  const team = useTeamRef();
  return useQuery({
    queryKey: [...teamKey(team), 'mcp-server-login', server],
    queryFn: () => getJson('mcpServerLogin', { params: { ...teamParams(team), server } }),
    refetchInterval: (query) => (query.state.data?.state === 'waiting' ? LIVE_REFRESH_MS : false),
  });
}

export function useScores() {
  const team = useTeamRef();
  return useQuery({ queryKey: [...teamKey(team), 'scores'], queryFn: () => getJson('scores', { params: teamParams(team) }) });
}

export function usePrompts() {
  const team = useTeamRef();
  return useQuery({ queryKey: [...teamKey(team), 'prompts'], queryFn: () => getJson('prompts', { params: teamParams(team) }) });
}

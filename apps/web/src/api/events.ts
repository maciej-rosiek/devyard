import { useQueryClient } from '@tanstack/react-query';
import { useEffect } from 'react';
import { SERVER_EVENT, serverEventSchema } from '@devyard/server/api/contract.ts';
import type { ServerEvent } from '@devyard/server/api/contract.ts';
import { onFixtureDataChange, onFixtureModeChange, routeUrl, usesFixtures } from './client.ts';
import { teamKey } from './queries.ts';

function serverEventOf(data: string): ServerEvent | null {
  try {
    const parsed = serverEventSchema.safeParse(JSON.parse(data));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

export function useServerEvents(): void {
  const queryClient = useQueryClient();

  useEffect(() => {
    if (!usesFixtures()) return;
    let stop: () => void = () => undefined;
    let stopped = false;
    void onFixtureDataChange(() => void queryClient.invalidateQueries()).then((unsubscribe) => {
      if (stopped) unsubscribe();
      else stop = unsubscribe;
    });
    return () => {
      stopped = true;
      stop();
    };
  }, [queryClient]);

  useEffect(() => {
    if (usesFixtures()) return;
    const source = new EventSource(routeUrl('events', {}));
    source.addEventListener(SERVER_EVENT, (message) => {
      const event = serverEventOf(message.data);
      if (event) void queryClient.invalidateQueries({ queryKey: teamKey(event.team) });
    });
    const stopOnFixtures = onFixtureModeChange(() => source.close());
    return () => {
      stopOnFixtures();
      source.close();
    };
  }, [queryClient]);
}

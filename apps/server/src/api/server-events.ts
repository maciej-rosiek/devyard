import type { Context } from 'hono';
import { streamSSE } from 'hono/streaming';
import type { User } from '../domain/tenancy.ts';
import type { EventBus } from '../ports/source.ts';
import type { Store } from '../ports/store.ts';
import type { UserEnv } from './auth.ts';
import { SERVER_EVENT } from './contract.ts';
import type { ServerEvent, TeamRef } from './contract.ts';

const POLL_MS = 2_000;
const BATCH = 500;

export function serverEvents(store: Store, bus: EventBus, c: Context<UserEnv>): Response {
  const user = c.get('user');
  const lastEventHeader = Number(c.req.header('last-event-id'));
  return streamSSE(c, async (stream) => {
    let closed = false;
    let wake: () => void = () => undefined;
    const unsubscribe = bus.subscribe(() => wake());
    stream.onAbort(() => {
      closed = true;
      unsubscribe();
      wake();
    });
    let lastId = Number.isInteger(lastEventHeader) && lastEventHeader > 0 ? lastEventHeader : await store.events.lastEventId();
    await stream.writeSSE({ event: 'ready', data: JSON.stringify({ lastEventId: lastId }), id: String(lastId) });
    while (!closed) {
      const events = await store.events.eventsAfter(lastId, BATCH);
      if (events.length > 0) {
        const visible = await visibleTeams(store, user);
        const latestPerTeam = new Map<string, number>();
        for (const event of events) {
          latestPerTeam.set(event.teamId, event.id);
        }
        for (const [teamId, eventId] of latestPerTeam) {
          const team = visible.get(teamId);
          if (team) {
            const message: ServerEvent = { team, lastEventId: eventId };
            await stream.writeSSE({ event: SERVER_EVENT, data: JSON.stringify(message), id: String(eventId) });
          }
        }
        lastId = events.at(-1)?.id ?? lastId;
      }
      if (events.length < BATCH && !closed) {
        await new Promise<void>((resolve) => {
          const timer = setTimeout(resolve, POLL_MS);
          wake = () => {
            clearTimeout(timer);
            resolve();
          };
        });
      }
    }
  });
}

async function visibleTeams(store: Store, user: User): Promise<Map<string, TeamRef>> {
  const [organizations, teams] = await Promise.all([store.tenancy.organizationsOf(user.id), store.tenancy.teamsOf(user.id)]);
  const slugOf = new Map(organizations.map((organization) => [organization.id, organization.slug]));
  return new Map(
    teams.flatMap((team) => {
      const organization = slugOf.get(team.organizationId);
      return organization === undefined ? [] : [[team.id, { organization, team: team.slug }]];
    }),
  );
}

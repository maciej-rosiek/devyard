import type { StoredEvent } from '../domain/events.ts';
import type { NotifierSettings, Team } from '../domain/tenancy.ts';
import type { Item } from '../domain/work.ts';
import type { Notifier } from '../ports/notifier.ts';
import type { Store } from '../ports/store.ts';
import { errorMessage } from '../shared/errors.ts';
import { notificationOf } from './derive.ts';
import type { PhaseOf } from './derive.ts';

const NOTIFICATIONS_LISTENER = 'notifications';
const STALE_FOR_NOTIFIERS_MS = 15 * 60_000;

interface NotificationServiceDependencies {
  store: Store;
  phaseOf: PhaseOf;
  notifierFor(settings: NotifierSettings): Notifier;
  itemUrlOf(team: Team, item: Item): Promise<string>;
  onProblem(where: string, error: unknown): void;
  eventsPerPass?: number;
  attemptsPerEvent?: number;
}

export interface NotificationService {
  pass(): Promise<void>;
}

export function createNotificationService(deps: NotificationServiceDependencies): NotificationService {
  const { store, phaseOf, eventsPerPass = 50, attemptsPerEvent = 3 } = deps;
  const failedAttempts = new Map<string, number>();
  let running: Promise<void> | undefined;

  async function record({ id, teamId, event, createdAt }: StoredEvent): Promise<void> {
    const derived = await notificationOf(store, phaseOf, teamId, event);
    if (derived !== null) {
      await store.notifications.addNotification({ ...derived, teamId, eventId: id, createdAt });
    }
  }

  async function send(team: Team, settings: NotifierSettings, stored: StoredEvent): Promise<void> {
    const fresh = Date.now() - Date.parse(stored.createdAt) < STALE_FOR_NOTIFIERS_MS;
    const derived = fresh && stored.teamId === team.id ? await notificationOf(store, phaseOf, team.id, stored.event) : null;
    const item = derived !== null && settings.kinds.includes(derived.kind) ? await store.work.item(derived.itemId) : undefined;
    if (derived === null || item === undefined) {
      return;
    }
    await deps.notifierFor(settings).send({ itemKey: item.key, itemTitle: item.title, text: derived.text, url: await deps.itemUrlOf(team, item) });
  }

  async function drain(listener: string, handle: (stored: StoredEvent) => Promise<void>): Promise<void> {
    for (const stored of await store.events.unhandledEvents(listener, eventsPerPass)) {
      const key = `${listener}:${stored.id}`;
      try {
        await handle(stored);
      } catch (error) {
        const attempts = (failedAttempts.get(key) ?? 0) + 1;
        failedAttempts.set(key, attempts);
        if (attempts < attemptsPerEvent) {
          deps.onProblem(listener, error);
          return;
        }
        deps.onProblem(listener, new Error(`gave up on event ${stored.id} after ${attempts} attempts: ${errorMessage(error)}`));
      }
      failedAttempts.delete(key);
      await store.events.markHandled(listener, stored.id);
    }
  }

  async function runPass(): Promise<void> {
    await drain(NOTIFICATIONS_LISTENER, record);
    for (const team of await store.tenancy.allTeams()) {
      for (const settings of team.settings.notifiers) {
        await drain(`notify:${team.id}:${settings.id}`, (stored) => send(team, settings, stored));
      }
    }
  }

  return {
    pass() {
      running ??= runPass().finally(() => {
        running = undefined;
      });
      return running;
    },
  };
}

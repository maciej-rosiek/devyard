import type { Team } from '../domain/tenancy.ts';
import type { Trigger, TriggerState } from '../domain/triggers.ts';
import { errorMessage } from '../shared/errors.ts';
import type { TriggerDependencies } from './deps.ts';
import { observePullRequestFacts } from './pull-request-watch.ts';
import { POLLED_TRIGGERS } from './registry.ts';
import { receiveWebhook, webhookSecretOf } from './webhook.ts';
import type { WebhookOutcome } from './webhook.ts';

export interface TriggerService {
  runDue(): Promise<void>;
  receive(team: Team, triggerId: string, secret: string, body: Record<string, unknown>): Promise<WebhookOutcome>;
  triggersOf(team: Team): Promise<(Trigger & { reachable: boolean })[]>;
}

const FACTS_EVERY_MS = 5 * 60_000;

export function createTriggerService(deps: TriggerDependencies): TriggerService {
  const running = new Set<string>();
  const factsObservedAt = new Map<string, number>();

  async function observeFactsWithoutTrigger(triggers: Trigger[]): Promise<void> {
    const watched = new Set(triggers.filter((trigger) => trigger.kind === 'pull-request').map((trigger) => trigger.teamId));
    const now = deps.now().getTime();
    const due = (await deps.store.tenancy.allTeams()).filter(
      (team) => !watched.has(team.id) && now - (factsObservedAt.get(team.id) ?? 0) >= FACTS_EVERY_MS,
    );
    await Promise.all(
      due.map(async (team) => {
        factsObservedAt.set(team.id, now);
        try {
          await observePullRequestFacts(deps, team);
        } catch (error) {
          console.error(`problem: the pull requests of the team ${team.slug}: ${errorMessage(error)}`);
        }
      }),
    );
  }

  async function save(trigger: Trigger, state: TriggerState): Promise<void> {
    await deps.store.triggers.saveTriggerState(trigger.id, state);
  }

  async function runOne(trigger: Trigger): Promise<void> {
    const team = await deps.store.tenancy.team(trigger.teamId);
    if (!team || running.has(trigger.id)) {
      return;
    }
    running.add(trigger.id);
    let latest = trigger.state;
    const keep = async (state: TriggerState): Promise<void> => {
      latest = state;
      await save(trigger, state);
    };
    try {
      const poll = POLLED_TRIGGERS[trigger.kind];
      if (poll !== null) {
        await keep(await poll(deps, team, trigger, keep));
      }
    } catch (error) {
      console.error(`problem: the trigger ${trigger.name}: ${errorMessage(error)}`);
      await save(trigger, { ...latest, lastPolledAt: deps.now().toISOString(), problem: errorMessage(error) });
    } finally {
      running.delete(trigger.id);
    }
  }

  return {
    async runDue() {
      const triggers = (await deps.store.triggers.allTriggers()).filter((trigger) => trigger.enabled);
      await Promise.all([...triggers.map(runOne), observeFactsWithoutTrigger(triggers)]);
    },

    async receive(team, triggerId, secret, body) {
      const trigger = await deps.store.triggers.trigger(`${team.id}-${triggerId}`);
      if (!trigger || trigger.kind !== 'webhook' || trigger.teamId !== team.id) {
        return { kind: 'not-found' };
      }
      const outcome = await receiveWebhook(deps, team, trigger, secret, body);
      if (outcome.kind === 'created') {
        await save(trigger, outcome.state);
      }
      return outcome;
    },

    async triggersOf(team) {
      const triggers = await deps.store.triggers.triggers(team.id);
      return triggers.map((trigger) => ({ ...trigger, reachable: trigger.kind !== 'webhook' || webhookSecretOf(deps, trigger) !== '' }));
    },
  };
}

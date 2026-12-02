import type { Team } from '../domain/tenancy.ts';
import type { Trigger, TriggerState } from '../domain/triggers.ts';
import { latestDueMinute, parseCron } from '../shared/cron.ts';
import type { TriggerDependencies } from './deps.ts';
import { createTriggeredItem } from './item-creation.ts';
import { parsedConfig, scheduleConfigSchema } from './schemas.ts';
import { dateValues, renderTemplate } from './templates.ts';

export async function runSchedule(deps: TriggerDependencies, team: Team, trigger: Trigger): Promise<TriggerState> {
  const config = parsedConfig(scheduleConfigSchema, trigger.config, trigger.name);
  const now = deps.now();
  const { state } = trigger;
  if (state.lastFiredAt === null) {
    return { ...state, lastFiredAt: now.toISOString(), problem: '' };
  }
  const cron = parseCron(config.cron);
  const due = cron === undefined ? undefined : latestDueMinute(cron, config.timeZone, new Date(state.lastFiredAt), now);
  if (due === undefined) {
    return state;
  }
  const values = dateValues(due, config.timeZone);
  const valueOf = (path: string) => values[path];
  await createTriggeredItem(deps, team, trigger, {
    title: renderTemplate(config.title, valueOf),
    description: renderTemplate(config.description, valueOf),
    key: renderTemplate(config.key, valueOf),
  });
  return { ...state, lastFiredAt: now.toISOString(), lastEventAt: now.toISOString(), problem: '' };
}

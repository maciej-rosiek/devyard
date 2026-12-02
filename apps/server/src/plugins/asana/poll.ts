import type { Watch } from '../../domain/work.ts';
import type { SourceIssue } from '../../ports/source.ts';
import type { AsanaRest } from './rest.ts';
import { asanaWatchFilterSchema, userSchema } from './schemas.ts';
import type { AsanaSourceConfig } from './schemas.ts';
import { pollBoard } from './poll-board.ts';
import { pollGoals } from './poll-goals.ts';
import { pollMyTasks } from './poll-my-tasks.ts';

export async function pollAsana(rest: AsanaRest, config: AsanaSourceConfig, watch: Watch): Promise<SourceIssue[]> {
  const filter = asanaWatchFilterSchema.parse(watch.filter);
  const user = await rest.get('/users/me', ['name'], userSchema);
  const context = { rest, config, userGid: user.gid };
  if (config.myTasks !== null) {
    return pollMyTasks(context, config.myTasks.workspace, filter);
  }
  return config.shape === 'goals' ? pollGoals(context, filter) : pollBoard(context, filter);
}

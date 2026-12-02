import { sameFacts } from '../domain/pull-requests.ts';
import type { PullRequestFacts } from '../domain/pull-requests.ts';
import type { Team } from '../domain/tenancy.ts';
import type { Item } from '../domain/work.ts';
import type { OpenPullRequestSnapshot, PullRequestActivity } from '../ports/code-host.ts';
import type { TriggerDependencies } from './deps.ts';

export function factsOf(activity: PullRequestActivity | (OpenPullRequestSnapshot & { state: 'open' }), observedAt: string): PullRequestFacts {
  const { url, title, draft, state, headSha, failedChecks, reviewDecision, mergeable, updatedAt } = activity;
  return { url, title, draft, state, headSha, failedChecks, reviewDecision, mergeable, updatedAt, observedAt };
}

export function factsOfSnapshot(snapshot: OpenPullRequestSnapshot, observedAt: string): PullRequestFacts {
  return factsOf({ ...snapshot, state: 'open' }, observedAt);
}

function merged(previous: PullRequestFacts[], observed: PullRequestFacts[]): PullRequestFacts[] {
  const byUrl = new Map(previous.map((facts) => [facts.url, facts]));
  for (const facts of observed) {
    byUrl.set(facts.url, facts);
  }
  return [...byUrl.values()];
}

export async function recordFacts(deps: TriggerDependencies, team: Team, item: Item, observed: PullRequestFacts[]): Promise<void> {
  const facts = merged(item.pullRequestFacts, observed);
  if (sameFacts(item.pullRequestFacts, facts)) {
    return;
  }
  await deps.store.work.changeItem(item.id, { pullRequestFacts: facts }, { type: 'item.changed', itemId: item.id });
  deps.publish(team.id);
}

import type { Store } from '../ports/store.ts';

export async function nextTeamItemKey(store: Store, teamId: string): Promise<string> {
  const team = await store.tenancy.team(teamId);
  if (!team) {
    throw new Error(`the team ${teamId} does not exist`);
  }
  const prefix = `${team.slug.toUpperCase()}-F`;
  const items = [...(await store.work.items(teamId, { archived: false })), ...(await store.work.items(teamId, { archived: true }))];
  const highest = Math.max(0, ...items.filter((item) => item.key.startsWith(prefix)).map((item) => Number(item.key.slice(prefix.length)) || 0));
  return `${prefix}${highest + 1}`;
}

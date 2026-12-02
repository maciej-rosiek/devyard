import { Hono } from 'hono';
import type { Context } from 'hono';
import type { Team } from '../domain/tenancy.ts';
import { INBOX_STATES } from '../domain/work.ts';
import type { InboxEntry, InboxState } from '../domain/work.ts';
import { ancestorOwnedByYouOf } from './entry-ancestry.ts';
import type { InboxEntryView, InboxResponse, ItemCard } from './contract.ts';
import { groupLanes, hasGroups, laneIdOf } from './inbox-lanes.ts';
import { acceptBody, acceptSeveralBody, bodyOf, inboxStateQuery, queryOf } from './bodies.ts';
import type { ApiDeps } from './deps.ts';
import { itemCardOf } from './item-views.ts';
import { sourceUpdatePreview } from './summaries.ts';
import { startUpdateOf } from '../sources/index.ts';
import { commandOutcome, notFound } from './tenancy.ts';
import type { TeamEnv } from './tenancy.ts';

export function intakeRoutes(deps: ApiDeps): Hono<TeamEnv> {
  const { store, bus, inbox } = deps;
  const routes = new Hono<TeamEnv>();

  const entryOfTeam = async (entryId: string, team: Team): Promise<InboxEntry> => {
    const entry = await store.intake.inboxEntry(entryId);
    return entry && entry.teamId === team.id ? entry : notFound('The inbox entry');
  };

  const entryOfPath = (c: Context<TeamEnv>): Promise<InboxEntry> => entryOfTeam(c.req.param('entry') ?? '', c.get('team'));

  routes.get('/inbox', async (c) => {
    const state = queryOf(c, 'state', inboxStateQuery, 'new');
    const response: InboxResponse = await inboxOf(deps, c.get('team'), state);
    return c.json(response);
  });

  routes.post('/inbox/refresh', async (c) => {
    const team = c.get('team');
    await commandOutcome(inbox.refresh(team));
    bus.publish(team.id);
    const response: InboxResponse = await inboxOf(deps, team, 'new');
    return c.json(response);
  });

  routes.post('/inbox/accept', async (c) => {
    const { entries: entryIds, workflow } = await bodyOf(c, acceptSeveralBody);
    const team = c.get('team');
    const entries = await Promise.all(entryIds.map(async (entryId) => entryOfTeam(entryId, team)));
    const items = await commandOutcome(inbox.acceptSeveral(team, entries, workflow, c.get('user').id));
    bus.publish(team.id);
    const cards: ItemCard[] = await Promise.all(items.map((item) => itemCardOf(deps, team, item)));
    return c.json(cards, 201);
  });

  routes.post('/inbox/:entry/accept', async (c) => {
    const entry = await entryOfPath(c);
    const { workflow, withChildren, sourceUpdate } = await bodyOf(c, acceptBody);
    const team = c.get('team');
    const options = { withChildren: withChildren ?? false, ...(sourceUpdate === undefined ? {} : { sourceUpdate }) };
    const item = await commandOutcome(inbox.accept(team, entry, workflow, c.get('user').id, options));
    bus.publish(team.id);
    const card: ItemCard = await itemCardOf(deps, team, item);
    return c.json(card, 201);
  });

  routes.post('/inbox/:entry/read', async (c) => {
    const entry = await entryOfPath(c);
    const team = c.get('team');
    await commandOutcome(inbox.read(team, entry));
    bus.publish(team.id);
    const read = (await store.intake.inboxEntry(entry.id)) ?? entry;
    const [view] = await entryViews(deps, team, [read]);
    return view ? c.json(view) : notFound('The inbox entry');
  });

  routes.post('/inbox/:entry/restore', async (c) => {
    const entry = await entryOfPath(c);
    const team = c.get('team');
    await commandOutcome(inbox.restore(team, entry));
    bus.publish(team.id);
    const restored = (await store.intake.inboxEntry(entry.id)) ?? entry;
    const [view] = await entryViews(deps, team, [restored]);
    return view ? c.json(view) : notFound('The inbox entry');
  });

  routes.post('/inbox/:entry/dismiss', async (c) => {
    const entry = await entryOfPath(c);
    const team = c.get('team');
    await commandOutcome(inbox.dismiss(team, entry));
    bus.publish(team.id);
    const dismissed = (await store.intake.inboxEntry(entry.id)) ?? entry;
    const [view] = await entryViews(deps, team, [dismissed]);
    return view ? c.json(view) : notFound('The inbox entry');
  });

  return routes;
}

async function inboxOf(deps: Pick<ApiDeps, 'store' | 'inbox'>, team: Team, state: InboxState): Promise<InboxResponse> {
  const [entries, watches, lanes, sources] = await Promise.all([
    deps.store.intake.inbox(team.id, [state]),
    deps.store.intake.watches(team.id),
    deps.inbox.lanes(team),
    deps.store.intake.sources(team.id),
  ]);
  const polled = watches.flatMap((watch) => (watch.lastPolledAt === null ? [] : [watch.lastPolledAt])).sort();
  const byGroup = hasGroups(entries);
  const groups = byGroup ? groupLanes(entries, sources) : [];
  const laneOrder = byGroup ? groups.map((lane) => lane.id) : lanes.order;
  return {
    entries: await entryViews(deps, team, inLaneOrder(entries, laneOrder, byGroup), byGroup),
    lanes: byGroup
      ? groups
      : lanes.order.map((status) => ({ id: status, title: status, url: '', open: lanes.open.some((open) => sameStatus(open, status)) })),
    hiddenStatuses: lanes.hidden ?? [],
    refreshedAt: polled.at(-1) ?? null,
  };
}

function inLaneOrder(entries: InboxEntry[], order: string[], byGroup: boolean): InboxEntry[] {
  const rank = (entry: InboxEntry) => {
    const index = order.findIndex((lane) => sameStatus(lane, laneIdOf(entry, byGroup)));
    return index < 0 ? order.length : index;
  };
  const updated = (entry: InboxEntry) => entry.sourceUpdatedAt ?? entry.seenAt;
  return entries.toSorted((first, second) => rank(first) - rank(second) || updated(second).localeCompare(updated(first)));
}

function sameStatus(first: string, second: string): boolean {
  return first.toLowerCase() === second.toLowerCase();
}

async function entryViews(deps: Pick<ApiDeps, 'store'>, team: Team, entries: InboxEntry[], byGroup = hasGroups(entries)): Promise<InboxEntryView[]> {
  const [sources, watches, everyEntry] = await Promise.all([
    deps.store.intake.sources(team.id),
    deps.store.intake.watches(team.id),
    deps.store.intake.inbox(team.id, [...INBOX_STATES]),
  ]);
  const accepted = everyEntry.filter((candidate) => candidate.state === 'accepted');
  const ancestorOwnedByYou = ancestorOwnedByYouOf(everyEntry);
  const acceptedChildren = (entry: InboxEntry) =>
    accepted.filter((candidate) => candidate.sourceId === entry.sourceId && candidate.parentId === entry.externalId).length;
  return Promise.all(
    entries.map(async (entry) => {
      const source = sources.find((candidate) => candidate.id === entry.sourceId);
      const item = entry.itemId === null ? undefined : await deps.store.work.item(entry.itemId);
      return {
        id: entry.id,
        sourceKind: source?.kind ?? '',
        sourceName: source?.name ?? '',
        watchName: watches.find((watch) => watch.id === entry.watchId)?.name ?? null,
        externalId: entry.externalId,
        url: entry.url,
        title: entry.title,
        body: entry.body,
        comments: entry.comments,
        startUpdate: source && entry.state === 'new' ? sourceUpdatePreview(source, startUpdateOf(source)) : null,
        sourceStatus: entry.sourceStatus,
        laneId: laneIdOf(entry, byGroup),
        sourceUpdatedAt: entry.sourceUpdatedAt,
        properties: entry.properties,
        issueKey: entry.issueKey,
        parentId: entry.parentId,
        group: entry.group,
        owner: entry.owner,
        state: entry.state,
        itemKey: item?.key ?? null,
        acceptedChildren: acceptedChildren(entry),
        ancestorOwnedByYou: ancestorOwnedByYou(entry),
        seenAt: entry.seenAt,
        readAt: entry.readAt,
        updatedAt: entry.updatedAt,
      };
    }),
  );
}

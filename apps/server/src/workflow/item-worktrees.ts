import { join } from 'node:path';
import { keepDesignMocks } from '../design-mocks/index.ts';
import type { Team } from '../domain/tenancy.ts';
import type { Item } from '../domain/work.ts';
import type { Executor, Release } from '../ports/runtime.ts';
import type { Store } from '../ports/store.ts';
import { errorMessage } from '../shared/errors.ts';
import { repositoryBranchesOf } from './item-advance.ts';
import { environmentDown } from './item-environment.ts';

const DAY_MS = 24 * 60 * 60_000;

interface ItemWorktreesDependencies {
  store: Store;
  executorFor(team: Team): Executor;
  runsDir: string;
  now(): Date;
  publish(teamId: string): void;
}

export class ItemWorktrees {
  private readonly deps: ItemWorktreesDependencies;

  constructor(deps: ItemWorktreesDependencies) {
    this.deps = deps;
  }

  async removeExpired(): Promise<string[]> {
    const problems: string[] = [];
    for (const team of await this.deps.store.tenancy.allTeams()) {
      const days = team.settings.limits.removeWorktreeAfterDays;
      if (days <= 0) {
        continue;
      }
      const cutoff = this.deps.now().getTime() - days * DAY_MS;
      for (const item of await this.deps.store.work.items(team.id, { archived: true })) {
        if (item.archived !== null && item.worktreeDir !== '' && Date.parse(item.archived.at) <= cutoff) {
          const kept = await this.remove(team, item, false);
          if (kept.worktreeKeptBecause !== '') {
            problems.push(`${item.key}: ${kept.worktreeKeptBecause}`);
          }
        }
      }
    }
    return problems;
  }

  async archived(team: Team, item: Item): Promise<void> {
    const organization = await this.deps.store.tenancy.organization(team.organizationId);
    if (!organization) {
      return;
    }
    try {
      await environmentDown(team.settings.environment, item, join(this.deps.runsDir, organization.slug, team.slug, item.key));
    } catch (error) {
      await this.deps.store.work.postMessage({
        itemId: item.id,
        author: 'devyard',
        userId: null,
        body: `Devyard could not take the environment of this item down: ${errorMessage(error)}`,
      });
    }
  }

  removeNow(team: Team, item: Item): Promise<Item> {
    return this.remove(team, item, true);
  }

  async restore(team: Team, item: Item): Promise<Item> {
    if (item.worktreeDir !== '' || item.branch === '') {
      return item;
    }
    try {
      return await this.recreate(team, item);
    } catch (error) {
      await this.deps.store.work.postMessage({
        itemId: item.id,
        author: 'devyard',
        userId: null,
        body: `Devyard could not make the worktree of this item again: ${errorMessage(error)}. The next step makes it.`,
      });
      return item;
    }
  }

  private async recreate(team: Team, item: Item): Promise<Item> {
    const organization = await this.deps.store.tenancy.organization(team.organizationId);
    if (!organization) {
      throw new Error(`the store has no organization ${team.organizationId}`);
    }
    const worktreeDir = await this.deps.executorFor(team).ensure({
      organizationSlug: organization.slug,
      teamSlug: team.slug,
      itemKey: item.key,
      branch: item.branch,
      repositories: item.repositories,
      repositoryBranches: repositoryBranchesOf(item),
    });
    return this.deps.store.work.changeItem(item.id, { worktreeDir, worktreeKeptBecause: '' }, { type: 'item.changed', itemId: item.id });
  }

  private async remove(team: Team, item: Item, force: boolean): Promise<Item> {
    keepDesignMocks(this.deps.runsDir, { worktreeDir: item.worktreeDir, itemId: item.id });
    const release = await this.deps
      .executorFor(team)
      .release(item.worktreeDir, { force })
      .catch((error: unknown): Release => ({ removed: false, reason: errorMessage(error) }));
    const changes = release.removed ? { worktreeDir: '', worktreeKeptBecause: '' } : { worktreeKeptBecause: release.reason };
    if (!release.removed && release.reason === item.worktreeKeptBecause) {
      return item;
    }
    const changed = await this.deps.store.work.changeItem(item.id, changes, { type: 'item.changed', itemId: item.id });
    this.deps.publish(team.id);
    return changed;
  }
}

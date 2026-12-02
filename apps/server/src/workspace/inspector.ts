import { designMockBoards, designMockFile, designMocksDir } from '../design-mocks/index.ts';
import { join } from 'node:path';
import { hostedAgent, lastOutputAt } from '../agents/index.ts';
import type { WorkspaceInspector } from '../api/index.ts';
import { changesOf, diffOf, RepositoryLinks, repositoryFileOf, uncommittedFiles } from '../executors/index.ts';
import { codeHostFor } from '../code-hosts/index.ts';
import { itemDocFile, itemDocFiles } from '../workflow/index.ts';
import type { ReviewScopes } from './review-scopes.ts';

const AGENT_LOG = 'agent.log';

export function workspaceInspector(runsDir: string, reviewScopes: ReviewScopes): WorkspaceInspector {
  const links = new RepositoryLinks();
  return {
    async live(team, item, step) {
      const logFile = join(step.dir, AGENT_LOG);
      return {
        stepName: step.name,
        agent: step.agent,
        startedAt: step.startedAt,
        lastOutputAt: step.lastOutputAt ?? lastOutputAt(logFile),
        activity: hostedAgent.activity(logFile),
        changedFiles: await uncommittedFiles(item.worktreeDir, item.repositories),
      };
    },
    scopes: (team, item) => reviewScopes.scopesOf(team, item),
    changes: (item, scope) => changesOf(item.worktreeDir, item.repositories, scope.ranges),
    diff: (item, scope, repository, path) => diffOf(item.worktreeDir, item.repositories, scope.ranges, repository, path),
    repositoryFile: (item, path) => repositoryFileOf(item.worktreeDir, item.repositories, path),
    links: async (team, item) =>
      links.of(codeHostFor(team.settings.codeHost), item.worktreeDir, item.branch, item.repositories, Date.parse(item.updatedAt)),
    itemDocFiles: (team, item) => itemDocFiles(item.worktreeDir, team.settings, item),
    itemDocFile: (team, item, path) => itemDocFile(item.worktreeDir, team.settings, item, path),
    mockBoards: (item) => designMockBoards(designMocksDir(runsDir, { worktreeDir: item.worktreeDir, itemId: item.id })),
    mockFile: (item, path) => designMockFile(designMocksDir(runsDir, { worktreeDir: item.worktreeDir, itemId: item.id }), path),
  };
}

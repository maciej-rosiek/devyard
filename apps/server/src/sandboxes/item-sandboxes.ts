import { randomUUID } from 'node:crypto';
import { existsSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { credentialsFor, withProviderLogins } from '../credentials/index.ts';
import type { CredentialStore } from '../credentials/index.ts';
import { sandboxProfileOf } from '../domain/sandbox.ts';
import type { Team } from '../domain/tenancy.ts';
import { triggerIdOfCreator } from '../domain/triggers.ts';
import type { OpenedSandbox, SandboxOpening } from '../ports/sandbox.ts';
import { sandboxAdapterFor } from './registry.ts';

export function itemSandboxes(credentials: CredentialStore, loginsFile: string): (team: Team, opening: SandboxOpening) => Promise<OpenedSandbox> {
  return async (team, { profile: profileName, item, worktreeDir, readOnlyDirs, name }) => {
    const settings = team.settings.sandbox;
    const profile = sandboxProfileOf(settings, profileName);
    const filesDir = join(tmpdir(), `devyard-credentials-${randomUUID()}`);
    const close = (): void => rmSync(filesDir, { recursive: true, force: true });
    try {
      const developerId = triggerIdOfCreator(item.createdBy) === undefined ? item.createdBy : '';
      const opened = withProviderLogins(
        credentialsFor(credentials, team.id, developerId, profile, filesDir),
        loginsFile,
        developerId,
        settings.kind === 'container' ? filesDir : null,
      );
      const sandbox = sandboxAdapterFor(settings.kind).open({
        settings,
        profile,
        worktreeDir,
        readOnlyDirs: [...readOnlyDirs, ...skillFoldersOf(team)],
        credentials: opened,
        name,
      });
      return { sandbox, close };
    } catch (error) {
      close();
      throw error;
    }
  };
}

function skillFoldersOf(team: Team): string[] {
  return [...new Set(team.settings.agents.flatMap((agent) => agent.tools.skills))].filter((folder) => existsSync(folder));
}

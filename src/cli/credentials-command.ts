import { readFileSync } from 'node:fs';
import type { CredentialStore } from '../credentials/index.ts';
import type { Store } from '../ports/store.ts';

const NAME = /^[A-Z_][A-Z0-9_]*$/;

export const CREDENTIALS_USAGE = `devyard credentials list <org>/<team> [--developer <user>]
devyard credentials set <org>/<team> <NAME> [--developer <user>]   reads the value from stdin
devyard credentials remove <org>/<team> <NAME> [--developer <user>]`;

function developerOf(args: string[]): string | null {
  const at = args.indexOf('--developer');
  return at === -1 ? null : (args[at + 1] ?? null);
}

export async function credentialsCommand(store: Store, credentials: CredentialStore, args: string[]): Promise<string> {
  const [action, teamPath = '', name = ''] = args.filter((arg, index) => !arg.startsWith('--') && args[index - 1] !== '--developer');
  const [organization = '', slug = ''] = teamPath.split('/');
  const team = await store.tenancy.teamBySlug(organization, slug);
  if (!team) {
    throw new Error(`Devyard has no team ${teamPath}. ${CREDENTIALS_USAGE}`);
  }
  const developer = developerOf(args);
  if (action === 'list') {
    const names = credentials.namesOf(team.id, developer ?? '');
    return [
      `team: ${names.team.join(', ') || 'none'}`,
      ...(developer === null ? [] : [`${developer}: ${names.developer.join(', ') || 'none'}`]),
    ].join('\n');
  }
  if (!NAME.test(name)) {
    throw new Error(`${name || 'The name'} is not the name of an environment variable. ${CREDENTIALS_USAGE}`);
  }
  if (action === 'set') {
    const value = readFileSync(0, 'utf8').replace(/\r?\n$/, '');
    if (value === '') {
      throw new Error('stdin gave no value');
    }
    credentials.set(team.id, developer, name, value);
    return `saved ${name} for ${developer ?? `the team ${teamPath}`}`;
  }
  if (action === 'remove') {
    credentials.remove(team.id, developer, name);
    return `removed ${name} of ${developer ?? `the team ${teamPath}`}`;
  }
  throw new Error(CREDENTIALS_USAGE);
}

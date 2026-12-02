import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { SandboxProfile } from '../domain/sandbox.ts';
import type { Credentials } from '../ports/sandbox.ts';
import type { CredentialStore } from './file-store.ts';
import { copyLoginsOf, LOGINS_DEVELOPER_VARIABLE, LOGINS_FILE_VARIABLE } from './login-file.ts';

const OWNER_ONLY = 0o600;

export function credentialsFor(store: CredentialStore, teamId: string, developerId: string, profile: SandboxProfile, filesDir: string): Credentials {
  const values = store.valuesOf(teamId, developerId);
  const missing = [...profile.credentials, ...profile.credentialFiles].filter((name) => values[name] === undefined);
  if (missing.length > 0) {
    throw new Error(
      `the sandbox profile ${profile.name} needs the credentials ${missing.join(', ')}. Set each with: devyard credentials set <organization>/<team> <NAME>`,
    );
  }
  const env: Record<string, string> = Object.fromEntries(profile.credentials.map((name) => [name, values[name] ?? '']));
  if (profile.credentialFiles.length > 0) {
    mkdirSync(filesDir, { recursive: true, mode: 0o700 });
    for (const name of profile.credentialFiles) {
      const path = join(filesDir, name);
      writeFileSync(path, values[name] ?? '', { mode: OWNER_ONLY });
      env[name] = path;
    }
  }
  return { env, filesDir: profile.credentialFiles.length > 0 ? filesDir : '' };
}

const LOGINS_COPY = 'provider-logins.json';

export function withProviderLogins(credentials: Credentials, loginsFile: string, developerId: string, copyInto: string | null): Credentials {
  if (loginsFile === '') {
    return credentials;
  }
  if (copyInto === null) {
    return { ...credentials, env: { ...credentials.env, [LOGINS_FILE_VARIABLE]: loginsFile, [LOGINS_DEVELOPER_VARIABLE]: developerId } };
  }
  const copy = join(copyInto, LOGINS_COPY);
  mkdirSync(copyInto, { recursive: true, mode: 0o700 });
  return copyLoginsOf(loginsFile, developerId, copy)
    ? { env: { ...credentials.env, [LOGINS_FILE_VARIABLE]: copy, [LOGINS_DEVELOPER_VARIABLE]: '' }, filesDir: copyInto }
    : credentials;
}

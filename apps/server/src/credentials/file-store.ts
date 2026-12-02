import { chmodSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { z } from 'zod';

const values = z.record(z.string(), z.string());

const fileSchema = z.object({
  teams: z.record(z.string(), values).default({}),
  developers: z.record(z.string(), z.record(z.string(), values)).default({}),
});

type CredentialsFile = z.infer<typeof fileSchema>;

export interface CredentialStore {
  valuesOf(teamId: string, developerId: string): Record<string, string>;
  namesOf(teamId: string, developerId: string): { team: string[]; developer: string[] };
  set(teamId: string, developerId: string | null, name: string, value: string): void;
  remove(teamId: string, developerId: string | null, name: string): void;
}

const OWNER_ONLY = 0o600;

export function fileCredentialStore(file: string): CredentialStore {
  const read = (): CredentialsFile => {
    if (!existsSync(file)) {
      return { teams: {}, developers: {} };
    }
    const parsed = fileSchema.safeParse(JSON.parse(readFileSync(file, 'utf8')));
    if (!parsed.success) {
      throw new Error(`${file} holds credentials that Devyard cannot read: ${parsed.error.message}`);
    }
    return parsed.data;
  };
  const write = (content: CredentialsFile): void => {
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, `${JSON.stringify(content, null, 2)}\n`, { mode: OWNER_ONLY });
    chmodSync(file, OWNER_ONLY);
  };
  const change = (teamId: string, developerId: string | null, edit: (current: Record<string, string>) => Record<string, string>): void => {
    const content = read();
    if (developerId === null) {
      content.teams[teamId] = edit(content.teams[teamId] ?? {});
    } else {
      content.developers[developerId] = { ...content.developers[developerId], [teamId]: edit(content.developers[developerId]?.[teamId] ?? {}) };
    }
    write(content);
  };
  return {
    valuesOf(teamId, developerId) {
      const content = read();
      return { ...content.teams[teamId], ...content.developers[developerId]?.[teamId] };
    },
    namesOf(teamId, developerId) {
      const content = read();
      return {
        team: Object.keys(content.teams[teamId] ?? {}).sort(),
        developer: Object.keys(content.developers[developerId]?.[teamId] ?? {}).sort(),
      };
    },
    set(teamId, developerId, name, value) {
      change(teamId, developerId, (current) => ({ ...current, [name]: value }));
    },
    remove(teamId, developerId, name) {
      change(teamId, developerId, (current) => Object.fromEntries(Object.entries(current).filter(([key]) => key !== name)));
    },
  };
}

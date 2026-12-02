import { chmodSync, closeSync, existsSync, mkdirSync, openSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { z } from 'zod';

export const LOGINS_FILE_VARIABLE = 'AGENT_LOGINS_FILE';
export const LOGINS_DEVELOPER_VARIABLE = 'AGENT_LOGINS_DEVELOPER';

const OWNER_ONLY = 0o600;
const LOCK_RETRY_MS = 50;
const STALE_LOCK_MS = 60_000;

const loginSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('api_key'), key: z.string().optional(), env: z.record(z.string(), z.string()).optional() }),
  z.looseObject({ type: z.literal('oauth'), refresh: z.string(), access: z.string(), expires: z.number() }),
]);

export type ProviderLogin = z.infer<typeof loginSchema>;

type Logins = Record<string, ProviderLogin>;

const fileSchema = z.object({
  default: z.record(z.string(), loginSchema).default({}),
  developers: z.record(z.string(), z.record(z.string(), loginSchema)).default({}),
});

type LoginsFile = z.infer<typeof fileSchema>;

export interface ProviderLoginStore {
  read(providerId: string): Promise<ProviderLogin | undefined>;
  list(): Promise<readonly { providerId: string; type: ProviderLogin['type'] }[]>;
  modify(providerId: string, change: (current: ProviderLogin | undefined) => Promise<ProviderLogin | undefined>): Promise<ProviderLogin | undefined>;
  delete(providerId: string): Promise<void>;
}

export interface LoginScope {
  developer: string;
  withDefault: boolean;
}

function readLogins(file: string): LoginsFile {
  if (!existsSync(file)) {
    return { default: {}, developers: {} };
  }
  const parsed = fileSchema.safeParse(JSON.parse(readFileSync(file, 'utf8')));
  if (!parsed.success) {
    throw new Error(`${file} holds provider logins that Devyard cannot read: ${parsed.error.message}`);
  }
  return parsed.data;
}

function writeLogins(file: string, content: LoginsFile): void {
  mkdirSync(dirname(file), { recursive: true, mode: 0o700 });
  writeFileSync(file, `${JSON.stringify(content, null, 2)}\n`, { mode: OWNER_ONLY });
  chmodSync(file, OWNER_ONLY);
}

type LockAttempt = 'taken' | 'busy' | 'unavailable';

function lockAttempt(lock: string): LockAttempt {
  try {
    closeSync(openSync(lock, 'wx', OWNER_ONLY));
    return 'taken';
  } catch (error) {
    if (!(error instanceof Error && 'code' in error && error.code === 'EEXIST')) {
      return 'unavailable';
    }
    if (Date.now() - (statSync(lock, { throwIfNoEntry: false })?.mtimeMs ?? Date.now()) > STALE_LOCK_MS) {
      rmSync(lock, { force: true });
    }
    return 'busy';
  }
}

async function withFileLock<T>(file: string, task: () => T | Promise<T>): Promise<T> {
  const lock = `${file}.lock`;
  let attempt = lockAttempt(lock);
  while (attempt === 'busy') {
    await new Promise((resolve) => setTimeout(resolve, LOCK_RETRY_MS));
    attempt = lockAttempt(lock);
  }
  try {
    return await task();
  } finally {
    if (attempt === 'taken') {
      rmSync(lock, { force: true });
    }
  }
}

function loginsOf(content: LoginsFile, { developer, withDefault }: LoginScope): Logins {
  const own = developer === '' ? content.default : (content.developers[developer] ?? {});
  return withDefault && developer !== '' ? { ...content.default, ...own } : own;
}

function changed(content: LoginsFile, scope: LoginScope, providerId: string, login: ProviderLogin | null): LoginsFile {
  const inDeveloper =
    scope.developer !== '' &&
    (!scope.withDefault || content.developers[scope.developer]?.[providerId] !== undefined || content.default[providerId] === undefined);
  const edit = (logins: Logins): Logins => {
    const others = Object.fromEntries(Object.entries(logins).filter(([key]) => key !== providerId));
    return login === null ? others : { ...others, [providerId]: login };
  };
  return inDeveloper
    ? { ...content, developers: { ...content.developers, [scope.developer]: edit(content.developers[scope.developer] ?? {}) } }
    : { ...content, default: edit(content.default) };
}

export function fileLoginStore(file: string, scope: LoginScope): ProviderLoginStore {
  const unsaved = new Map<string, ProviderLogin | null>();
  let queue = Promise.resolve();
  const serialized = <T>(task: () => T | Promise<T>): Promise<T> => {
    const result = queue.then(() => withFileLock(file, task));
    queue = result.then(
      () => undefined,
      () => undefined,
    );
    return result;
  };
  const current = (providerId: string): ProviderLogin | undefined => {
    const kept = unsaved.get(providerId);
    return kept === undefined ? loginsOf(readLogins(file), scope)[providerId] : (kept ?? undefined);
  };
  const save = (providerId: string, login: ProviderLogin | null): void => {
    try {
      writeLogins(file, changed(readLogins(file), scope, providerId, login));
      unsaved.delete(providerId);
    } catch {
      unsaved.set(providerId, login);
    }
  };
  return {
    read: async (providerId) => current(providerId),
    list: async () => {
      const providerIds = new Set([...Object.keys(loginsOf(readLogins(file), scope)), ...unsaved.keys()]);
      return [...providerIds].flatMap((providerId) => {
        const login = current(providerId);
        return login === undefined ? [] : [{ providerId, type: login.type }];
      });
    },
    modify: (providerId, change) =>
      serialized(async () => {
        const before = current(providerId);
        const after = await change(before);
        if (after === undefined) {
          return before;
        }
        save(providerId, after);
        return after;
      }),
    delete: (providerId) => serialized(() => save(providerId, null)),
  };
}

export function providerLoginNames(file: string, scope: LoginScope): string[] {
  return Object.keys(loginsOf(readLogins(file), scope)).sort();
}

export function copyLoginsOf(file: string, developer: string, copy: string): boolean {
  const logins = loginsOf(readLogins(file), { developer, withDefault: true });
  if (Object.keys(logins).length === 0) {
    return false;
  }
  writeLogins(copy, { default: logins, developers: {} });
  return true;
}

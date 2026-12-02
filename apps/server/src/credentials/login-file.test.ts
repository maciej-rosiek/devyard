import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vite-plus/test';
import { fileLoginStore } from './login-file.ts';
import type { ProviderLogin } from './login-file.ts';

const SCOPE = { developer: '', withDefault: true };

function refreshedLogin(current: ProviderLogin | undefined): Promise<ProviderLogin> {
  const refreshes = current?.type === 'oauth' ? Number(current.access) : 0;
  return new Promise((resolve) => setTimeout(() => resolve({ type: 'oauth', refresh: 'refresh', access: String(refreshes + 1), expires: 0 }), 100));
}

describe('the provider logins file', () => {
  it('lets one process at a time change a login, so the change of another process is not lost', async () => {
    // given
    const file = join(mkdtempSync(join(tmpdir(), 'devyard-logins-')), 'provider-logins.json');
    const firstWorker = fileLoginStore(file, SCOPE);
    const secondWorker = fileLoginStore(file, SCOPE);

    // when
    await Promise.all([firstWorker.modify('github-copilot', refreshedLogin), secondWorker.modify('github-copilot', refreshedLogin)]);

    // then
    expect(await fileLoginStore(file, SCOPE).read('github-copilot')).toMatchObject({ access: '2' });
  });
});

import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vite-plus/test';
import { providerModels } from './pi-worker/worker.ts';

const AWS_VARIABLES = [
  'AWS_PROFILE',
  'AWS_ACCESS_KEY_ID',
  'AWS_SECRET_ACCESS_KEY',
  'AWS_BEARER_TOKEN_BEDROCK',
  'AWS_CONTAINER_CREDENTIALS_RELATIVE_URI',
  'AWS_CONTAINER_CREDENTIALS_FULL_URI',
  'AWS_WEB_IDENTITY_TOKEN_FILE',
];

afterEach(() => vi.unstubAllEnvs());

describe('Amazon Bedrock', () => {
  it('is set up with the AWS credential chain of the environment, and not set up without it', async () => {
    // given
    vi.stubEnv('HOME', mkdtempSync(join(tmpdir(), 'devyard-home-')));
    AWS_VARIABLES.forEach((name) => vi.stubEnv(name, undefined));
    vi.stubEnv('AWS_REGION', 'eu-central-1');

    // when
    const without = await providerModels('amazon-bedrock', null);
    vi.stubEnv('AWS_PROFILE', 'devyard');
    const withProfile = await providerModels('amazon-bedrock', null);

    // then
    expect(without.available).toBe(false);
    expect(withProfile.available).toBe(true);
    expect(withProfile.models.length).toBeGreaterThan(0);
  });
});

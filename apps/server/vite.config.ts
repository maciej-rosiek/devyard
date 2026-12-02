import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { defineConfig } from 'vite-plus';

export default defineConfig({
  test: {
    include: ['src/**/*.test.ts'],
    environment: 'node',
    testTimeout: 30000,
    env: { XDG_CACHE_HOME: join(tmpdir(), 'devyard-test-cache') },
  },
});

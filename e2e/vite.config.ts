import { quickpickle } from 'quickpickle';
import { defineConfig } from 'vite-plus';

export default defineConfig({
  plugins: [quickpickle({ stepTimeout: 45_000 })],
  test: {
    include: ['features/**/*.feature'],
    setupFiles: ['steps/index.ts'],
    environment: 'node',
    testTimeout: 60_000,
  },
});

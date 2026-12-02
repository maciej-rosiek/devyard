import { defineConfig } from 'vite-plus';

export default defineConfig({
  fmt: {
    ignorePatterns: [
      'apps/web/dist/**',
      'apps/docs/.vitepress/dist/**',
      'apps/docs/.vitepress/cache/**',
      'data/**',
      'node_modules/**',
      'packages/**',
      '**/*.md',
    ],
    singleQuote: true,
    semi: true,
    printWidth: 150,
  },
  lint: {
    ignorePatterns: ['packages/**'],
  },
});

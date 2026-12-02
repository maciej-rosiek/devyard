import { defineConfig } from 'vite-plus';

export default defineConfig({
  fmt: {
    ignorePatterns: ['apps/web/dist/**', 'data/**', 'node_modules/**', 'packages/**', '**/*.md'],
    singleQuote: true,
    semi: true,
    printWidth: 150,
  },
  lint: {
    ignorePatterns: ['packages/**'],
  },
});

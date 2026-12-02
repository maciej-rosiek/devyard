import { readFileSync } from 'node:fs';
import type { Repository } from '../domain/tenancy.ts';

const REPO_HEADER = /^\[repo "([^"]+)"\]$/;
const REPO_VALUE = /^(url|branch)\s*=\s*(.+)$/;

export function readRepositoriesFile(file: string): Repository[] {
  const repositories: Repository[] = [];
  for (const line of readFileSync(file, 'utf8')
    .split('\n')
    .map((text) => text.trim())) {
    const header = REPO_HEADER.exec(line);
    const value = REPO_VALUE.exec(line);
    const current = repositories.at(-1);
    if (header?.[1]) {
      repositories.push({ name: header[1], cloneUrl: '', defaultBranch: '', copyFiles: [], copyFrom: '' });
    } else if (value && current) {
      const text = value[2]?.trim() ?? '';
      if (value[1] === 'url') {
        current.cloneUrl = text;
      } else {
        current.defaultBranch = text;
      }
    }
  }
  return repositories;
}

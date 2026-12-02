import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { DefaultTheme } from 'vitepress';

const DECISION_FILE = /^\d{4}-[a-z0-9-]+\.md$/;
const FIRST_HEADING = /^# (.+)$/m;

function titleOf(file: string, text: string): string {
  return FIRST_HEADING.exec(text)?.[1]?.trim() ?? file;
}

export function decisionsSidebar(docsFolder: string): DefaultTheme.SidebarItem {
  const decisionsFolder = join(docsFolder, 'adr');
  const decisions = readdirSync(decisionsFolder)
    .filter((file) => DECISION_FILE.test(file))
    .sort()
    .map((file) => ({
      text: titleOf(file, readFileSync(join(decisionsFolder, file), 'utf8')),
      link: `/adr/${file.replace(/\.md$/, '')}`,
    }));
  return { text: 'Decisions', link: '/adr/README', collapsed: true, items: decisions };
}

import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitepress';
import { decisionsSidebar } from './decisions.ts';
import { linkOutsideDocsToRepository } from './outside-links.ts';

const REPOSITORY_URL = 'https://github.com/maciej-rosiek/devyard';
const BRANCH = 'main';
const DOCS_FOLDER = 'docs';
const DOCS_ROOT = fileURLToPath(new URL(`../../../${DOCS_FOLDER}`, import.meta.url));
const FONTS = 'https://fonts.googleapis.com/css2?family=Geist:wght@400;500;600&family=Geist+Mono:wght@400;500&display=swap';

function markIcon(background: string, letter: string): string {
  const svg = `<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'><rect width='32' height='32' rx='7' fill='${background}'/><text x='16' y='22' font-family='sans-serif' font-size='17' font-weight='600' fill='${letter}' text-anchor='middle'>D</text></svg>`;
  return `data:image/svg+xml,${encodeURIComponent(svg)}`;
}

export default defineConfig({
  title: 'Devyard',
  description: 'The documentation of Devyard: coding agents on the work of a team, through workflows in files, with a person where it matters.',
  base: '/docs/',
  srcDir: `../../${DOCS_FOLDER}`,
  cleanUrls: true,
  lastUpdated: true,
  head: [
    ['link', { rel: 'icon', href: markIcon('#262626', '#fafafa') }],
    ['link', { rel: 'preconnect', href: 'https://fonts.googleapis.com' }],
    ['link', { rel: 'preconnect', href: 'https://fonts.gstatic.com', crossorigin: '' }],
    ['link', { rel: 'stylesheet', href: FONTS }],
  ],
  markdown: {
    config: (md) => linkOutsideDocsToRepository(md, { docsFolder: DOCS_FOLDER, repositoryUrl: REPOSITORY_URL, branch: BRANCH }),
  },
  themeConfig: {
    logo: { light: markIcon('#262626', '#fafafa'), dark: markIcon('#e5e5e5', '#262626'), alt: '' },
    nav: [
      { text: 'Home', link: 'https://devyard.mrosiek.cc/', target: '_self' },
      { text: 'GitHub', link: REPOSITORY_URL },
    ],
    sidebar: [
      {
        text: 'Guide',
        items: [
          { text: 'Overview', link: '/' },
          { text: 'Configuration', link: '/configuration' },
          { text: 'Architecture', link: '/architecture' },
          { text: 'Source plugins', link: '/plugins' },
          { text: 'Development', link: '/development' },
        ],
      },
      decisionsSidebar(DOCS_ROOT),
    ],
    outline: { level: [2, 3] },
    search: { provider: 'local' },
    editLink: { pattern: `${REPOSITORY_URL}/edit/${BRANCH}/${DOCS_FOLDER}/:path`, text: 'Edit this page on GitHub' },
    lastUpdated: { text: 'Last updated' },
    docFooter: { prev: 'Previous', next: 'Next' },
  },
});

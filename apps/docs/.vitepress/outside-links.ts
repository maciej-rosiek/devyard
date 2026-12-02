import { posix } from 'node:path';
import type { MarkdownRenderer } from 'vitepress';

const URL_WITH_SCHEME = /^[a-z][a-z0-9+.-]*:/i;

interface OutsideLinks {
  docsFolder: string;
  repositoryUrl: string;
  branch: string;
}

function splitHash(href: string): { path: string; hash: string } {
  const hashStart = href.indexOf('#');
  return hashStart < 0 ? { path: href, hash: '' } : { path: href.slice(0, hashStart), hash: href.slice(hashStart) };
}

export function repositoryUrlOutsideDocs(href: string, page: string, { docsFolder, repositoryUrl, branch }: OutsideLinks): string | undefined {
  if (URL_WITH_SCHEME.test(href) || href.startsWith('#') || href.startsWith('/')) {
    return undefined;
  }
  const { path, hash } = splitHash(href);
  const fromRoot = posix.normalize(posix.join(docsFolder, posix.dirname(page), path));
  const insideDocs = fromRoot === docsFolder || fromRoot.startsWith(`${docsFolder}/`);
  if (insideDocs || fromRoot.startsWith('..')) {
    return undefined;
  }
  const view = fromRoot.endsWith('/') ? 'tree' : 'blob';
  return `${repositoryUrl}/${view}/${branch}/${fromRoot}${hash}`;
}

function pageOf(env: unknown): string | undefined {
  if (typeof env === 'object' && env !== null && 'relativePath' in env && typeof env.relativePath === 'string') {
    return env.relativePath;
  }
  return undefined;
}

export function linkOutsideDocsToRepository(md: MarkdownRenderer, options: OutsideLinks): void {
  md.core.ruler.push('link_outside_docs_to_repository', (state) => {
    const page = pageOf(state.env);
    if (page === undefined) {
      return;
    }
    for (const token of state.tokens) {
      for (const child of token.children ?? []) {
        const href = child.type === 'link_open' ? child.attrGet('href') : null;
        const repositoryUrl = href === null ? undefined : repositoryUrlOutsideDocs(href, page, options);
        if (repositoryUrl !== undefined) {
          child.attrSet('href', repositoryUrl);
        }
      }
    }
  });
}

import { describe, expect, it } from 'vite-plus/test';
import { resolveLink } from './markdown-links.ts';
import type { ItemLinkBase } from './markdown-links.ts';

const FILES = '/api/orgs/acme/teams/web/items/WEB-1/files/';
const SPEC = 'docs/items/WEB-1-links/spec.md';
const DECISION = 'docs/items/WEB-1-links/decisions/001-the-choice.md';
const CODE = 'repos/acme-web/src/theme.ts';

function inChanges(path: string) {
  return { href: `/acme/web/items/WEB-1?tab=changes&file=${encodeURIComponent(path)}`, opens: 'item-file', path };
}

function baseOf(docPath: string, stepName: string): ItemLinkBase {
  return {
    kind: 'item',
    filesUrl: FILES,
    itemUrl: '/acme/web/items/WEB-1',
    worktreeDir: '/work/WEB-1',
    docPath,
    stepName,
    evidenceUrls: [`${FILES}steps/02-build/evidence/01-home.png`, `${FILES}steps/04-build/evidence/01-home.png`],
    attachments: [{ name: 'console.log', url: '/api/orgs/acme/teams/web/attachments/att-1' }],
  };
}

describe('markdown links', () => {
  it('points the links of an agent message at the item, not at the page', () => {
    // given
    const message = baseOf('', '02-build');
    const hrefs = [
      SPEC,
      `./${SPEC}`,
      `/work/WEB-1/${SPEC}`,
      `${CODE}:42`,
      `${CODE}#L42`,
      '.devyard/evidence/01-home.png',
      '.devyard/attachments/m1/console.log',
      'https://example.com',
      '#top',
    ];

    // when
    const targets = hrefs.map((href) => resolveLink(href, message));

    // then
    expect(targets).toEqual([
      inChanges(SPEC),
      inChanges(SPEC),
      inChanges(SPEC),
      inChanges(CODE),
      inChanges(CODE),
      { href: `${FILES}steps/02-build/evidence/01-home.png`, opens: 'tab' },
      { href: '/api/orgs/acme/teams/web/attachments/att-1', opens: 'tab' },
      { href: 'https://example.com', opens: 'tab' },
      { href: '#top', opens: 'page' },
    ]);
  });

  it('resolves the links of an item doc against its folder', () => {
    // given
    const spec = baseOf(SPEC, '');

    // when
    const targets = ['decisions/001-the-choice.md', './decisions/001-the-choice.md', 'mocks/board.png'].map((href) => resolveLink(href, spec));

    // then
    expect(targets).toEqual([inChanges(DECISION), inChanges(DECISION), { href: `${FILES}docs/items/WEB-1-links/mocks/board.png`, opens: 'tab' }]);
  });

  it('resolves the relative links of an issue against the issue in its tracker', () => {
    // given
    const issue = { kind: 'source' as const, url: 'https://github.com/acme/acme-web/issues/7' };

    // when
    const targets = ['/acme/acme-web/pull/8', '../blob/main/README.md', 'https://example.com'].map((href) => resolveLink(href, issue));

    // then
    expect(targets).toEqual([
      { href: 'https://github.com/acme/acme-web/pull/8', opens: 'tab' },
      { href: 'https://github.com/acme/acme-web/blob/main/README.md', opens: 'tab' },
      { href: 'https://example.com', opens: 'tab' },
    ]);
  });
});

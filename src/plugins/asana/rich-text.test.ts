import { describe, expect, it } from 'vite-plus/test';
import { asanaHtmlToMarkdown } from './html-to-markdown.ts';
import { markdownToAsanaHtml } from './markdown-to-html.ts';

describe('asana rich text', () => {
  it('reads the rich text of a task as markdown and writes markdown back as rich text', () => {
    // given
    const markdown = [
      '# Goal',
      '',
      'Show the **cart** with `items` and [the spec](https://example.com/spec?a=1&b=2).',
      '',
      '- one',
      '  - nested',
      '- two',
      '',
      '1. first',
    ].join('\n');

    // when
    const html = markdownToAsanaHtml(markdown);
    const readBack = asanaHtmlToMarkdown(html);

    // then
    expect(html).toBe(
      '<body><h1>Goal</h1>\nShow the <strong>cart</strong> with <code>items</code> and <a href="https://example.com/spec?a=1&amp;b=2">the spec</a>.\n\n<ul><li>one<ul><li>nested</li></ul></li><li>two</li></ul>\n<ol><li>first</li></ol></body>',
    );
    expect(readBack).toBe(
      [
        '# Goal',
        '',
        'Show the **cart** with `items` and [the spec](https://example.com/spec?a=1&b=2).',
        '',
        '- one',
        '  - nested',
        '- two',
        '',
        '1. first',
      ].join('\n'),
    );
  });
});

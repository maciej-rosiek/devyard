const TOKEN = /<(\/?)([a-zA-Z0-9]+)([^>]*?)\/?>|([^<]+)/g;
const ENTITIES = new Map([
  ['&amp;', '&'],
  ['&lt;', '<'],
  ['&gt;', '>'],
  ['&quot;', '"'],
  ['&#39;', "'"],
  ['&nbsp;', ' '],
]);

interface OpenList {
  ordered: boolean;
  count: number;
}

interface Converter {
  out: string[];
  lists: OpenList[];
  links: string[];
  inPre: boolean;
}

const MARKS: Record<string, string> = { strong: '**', b: '**', em: '_', i: '_', s: '~~' };

const BLOCKS: Record<string, [string, string]> = {
  h1: ['\n\n# ', '\n\n'],
  h2: ['\n\n## ', '\n\n'],
  blockquote: ['\n\n> ', '\n\n'],
};

export function asanaHtmlToMarkdown(html: string): string {
  const converter: Converter = { out: [], lists: [], links: [], inPre: false };
  for (const [, closing, rawTag, attributes, text] of html.matchAll(TOKEN)) {
    if (text !== undefined) {
      addText(converter, text);
    } else {
      addTag(converter, (rawTag ?? '').toLowerCase(), closing !== '/', attributes ?? '');
    }
  }
  return converter.out
    .join('')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function addText(converter: Converter, text: string): void {
  if (converter.inPre || converter.lists.length === 0 || text.trim() !== '') {
    converter.out.push(decode(text));
  }
}

function addTag(converter: Converter, tag: string, open: boolean, attributes: string): void {
  const { out, lists, links } = converter;
  const mark = MARKS[tag];
  const block = BLOCKS[tag];
  if (mark !== undefined) {
    out.push(mark);
  } else if (block !== undefined) {
    out.push(open ? block[0] : block[1]);
  } else if (tag === 'code' && !converter.inPre) {
    out.push('`');
  } else if (tag === 'pre') {
    converter.inPre = open;
    out.push(open ? '\n\n```\n' : '\n```\n\n');
  } else if (tag === 'ul' || tag === 'ol') {
    if (open) {
      lists.push({ ordered: tag === 'ol', count: 0 });
    } else {
      lists.pop();
    }
    out.push(lists.length === (open ? 1 : 0) ? '\n\n' : '');
  } else if (tag === 'li' && open) {
    addListItem(converter);
  } else if (tag === 'a') {
    if (open) {
      links.push(attributeOf(attributes, 'href'));
      out.push('[');
    } else {
      out.push(`](${links.pop() ?? ''})`);
    }
  } else if (tag === 'img') {
    out.push(`![](${attributeOf(attributes, 'src')})`);
  } else if (tag === 'hr') {
    out.push('\n\n---\n\n');
  } else if (tag === 'br') {
    out.push('\n');
  }
}

function addListItem({ out, lists }: Converter): void {
  const list = lists.at(-1);
  if (list) {
    list.count += 1;
    out.push(`\n${'  '.repeat(lists.length - 1)}${list.ordered ? `${list.count}.` : '-'} `);
  }
}

function attributeOf(attributes: string, name: string): string {
  return decode(new RegExp(`${name}\\s*=\\s*"([^"]*)"`).exec(attributes)?.[1] ?? '');
}

function decode(text: string): string {
  return text.replace(/&(?:amp|lt|gt|quot|#39|nbsp);/g, (entity) => ENTITIES.get(entity) ?? entity);
}

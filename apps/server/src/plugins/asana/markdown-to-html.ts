const HEADING = /^(#{1,6})\s+(.*)$/;
const LIST_ITEM = /^(\s*)([-*+]|\d+[.)])\s+(.*)$/;
const FENCE = /^\s*```/;
const QUOTE = /^>\s?(.*)$/;
const RULE = /^\s*(?:-{3,}|\*{3,})\s*$/;

interface OpenList {
  tag: 'ul' | 'ol';
  indent: number;
}

export function markdownToAsanaHtml(markdown: string): string {
  const out: string[] = [];
  const lists: OpenList[] = [];
  const closeLists = (indent: number) => {
    while ((lists.at(-1)?.indent ?? -1) >= indent) {
      out.push(`</li></${lists.pop()?.tag ?? 'ul'}>`);
    }
  };
  const lines = markdown.replace(/\r\n/g, '\n').split('\n');
  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index] ?? '';
    const item = LIST_ITEM.exec(line);
    if (item) {
      addListItem(out, lists, closeLists, (item[1] ?? '').length, /\d/.test(item[2] ?? '') ? 'ol' : 'ul', item[3] ?? '');
      continue;
    }
    closeLists(0);
    if (FENCE.test(line)) {
      const code: string[] = [];
      for (index += 1; index < lines.length && !FENCE.test(lines[index] ?? ''); index += 1) {
        code.push(lines[index] ?? '');
      }
      out.push(`<pre>${escapeHtml(code.join('\n'))}</pre>`);
      continue;
    }
    out.push(blockOf(line));
  }
  closeLists(0);
  return `<body>${out
    .join('')
    .replace(/\n{3,}/g, '\n\n')
    .trim()}</body>`;
}

function addListItem(out: string[], lists: OpenList[], closeLists: (indent: number) => void, indent: number, tag: 'ul' | 'ol', text: string): void {
  const top = lists.at(-1);
  if (top && indent > top.indent) {
    out.push(`<${tag}>`);
    lists.push({ tag, indent });
  } else {
    closeLists(indent + 1);
    const same = lists.at(-1);
    if (same && same.indent === indent && same.tag === tag) {
      out.push('</li>');
    } else {
      closeLists(indent);
      out.push(`<${tag}>`);
      lists.push({ tag, indent });
    }
  }
  out.push(`<li>${inline(text)}`);
}

function blockOf(line: string): string {
  const heading = HEADING.exec(line);
  if (heading) {
    const level = (heading[1] ?? '').length === 1 ? 'h1' : 'h2';
    return `<${level}>${inline(heading[2] ?? '')}</${level}>`;
  }
  if (RULE.test(line)) {
    return '<hr/>';
  }
  const quote = QUOTE.exec(line);
  if (quote) {
    return `<blockquote>${inline(quote[1] ?? '')}</blockquote>`;
  }
  return `${inline(line)}\n`;
}

function inline(text: string): string {
  const codes: string[] = [];
  const withoutCode = text.replace(/`([^`]+)`/g, (_match, code: string) => {
    codes.push(`<code>${escapeHtml(code)}</code>`);
    return `\uE000${codes.length - 1}\uE000`;
  });
  return escapeHtml(withoutCode)
    .replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (_match, label: string, url: string) => `<a href="${url}">${label}</a>`)
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
    .replace(/(^|[^\w*])[*_]([^*_]+)[*_](?=[^\w*]|$)/g, '$1<em>$2</em>')
    .replace(/\uE000(\d+)\uE000/g, (_match, index: string) => codes[Number(index)] ?? '');
}

function escapeHtml(text: string): string {
  return text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');
}

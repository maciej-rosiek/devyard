import { useNavigate } from '@tanstack/react-router';
import { Marked } from 'marked';
import { createContext, useContext, useMemo } from 'react';
import type { MouseEvent } from 'react';
import { cn } from './cn.ts';
import { resolveLink } from './markdown-links.ts';
import type { ItemLinkBase, LinkBase, LinkTarget } from './markdown-links.ts';

const UNSAFE_TAGS = /<\/?(script|style|iframe|object|embed|form|input|button|link|meta)[^>]*>/gi;
const EVENT_ATTRIBUTES = /\son[a-z]+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi;
const SCRIPT_URLS = /(href|src)\s*=\s*(["'])\s*javascript:[^"']*\2/gi;

export const ItemFileOpener = createContext<((path: string) => void) | null>(null);

function escapedAttribute(text: string): string {
  return text.replaceAll('&', '&amp;').replaceAll('"', '&quot;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
}

function urlAttribute(href: string): string {
  try {
    return escapedAttribute(encodeURI(href).replace(/%25/g, '%'));
  } catch {
    return escapedAttribute(href);
  }
}

function titleAttribute(title: string | null | undefined): string {
  return title ? ` title="${escapedAttribute(title)}"` : '';
}

function anchorAttributes(target: LinkTarget): string {
  const href = ` href="${urlAttribute(target.href)}"`;
  if (target.opens === 'tab') return `${href} target="_blank" rel="noreferrer"`;
  if (target.opens === 'item-file') return `${href} data-item-file="${escapedAttribute(target.path)}"`;
  return href;
}

function markedFor(links: LinkBase | null): Marked {
  return new Marked({
    gfm: true,
    renderer: {
      link({ href, title, tokens }) {
        const label = this.parser.parseInline(tokens);
        const target = resolveLink(href, links);
        return target === null ? label : `<a${anchorAttributes(target)}${titleAttribute(title)}>${label}</a>`;
      },
      image({ href, title, text, tokens }) {
        const alt = escapedAttribute(tokens ? this.parser.parseInline(tokens, this.parser.textRenderer) : text);
        const target = resolveLink(href, links, true);
        return target === null ? alt : `<img src="${urlAttribute(target.href)}" alt="${alt}"${titleAttribute(title)}>`;
      },
    },
  });
}

function renderSafeHtml(text: string, links: LinkBase | null): string {
  const html = markedFor(links).parse(text, { async: false });
  return html.replace(UNSAFE_TAGS, '').replace(EVENT_ATTRIBUTES, '').replace(SCRIPT_URLS, '$1="#"');
}

function isPlainClick(event: MouseEvent): boolean {
  return !event.defaultPrevented && event.button === 0 && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey;
}

interface MarkdownProps {
  text: string;
  className?: string;
  links?: ItemLinkBase | null;
  sourceUrl?: string;
}

export function Markdown({ text, className, links = null, sourceUrl = '' }: MarkdownProps) {
  const html = useMemo(() => renderSafeHtml(text, links ?? (sourceUrl === '' ? null : { kind: 'source', url: sourceUrl })), [text, links, sourceUrl]);
  const openItemFile = useContext(ItemFileOpener);
  const navigate = useNavigate();
  const onClick = (event: MouseEvent<HTMLDivElement>) => {
    const anchor = event.target instanceof Element ? event.target.closest('a[data-item-file]') : null;
    if (!(anchor instanceof HTMLAnchorElement) || !isPlainClick(event)) return;
    event.preventDefault();
    if (openItemFile) openItemFile(anchor.dataset['itemFile'] ?? '');
    else void navigate({ href: anchor.getAttribute('href') ?? '' });
  };
  return <div className={cn('prose-devyard', className)} onClick={onClick} dangerouslySetInnerHTML={{ __html: html }} />;
}

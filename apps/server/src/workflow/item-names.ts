import type { Item } from '../domain/work.ts';

export function branchName(template: string, item: Pick<Item, 'key' | 'title'>): string {
  const slug = slugOf(item.title) || slugOf(item.key);
  return template.replaceAll('{slug}', slug).replaceAll('{itemId}', item.key.toLowerCase());
}

function slugOf(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40)
    .replace(/-+$/, '');
}

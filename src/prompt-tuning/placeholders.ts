const PLACEHOLDER = /\{([A-Za-z][A-Za-z0-9]*)\}/g;

export function placeholdersOf(text: string): string[] {
  return [...new Set([...text.matchAll(PLACEHOLDER)].map((match) => match[1] ?? ''))].sort();
}

const SHORTEST_SHARE = 0.4;

export function proposalProblem(baseContent: string, newContent: string): string | undefined {
  if (newContent.trim() === baseContent.trim()) {
    return 'the proposal does not change the prompt';
  }
  if (newContent.trim().length < baseContent.trim().length * SHORTEST_SHARE) {
    return 'the proposal removes most of the prompt';
  }
  const before = placeholdersOf(baseContent);
  const after = placeholdersOf(newContent);
  const removed = before.filter((name) => !after.includes(name));
  const added = after.filter((name) => !before.includes(name));
  if (removed.length > 0 || added.length > 0) {
    return `the proposal changes the placeholders: ${[...removed.map((name) => `-{${name}}`), ...added.map((name) => `+{${name}}`)].join(' ')}`;
  }
  return undefined;
}

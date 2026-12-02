export interface ItemLinkBase {
  kind: 'item';
  filesUrl: string;
  itemUrl: string;
  worktreeDir: string;
  docPath: string;
  stepName: string;
  evidenceUrls: readonly string[];
  attachments: readonly { name: string; url: string }[];
}

export interface SourceLinkBase {
  kind: 'source';
  url: string;
}

export type LinkBase = ItemLinkBase | SourceLinkBase;

export type LinkTarget = { href: string; opens: 'page' | 'tab' } | { href: string; opens: 'item-file'; path: string };

const SCHEME = /^([a-z][a-z0-9+.-]*):/i;
const WEB_SCHEMES = new Set(['http', 'https', 'mailto']);
const FILE_SCHEME = /^file:\/\//i;
const EVIDENCE = /^(?:\.devyard\/)?evidence\/(.+)$/;
const ATTACHMENT = /^\.devyard\/attachments\/[^/]+\/(.+)$/;
const CONTRACT_FILE = /^\.devyard\/([^/]+)$/;
const STEP_IN_RUNS = /\/steps\/([^/]+)\/(.+)$/;
const STEPS_PREFIX = 'steps/';
const MEDIA = /\.(png|jpe?g|gif|webp|svg|mp4|webm|pdf)$/i;
const LINE_SUFFIX = /:\d+(?:[:-]\d+)?$/;

function decoded(text: string): string {
  try {
    return decodeURI(text);
  } catch {
    return text;
  }
}

function encodedPath(path: string): string {
  return path.split('/').map(encodeURIComponent).join('/');
}

function splitSuffix(href: string): { path: string; suffix: string } {
  const index = href.search(/[?#]/);
  return index === -1 ? { path: href, suffix: '' } : { path: href.slice(0, index), suffix: href.slice(index) };
}

function normalized(parts: string[]): string | null {
  const kept: string[] = [];
  for (const part of parts) {
    if (part === '' || part === '.') continue;
    if (part === '..') {
      if (kept.length === 0) return null;
      kept.pop();
    } else {
      kept.push(part);
    }
  }
  return kept.join('/');
}

function folderOfDoc(docPath: string): string {
  return docPath.startsWith(STEPS_PREFIX) ? '' : docPath.split('/').slice(0, -1).join('/');
}

function relativePathOf(path: string, base: ItemLinkBase): string | null {
  if (!path.startsWith('/')) {
    return normalized(`${folderOfDoc(base.docPath)}/${path}`.split('/'));
  }
  if (base.worktreeDir !== '' && path.startsWith(`${base.worktreeDir}/`)) {
    return normalized(path.slice(base.worktreeDir.length + 1).split('/'));
  }
  const inRuns = STEP_IN_RUNS.exec(path);
  return inRuns ? `${STEPS_PREFIX}${inRuns[1]}/${inRuns[2]}` : null;
}

function evidenceUrlOf(name: string, base: ItemLinkBase): string {
  const ofStep = `${STEPS_PREFIX}${base.stepName}/evidence/${name}`;
  const candidates = base.evidenceUrls.filter((url) => decoded(url).endsWith(`/evidence/${name}`));
  return (
    candidates.find((url) => base.stepName !== '' && decoded(url).endsWith(`/${ofStep}`)) ??
    candidates.at(-1) ??
    base.filesUrl + encodedPath(base.stepName === '' ? `.devyard/evidence/${name}` : ofStep)
  );
}

function targetOf(path: string, suffix: string, base: ItemLinkBase, image: boolean): LinkTarget {
  const evidence = EVIDENCE.exec(path);
  if (evidence) return { href: evidenceUrlOf(evidence[1] ?? '', base), opens: 'tab' };
  const attachment = ATTACHMENT.exec(path);
  const attached = attachment ? base.attachments.findLast((candidate) => candidate.name === attachment[1]) : undefined;
  if (attached) return { href: attached.url, opens: 'tab' };
  const contractFile = CONTRACT_FILE.exec(path);
  const filePath = contractFile && base.stepName !== '' ? `${STEPS_PREFIX}${base.stepName}/${contractFile[1]}` : path;
  if (image || filePath.startsWith(STEPS_PREFIX) || MEDIA.test(filePath)) {
    return { href: base.filesUrl + encodedPath(filePath) + suffix, opens: 'tab' };
  }
  const shown = filePath.replace(LINE_SUFFIX, '');
  return { href: `${base.itemUrl}?tab=changes&file=${encodeURIComponent(shown)}`, opens: 'item-file', path: shown };
}

function sourceTargetOf(href: string, base: SourceLinkBase): LinkTarget | null {
  try {
    return { href: new URL(href, base.url).href, opens: 'tab' };
  } catch {
    return null;
  }
}

export function resolveLink(href: string, base: LinkBase | null, image = false): LinkTarget | null {
  const trimmed = href.trim();
  if (trimmed === '') return null;
  if (trimmed.startsWith('#')) return { href: trimmed, opens: 'page' };
  if (trimmed.startsWith('//')) return { href: trimmed, opens: 'tab' };
  const local = FILE_SCHEME.test(trimmed) ? trimmed.replace(FILE_SCHEME, '') : trimmed;
  const scheme = local === trimmed ? SCHEME.exec(trimmed)?.[1]?.toLowerCase() : undefined;
  if (scheme !== undefined) return WEB_SCHEMES.has(scheme) ? { href: trimmed, opens: 'tab' } : null;
  if (base?.kind === 'source') return local === trimmed ? sourceTargetOf(local, base) : null;
  if (local.startsWith('/api/')) return { href: local, opens: 'tab' };
  if (base === null) return { href: local, opens: 'page' };
  const { path, suffix } = splitSuffix(local);
  const relative = relativePathOf(decoded(path), base);
  if (relative === null || relative === '') return local.startsWith('/') ? { href: local, opens: 'page' } : null;
  return targetOf(relative, suffix, base, image);
}

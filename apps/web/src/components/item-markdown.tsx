import { useMemo } from 'react';
import type { ItemDetail, MessageView } from '@devyard/server/api/contract.ts';
import { routeUrl } from '../api/client.ts';
import { teamParams, useTeamRef } from '../api/queries.ts';
import { Markdown } from '../lib/markdown.tsx';
import type { ItemLinkBase } from '../lib/markdown-links.ts';

const STEP_FILE = /^steps\/([^/]+)\//;

export function stepOfMessage(item: ItemDetail, message: MessageView): string {
  if (message.author !== 'devyard') return '';
  const created = Date.parse(message.createdAt);
  return item.steps.findLast((step) => step.kind === 'agent' && step.endedAt !== null && Date.parse(step.endedAt) <= created)?.name ?? '';
}

export function useItemLinks(item: ItemDetail | undefined, docPath: string, stepName = ''): ItemLinkBase | null {
  const team = useTeamRef();
  return useMemo(() => {
    if (item === undefined) return null;
    const params = { ...teamParams(team), key: item.key };
    return {
      kind: 'item',
      filesUrl: routeUrl('file', { params }),
      itemUrl: `/${encodeURIComponent(team.organization)}/${encodeURIComponent(team.team)}/items/${encodeURIComponent(item.key)}`,
      worktreeDir: item.worktreeDir,
      docPath,
      stepName: stepName === '' ? (STEP_FILE.exec(docPath)?.[1] ?? '') : stepName,
      evidenceUrls: item.evidence.map((file) => file.url),
      attachments: [...item.attachments, ...item.messages.flatMap((message) => message.attachments)],
    };
  }, [item, team, docPath, stepName]);
}

export function MessageMarkdown({ item, message, className }: { item: ItemDetail; message: MessageView; className?: string }) {
  const links = useItemLinks(item, '', stepOfMessage(item, message));
  return <Markdown text={message.body} className={className} links={links} />;
}

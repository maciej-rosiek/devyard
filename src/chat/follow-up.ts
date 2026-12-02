import { ATTACHMENTS_NOTICE, attachmentLine } from '../domain/attachments.ts';
import type { ChatAttachment } from '../domain/chat.ts';
import type { TurnFiles } from './turn-files.ts';

interface FollowUp {
  text: string;
  attachments: ChatAttachment[];
  files: TurnFiles;
  factsChanged: boolean;
}

export function followUpPrompt({ text, attachments, files, factsChanged }: FollowUp): string {
  return [
    'The person wrote a new message in this chat:',
    '',
    text === '' ? '(no text, only attachments)' : text,
    '',
    ...(attachments.length === 0
      ? []
      : ['Attachments:', '', ...attachments.map((attachment) => attachmentLine(attachment.path, attachment)), '', ATTACHMENTS_NOTICE, '']),
    ...(factsChanged ? [`The facts changed since your last answer. The refreshed context is in ${files.contextFile}.`, ''] : []),
    `Answer as before: write your answer to ${files.replyFile}, and a proposal, if you make one, to ${files.proposalFile}.`,
  ].join('\n');
}

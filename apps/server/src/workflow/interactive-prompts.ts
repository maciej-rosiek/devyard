import { ATTACHMENTS_NOTICE } from '../domain/attachments.ts';
import { SESSION_RECORD_FILE } from '../domain/workflow.ts';

export const REPLY_FILE = 'reply.md';

const RECORD_NOTE = `Keep \`.devyard/${SESSION_RECORD_FILE}\` up to date: a short running record of what the person and you decided, and what you tried and dropped. The next phase reads it.`;

const FRESH_NOTE = `This phase ran before, in an agent session that Devyard could not resume. The worktree holds the earlier work, \`.devyard/thread.md\` the conversation so far, and \`.devyard/${SESSION_RECORD_FILE}\` the record of what was decided and tried, if it exists. Read them before you go on.`;

const REPLY_NOTE = `Devyard reads your answer to the person from \`.devyard/${REPLY_FILE}\`: write it there before you end your turn.`;

export interface PersonMessage {
  text: string;
  attachments: number;
}

export interface TurnPrompts {
  opening: string;
  followUp: string;
}

export function turnPrompts(brief: string, message: PersonMessage | null, ranBefore: boolean, writesReply: boolean): TurnPrompts {
  const reply = writesReply ? [REPLY_NOTE] : [];
  const said = message === null ? [] : messageSection(message);
  return {
    opening: [brief.trim(), ...(ranBefore ? [FRESH_NOTE] : []), ...said, RECORD_NOTE, ...reply].join('\n\n'),
    followUp: [...(message === null ? ['Go on with your task.'] : said), followUpNote(), ...reply].join('\n\n'),
  };
}

function messageSection({ text, attachments }: PersonMessage): string[] {
  const attached =
    attachments === 0
      ? []
      : [
          `The message has ${attachments} attachments in \`.devyard/attachments/\`, listed under the message in \`.devyard/thread.md\`. ${ATTACHMENTS_NOTICE}`,
        ];
  return [`The person wrote:\n\n${text === '' ? '(no text, only attachments)' : text}`, ...attached];
}

function followUpNote(): string {
  return `Devyard wrote the files of \`.devyard/\` again; \`thread.md\` holds the conversation so far. Work with the person as your first prompt describes, and answer them. ${RECORD_NOTE}`;
}

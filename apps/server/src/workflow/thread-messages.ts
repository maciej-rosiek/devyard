import type { Question } from '../domain/steps.ts';
import type { ActionRequest, Item } from '../domain/work.ts';
import type { PersonPhase } from '../domain/workflow.ts';

export const CHANGE_OF_DIRECTION = 'Change of direction. The earlier questions and decisions can be wrong now.';

export function handoverMessage(item: Item, sessionPhase: PersonPhase, reason: string, agentMessage: string): string {
  const resume = sessionPhase.actions.find((action) => action.to !== null);
  return [
    'Devyard hands this item over to a local session.',
    '',
    `- Reason: ${reason}`,
    `- Branch: \`${item.branch}\``,
    `- Worktree: \`${item.worktreeDir}\``,
    '',
    [
      `Start your agent in the worktree and tell it to continue the interview for ${item.key}.`,
      'The open questions are the decision records with the status `Open`.',
      ...(resume ? [`When you approve the spec, select "${resume.label}".`] : []),
    ].join(' '),
    ...(agentMessage === '' ? [] : ['', agentMessage]),
  ].join('\n');
}

export function answerText(questions: Question[], request: ActionRequest): string {
  const answers = (request.answers ?? []).map((answer) => {
    const question = questions.find((candidate) => candidate.id === answer.questionId);
    if (!question) {
      throw new Error(`the last round has no question ${answer.questionId}`);
    }
    const option = question.options.find((candidate) => candidate.key === answer.option);
    if (!option) {
      throw new Error(`the question ${question.id} has no option ${answer.option}`);
    }
    const note = answer.note.trim();
    return `**${question.id}. ${question.title}**: (${option.key}) ${option.text}${note === '' ? '' : `\nNote: ${note}`}`;
  });
  return [...answers, (request.text ?? '').trim()].filter((part) => part !== '').join('\n\n');
}

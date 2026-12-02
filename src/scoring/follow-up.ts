import { STOPPED_STEP_SUMMARY } from '../domain/steps.ts';
import type { Step } from '../domain/steps.ts';
import type { Item, Message } from '../domain/work.ts';

const MAX_TEXT = 1500;
const MAX_GATE_LINES = 30;

export interface FollowUp {
  known: boolean;
  text: string;
}

interface FollowUpInput {
  step: Step;
  itemSteps: Step[];
  messages: Message[];
  item: Item;
  now: number;
  waitMs: number;
}

function capped(text: string): string {
  return text.length > MAX_TEXT ? `${text.slice(0, MAX_TEXT)}...` : text;
}

function stepSection(step: Step): string[] {
  const lines = [
    `## The next step: ${step.name} (${step.kind === 'command' ? 'gate' : step.phase})`,
    '',
    `- State: ${step.state}`,
    `- Outcome: ${step.outcome}`,
  ];
  lines.push(...step.summary.map((line) => `- ${capped(line)}`));
  if (step.reviewPoints.length > 0) {
    lines.push('', 'Review points:', ...step.reviewPoints.map((point) => `- ${capped(point)}`));
  }
  for (const check of step.gate) {
    lines.push('', `Gate check ${check.name}: ${check.passed ? 'passed' : 'failed'}`);
    if (!check.passed) {
      lines.push('```', ...check.log.split('\n').slice(-MAX_GATE_LINES), '```');
    }
  }
  if (step.message !== '') {
    lines.push('', 'Message:', capped(step.message));
  }
  return lines;
}

function messageSection(messages: Message[]): string[] {
  return messages.flatMap((message) => ['', `## A message of a person, ${message.createdAt}`, '', capped(message.body)]);
}

function steerSection(steers: Message[]): string[] {
  return [
    '',
    '## A person steered the agent of this run',
    '',
    'The person changed what the agent did in this phase. A steer usually means that the prompt missed something.',
    ...steers.flatMap((message) => [
      '',
      `${message.steer?.mode === 'queue' ? 'Queued for after the run' : 'Sent while the agent ran'}:`,
      '',
      capped(message.body),
    ]),
  ];
}

function itemSection(item: Item): string[] {
  const archived = item.archived === null ? '' : `, archived as ${item.archived.kind}${item.archived.note === '' ? '' : `: ${item.archived.note}`}`;
  return ['', '## The item now', '', `- Phase: ${item.phase}${archived}`];
}

export function followUpOf({ step, itemSteps, messages, item, now, waitMs }: FollowUpInput): FollowUp {
  const endedAt = step.endedAt ?? step.startedAt;
  const next = itemSteps.find((candidate) => candidate.startedAt > step.startedAt && candidate.id !== step.id);
  const nextEnded = next !== undefined && next.state !== 'running' && !next.summary.includes(STOPPED_STEP_SUMMARY) ? next : undefined;
  const steers = messages.filter(
    (message) => next?.steeredBy.includes(message.id) || (step.steeredBy.includes(message.id) && message.createdAt > step.startedAt),
  );
  const answers = messages.filter((message) => message.author === 'person' && message.createdAt > endedAt && !steers.includes(message));
  const ended = item.archived !== null;
  const waited = now - Date.parse(endedAt) >= waitMs;
  const known = nextEnded !== undefined || answers.length > 0 || steers.length > 0 || ended || waited;
  if (!known) {
    return { known: false, text: '' };
  }
  const lines = ['# What followed the step', ''];
  if (nextEnded === undefined && answers.length === 0 && steers.length === 0 && !ended) {
    lines.push('Nothing followed the step yet: no later step ended and no person answered.');
  }
  if (steers.length > 0) {
    lines.push(...steerSection(steers));
  }
  if (nextEnded !== undefined) {
    lines.push(...stepSection(nextEnded));
  }
  lines.push(...messageSection(answers), ...itemSection(item));
  return { known: true, text: `${lines.join('\n')}\n` };
}

import { describe, expect, it } from 'vite-plus/test';
import type { SourceUpdateView } from '@devyard/server/api/contract.ts';
import { sourceUpdateConfirmation, sourceUpdateMoment, sourceUpdateQuestion } from './source-update-text.ts';

describe('source update question', () => {
  it('asks in plain words for the parts that change', () => {
    // given
    const update: SourceUpdateView = {
      moment: 'start',
      sourceName: 'Linear',
      status: 'In Progress',
      assignee: 'dev@acme.example',
      assignsToMe: true,
      proposedAt: '2026-11-13T10:00:00Z',
    };
    const assignOnly: SourceUpdateView = {
      ...update,
      moment: 'reviewing',
      sourceName: 'GitHub',
      status: '',
      assignee: 'qa@acme.example',
      assignsToMe: false,
    };

    // when
    const asked = [
      sourceUpdateMoment(update.moment),
      sourceUpdateQuestion(update),
      sourceUpdateMoment(assignOnly.moment),
      sourceUpdateQuestion(assignOnly),
      sourceUpdateConfirmation({ ...assignOnly, moment: 'done', sourceName: 'Linear', status: 'Done' }),
    ];

    // then
    expect(asked).toEqual([
      'You took the issue from the inbox.',
      'Update Linear: set the status to "In Progress" and assign it to you?',
      'The item entered reviewing.',
      'Update GitHub: assign it to qa@acme.example?',
      'Also update Linear: set the status to "Done" and assign it to qa@acme.example?',
    ]);
  });
});

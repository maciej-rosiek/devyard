import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vite-plus/test';
import type { StepResult } from '../domain/steps.ts';
import { decideAfterAgent, decideAfterCommand, phaseOf } from './engine.ts';
import { loadWorkflow } from './loader.ts';

const delivery = loadWorkflow(fileURLToPath(new URL('../../../../example/teams/web/workflows/delivery.yaml', import.meta.url)));

function result(outcome: string, questions = 0, expectedRounds = 0): StepResult {
  return {
    outcome,
    summary: [],
    reviewPoints: [],
    reason: '',
    expectedRounds,
    questions,
    message: '',
    title: '',
    description: '',
    repositories: [],
    estimateHours: null,
    pullRequests: [],
    split: [],
  };
}

describe('workflow engine', () => {
  it.each([
    ['one inline round', result('needs-input', 3, 1), 0, 0, 'needs-input', ''],
    [
      'the third inline round',
      result('needs-input', 1, 1),
      2,
      0,
      'needs-session',
      'The item had 2 inline rounds, and the specifying step gave the outcome needs-input again.',
    ],
    [
      'too many expected rounds',
      result('needs-input', 1, 3),
      0,
      0,
      'needs-session',
      'The agent expects 3 rounds of questions. The limit for inline questions is 2 rounds.',
    ],
    ['too many questions', result('needs-input', 6, 1), 0, 0, 'needs-session', 'This round has 6 questions. The limit for one inline round is 5.'],
    ['a ready spec', result('spec-ready'), 1, 0, 'spec-review', ''],
    ['a ready spec with an open decision', result('spec-ready'), 1, 1, 'needs-session', 'The step is done, but 1 decision records are open.'],
  ])('moves a specified item after %s', (_, stepResult, inlineRounds, open, to, reason) => {
    // given
    const phase = phaseOf(delivery, 'specifying');
    const facts = { counters: { inlineRounds }, decisions: { open, answered: 0, assumed: 0 } };

    // when
    const decision = phase.kind === 'agent' ? decideAfterAgent(phase, stepResult, facts) : undefined;

    // then
    expect(decision).toMatchObject({ to, reason });
  });

  it.each([
    [true, 1, 'reviewing', ''],
    [false, 1, 'building', ''],
    [false, 3, 'needs-session', 'The gate failed in 3 build rounds.'],
  ])('moves the item after a gate that passed: %s, in build round %i', (passed, buildRounds, to, reason) => {
    // given
    const phase = phaseOf(delivery, 'gate');
    const facts = { counters: { buildRounds }, decisions: { open: 0, answered: 0, assumed: 0 } };

    // when
    const decision = phase.kind === 'command' ? decideAfterCommand(phase, passed, facts) : undefined;

    // then
    expect(decision).toMatchObject({ to, reason });
  });
});

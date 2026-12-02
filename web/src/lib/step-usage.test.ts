import { describe, expect, it } from 'vite-plus/test';
import { failuresOf, hasReportedUsage, stepDurationMs } from './step-usage.ts';

describe('step usage', () => {
  it('measures a step that Devyard stopped from its start and end', () => {
    // given
    const usage = {
      costUsd: 0,
      inputTokens: 0,
      outputTokens: 0,
      cacheReadTokens: 0,
      cacheWriteTokens: 0,
      durationMs: 0,
      steps: 1,
      failedSteps: 1,
      unreportedSteps: 1,
      models: [],
    };
    const step = { usage, startedAt: '2026-11-12T15:26:53.000Z', endedAt: '2026-11-12T15:37:08.000Z' };

    // when
    const measured = [stepDurationMs(step, Date.parse('2026-11-12T16:00:00.000Z')), hasReportedUsage(usage)];

    // then
    expect(measured).toEqual([615_000, false]);
  });

  it('counts a failed step as passed later when a later step of its phase finished', () => {
    // given
    const steps = [
      { phase: 'gate', state: 'failed' as const, startedAt: '2026-11-16T14:56:48.000Z' },
      { phase: 'building', state: 'failed' as const, startedAt: '2026-11-16T14:58:32.000Z' },
      { phase: 'gate', state: 'finished' as const, startedAt: '2026-11-16T15:04:37.000Z' },
    ];

    // when
    const failures = failuresOf(steps);

    // then
    expect(failures).toEqual({ open: 1, passedLater: 1 });
  });
});

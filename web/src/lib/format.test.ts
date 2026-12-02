import { describe, expect, it } from 'vite-plus/test';
import { formatChange, formatCost, formatDuration, formatFields, formatTokens, totalTokens } from './format.ts';

describe('format', () => {
  it('formats the usage numbers of a step', () => {
    // given
    const usage = {
      costUsd: 6.274,
      inputTokens: 12_310,
      outputTokens: 70_000,
      cacheReadTokens: 1_200_000,
      cacheWriteTokens: 200_000,
      durationMs: 33 * 60_000 + 35_000,
    };

    // when
    const shown = [formatCost(usage.costUsd), formatTokens(totalTokens(usage)), formatDuration(usage.durationMs)];

    // then
    expect(shown).toEqual(['$6.27', '1.5M', '33m']);
  });

  it('compares a range with the previous range', () => {
    // given
    const current = 42.5;
    const previous = 34;

    // when
    const change = formatChange(current, previous);

    // then
    expect(change).toEqual({ text: '+25%', direction: 'up' });
  });

  it('shows the filter of a watch as one line', () => {
    // given
    const filter = { team: 'ACME', labels: ['devyard', 'bug'], assignee: { email: 'agent@example.com' } };

    // when
    const text = formatFields(filter);

    // then
    expect(text).toBe('team: ACME · labels: devyard, bug · assignee: {"email":"agent@example.com"}');
  });
});

import { describe, expect, it } from 'vite-plus/test';
import { failureBadge, failureText } from './failure-text.ts';

describe('failure text', () => {
  it('names a failure class in plain words', () => {
    // given
    const failure = 'auth';

    // when
    const text = failureText(failure);
    const badge = failureBadge(failure);

    // then
    expect(text).toBe('The agent could not log in to its provider');
    expect(badge).toBe('Login');
  });
});

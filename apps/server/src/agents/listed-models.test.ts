import { describe, expect, it } from 'vite-plus/test';
import { isListedModel } from './pi-worker/providers.ts';

describe('listed models', () => {
  it('leaves the default alias of the claude-code catalog out of the models to choose from', () => {
    // given
    const catalog = ['default', 'claude-haiku-5-5', 'claude-opus-5-5'];

    // when
    const listed = catalog.filter((model) => isListedModel('claude-code', model));

    // then
    expect(listed).toEqual(['claude-haiku-5-5', 'claude-opus-5-5']);
  });
});

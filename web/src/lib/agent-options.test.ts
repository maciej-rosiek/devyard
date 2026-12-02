import { describe, expect, it } from 'vite-plus/test';
import { effortOptions, modelOptions } from './agent-options.ts';

describe('agent options', () => {
  it('offers the default of the profile for an empty choice, before the models and efforts', () => {
    // given
    const models = ['claude-haiku-5-5', 'claude-opus-5-5'];
    const efforts = ['low', 'high'];

    // when
    const offeredModels = modelOptions(models);
    const offeredEfforts = effortOptions(efforts);

    // then
    expect(offeredModels.map((option) => [option.value, option.label])).toEqual([
      ['', 'Default (claude-haiku-5-5)'],
      ['claude-haiku-5-5', 'claude-haiku-5-5'],
      ['claude-opus-5-5', 'claude-opus-5-5'],
    ]);
    expect(offeredEfforts.map((option) => option.value)).toEqual(['', 'low', 'high']);
  });
});

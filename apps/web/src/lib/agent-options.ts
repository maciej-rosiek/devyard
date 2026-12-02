interface AgentOption {
  value: string;
  label: string;
}

const DEFAULT_CHOICE = '';

function listed(values: string[]): AgentOption[] {
  return values.map((value) => ({ value, label: value }));
}

export function modelOptions(models: string[]): AgentOption[] {
  const defaultModel = models[0];
  return [{ value: DEFAULT_CHOICE, label: defaultModel === undefined ? 'Default' : `Default (${defaultModel})` }, ...listed(models)];
}

export function effortOptions(efforts: string[]): AgentOption[] {
  return [{ value: DEFAULT_CHOICE, label: 'Default' }, ...listed(efforts)];
}

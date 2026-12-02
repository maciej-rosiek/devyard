export interface NotifierMessage {
  itemKey: string;
  itemTitle: string;
  text: string;
  url: string;
}

export interface Notifier {
  send(message: NotifierMessage): Promise<void>;
}

export interface NotifierContext {
  env: Readonly<Record<string, string | undefined>>;
  fetch: typeof fetch;
}

export interface NotifierAdapter {
  kind: string;
  configError(config: Record<string, unknown>): string | undefined;
  create(config: Record<string, unknown>, context: NotifierContext): Notifier;
}

import { z } from 'zod';
import type { NotifierAdapter, NotifierMessage } from '../ports/notifier.ts';

const configSchema = z.object({ webhookEnv: z.string().min(1) });

function textOf({ itemKey, itemTitle, text, url }: NotifierMessage): string {
  const key = url === '' ? `*${itemKey}*` : `*<${url}|${itemKey}>*`;
  return `${key} ${itemTitle}: ${text}`;
}

export const slackNotifier: NotifierAdapter = {
  kind: 'slack',
  configError(config) {
    const parsed = configSchema.safeParse(config);
    return parsed.success ? undefined : `slack: ${parsed.error.issues.map((issue) => `${issue.path.join('.')}: ${issue.message}`).join('; ')}`;
  },
  create(config, { env, fetch }) {
    const { webhookEnv } = configSchema.parse(config);
    return {
      async send(message) {
        const webhook = env[webhookEnv];
        if (webhook === undefined || webhook === '') {
          throw new Error(`the environment variable ${webhookEnv} of the Slack notifier is not set`);
        }
        const response = await fetch(webhook, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ text: textOf(message) }),
        });
        if (!response.ok) {
          throw new Error(`Slack answered ${response.status}: ${(await response.text()).slice(0, 200)}`);
        }
      },
    };
  },
};

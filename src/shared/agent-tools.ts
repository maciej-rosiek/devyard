import { z } from 'zod';
import type { AgentTools, McpOAuth } from '../domain/agent-tools.ts';
import { providerTokenSchema } from './declared-provider.ts';

const oauthSchema: z.ZodType<McpOAuth> = z.object({
  clientId: z.string(),
  clientSecret: providerTokenSchema,
  callbackPort: z.number(),
  scope: z.string(),
});

const shared = { name: z.string(), token: providerTokenSchema, tools: z.array(z.string()) };

export const agentToolsSchema: z.ZodType<AgentTools> = z.object({
  mcpServers: z.array(
    z.discriminatedUnion('transport', [
      z.object({
        ...shared,
        transport: z.literal('stdio'),
        command: z.string(),
        args: z.array(z.string()),
        env: z.record(z.string(), z.string()),
        tokenEnv: z.string(),
      }),
      z.object({
        ...shared,
        transport: z.literal('http'),
        url: z.string(),
        headers: z.record(z.string(), z.string()),
        tokenHeader: z.string(),
        oauth: oauthSchema.nullable().default(null),
      }),
    ]),
  ),
  skills: z.array(z.string()),
});

import { createHash } from 'node:crypto';
import type { ImageContent, TextContent } from '@earendil-works/pi-ai';
import { defineTool } from '@earendil-works/pi-durable';
import type { ToolExecutionResult, ToolRegistration } from '@earendil-works/pi-durable';
import type { Client } from '@modelcontextprotocol/sdk/client/index.js';
import type { ContentBlock, Tool } from '@modelcontextprotocol/sdk/types.js';

const TOOL_NAME_LIMIT = 50;
const HASH_LENGTH = 8;
const TOOL_TIMEOUT_MS = 10 * 60_000;

type CallToolAnswer = Awaited<ReturnType<Client['callTool']>>;

export function mcpToolName(server: string, tool: string): string {
  const name = `mcp__${server}__${tool.replace(/[^A-Za-z0-9_-]/g, '_')}`;
  if (name.length <= TOOL_NAME_LIMIT) {
    return name;
  }
  const hash = createHash('sha256').update(name).digest('hex').slice(0, HASH_LENGTH);
  return `${name.slice(0, TOOL_NAME_LIMIT - HASH_LENGTH - 1)}_${hash}`;
}

export function mcpTool(server: string, client: Client, tool: Tool): ToolRegistration {
  return defineTool({
    name: mcpToolName(server, tool.name),
    description: tool.description ?? tool.title ?? tool.name,
    parameters: tool.inputSchema,
    deferred: true,
    execute: async (args, _api, context) =>
      outputOf(
        await client.callTool({ name: tool.name, arguments: argumentsOf(args) }, undefined, {
          signal: context.abortSignal,
          timeout: TOOL_TIMEOUT_MS,
          resetTimeoutOnProgress: true,
        }),
      ),
  });
}

function argumentsOf(args: unknown): Record<string, unknown> {
  return typeof args === 'object' && args !== null && !Array.isArray(args) ? Object.fromEntries(Object.entries(args)) : {};
}

function outputOf(answer: CallToolAnswer): ToolExecutionResult {
  if (!('content' in answer) || !Array.isArray(answer.content)) {
    return { output: [{ type: 'text', text: JSON.stringify(answer.toolResult ?? null) }] };
  }
  const output = answer.content.map(contentOf);
  const structured = answer.structuredContent === undefined ? [] : [text(JSON.stringify(answer.structuredContent))];
  return { output: output.length === 0 ? structured : output, isError: answer.isError === true };
}

function contentOf(block: ContentBlock): TextContent | ImageContent {
  switch (block.type) {
    case 'text':
      return text(block.text);
    case 'image':
      return { type: 'image', data: block.data, mimeType: block.mimeType };
    case 'audio':
      return text(`[audio, ${block.mimeType}, not shown]`);
    case 'resource_link':
      return text(`${block.name}: ${block.uri}`);
    case 'resource':
      return 'text' in block.resource
        ? text(block.resource.text)
        : text(`[${block.resource.uri}, ${block.resource.mimeType ?? 'binary'}, not shown]`);
  }
}

function text(value: string): TextContent {
  return { type: 'text', text: value };
}

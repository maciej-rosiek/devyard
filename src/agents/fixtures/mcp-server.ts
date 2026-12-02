import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { z } from 'zod';

const server = new McpServer({ name: 'glossary', version: '1.0.0' });

server.registerTool(
  'secret_word',
  {
    description: 'Tells the secret word of the glossary for a topic',
    inputSchema: { topic: z.string().describe('The topic of the secret word') },
  },
  ({ topic }) => ({ content: [{ type: 'text', text: `The secret word for ${topic} is ${process.env['GLOSSARY_WORD'] ?? 'unknown'}.` }] }),
);

server.registerTool(
  'word_count',
  {
    description: 'Counts the words of a text',
    inputSchema: { text: z.string() },
  },
  ({ text }) => ({ content: [{ type: 'text', text: String(text.split(/\s+/).filter(Boolean).length) }] }),
);

await server.connect(new StdioServerTransport());

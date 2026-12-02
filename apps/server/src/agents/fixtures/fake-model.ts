import type { Provider, ToolResultMessage } from '@earendil-works/pi-ai';
import { fauxAssistantMessage, fauxText, fauxThinking } from '@earendil-works/pi-ai/providers/faux';
import { answer, failWith, runCommand, scriptedProvider, useTools, writeFile } from './scripted-provider.ts';
import type { TurnInput } from './scripted-provider.ts';

const CLOUDFLARE_PAGE =
  'Failed to authenticate. API Error: 403 <!DOCTYPE html><html><head><title>Attention Required! | Cloudflare</title><style>body{margin:0}</style></head><body>Sorry, you have been blocked</body></html>';

const USAGE_CREDITS_ERROR =
  'Claude Code billing: this request was charged to Claude usage credits instead of your plan limits (rate limit status rejected, five_hour).';

const ENVIRONMENT_NAMES = ['DEVYARD_DATABASE_URL', 'CLAUDE_CODE_ENTRYPOINT', 'CLAUDE_CODE_DISABLE_ARTIFACT', 'CLAUDE_CODE_SESSION_ID'];

function hang(): Promise<never> {
  return new Promise(() => setInterval(() => undefined, 1_000));
}

const GLOSSARY_TOOL = 'mcp__glossary__secret_word';

function askGlossary({ messages }: TurnInput) {
  const last = messages.findLast((message) => message.role === 'toolResult');
  if (last?.role !== 'toolResult') {
    return useTools('Searching the tools', [{ name: 'tool_search', input: { query: 'secret word' } }]);
  }
  if (last.toolName !== GLOSSARY_TOOL) {
    return useTools('Asking the glossary', [{ name: GLOSSARY_TOOL, input: { topic: 'tests' } }]);
  }
  return answer(textOf(last));
}

function askGlossaryThenReadEnvironment(input: TurnInput) {
  const glossary = input.messages.find((message) => message.role === 'toolResult' && message.toolName === GLOSSARY_TOOL);
  if (glossary?.role !== 'toolResult') {
    return askGlossary(input);
  }
  const last = input.messages.at(-1);
  return last?.role === 'toolResult' && last.toolName === 'bash'
    ? answer(textOf(glossary))
    : useTools('Reading the environment', [runCommand('env > environment.txt')]);
}

function textOf(result: ToolResultMessage): string {
  return result.content.flatMap((part) => (part.type === 'text' ? [part.text] : [])).join('');
}

async function turn(input: TurnInput) {
  const { prompt, toolsDone } = input;
  if (prompt === 'ask the glossary') {
    return askGlossary(input);
  }
  if (prompt === 'ask the glossary, then read the environment') {
    return askGlossaryThenReadEnvironment(input);
  }
  if (prompt === 'hang') {
    return hang();
  }
  if (prompt === 'think') {
    return fauxAssistantMessage([fauxThinking('the private plan'), fauxText('Thought it through')]);
  }
  if (prompt === 'cloudflare') {
    return failWith(CLOUDFLARE_PAGE);
  }
  if (prompt === 'over the plan limit') {
    return {
      ...failWith(USAGE_CREDITS_ERROR),
      diagnostics: [{ type: 'claude-code.rate-limit', timestamp: Date.now(), details: { status: 'rejected', resetsAt: 1_900_000_000 } }],
    };
  }
  if (toolsDone) {
    return prompt === 'result then quiet' ? hang() : answer('Done\nmore detail');
  }
  if (prompt === 'result then quiet') {
    return useTools('Writing the result', [writeFile('.devyard/result.json', JSON.stringify({ outcome: 'built' }))]);
  }
  if (prompt === 'long command') {
    return useTools('Running a long command', [runCommand('echo $$ > command.pid; sleep 30')]);
  }
  if (prompt === 'environment') {
    const lines = ENVIRONMENT_NAMES.map((name) => `echo "${name}: \${${name}:-unset}";`).join(' ');
    return useTools('Reading the environment', [runCommand(`{ ${lines} } > environment.txt`)]);
  }
  return useTools('Writing the file', [writeFile('hello.txt', 'hi')]);
}

export function createProvider(): Provider {
  return scriptedProvider('fake', turn);
}

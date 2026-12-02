import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { AssistantMessage } from '@earendil-works/pi-ai';
import { actingProvider, failWith } from '../../agents/fixtures/scripted-provider.ts';

const contractDir = join(process.cwd(), '.devyard');
const PLAN_LIMIT_ERROR =
  'Claude Code billing: this request was charged to Claude usage credits instead of your plan limits (rate limit status rejected).';

function writeResult(outcome: string, fields: Record<string, unknown> = {}): void {
  writeFileSync(
    join(contractDir, 'result.json'),
    JSON.stringify({
      outcome,
      summary: [`fake agent: ${outcome}`],
      reviewPoints: [],
      reason: '',
      expectedRounds: 0,
      questions: 0,
      ...fields,
    }),
  );
}

function act(prompt: string): AssistantMessage | undefined {
  const personAnswered = readFileSync(join(contractDir, 'thread.md'), 'utf8').includes('(person)');
  const item = readFileSync(join(contractDir, 'item.md'), 'utf8');
  if (item.includes('login fails once') && !existsSync('login-failed.txt')) {
    writeFileSync('login-failed.txt', 'once');
    return failWith('Invalid API key. Please run /login');
  }
  if (item.includes('rate-limited once') && !existsSync('rate-limited.txt')) {
    writeFileSync('rate-limited.txt', 'once');
    return failWith(PLAN_LIMIT_ERROR);
  }
  if (prompt.startsWith('review')) {
    writeResult('reviewed', {
      reviewPoints: ['[should] The test does not cover a site without a name.'],
    });
  } else if (prompt.startsWith('publish')) {
    const evidence = readFileSync(join(contractDir, 'evidence', '01-header.png'), 'utf8');
    writeFileSync(join(contractDir, 'message.md'), `acme-web: https://github.com/example/acme-web/pull/1 with ${evidence}`);
    writeResult('published');
  } else if (prompt.startsWith('build')) {
    writeFileSync('built.txt', 'built');
    mkdirSync(join(contractDir, 'evidence'), { recursive: true });
    writeFileSync(join(contractDir, 'evidence', '01-header.png'), 'png');
    writeFileSync(join(contractDir, 'message.md'), 'The change is built.');
    writeResult('built', { reviewPoints: ['Check the header on a small screen.'] });
  } else if (!personAnswered) {
    writeFileSync(join(contractDir, 'message.md'), '**Q1. Which site?**');
    writeFileSync(
      join(contractDir, 'questions.json'),
      JSON.stringify([
        {
          id: 'Q1',
          title: 'Which site',
          question: 'Which site does the header show?',
          options: [
            { key: 'a', text: 'The site of the sign-in.' },
            { key: 'b', text: 'The site of the report.' },
          ],
          recommended: 'a',
          confidence: 0.7,
          why: 'The user works at the site of the sign-in.',
        },
      ]),
    );
    writeResult('needs-input', { expectedRounds: 1, questions: 1 });
  } else {
    writeFileSync(join(contractDir, 'message.md'), 'The spec is ready.');
    writeResult('spec-ready', {
      title: 'Show the site of the sign-in in the report header',
      repositories: ['acme-web'],
    });
  }
  return undefined;
}

export function createProvider() {
  return actingProvider('fake-agent', act);
}

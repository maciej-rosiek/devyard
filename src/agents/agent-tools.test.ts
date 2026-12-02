import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it, vi } from 'vite-plus/test';
import { LOGINS_FILE_VARIABLE } from '../credentials/index.ts';
import { workerVariablesOf } from '../domain/agent-tools.ts';
import type { AgentTools, McpServer } from '../domain/agent-tools.ts';
import { hostedAgent } from './hosted-agent.ts';
import { jsonEvents } from './log-file.ts';
import { scriptedProfile } from './fixtures/scripted-profile.ts';
import { discoveredSkills, skillsPrompt } from './pi-worker/skills.ts';
import { TEST_PROVIDERS_VARIABLE } from './pi-worker/providers.ts';

vi.stubEnv(TEST_PROVIDERS_VARIABLE, fileURLToPath(new URL('./fixtures/fake-model.ts', import.meta.url)));

const glossaryServer: McpServer = {
  name: 'glossary',
  transport: 'stdio',
  command: process.execPath,
  args: [fileURLToPath(new URL('./fixtures/mcp-server.ts', import.meta.url))],
  env: { GLOSSARY_WORD: '${TEST_GLOSSARY_WORD}' },
  tokenEnv: '',
  token: { kind: 'none' },
  tools: [],
};

function writeSkill(folder: string, name: string, description: string): void {
  mkdirSync(folder, { recursive: true });
  writeFileSync(join(folder, 'SKILL.md'), `---\nname: ${name}\ndescription: ${description}\n---\n\nThe steps.\n`);
}

describe('the tools of a team for its agents', () => {
  it('gives the agent the tools of an MCP server, which it loads with tool_search and calls', async () => {
    // given
    vi.stubEnv('TEST_GLOSSARY_WORD', 'marigold');
    const dir = mkdtempSync(join(tmpdir(), 'devyard-mcp-'));
    const profile = { ...scriptedProfile('fake'), default: { model: 'fake-model', effort: '' }, tools: { mcpServers: [glossaryServer], skills: [] } };
    const logFile = join(dir, 'steps', 'agent.log');

    // when
    const result = await hostedAgent.run({
      profile,
      model: 'fake-model',
      effort: '',
      workingDir: dir,
      prompt: 'ask the glossary',
      logFile,
      timeoutMs: 30_000,
      onOutput: () => undefined,
    });

    // then
    expect(result).toMatchObject({ exitCode: 0, failure: null });
    const lines = jsonEvents(readFileSync(logFile, 'utf8'));
    expect(lines).toContainEqual({ type: 'tool', name: 'mcp__glossary__secret_word', input: { topic: 'tests' } });
    expect(lines).toContainEqual({ type: 'message', text: 'The secret word for tests is marigold.' });
  });

  it('keeps the variables of the worker out of the environment of the tools of the agent, while the MCP server gets its token', async () => {
    // given
    vi.stubEnv('TEST_GLOSSARY_TOKEN', 'juniper');
    const dir = mkdtempSync(join(tmpdir(), 'devyard-worker-variables-'));
    vi.stubEnv(LOGINS_FILE_VARIABLE, join(dir, 'provider-logins.json'));
    const server: McpServer = { ...glossaryServer, env: {}, token: { kind: 'env', env: 'TEST_GLOSSARY_TOKEN' }, tokenEnv: 'GLOSSARY_WORD' };
    const tools: AgentTools = { mcpServers: [server], skills: [] };
    const profile = {
      ...scriptedProfile('fake'),
      default: { model: 'fake-model', effort: '' },
      tools,
      workerVariables: workerVariablesOf([], tools, []),
    };
    const logFile = join(dir, 'steps', 'agent.log');

    // when
    const result = await hostedAgent.run({
      profile,
      model: 'fake-model',
      effort: '',
      workingDir: dir,
      prompt: 'ask the glossary, then read the environment',
      logFile,
      timeoutMs: 30_000,
      onOutput: () => undefined,
    });

    // then
    expect(result).toMatchObject({ exitCode: 0, failure: null });
    expect(jsonEvents(readFileSync(logFile, 'utf8'))).toContainEqual({ type: 'message', text: 'The secret word for tests is juniper.' });
    const environment = readFileSync(join(dir, 'environment.txt'), 'utf8');
    expect(environment).toContain('PATH=');
    expect(environment).not.toContain('TEST_GLOSSARY_TOKEN');
    expect(environment).not.toContain('juniper');
    expect(environment).not.toContain(LOGINS_FILE_VARIABLE);
  });

  it('lists the skills of the team and of the repositories of the worktree in the prompt', () => {
    // given
    const teamSkills = mkdtempSync(join(tmpdir(), 'devyard-skills-'));
    const worktree = mkdtempSync(join(tmpdir(), 'devyard-worktree-'));
    writeSkill(join(teamSkills, 'release-notes'), 'release-notes', 'Writes the release notes of a change');
    writeSkill(join(worktree, 'repos', 'web', '.claude', 'skills', 'migrations'), 'migrations', 'Adds a database migration');

    // when
    const prompt = skillsPrompt(discoveredSkills([teamSkills], worktree, () => undefined));

    // then
    expect(prompt).toContain(`- release-notes: Writes the release notes of a change (${join(teamSkills, 'release-notes', 'SKILL.md')})`);
    expect(prompt).toContain(
      `- migrations: Adds a database migration (${join(worktree, 'repos', 'web', '.claude', 'skills', 'migrations', 'SKILL.md')})`,
    );
  });
});

import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join, relative } from 'node:path';
import type { PromptProposal, PromptTuningSettings } from '../domain/prompt-tuning.ts';
import { outputOf, run } from '../shared/command.ts';
import type { CodeHost } from '../ports/code-host.ts';
import { promptHashOf } from '../shared/prompt.ts';

export type ApplyResult = { state: 'applied'; pullRequestUrl: string; note: string } | { state: 'superseded'; note: string };

const CHANGED_PROMPT = 'The prompt changed after the proposal was made.';

export function currentPrompt(promptRoot: string, promptFile: string): string | undefined {
  const file = join(promptRoot, promptFile);
  return existsSync(file) ? readFileSync(file, 'utf8') : undefined;
}

export function isStale(proposal: PromptProposal, promptRoot: string): boolean {
  const content = currentPrompt(promptRoot, proposal.promptFile);
  return content === undefined || promptHashOf(content) !== proposal.baseHash;
}

function writeInPlace(proposal: PromptProposal, promptRoot: string): ApplyResult {
  writeFileSync(join(promptRoot, proposal.promptFile), proposal.newContent);
  return { state: 'applied', pullRequestUrl: '', note: `Devyard wrote ${proposal.promptFile}.` };
}

async function baseWithPrompt(repositoryDir: string, path: string, baseHash: string): Promise<string | undefined> {
  const defaultRef = (await outputOf('git', ['-C', repositoryDir, 'symbolic-ref', '--short', 'refs/remotes/origin/HEAD'])) || 'origin/main';
  const upstream = await outputOf('git', ['-C', repositoryDir, 'rev-parse', '--abbrev-ref', '--symbolic-full-name', '@{upstream}']);
  for (const ref of [defaultRef, upstream].filter((candidate) => candidate.startsWith('origin/'))) {
    const content = await outputOf('git', ['-C', repositoryDir, 'show', `${ref}:${path}`]);
    if (content !== '' && promptHashOf(`${content}\n`) === baseHash) {
      return ref;
    }
    if (content !== '' && promptHashOf(content) === baseHash) {
      return ref;
    }
  }
  return undefined;
}

async function openPullRequest(
  proposal: PromptProposal,
  promptRoot: string,
  settings: PromptTuningSettings,
  codeHost: CodeHost,
): Promise<ApplyResult> {
  const repositoryDir = (await run('git', ['-C', promptRoot, 'rev-parse', '--show-toplevel'])).trim();
  const path = relative(repositoryDir, join(promptRoot, proposal.promptFile));
  await run('git', ['-C', repositoryDir, 'fetch', '--quiet', 'origin']);
  const base = await baseWithPrompt(repositoryDir, path, proposal.baseHash);
  if (base === undefined) {
    return { state: 'superseded', note: `No branch of origin has ${path} as the proposal saw it.` };
  }
  const branch = `${settings.branchPrefix}${basename(proposal.promptFile, '.md')}-${proposal.id.slice(0, 8)}`;
  const worktree = mkdtempSync(join(tmpdir(), 'devyard-prompt-'));
  rmSync(worktree, { recursive: true, force: true });
  await run('git', ['-C', repositoryDir, 'worktree', 'add', '--quiet', '-b', branch, worktree, base]);
  try {
    writeFileSync(join(worktree, path), proposal.newContent);
    await run('git', ['-C', worktree, 'add', path]);
    await run('git', ['-C', worktree, 'commit', '--quiet', '-m', `Tune the prompt ${proposal.promptFile}\n\n${proposal.rationale}`]);
    await run('git', ['-C', worktree, 'push', '--quiet', '-u', 'origin', branch]);
    const remoteUrl = (await run('git', ['-C', worktree, 'remote', 'get-url', 'origin'])).trim();
    const pullRequestUrl = await codeHost.openDraftPullRequest({
      remoteUrl,
      head: branch,
      base: base.slice('origin/'.length),
      title: `Tune the prompt ${proposal.promptFile}`,
      body: [
        proposal.rationale,
        '',
        `Expected effect: ${proposal.expectedEffect}`,
        '',
        `Devyard proposed this change from ${proposal.evidence.length} scored runs.`,
      ].join('\n'),
    });
    return { state: 'applied', pullRequestUrl, note: `Devyard opened a draft pull request from ${branch}.` };
  } finally {
    await run('git', ['-C', repositoryDir, 'worktree', 'remove', '--force', worktree]).catch(() => undefined);
    await run('git', ['-C', repositoryDir, 'branch', '-D', branch]).catch(() => undefined);
  }
}

export async function applyProposal(
  proposal: PromptProposal,
  promptRoot: string,
  settings: PromptTuningSettings,
  codeHost: CodeHost,
): Promise<ApplyResult> {
  if (isStale(proposal, promptRoot)) {
    return { state: 'superseded', note: CHANGED_PROMPT };
  }
  return settings.apply === 'write' ? writeInPlace(proposal, promptRoot) : openPullRequest(proposal, promptRoot, settings, codeHost);
}

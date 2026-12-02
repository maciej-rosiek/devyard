import { writeFileSync } from 'node:fs';
import type { AgentRun } from '../ports/runtime.ts';
import type { CommandLine } from '../ports/sandbox.ts';
import { agentToolsArgs, declaredProviderArgs, devyardWorkerArgs, workerVariablesArgs } from '../shared/devyard-worker.ts';

const PROMPT_FILE_SUFFIX = '.prompt.md';

export type WorkerStart = Pick<AgentRun, 'profile' | 'model' | 'effort' | 'prompt' | 'promptFile' | 'resumeSession' | 'logFile'>;

export function workerCommandLine(
  { profile, model, effort, prompt, promptFile: keptPromptFile, resumeSession, logFile }: WorkerStart,
  hostArgs: string[] = [],
): CommandLine {
  const promptFile = keptPromptFile ?? `${logFile}${PROMPT_FILE_SUFFIX}`;
  writeFileSync(promptFile, prompt);
  return {
    program: process.execPath,
    args: devyardWorkerArgs([
      '--provider',
      profile.provider,
      '--model',
      model,
      '--prompt-file',
      promptFile,
      ...(effort === '' ? [] : ['--effort', effort]),
      ...(model === profile.default.model ? [] : ['--fallback-model', profile.default.model]),
      ...declaredProviderArgs(profile.declaredProvider),
      ...agentToolsArgs(profile.tools),
      ...workerVariablesArgs(profile.workerVariables),
      ...(resumeSession === undefined || resumeSession === '' ? [] : ['--session', resumeSession]),
      ...hostArgs,
    ]),
  };
}

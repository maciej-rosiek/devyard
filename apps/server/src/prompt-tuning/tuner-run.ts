import { existsSync, readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import type { ProposalReport } from '../domain/prompt-tuning.ts';
import type { ChosenAgent } from '../ports/runtime.ts';
import { PROPOSAL_FILE } from './inputs.ts';
import { proposalReportSchema } from './schemas.ts';

export async function runTuner(agent: ChosenAgent, dir: string, prompt: string, signal: AbortSignal): Promise<ProposalReport | undefined> {
  const file = join(dir, PROPOSAL_FILE);
  rmSync(file, { force: true });
  await agent.runtime.run({
    profile: agent.profile,
    model: agent.model,
    effort: agent.effort,
    workingDir: dir,
    prompt,
    logFile: join(dir, 'agent.log'),
    timeoutMs: agent.timeoutMs,
    onOutput: () => undefined,
    signal,
    finishedWhen: { resultFile: file, quietMs: agent.quietAfterResultMs },
  });
  if (!existsSync(file)) {
    return undefined;
  }
  const parsed = proposalReportSchema.safeParse(JSON.parse(readFileSync(file, 'utf8')));
  if (!parsed.success) {
    throw new Error(`${PROPOSAL_FILE} does not match its schema: ${parsed.error.message}`);
  }
  return parsed.data;
}

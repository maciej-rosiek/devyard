import { existsSync, readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import type { ScoreReport } from '../domain/scores.ts';
import type { AgentRunResult, ChosenAgent } from '../ports/runtime.ts';
import { SCORE_FILE } from './inputs.ts';
import { scoreReportSchema } from './schemas.ts';

export interface ScorerRun {
  agent: ChosenAgent;
  dir: string;
  prompt: string;
  signal: AbortSignal;
}

export interface ScorerOutcome {
  report: ScoreReport;
  run: AgentRunResult;
}

export function readScoreReportFile(file: string, name: string): ScoreReport {
  if (!existsSync(file)) {
    throw new Error(`the scorer wrote no ${name}`);
  }
  const parsed = scoreReportSchema.safeParse(JSON.parse(readFileSync(file, 'utf8')));
  if (!parsed.success) {
    throw new Error(`${name} does not match its schema: ${parsed.error.message}`);
  }
  return parsed.data;
}

export function readScoreReport(dir: string): ScoreReport {
  return readScoreReportFile(join(dir, SCORE_FILE), SCORE_FILE);
}

export function runScorerAgent({ agent, dir, prompt, signal }: ScorerRun, resultFile: string): Promise<AgentRunResult> {
  return agent.runtime.run({
    profile: agent.profile,
    model: agent.model,
    effort: agent.effort,
    workingDir: dir,
    prompt,
    logFile: join(dir, 'agent.log'),
    timeoutMs: agent.timeoutMs,
    onOutput: () => undefined,
    signal,
    finishedWhen: { resultFile, quietMs: agent.quietAfterResultMs },
  });
}

export async function runScorer(scorerRun: ScorerRun): Promise<ScorerOutcome> {
  rmSync(join(scorerRun.dir, SCORE_FILE), { force: true });
  const run = await runScorerAgent(scorerRun, join(scorerRun.dir, SCORE_FILE));
  return { report: readScoreReport(scorerRun.dir), run };
}

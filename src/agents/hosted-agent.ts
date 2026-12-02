import type { AgentRun, AgentRunResult, AgentRuntime, ModelUsage } from '../ports/runtime.ts';
import type { AgentSession } from '../ports/session.ts';
import { activityOfLog } from './activity.ts';
import { logHead, logText, sessionIdOf } from './log-file.ts';
import { pricedByReport } from './log-report.ts';
import { runAgentProcess } from './process.ts';
import { runSessionStep } from './session-step.ts';
import { workerLog } from './worker-log.ts';
import { workerSession } from './worker-session.ts';

const SESSION_HEAD_BYTES = 256 * 1024;

const run = async (request: AgentRun): Promise<AgentRunResult> => priced(await runAgentProcess(request, workerLog));

export const hostedAgent: AgentRuntime = {
  kind: workerSession.kind,
  run,
  runSession: async (request, turns) =>
    request.adopt && !workerSession.hosted(request.logFile) ? run(request) : priced(await runSessionStep(workerSession, workerLog, request, turns)),
  activity: (logFile) => activityOfLog(logFile, workerLog.describe),
  sessionOf: (logFile) => sessionIdOf(logHead(logFile, SESSION_HEAD_BYTES), workerLog.sessionKeys),
  usageOfLog: (logFile) => {
    const { usage, turns } = workerLog.report(logText(logFile));
    return { usage: usage.map(pricedByReport), turns };
  },
};

export function sessionFor(kind: string): AgentSession | null {
  return kind === workerSession.kind ? workerSession : null;
}

function priced(result: Omit<AgentRunResult, 'usage'> & { usage: ModelUsage[] }): AgentRunResult {
  return { ...result, usage: result.usage.map(pricedByReport) };
}

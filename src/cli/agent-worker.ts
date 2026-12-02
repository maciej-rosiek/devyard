import { errorMessage } from '../shared/errors.ts';
import { agentWorkerCommand } from './agent-worker-command.ts';

process.exit(
  await agentWorkerCommand(process.argv.slice(2)).catch((error: unknown) => {
    console.error(errorMessage(error));
    return 1;
  }),
);

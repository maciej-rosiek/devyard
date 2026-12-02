const DEVYARD_SETTING_PREFIX = 'DEVYARD_';
const DEVYARD_ENTRYPOINT = 'devyard';
const CLAUDE_ENTRYPOINT = 'CLAUDE_CODE_ENTRYPOINT';
const CLAUDE_DISABLE_ARTIFACT = 'CLAUDE_CODE_DISABLE_ARTIFACT';
const CLAUDE_SESSION_MARKER = 'CLAUDECODE';
const CLAUDE_SESSION_VARIABLES = new Set([
  CLAUDE_SESSION_MARKER,
  'CLAUDE_CODE_SESSION_ID',
  'CLAUDE_CODE_HOST_SESSION_ID',
  'CLAUDE_CODE_CHILD_SESSION',
  'CLAUDE_CODE_SESSION_ATTENDED',
  'CLAUDE_CODE_MESSAGING_SOCKET',
  'CLAUDE_CODE_MESSAGING_TOKEN',
  'CLAUDE_CODE_EXECPATH',
  'CLAUDE_CODE_DESKTOP_APP_VERSION',
  'CLAUDE_EFFORT',
  'CLAUDE_PID',
  'CLAUDE_AGENT_SDK_VERSION',
]);

export function claudeSettings(): Record<string, string> {
  const startedInClaudeSession = process.env[CLAUDE_SESSION_MARKER] !== undefined;
  return {
    [CLAUDE_ENTRYPOINT]: startedInClaudeSession ? DEVYARD_ENTRYPOINT : (process.env[CLAUDE_ENTRYPOINT] ?? DEVYARD_ENTRYPOINT),
    [CLAUDE_DISABLE_ARTIFACT]: process.env[CLAUDE_DISABLE_ARTIFACT] ?? '1',
  };
}

export function childEnvironment(): NodeJS.ProcessEnv {
  const inherited = Object.entries(process.env).filter(([name]) => !name.startsWith(DEVYARD_SETTING_PREFIX) && !CLAUDE_SESSION_VARIABLES.has(name));
  return { ...Object.fromEntries(inherited), ...claudeSettings() };
}

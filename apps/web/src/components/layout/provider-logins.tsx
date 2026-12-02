import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import type { ProviderLoginState, SettingsResponse } from '@devyard/server/api/contract.ts';
import { teamKey, useMcpServerLogin, useProviderLogin, useTeamMutation, useTeamRef } from '../../api/queries.ts';
import { Button } from '../ui/button.tsx';
import { ErrorText, TextInput } from '../ui/field.tsx';

type ProfileView = SettingsResponse['profiles'][number];
type McpServerView = SettingsResponse['mcpServers'][number];

interface LoginRowProps {
  label: ReactNode;
  login: ProviderLoginState | undefined;
  starting: boolean;
  startError: unknown;
  onLogIn: () => void;
  children?: ReactNode;
}

function LoginRow({ label, login, starting, startError, onLogIn, children }: LoginRowProps) {
  const team = useTeamRef();
  const queryClient = useQueryClient();
  const state = login?.state ?? 'none';

  useEffect(() => {
    if (state === 'done') void queryClient.invalidateQueries({ queryKey: [...teamKey(team), 'settings'] });
  }, [state, queryClient, team]);

  return (
    <div className="flex flex-col gap-2 px-3 py-2 text-xs not-last:border-b not-last:border-border">
      <div className="flex items-center gap-2">
        <div className="min-w-0 flex-1">{label}</div>
        {children}
        <Button disabled={starting || state === 'waiting'} onClick={onLogIn}>
          Log in
        </Button>
      </div>
      {login?.state === 'waiting' ? (
        <div>
          Open{' '}
          <a href={login.url} target="_blank" rel="noreferrer" className="text-accent underline">
            {login.url}
          </a>
          {login.code === '' ? null : (
            <>
              {' '}
              and enter the code <span className="font-mono font-semibold">{login.code}</span>
            </>
          )}
          . This dialog updates once the login is confirmed.
        </div>
      ) : null}
      {login?.state === 'failed' ? <p className="text-danger">{login.error}</p> : null}
      <ErrorText error={startError} />
    </div>
  );
}

function ProviderLogin({ profile }: { profile: ProfileView }) {
  const [domain, setDomain] = useState('');
  const logIn = useTeamMutation('logIn');
  const login = useProviderLogin(profile.provider);
  return (
    <LoginRow
      label={
        <>
          <span className="font-medium">{profile.name}</span> <span className="text-muted-foreground">({profile.provider}) is not set up</span>
        </>
      }
      login={login.data}
      starting={logIn.isPending}
      startError={logIn.error}
      onLogIn={() => logIn.mutate({ params: { provider: profile.provider }, body: { domain } })}
    >
      <TextInput
        className="w-56"
        value={domain}
        onChange={(event) => setDomain(event.target.value)}
        placeholder="Enterprise domain (optional)"
        aria-label={`Enterprise domain of ${profile.provider}`}
      />
    </LoginRow>
  );
}

function McpServerLogin({ server }: { server: McpServerView }) {
  const logIn = useTeamMutation('logInToMcpServer');
  const login = useMcpServerLogin(server.name);
  return (
    <LoginRow
      label={
        <>
          <span className="font-medium">{server.name}</span> <span className="text-muted-foreground">(MCP server) has no login</span>
        </>
      }
      login={login.data}
      starting={logIn.isPending}
      startError={logIn.error}
      onLogIn={() => logIn.mutate({ params: { server: server.name }, body: {} })}
    />
  );
}

export function ProviderLogins({ settings }: { settings: SettingsResponse }) {
  const missingProfiles = settings.profiles.filter((profile) => !profile.available && profile.canLogIn);
  const missingServers = settings.mcpServers.filter((server) => !server.loggedIn);
  if (missingProfiles.length === 0 && missingServers.length === 0) return null;
  return (
    <div className="flex flex-col rounded-lg border border-border">
      {missingProfiles.map((profile) => (
        <ProviderLogin key={profile.name} profile={profile} />
      ))}
      {missingServers.map((server) => (
        <McpServerLogin key={server.name} server={server} />
      ))}
    </div>
  );
}

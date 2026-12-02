import { RESIZE_FILL } from './resizable.tsx';
import { Outlet, useParams } from '@tanstack/react-router';
import { useState, useSyncExternalStore } from 'react';
import { onFixtureModeChange, usesFixtures } from '../../api/client.ts';
import { useServerEvents } from '../../api/events.ts';
import { AgentDrawer } from './agent-drawer.tsx';
import { SettingsDialog } from './settings-dialog.tsx';
import { Sidebar } from './sidebar.tsx';

const AGENT_OPEN_KEY = 'devyard.agentOpen';

function readAgentOpen(): boolean {
  try {
    return localStorage.getItem(AGENT_OPEN_KEY) === '1';
  } catch {
    return false;
  }
}

function writeAgentOpen(open: boolean): void {
  try {
    localStorage.setItem(AGENT_OPEN_KEY, open ? '1' : '0');
  } catch {
    return;
  }
}

export function AppShell() {
  useServerEvents();
  const fixtures = useSyncExternalStore(onFixtureModeChange, usesFixtures);
  const { key } = useParams({ strict: false });
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [agentOpen, setAgentOpen] = useState(readAgentOpen);

  const toggleAgent = () => {
    writeAgentOpen(!agentOpen);
    setAgentOpen(!agentOpen);
  };

  return (
    <div className="flex h-full overflow-hidden">
      <Sidebar onOpenSettings={() => setSettingsOpen(true)} onToggleAgent={toggleAgent} agentOpen={agentOpen} fixtures={fixtures} />
      <main {...RESIZE_FILL} className="flex min-w-0 flex-1 flex-col overflow-hidden">
        <Outlet />
      </main>
      {agentOpen ? <AgentDrawer key={key ?? 'board'} itemKey={key ?? null} onClose={toggleAgent} /> : null}
      <SettingsDialog open={settingsOpen} onOpenChange={setSettingsOpen} />
    </div>
  );
}

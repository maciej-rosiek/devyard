import { useResizablePanel } from './resizable.tsx';
import { Link, useNavigate } from '@tanstack/react-router';
import {
  Activity,
  Archive,
  Bot,
  Check,
  ChevronsUpDown,
  Database,
  Inbox,
  KanbanSquare,
  LayoutDashboard,
  Moon,
  PanelLeftClose,
  PanelLeftOpen,
  Settings,
  ShieldAlert,
  Sun,
  Wand2,
} from 'lucide-react';
import type { ReactElement, ReactNode } from 'react';
import { useActivity, useInbox, useMe, useSettings, useTeamRef } from '../../api/queries.ts';
import { useBrowserNotifications } from '../../features/activity/browser-notifications.ts';
import { useUnreadTitle } from '../../features/activity/unread-title.ts';
import { cn } from '../../lib/cn.ts';
import { useTheme } from '../../lib/theme.ts';
import { unreadCount, useInboxFilter } from '../../features/inbox/inbox-filter.ts';
import { Menu, MenuItem, MenuLabel } from '../ui/menu.tsx';
import { Tooltip } from '../ui/tooltip.tsx';
import { SIDEBAR_SHORTCUT, useSidebarCollapsed } from './sidebar-collapse.ts';

const NAV_ITEM =
  'flex h-8 w-full items-center gap-2.5 rounded-md px-2 text-[13px] text-muted-foreground transition-colors hover:bg-hover hover:text-foreground [&_svg]:size-4';
const NAV_ACTIVE = 'bg-hover font-medium text-foreground';
const NAV_RAIL = 'relative w-9 justify-center px-0';
const RAIL_WIDTH = 52;

function TeamSwitcher({ collapsed }: { collapsed: boolean }) {
  const team = useTeamRef();
  const me = useMe();
  const navigate = useNavigate();
  const current = me.data?.teams.find((candidate) => candidate.organization === team.organization && candidate.team === team.team);
  const organizations = [...new Set(me.data?.teams.map((candidate) => candidate.organizationName) ?? [])];
  const initial = (current?.teamName ?? team.team)
    .replace(/^Team /, '')
    .slice(0, 1)
    .toUpperCase();

  return (
    <Menu
      trigger={
        <button
          type="button"
          aria-label={collapsed ? (current?.teamName ?? team.team) : undefined}
          className="flex h-11 w-full cursor-pointer items-center gap-2.5 rounded-md px-2 text-left hover:bg-hover"
        >
          <span className="flex size-7 shrink-0 items-center justify-center rounded-md bg-primary text-[13px] font-semibold text-primary-foreground">
            {initial}
          </span>
          {collapsed ? null : (
            <>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[11px] text-muted-foreground">{current?.organizationName ?? team.organization}</span>
                <span className="block truncate text-[13px] leading-tight font-semibold">{current?.teamName ?? team.team}</span>
              </span>
              <ChevronsUpDown className="size-3.5 text-muted-foreground" />
            </>
          )}
        </button>
      }
    >
      {organizations.map((organization) => (
        <div key={organization}>
          <MenuLabel>{organization}</MenuLabel>
          {me.data?.teams
            .filter((candidate) => candidate.organizationName === organization)
            .map((candidate) => (
              <MenuItem
                key={`${candidate.organization}/${candidate.team}`}
                onClick={() => void navigate({ to: '/$org/$team/board', params: { org: candidate.organization, team: candidate.team } })}
              >
                <span className="flex-1">{candidate.teamName}</span>
                <span className="text-[11px] text-faint-foreground">{candidate.role}</span>
                {candidate.organization === team.organization && candidate.team === team.team ? <Check /> : null}
              </MenuItem>
            ))}
        </div>
      ))}
    </Menu>
  );
}

function CountBadge({ count, collapsed }: { count: number; collapsed: boolean }) {
  return (
    <span
      className={cn(
        'min-w-5 rounded-full bg-accent px-1.5 text-center text-[11px] leading-5 font-semibold text-white',
        collapsed && 'absolute -top-1 -right-1 min-w-4 px-1 text-[10px] leading-4',
      )}
    >
      {count}
    </span>
  );
}

function RailTooltip({ collapsed, label, children }: { collapsed: boolean; label: string; children: ReactElement }) {
  return collapsed ? (
    <Tooltip content={label} side="right">
      {children}
    </Tooltip>
  ) : (
    children
  );
}

function NavLink({
  to,
  icon,
  label,
  count,
  collapsed,
}: {
  to: '/$org/$team/inbox' | '/$org/$team/board' | '/$org/$team/runs' | '/$org/$team/prompts' | '/$org/$team/dashboard' | '/$org/$team/archive';
  icon: ReactNode;
  label: string;
  count?: number;
  collapsed: boolean;
}) {
  const team = useTeamRef();
  return (
    <RailTooltip collapsed={collapsed} label={label}>
      <Link
        to={to}
        params={{ org: team.organization, team: team.team }}
        aria-label={collapsed ? label : undefined}
        className={cn(NAV_ITEM, collapsed && NAV_RAIL)}
        activeProps={{ className: NAV_ACTIVE }}
      >
        {icon}
        {collapsed ? null : <span className="flex-1">{label}</span>}
        {count ? <CountBadge count={count} collapsed={collapsed} /> : null}
      </Link>
    </RailTooltip>
  );
}

interface SidebarProps {
  onOpenSettings: () => void;
  onToggleAgent: () => void;
  agentOpen: boolean;
  fixtures: boolean;
}

export function Sidebar({ onOpenSettings, onToggleAgent, agentOpen, fixtures }: SidebarProps) {
  const { width, handle } = useResizablePanel({ id: 'sidebar', label: 'sidebar', initial: 224, min: 180, max: 360, edge: 'right' });
  const { collapsed, narrow, toggle: toggleCollapsed } = useSidebarCollapsed();
  const inbox = useInbox('new');
  const inboxFilter = useInboxFilter(inbox.data?.hiddenStatuses ?? []);
  const activity = useActivity();
  const settings = useSettings();
  useBrowserNotifications(activity.data);
  useUnreadTitle(activity.data?.unread ?? 0);
  const { theme, toggle } = useTheme();
  const iconButton =
    'flex size-8 shrink-0 cursor-pointer items-center justify-center rounded-md text-muted-foreground hover:bg-hover hover:text-foreground';

  return (
    <>
      <aside
        style={{ width: collapsed ? RAIL_WIDTH : width }}
        className={cn('flex shrink-0 flex-col border-r border-border bg-sidebar py-2', collapsed ? 'items-center px-1.5' : 'px-2')}
      >
        <TeamSwitcher collapsed={collapsed} />
        <nav className={cn('mt-3 flex flex-col gap-0.5', collapsed && 'items-center')}>
          <NavLink
            to="/$org/$team/inbox"
            icon={<Inbox />}
            label="Inbox"
            count={unreadCount(inbox.data?.entries ?? [], inboxFilter.filter)}
            collapsed={collapsed}
          />
          <NavLink to="/$org/$team/board" icon={<KanbanSquare />} label="Board" collapsed={collapsed} />
          <NavLink to="/$org/$team/runs" icon={<Activity />} label="Runs" collapsed={collapsed} />
          <NavLink to="/$org/$team/prompts" icon={<Wand2 />} label="Prompts" collapsed={collapsed} />
          <NavLink to="/$org/$team/dashboard" icon={<LayoutDashboard />} label="Dashboard" collapsed={collapsed} />
          <NavLink to="/$org/$team/archive" icon={<Archive />} label="Archive" collapsed={collapsed} />
          <RailTooltip collapsed={collapsed} label="Settings">
            <button type="button" aria-label="Settings" className={cn(NAV_ITEM, 'cursor-pointer', collapsed && NAV_RAIL)} onClick={onOpenSettings}>
              <Settings />
              {collapsed ? null : <span className="flex-1 text-left">Settings</span>}
            </button>
          </RailTooltip>
        </nav>
        <div className={cn('mt-auto flex flex-col gap-1', collapsed && 'items-center')}>
          {settings.data && settings.data.sandbox.warnings.length > 0 ? (
            <Tooltip content={settings.data.sandbox.warnings.join(' ')}>
              <div className="flex items-center gap-2 rounded-md border border-dashed border-warning/60 px-2 py-1.5 text-[11px] text-warning">
                <ShieldAlert className="size-3.5" />
                {collapsed ? null : 'Agents run unsandboxed'}
              </div>
            </Tooltip>
          ) : null}
          {fixtures ? (
            <Tooltip content="The Devyard API on port 4710 did not answer, so the page shows sample data. Actions change only this page.">
              <div className="flex items-center gap-2 rounded-md border border-dashed border-border-strong px-2 py-1.5 text-[11px] text-muted-foreground">
                <Database className="size-3.5" />
                {collapsed ? null : 'Sample data'}
              </div>
            </Tooltip>
          ) : null}
          <div className={cn('flex items-center gap-1', collapsed && 'flex-col')}>
            <RailTooltip collapsed={collapsed} label="Agent">
              <button
                type="button"
                onClick={onToggleAgent}
                aria-label="Agent"
                className={cn(NAV_ITEM, 'cursor-pointer', collapsed ? NAV_RAIL : 'flex-1', agentOpen && NAV_ACTIVE)}
                aria-pressed={agentOpen}
              >
                <Bot />
                {collapsed ? null : <span className="flex-1 text-left">Agent</span>}
              </button>
            </RailTooltip>
            <Tooltip content={theme === 'dark' ? 'Light theme' : 'Dark theme'} side={collapsed ? 'right' : 'top'}>
              <button type="button" onClick={toggle} aria-label="Switch the theme" className={iconButton}>
                {theme === 'dark' ? <Sun className="size-4" /> : <Moon className="size-4" />}
              </button>
            </Tooltip>
            {narrow ? null : (
              <Tooltip content={`${collapsed ? 'Expand' : 'Collapse'} the sidebar (${SIDEBAR_SHORTCUT})`} side={collapsed ? 'right' : 'top'}>
                <button
                  type="button"
                  onClick={toggleCollapsed}
                  aria-label={collapsed ? 'Expand the sidebar' : 'Collapse the sidebar'}
                  className={iconButton}
                >
                  {collapsed ? <PanelLeftOpen className="size-4" /> : <PanelLeftClose className="size-4" />}
                </button>
              </Tooltip>
            )}
          </div>
        </div>
      </aside>
      {collapsed ? null : handle}
    </>
  );
}

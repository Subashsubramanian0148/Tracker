import type { ProjectSummary } from '@ado-metrics/shared';
import clsx from 'clsx';
import {
  ChevronDown,
  Columns3,
  House,
  KeyRound,
  LayoutDashboard,
  ListTodo,
  LogOut,
  PanelLeft,
  ShieldCheck,
  Users,
  type LucideIcon,
} from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { Link, NavLink, useLocation, useNavigate } from 'react-router';
import { useLogout } from '../api/auth';
import { IconButton } from '../components/ui/Button';
import { Popover } from '../components/ui/Popover';
import { Select } from '../components/ui/Select';
import { Hint } from '../components/ui/Tooltip';
import { CoreWordmark, LogoMark } from '../components/ui/icons';
import { Avatar } from '../components/ui/Avatar';
import { isAdmin, useMe } from '../lib/auth';
import { Modal } from '../components/ui/Modal';
import { useToast } from '../components/ui/Toast';
import { ChangePasswordForm } from '../features/auth/ChangePasswordForm';
import { formatCompact } from '../lib/format';
import { readPref } from '../lib/prefs';
import { useMode } from './ModeSwitch';

interface SidebarProps {
  activeProjectId: string | undefined;
  summaries: ProjectSummary[] | undefined;
  onNavigate?: () => void;
  /** Wide screens only: icons-only rail. */
  collapsed?: boolean;
  onToggleCollapsed?: () => void;
}

const ITEM =
  'flex h-10 w-full items-center gap-3 rounded-xl px-3 text-left text-[16px] transition-colors';
// Active page lifts off the tinted panel as a white tile.
const ITEM_ACTIVE = 'bg-surface font-medium text-ink shadow-[0_1px_3px_rgb(0_0_0/0.08)]';
const ITEM_IDLE = 'text-ink-soft hover:bg-surface/60 hover:text-ink';
const ICON = 'size-[18px] shrink-0';

export function Sidebar({
  activeProjectId,
  summaries,
  onNavigate,
  collapsed = false,
  onToggleCollapsed,
}: SidebarProps) {
  const me = useMe();
  const mode = useMode();
  const { pathname } = useLocation();
  const navigate = useNavigate();
  // Overview and Board open the project you're in; from Home, the one you used last.
  const last = readPref('lastProject');
  const projectId = pathname.startsWith('/projects/')
    ? activeProjectId
    : (me.projects.find((p) => p.id === last)?.id ?? activeProjectId);
  const base = projectId ? `/projects/${encodeURIComponent(projectId)}` : '';
  const summary = summaries?.find((s) => s.id === projectId);

  return (
    <div className="flex h-full flex-col overflow-hidden rounded-2xl bg-sidebar">
      <div
        className={clsx(
          'flex h-16 shrink-0 items-center gap-3',
          collapsed ? 'justify-center' : 'pr-3 pl-5',
        )}
      >
        {collapsed ? (
          // Rail: only the Core mark. It also expands the sidebar, showing that icon on hover.
          onToggleCollapsed ? (
            <Hint content="Expand sidebar" side="right">
              <button
                type="button"
                onClick={onToggleCollapsed}
                aria-label="Expand sidebar"
                className="group grid size-10 place-items-center rounded-xl hover:bg-surface/60"
              >
                <LogoMark className="size-6 group-hover:hidden group-focus-visible:hidden" />
                <PanelLeft
                  aria-hidden
                  className="hidden size-4 text-muted-foreground group-hover:block group-focus-visible:block"
                  strokeWidth={1.75}
                />
              </button>
            </Hint>
          ) : (
            <Link to="/dashboard" onClick={onNavigate} aria-label="CORE by DesignFlow, home">
              <LogoMark className="size-6" />
            </Link>
          )
        ) : (
          <>
            <Link
              to="/dashboard"
              onClick={onNavigate}
              aria-label="CORE by DesignFlow, home"
              className="flex flex-1 items-center gap-3 rounded-lg"
            >
              <span className="flex min-w-0 flex-col items-start gap-1">
                <CoreWordmark className="text-lg" />
                <span className="truncate text-[10px] leading-none font-medium text-muted-foreground">
                  by DesignFlow
                </span>
              </span>
            </Link>
          </>
        )}
        {onToggleCollapsed && !collapsed ? (
          <IconButton
            label="Collapse sidebar"
            onClick={onToggleCollapsed}
            className="size-7 text-muted-foreground"
          >
            <PanelLeft aria-hidden className="size-4" strokeWidth={1.75} />
          </IconButton>
        ) : null}
      </div>

      <nav
        aria-label="Main"
        className={clsx('min-h-0 flex-1 overflow-y-auto pb-3', collapsed ? 'px-3' : 'px-3')}
      >
        <ul className="space-y-1">
          {mode === 'tasks' ? (
            <>
              <SideLink
                to="/tasks/mine"
                icon={ListTodo}
                collapsed={collapsed}
                onNavigate={onNavigate}
              >
                My tasks
              </SideLink>
              <SideLink to="/tasks/team" icon={Users} collapsed={collapsed} onNavigate={onNavigate}>
                Team
              </SideLink>
            </>
          ) : null}

          {mode === 'metrics' ? (
            <SideLink to="/dashboard" icon={House} collapsed={collapsed} onNavigate={onNavigate}>
              Home
            </SideLink>
          ) : null}

          {mode === 'metrics' && projectId ? (
            <>
              {me.projects.length > 1 && !collapsed ? (
                <li className="px-1 pt-4 pb-1">
                  <Select
                    label="Project"
                    value={projectId}
                    onChange={(id) => {
                      navigate(`/projects/${encodeURIComponent(id)}/overview`);
                      onNavigate?.();
                    }}
                    options={me.projects.map((p) => ({ value: p.id, label: p.name }))}
                  />
                </li>
              ) : null}
              <SideLink
                to={`${base}/overview`}
                icon={LayoutDashboard}
                collapsed={collapsed}
                onNavigate={onNavigate}
              >
                Overview
              </SideLink>
              <SideLink
                to={`${base}/board`}
                icon={Columns3}
                collapsed={collapsed}
                active={
                  pathname.startsWith(`${base}/board`) || pathname.startsWith(`${base}/work-items`)
                }
                count={summary?.workItemCount ? formatCompact(summary.workItemCount) : undefined}
                countLabel={`${summary?.workItemCount ?? 0} work items`}
                onNavigate={onNavigate}
              >
                Board
              </SideLink>
            </>
          ) : null}
        </ul>
      </nav>

      <UserRow collapsed={collapsed} />
    </div>
  );
}

function SideLink({
  to,
  icon: Icon,
  children,
  collapsed,
  active,
  count,
  countLabel,
  onNavigate,
}: {
  to: string;
  icon: LucideIcon;
  children: string;
  collapsed: boolean;
  /** Small number at the right, e.g. how many work items. */
  count?: string;
  countLabel?: string;
  /** Overrides route matching (e.g. a project icon is active on any of its pages). */
  active?: boolean;
  onNavigate?: () => void;
}) {
  const link = (
    <NavLink
      to={to}
      onClick={onNavigate}
      aria-label={collapsed ? children : undefined}
      className={({ isActive }) =>
        clsx(
          ITEM,
          collapsed && 'justify-center px-0',
          (active ?? isActive) ? ITEM_ACTIVE : ITEM_IDLE,
        )
      }
    >
      <Icon aria-hidden className={ICON} strokeWidth={1.75} />
      {collapsed ? null : <span className="flex-1 truncate">{children}</span>}
      {!collapsed && count ? (
        <span className="text-xs text-muted-foreground tabular-nums" aria-label={countLabel}>
          {count}
        </span>
      ) : null}
    </NavLink>
  );
  return (
    <li>
      {collapsed ? (
        <Hint content={children} side="right">
          {/* Own trigger element: the tooltip's Slot would drop NavLink's className function. */}
          <span className="block">{link}</span>
        </Hint>
      ) : (
        link
      )}
    </li>
  );
}

function UserRow({ collapsed }: { collapsed: boolean }) {
  const { user, authMode } = useMe();
  const logout = useLogout();
  const navigate = useNavigate();
  const toast = useToast();
  const [pwOpen, setPwOpen] = useState(false);
  const item = 'flex w-full items-center gap-2 rounded-md px-3 py-2 text-sm hover:bg-sidebar';
  const passwordDialog = (
    <Modal
      open={pwOpen}
      onClose={() => setPwOpen(false)}
      title="Change password"
      description="At least 10 characters. You stay signed in on this device."
      size="sm"
    >
      {pwOpen ? (
        <ChangePasswordForm
          onDone={() => {
            setPwOpen(false);
            toast.success('Password changed');
          }}
        />
      ) : null}
    </Modal>
  );
  const menu = (trigger: (props: Record<string, unknown>) => ReactNode) => (
    <Popover label="Account" role="menu" align="start" trigger={trigger}>
      {(close) => (
        <>
          <p className="truncate px-3 py-2 text-xs text-muted-foreground">
            {user.jobTitle ?? user.email}
          </p>
          {isAdmin(user) ? (
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                close();
                navigate(authMode === 'password' ? '/admin/users' : '/admin/sync');
              }}
              className={item}
            >
              <ShieldCheck aria-hidden className="size-4" />
              Admin
            </button>
          ) : null}
          {authMode === 'password' ? (
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                close();
                setPwOpen(true);
              }}
              className={item}
            >
              <KeyRound aria-hidden className="size-4" />
              Change password
            </button>
          ) : null}
          <button
            type="button"
            role="menuitem"
            onClick={() => logout.mutate()}
            disabled={logout.isPending}
            className="flex w-full items-center gap-2 rounded-md px-3 py-2 text-sm hover:bg-sidebar"
          >
            <LogOut aria-hidden className="size-4" />
            Sign out
          </button>
        </>
      )}
    </Popover>
  );

  if (collapsed) {
    return (
      <div className="flex shrink-0 justify-center p-3">
        {menu((props) => (
          <button
            type="button"
            {...props}
            aria-label={`${user.displayName}, account menu`}
            className="rounded-full"
          >
            <Avatar name={user.displayName} seed={user.id} size="md" />
          </button>
        ))}
        {passwordDialog}
      </div>
    );
  }

  return (
    <div className="shrink-0 px-3 pt-2 pb-4">
      {menu((props) => (
        <button
          type="button"
          {...props}
          className="flex w-full items-center gap-3 rounded-xl px-2 py-2 text-left hover:bg-surface/60"
        >
          <Avatar name={user.displayName} seed={user.id} size="md" />
          <span className="min-w-0 flex-1 truncate text-[16px] font-medium">
            {user.displayName}
          </span>
          <ChevronDown aria-hidden className="size-4 shrink-0 text-muted-foreground" />
        </button>
      ))}
      {passwordDialog}
    </div>
  );
}

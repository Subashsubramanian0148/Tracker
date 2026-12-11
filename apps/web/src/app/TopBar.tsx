import { Download, Menu, RefreshCw } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useTriggerSync } from '../api/admin';
import { hasRole, useMe } from '../lib/auth';
import { useMatch } from 'react-router';
import { useProjects } from '../api/projects';
import { GradientButton, IconButton } from '../components/ui/Button';
import { exportCurrent, useExportSource } from '../lib/exportStore';
import { formatRelative } from '../lib/format';
import { useNow } from '../lib/hooks';
import { TASKS_ENABLED } from '../lib/features';
import { ModeSwitch, useMode } from './ModeSwitch';

/** Small-screen only: opens the sidebar drawer. Wide screens always show the sidebar. */
export function MobileMenuButton({ onOpenMenu }: { onOpenMenu: () => void }) {
  return (
    <IconButton label="Open navigation" onClick={onOpenMenu} className="self-start lg:hidden">
      <Menu aria-hidden className="size-5" />
    </IconButton>
  );
}

/** Live sync status and Export, shown on the right of every page title. Syncing is automatic. */
export function HeaderActions() {
  const projects = useProjects();
  const projectMatch = useMatch('/projects/:projectId/*');
  const summary = projects.data?.find((p) => p.id === projectMatch?.params.projectId);
  const inTasks = useMode() === 'tasks';
  const source = useExportSource();
  // The Overview has no table to export, so it shows no Export button.
  const onOverview = Boolean(useMatch('/projects/:projectId/overview'));

  return (
    <div className="flex items-center gap-2 sm:gap-3">
      {TASKS_ENABLED ? <ModeSwitch /> : null}
      {summary && !inTasks ? <SyncStatus lastSyncedAt={summary.lastSyncedAt} /> : null}
      {/* Only pages with a table to export show the button; it never sits there disabled. */}
      {inTasks || onOverview || !source ? null : (
        <GradientButton
          disabled={!source}
          onClick={() => source && exportCurrent(source)}
          icon={<Download aria-hidden className="size-4" />}
          aria-label="Export current table as CSV"
        >
          Export
        </GradientButton>
      )}
    </div>
  );
}

function SyncStatus({ lastSyncedAt }: { lastSyncedAt: string | null }) {
  const now = useNow(5_000);
  const { user } = useMe();
  const canSync = hasRole(user, 'Admin');
  const sync = useTriggerSync();
  const qc = useQueryClient();
  // Time the user asked for a sync; cleared once a newer "last synced" time arrives.
  const [requestedAt, setRequestedAt] = useState<number | null>(null);
  const syncing = requestedAt !== null;

  // Give up waiting after two minutes so the button never stays stuck.
  useEffect(() => {
    if (requestedAt === null) return;
    const id = setTimeout(() => setRequestedAt(null), 120_000);
    return () => clearTimeout(id);
  }, [requestedAt]);

  useEffect(() => {
    if (requestedAt === null || !lastSyncedAt) return;
    if (new Date(lastSyncedAt).getTime() >= requestedAt) {
      const id = requestAnimationFrame(() => setRequestedAt(null));
      void qc.invalidateQueries();
      return () => cancelAnimationFrame(id);
    }
  }, [lastSyncedAt, requestedAt, qc]);

  return (
    <div className="hidden items-center gap-2 sm:flex">
      <p className="flex items-center gap-2 text-[12px] text-muted-foreground" aria-live="polite">
        <span
          aria-hidden
          className={`size-2 rounded-full ${syncing ? 'animate-pulse bg-warn' : 'bg-success'}`}
        />
        {syncing
          ? 'Syncing…'
          : lastSyncedAt
            ? `Synced ${formatRelative(lastSyncedAt, now)}`
            : 'Not synced yet'}
      </p>
      {canSync ? (
        <button
          type="button"
          disabled={syncing}
          onClick={() => {
            setRequestedAt(Date.now());
            sync.mutate({ full: false }, { onError: () => setRequestedAt(null) });
          }}
          className="inline-flex h-9 items-center gap-2 rounded-lg border border-line bg-card px-3 text-sm font-medium text-ink transition-colors hover:bg-muted disabled:opacity-60"
        >
          <RefreshCw aria-hidden className={`size-4 ${syncing ? 'animate-spin' : ''}`} />
          Sync now
        </button>
      ) : null}
    </div>
  );
}

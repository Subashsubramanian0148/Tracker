import type { PersonRef, WorkItemSummary } from '@ado-metrics/shared';
import clsx from 'clsx';
import { Fragment, useMemo, useState } from 'react';
import { ChevronDown, Plus, X } from 'lucide-react';
import { useLocation } from 'react-router';
import {
  mergeFeatures,
  useFeatureOwners,
  useWorkItems,
  type WorkItemFilters,
} from '../../api/workItems';
import { useProject } from '../../app/projectContext';
import { TeamSelect } from '../../app/TeamSelect';
import { Avatar } from '../../components/ui/Avatar';
import { Badge } from '../../components/ui/Badge';
import { ErrorState } from '../../components/ui/ErrorState';
import { Th } from '../../components/ui/Table';
import { Skeleton } from '../../components/ui/Skeleton';
import { useRegisterExport } from '../../lib/exportStore';
import { readPref, writePref } from '../../lib/prefs';
import { BOARD_ONLY } from '../../lib/features';
import {
  daysBetween,
  formatDate,
  formatNumber,
  formatRelative,
  isOverdue,
  typeShortCode,
} from '../../lib/format';
import { useDebouncedValue, useNow } from '../../lib/hooks';
import { TableCard } from '../overview/DashboardParts';
import { StorySheet } from '../overview/StorySheet';
import { StoryTaskRows, StoryTasksToggle } from '../overview/StoryTasks';
import { expectedDate } from './StoryCard';
import { isReopened, REOPEN, stageOf, STAGES } from './stages';
import { Select } from '../../components/ui/Select';

type SortKey = 'newest' | 'oldest' | 'due';
const SORTS: { value: SortKey; label: string }[] = [
  { value: 'newest', label: 'Newest first' },
  { value: 'oldest', label: 'Oldest first' },
  { value: 'due', label: 'Due soonest' },
];

type GroupKey = 'none' | 'person' | 'status' | 'type';
const GROUPS: { value: GroupKey; label: string }[] = [
  { value: 'none', label: 'No grouping' },
  { value: 'person', label: 'Group by person' },
  { value: 'status', label: 'Group by status' },
  { value: 'type', label: 'Group by type' },
];

/** A named set of board settings, kept in this browser per project. */
interface SavedView {
  name: string;
  stage: string;
  sort: SortKey;
  group: GroupKey;
  search: string;
}

const viewsKey = (projectId: string) => `board.views.${projectId}`;
function loadViews(projectId: string): SavedView[] {
  try {
    const raw = JSON.parse(readPref(viewsKey(projectId)) ?? '[]') as unknown;
    return Array.isArray(raw)
      ? raw.filter((v): v is SavedView => !!v && typeof (v as SavedView).name === 'string')
      : [];
  } catch {
    return [];
  }
}

/** The status shown in the row, also used to group by status. */
function statusOf(i: WorkItemSummary): string {
  if (isReopened(i)) return 'Reopened';
  if (i.isDelayed) return 'Delayed';
  return i.stateCategory === 'Completed' ? 'Done' : 'On track';
}
const STATUS_ORDER = ['Delayed', 'Reopened', 'On track', 'Done'];

/** Stories by stage (work in progress by default), one row each; a row opens the story. */
export function BoardPage() {
  const { project, teamId } = useProject();
  const location = useLocation();
  const initialSearch = (location.state as { search?: unknown } | null)?.search;
  const [search, setSearch] = useState(typeof initialSearch === 'string' ? initialSearch : '');
  const debouncedSearch = useDebouncedValue(search.trim(), 300);
  const now = useNow();

  const filters: WorkItemFilters = {
    teamId,
    pageSize: 200,
    search: debouncedSearch || undefined,
  };
  const query = useWorkItems(project.id, filters);
  // Features are listed by the API separately from stories; show them in the same stages.
  const featureQuery = useWorkItems(project.id, { ...filters, type: 'Feature' });
  const featureOwners = useFeatureOwners(project.id);
  const [stage, setStage] = useState<string>('wip');
  const [sort, setSort] = useState<SortKey>('newest');
  const [open, setOpen] = useState<{ id: number; ux: PersonRef | null } | null>(null);
  // Stories whose child tasks are listed under their row.
  const [tasksOpen, setTasksOpen] = useState<Set<number>>(new Set());
  const [group, setGroup] = useState<GroupKey>('none');
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());
  const [views, setViews] = useState<SavedView[]>(() => loadViews(project.id));
  const [activeView, setActiveView] = useState<string | null>(null);
  const [naming, setNaming] = useState<string | null>(null);
  const storeViews = (next: SavedView[]) => {
    setViews(next);
    writePref(viewsKey(project.id), next.length ? JSON.stringify(next) : null);
  };
  const applyView = (v: SavedView | null) => {
    setActiveView(v?.name ?? null);
    setStage(v?.stage ?? 'wip');
    setSort(v?.sort ?? 'newest');
    setGroup(v?.group ?? 'none');
    setSearch(v?.search ?? '');
    setCollapsed(new Set());
  };
  const saveView = (name: string) => {
    const v: SavedView = { name, stage, sort, group, search: search.trim() };
    storeViews([...views.filter((x) => x.name !== name), v]);
    setActiveView(name);
    setNaming(null);
  };
  // Changing a setting by hand leaves the saved view: the chip no longer describes the table.
  const manual =
    <T,>(set: (v: T) => void) =>
    (v: T) => {
      set(v);
      setActiveView(null);
    };

  const stages = useMemo(() => {
    const all = mergeFeatures(
      query.data?.items ?? [],
      featureQuery.data?.items ?? [],
      featureOwners.data,
    );
    return [
      ...STAGES.map((s) => ({ ...s, items: all.filter((i) => stageOf(i) === s.key) })),
      { ...REOPEN, items: all.filter(isReopened) },
    ].map((s) => {
      // Handed-over stories go by when they were handed over, the rest by when they came in.
      const when = (i: WorkItemSummary) =>
        (s.key === 'handover' ? i.completedDate : null) ?? i.createdDate;
      return {
        ...s,
        items: s.items.sort((a, b) => {
          if (sort === 'oldest') return when(a).localeCompare(when(b));
          // Stories without an expected date go last.
          if (sort === 'due')
            return (expectedDate(a) ?? '9999').localeCompare(expectedDate(b) ?? '9999');
          return when(b).localeCompare(when(a));
        }),
      };
    });
  }, [query.data, featureQuery.data, featureOwners.data, sort]);
  const current = stages.find((s) => s.key === stage) ?? stages[0]!;
  const items = current.items;
  // Rows in groups (or one unnamed group), each group in a fixed, useful order.
  const groups = useMemo(() => {
    if (group === 'none') return [{ key: '', label: '', items }];
    const keyOf = (i: WorkItemSummary) =>
      group === 'person'
        ? (i.assignedTo?.displayName ?? 'No one yet')
        : group === 'status'
          ? statusOf(i)
          : i.type;
    const map = new Map<string, WorkItemSummary[]>();
    for (const i of items) map.set(keyOf(i), [...(map.get(keyOf(i)) ?? []), i]);
    const rank = (k: string) => (group === 'status' ? STATUS_ORDER.indexOf(k) : 0);
    return [...map]
      .sort(
        (a, b) => rank(a[0]) - rank(b[0]) || b[1].length - a[1].length || a[0].localeCompare(b[0]),
      )
      .map(([key, list]) => ({ key, label: key, items: list }));
  }, [items, group]);
  // A column of dashes says nothing: show Due only when some story has one.
  const showWhen = current.key === 'handover' || items.some((i) => expectedDate(i));

  const exportSource = useMemo(
    () =>
      query.data
        ? {
            filename: `${project.name}-${current.key}.csv`,
            rows: items.map((i) => ({
              id: i.id,
              type: i.type,
              title: i.title,
              received: i.createdDate,
              assignee: i.assignedTo?.displayName ?? '',
              state: i.state,
              stage: STAGES.find((s) => s.key === stageOf(i))?.label ?? '',
              reopened: isReopened(i),
              expectedBy: expectedDate(i) ?? '',
              delayed: i.isDelayed,
            })),
          }
        : null,
    [query.data, items, project.name, current.key],
  );
  useRegisterExport(exportSource);

  // Stage switch, sort and search sit above the table, as on the Overview.
  const stageTabs = (
    <span
      role="group"
      aria-label="Stage"
      className="flex max-w-full overflow-x-auto rounded-lg border border-line bg-muted/60 p-1"
    >
      {stages.map((s) => (
        <button
          key={s.key}
          type="button"
          aria-pressed={current.key === s.key}
          onClick={() => manual(setStage)(s.key)}
          className={clsx(
            'flex h-7 items-center gap-1.5 rounded-md px-3 text-sm whitespace-nowrap',
            current.key === s.key
              ? 'bg-card font-medium text-ink shadow-xs'
              : 'font-normal text-ink-soft hover:text-ink',
          )}
        >
          {s.label}
          {query.data ? (
            <span className="text-xs tabular-nums opacity-60">{formatNumber(s.items.length)}</span>
          ) : null}
        </button>
      ))}
    </span>
  );

  return (
    <div className="flex flex-col gap-4 pb-20">
      {/* Saved views: one click back to a set of filters you use often. */}
      <div role="group" aria-label="Saved views" className="flex flex-wrap items-center gap-2">
        <ViewChip
          label="All stories"
          active={activeView === null}
          onClick={() => applyView(null)}
        />
        {views.map((v) => (
          <ViewChip
            key={v.name}
            label={v.name}
            active={activeView === v.name}
            onClick={() => applyView(v)}
            onDelete={() => {
              storeViews(views.filter((x) => x.name !== v.name));
              if (activeView === v.name) setActiveView(null);
            }}
          />
        ))}
        {naming === null ? (
          <button
            type="button"
            onClick={() => setNaming('')}
            className="inline-flex items-center gap-1 rounded-full border border-dashed border-line-strong px-3 py-1 text-xs text-ink-soft hover:text-ink"
          >
            <Plus aria-hidden className="size-3.5" />
            Save this view
          </button>
        ) : (
          <form
            className="flex items-center gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              const name = naming.trim();
              if (name) saveView(name.slice(0, 40));
            }}
          >
            <input
              autoFocus
              value={naming}
              onChange={(e) => setNaming(e.target.value)}
              onKeyDown={(e) => e.key === 'Escape' && setNaming(null)}
              maxLength={40}
              placeholder="Name this view…"
              aria-label="View name"
              className="h-7 w-48 rounded-full border border-line bg-card px-3 text-xs text-ink placeholder:text-ink-soft focus:border-line-strong focus:outline-none"
            />
            <button
              type="submit"
              disabled={!naming.trim()}
              className="h-7 rounded-full bg-ink px-3 text-xs font-medium text-white disabled:opacity-40"
            >
              Save
            </button>
            <button
              type="button"
              onClick={() => setNaming(null)}
              className="h-7 px-1 text-xs text-ink-soft hover:text-ink"
            >
              Cancel
            </button>
          </form>
        )}
        <input
          type="search"
          value={search}
          onChange={(e) => manual(setSearch)(e.target.value)}
          maxLength={200}
          placeholder="Find a story…"
          aria-label="Find a story"
          className="ml-auto h-9 w-56 rounded-lg border border-line bg-card px-3 text-sm text-ink placeholder:text-ink-soft focus:border-line-strong focus:outline-none"
        />
      </div>

      <TableCard
        id="board"
        panel
        tabs={
          <span className="flex flex-wrap items-center gap-3">
            {stageTabs}
            <Select
              label="Sort"
              hideLabel
              value={sort}
              onChange={(v) => manual(setSort)(v as SortKey)}
              options={SORTS}
              triggerClassName="h-9 w-36 rounded-lg text-sm font-normal"
            />
            <Select
              label="Group"
              hideLabel
              value={group}
              onChange={(v) => {
                manual(setGroup)(v as GroupKey);
                setCollapsed(new Set());
              }}
              options={GROUPS}
              triggerClassName="h-9 w-40 rounded-lg text-sm font-normal"
            />
            {BOARD_ONLY ? null : <TeamSelect className="w-44" />}
          </span>
        }
      >
        {query.isError ? (
          <ErrorState error={query.error} onRetry={() => void query.refetch()} />
        ) : query.isPending ? (
          <div className="flex flex-col gap-2 p-4" role="status">
            <span className="sr-only">Loading stories…</span>
            <Skeleton className="h-12" />
            <Skeleton className="h-12" />
            <Skeleton className="h-12" />
          </div>
        ) : items.length === 0 ? (
          <p className="px-5 py-6 text-sm text-ink-soft">
            {debouncedSearch
              ? 'No stories match. Try a different search.'
              : `Nothing in ${current.label} right now.`}
          </p>
        ) : (
          <table
            className="w-full min-w-[52rem] text-sm [&_td]:whitespace-nowrap"
            aria-busy={query.isFetching || undefined}
          >
            <thead className="[&_th]:!bg-muted/70 [&_th]:!py-3">
              <tr>
                <Th className="w-[44%]">Story</Th>
                <Th className="w-[22%]">Person</Th>
                <Th className="w-[12%]">Came in</Th>
                {showWhen ? (
                  <Th className="w-[12%]">{current.key === 'handover' ? 'Took' : 'Due'}</Th>
                ) : null}
                <Th className="w-[10%]">Status</Th>
              </tr>
            </thead>
            <tbody>
              {groups.map((g) => {
                const shut = collapsed.has(g.key);
                return (
                  <Fragment key={g.key || 'all'}>
                    {g.label ? (
                      <tr className="border-b border-line bg-muted/40">
                        <td colSpan={showWhen ? 5 : 4} className="!py-2.5">
                          <button
                            type="button"
                            aria-expanded={!shut}
                            onClick={() =>
                              setCollapsed((prev) => {
                                const next = new Set(prev);
                                if (next.has(g.key)) next.delete(g.key);
                                else next.add(g.key);
                                return next;
                              })
                            }
                            className="flex items-center gap-2 text-sm font-medium text-ink"
                          >
                            <ChevronDown
                              aria-hidden
                              className={clsx(
                                'size-4 text-ink-soft transition-transform',
                                shut && '-rotate-90',
                              )}
                            />
                            {g.label}
                            <span className="text-xs font-normal text-ink-soft tabular-nums">
                              {g.items.length}
                            </span>
                          </button>
                        </td>
                      </tr>
                    ) : null}
                    {shut
                      ? null
                      : g.items.map((i) => (
                          <Fragment key={i.id}>
                            <BoardRow
                              item={i}
                              projectId={project.id}
                              now={now}
                              showWhen={showWhen}
                              tasksOpen={tasksOpen.has(i.id)}
                              onToggleTasks={() =>
                                setTasksOpen((prev) => {
                                  const next = new Set(prev);
                                  if (next.has(i.id)) next.delete(i.id);
                                  else next.add(i.id);
                                  return next;
                                })
                              }
                              onOpen={() => setOpen({ id: i.id, ux: i.assignedTo })}
                            />
                            {tasksOpen.has(i.id) ? (
                              <StoryTaskRows
                                projectId={project.id}
                                storyId={i.id}
                                blankCells={showWhen ? 1 : 0}
                                onOpen={(c) => setOpen({ id: c.id, ux: c.assignedTo })}
                              />
                            ) : null}
                          </Fragment>
                        ))}
                  </Fragment>
                );
              })}
            </tbody>
          </table>
        )}
      </TableCard>

      <StorySheet
        projectId={project.id}
        workItemId={open?.id ?? null}
        uxEngineer={open?.ux}
        onClose={() => setOpen(null)}
      />
    </div>
  );
}

/** One story: what it is, who has it, when it came and is due, and only problems in colour. */
function BoardRow({
  item: i,
  projectId,
  now,
  showWhen,
  tasksOpen,
  onToggleTasks,
  onOpen,
}: {
  item: WorkItemSummary;
  projectId: string;
  now: number;
  showWhen: boolean;
  /** Its child tasks are listed under it. */
  tasksOpen: boolean;
  onToggleTasks: () => void;
  onOpen: () => void;
}) {
  const done = i.stateCategory === 'Completed';
  const due = expectedDate(i);
  const late = !done && isOverdue(due, now, false);
  const took = done
    ? daysBetween(i.createdDate, i.completedDate ? Date.parse(i.completedDate) : now)
    : null;
  return (
    <tr onClick={onOpen} className="cursor-pointer border-b border-line hover:bg-muted/40">
      <td className="relative max-w-0 !py-4">
        {tasksOpen ? (
          <span aria-hidden className="absolute bottom-0 left-7 h-3 w-px bg-ink/25" />
        ) : null}
        <span className="block truncate text-base font-semibold text-ink" title={i.title}>
          {i.title}
        </span>
        <span className="mt-1 block truncate text-sm text-ink-soft">
          {typeShortCode(i.type)} · {i.id} · Updated {formatRelative(i.changedDate, now)}
          <StoryTasksToggle
            projectId={projectId}
            storyId={i.id}
            open={tasksOpen}
            onToggle={onToggleTasks}
            lazy
          />
        </span>
      </td>
      <td className="!py-4">
        {i.assignedTo ? (
          <span className="flex items-center gap-3">
            <Avatar name={i.assignedTo.displayName} seed={i.assignedTo.id} size="md" />
            <span className="truncate text-base text-ink">{i.assignedTo.displayName}</span>
          </span>
        ) : (
          <span className="text-ink-soft">No one yet</span>
        )}
      </td>
      <td className="!py-4 text-sm text-ink/80 tabular-nums">{formatDate(i.createdDate)}</td>
      {showWhen ? (
        <td
          className={clsx(
            '!py-4 text-sm tabular-nums',
            late ? 'font-medium text-danger' : 'text-ink/80',
          )}
        >
          {done ? (
            `${took ?? 0} ${took === 1 ? 'day' : 'days'}`
          ) : due ? (
            formatDate(due)
          ) : (
            <span className="text-ink-soft">—</span>
          )}
        </td>
      ) : null}
      <td className="!py-4">
        {isReopened(i) ? (
          <Badge tone="amber" className="!px-3 !py-1 !text-sm">
            Reopened
          </Badge>
        ) : i.isDelayed ? (
          <Badge tone="danger" className="!px-3 !py-1 !text-sm">
            Delayed
          </Badge>
        ) : (
          <span className="text-sm text-ink-soft">{done ? 'Done' : 'On track'}</span>
        )}
      </td>
    </tr>
  );
}

function ViewChip({
  label,
  active,
  onClick,
  onDelete,
}: {
  label: string;
  active: boolean;
  onClick: () => void;
  onDelete?: () => void;
}) {
  return (
    <span
      className={clsx(
        'inline-flex items-center rounded-full border text-xs',
        active ? 'border-ink bg-ink text-white' : 'border-line text-ink-soft hover:text-ink',
      )}
    >
      <button
        type="button"
        aria-pressed={active}
        onClick={onClick}
        className={clsx('py-1 pl-3', onDelete ? 'pr-1' : 'pr-3', active && 'font-medium')}
      >
        {label}
      </button>
      {onDelete ? (
        <button
          type="button"
          onClick={onDelete}
          aria-label={`Delete view ${label}`}
          className="mr-1 grid size-5 place-items-center rounded-full opacity-60 hover:opacity-100"
        >
          <X aria-hidden className="size-3" />
        </button>
      ) : null}
    </span>
  );
}

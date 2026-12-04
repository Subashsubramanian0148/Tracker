import { HeaderSearch } from '../../app/HeaderSearch';
import clsx from 'clsx';
import type { PersonRef, WorkItemSummary } from '@ado-metrics/shared';
import {
  Lightbulb,
  Star,
  CircleCheck,
  CircleX,
  Clock3,
  Eye,
  Clock,
  FileText,
  Hourglass,
  Layers,
  User,
  Users,
  ChevronRight,
} from 'lucide-react';
import { Fragment, useMemo, useState } from 'react';
import { Link } from 'react-router';
import { useTeamSummary, useWorkItems } from '../../api/workItems';
import { useProject } from '../../app/projectContext';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from '@/components/shadcn/sheet';
import { Avatar } from '../../components/ui/Avatar';
import { Initial } from '../../components/ui/Initial';
import { useToast } from '../../components/ui/Toast';
import { ErrorState } from '../../components/ui/ErrorState';
import { Skeleton } from '../../components/ui/Skeleton';
import { pluralize } from '../../lib/format';
import { useNow } from '../../lib/hooks';
import {
  GROUP_ORDER,
  STALL_DAYS,
  causeOf,
  daysWaiting,
  isInProgress,
  useDetails,
  type Cause,
} from './stalls';
import {
  DoneIcon,
  LayersIcon,
  SandClock,
  TimerIcon,
  StatCard,
  StatPanel,
  TableCard,
  TableSearch,
  Th,
  sortRows,
  useTableSort,
} from './DashboardParts';

const DAY = 86_400_000;

interface Open {
  item: WorkItemSummary;
  days: number;
}
interface Stalled extends Open {
  cause: Cause;
}
interface Person {
  key: string;
  person: PersonRef | null;
  items: Open[];
}

type ListKey = 'veryStuck' | 'time' | 'open' | 'done';
interface ListRow {
  item: WorkItemSummary;
  right: string;
  sortValue: number;
  status: WorkState;
  bad?: boolean;
}

const firstName = (p: PersonRef | null) => p?.displayName ?? 'Unassigned';

/** Home: what is stalled and why, then every person A–Z with what they are on. */
export function OverviewPage() {
  const { project, teamId } = useProject();
  const now = useNow();
  const toast = useToast();
  const q = useWorkItems(project.id, { teamId, pageSize: 200 });
  const items = q.data?.items;

  const open = useMemo<Open[]>(
    () =>
      (items ?? []).filter(isInProgress).map((item) => ({ item, days: daysWaiting(item, now) })),
    [items, now],
  );
  const stalledIds = useMemo(
    () => open.filter((o) => o.days >= STALL_DAYS).map((o) => o.item.id),
    [open],
  );
  const details = useDetails(project.id, stalledIds);

  const stuckSort = useTableSort<'task' | 'person' | 'days' | 'status'>();
  const teamSort = useTableSort<'name' | 'task' | 'days' | 'count' | 'status'>();
  const listSort = useTableSort<'task' | 'person' | 'value' | 'status'>();
  const personSort = useTableSort<'task' | 'days' | 'status'>();
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const [sheetKey, setSheetKey] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [listKey, setListKey] = useState<ListKey | null>(null);
  const [summaryOpen, setSummaryOpen] = useState(false);
  const aiSummary = useTeamSummary(project.id);

  if (q.isError) return <ErrorState error={q.error} onRetry={() => void q.refetch()} />;
  if (!items) {
    return (
      <div className="flex flex-col gap-4">
        <Skeleton className="h-16" />
        <Skeleton className="h-64" />
        <Skeleton className="h-48" />
      </div>
    );
  }

  const base = `/projects/${encodeURIComponent(project.id)}`;
  const stalled: Stalled[] = open
    .filter((o) => o.days >= STALL_DAYS)
    .map((o) => ({ ...o, cause: causeOf(details.byId.get(o.item.id)) }));
  const causeById = new Map(stalled.map((s) => [s.item.id, s.cause]));

  // Stuck list: by cause group then reason, A–Z by title, unless a column header is clicked.
  const sectionOf = (c: Cause) => (c.reason ? `${c.group} — ${c.reason.toLowerCase()}` : c.group);
  const byCause = [...stalled].sort(
    (a, b) =>
      GROUP_ORDER.indexOf(a.cause.group) - GROUP_ORDER.indexOf(b.cause.group) ||
      sectionOf(a.cause).localeCompare(sectionOf(b.cause)) ||
      a.item.title.localeCompare(b.item.title),
  );
  const sorted = sortRows(byCause, stuckSort.sort, (r, k) =>
    k === 'task'
      ? r.item.title
      : k === 'person'
        ? firstName(r.item.assignedTo)
        : k === 'days'
          ? r.days
          : workStateOf(r.item, r.cause),
  );

  // Team: everyone A–Z, longest-waiting item first.
  const people = new Map<string, Person>();
  for (const o of open) {
    const key = o.item.assignedTo?.id ?? 'none';
    const p = people.get(key) ?? { key, person: o.item.assignedTo, items: [] };
    p.items.push(o);
    people.set(key, p);
  }
  const team = [...people.values()]
    .map((p) => ({ ...p, items: [...p.items].sort((a, b) => b.days - a.days) }))
    .sort((a, b) => firstName(a.person).localeCompare(firstName(b.person)));
  const needle = query.trim().toLowerCase();
  const shownTeam = needle
    ? team.filter(
        (p) =>
          firstName(p.person).toLowerCase().includes(needle) ||
          p.items.some((o) => o.item.title.toLowerCase().includes(needle)),
      )
    : team;
  const teamRows = sortRows(shownTeam, teamSort.sort, (p, k) =>
    k === 'name'
      ? firstName(p.person)
      : k === 'task'
        ? (p.items[0]?.item.title ?? '')
        : k === 'days'
          ? (p.items[0]?.days ?? 0)
          : k === 'count'
            ? p.items.length
            : p.items.filter((o) => o.days >= STALL_DAYS).length,
  );
  // Load: open tasks shared by the people who have any.
  const busyPeople = team.length;
  const perPerson = busyPeople ? (open.length / busyPeople).toFixed(1) : '0';
  const busiest = [...team].sort((a, b) => b.items.length - a.items.length)[0];
  const maxLoad = Math.max(1, ...team.map((p) => p.items.length));
  const sheet = team.find((p) => p.key === sheetKey);

  // This month vs last month, day by day, for the selected tile.
  const today = new Date(now);
  const monthStart = (back: number) =>
    new Date(today.getFullYear(), today.getMonth() - back, 1).getTime();
  const ts = (iso: string | null) => (iso ? new Date(iso).getTime() : null);
  const finishedBy = (t: number, from: number) =>
    items.filter((i) => {
      const c = ts(i.completedDate);
      return i.stateCategory === 'Completed' && c != null && c >= from && c < t;
    }).length;
  const openAt = (t: number) =>
    items.filter((i) => {
      // Same rule as the tile: In Progress now (open until today), or finished with a date.
      if (i.stateCategory === 'InProgress') {
        const a = ts(i.activatedDate ?? i.createdDate);
        return a != null && a < t;
      }
      if (i.stateCategory !== 'Completed') return false;
      const a = ts(i.activatedDate);
      const c = ts(i.completedDate);
      return a != null && c != null && a < t && c >= t;
    }).length;
  const lastMonthSameDay = monthStart(1) + today.getDate() * DAY;
  const finishedNow = finishedBy(now, monthStart(0));
  const finishedThen = finishedBy(lastMonthSameDay, monthStart(1));
  const openThen = openAt(lastMonthSameDay);
  const change = (a: number, b: number) => (b ? Math.round(((a - b) / b) * 100) : null);
  const openDelta = change(open.length, openThen);
  const median = (xs: number[]) => {
    if (!xs.length) return null;
    const v = [...xs].sort((p, q) => p - q);
    const m = Math.floor(v.length / 2);
    return v.length % 2 ? v[m]! : (v[m - 1]! + v[m]!) / 2;
  };
  const cycleIn = (from: number, to: number) =>
    median(
      items.flatMap((i) => {
        const c = ts(i.completedDate);
        return i.stateCategory === 'Completed' &&
          c != null &&
          c >= from &&
          c < to &&
          i.cycleTimeDays != null
          ? [i.cycleTimeDays]
          : [];
      }),
    );
  const cycleNow = cycleIn(now - 30 * DAY, now + 1);
  const cycleThen = cycleIn(now - 60 * DAY, now - 30 * DAY);
  const veryStuck = open.filter((o) => o.days >= 10).length;
  const longest = [...open].sort((p, q) => q.days - p.days)[0];

  // What each card's "View tasks" opens: the tasks behind that number.
  const thirtyDaysAgo = now - 30 * DAY;
  const openStatus = (o: Open): WorkState => {
    const cause = causeById.get(o.item.id);
    return cause ? workStateOf(o.item, cause) : 'On track';
  };
  const lists: Record<ListKey, { title: string; note: string; col: string; rows: ListRow[] }> = {
    veryStuck: {
      title: 'Stuck 10+ days',
      note: 'No update in 10 or more days. Longest first.',
      col: 'Stuck for',
      rows: [...open]
        .filter((o) => o.days >= 10)
        .sort((a, b) => b.days - a.days)
        .map((o) => ({
          item: o.item,
          right: `${o.days} days`,
          sortValue: o.days,
          status: openStatus(o),
          bad: true,
        })),
    },
    time: {
      title: 'Finished in the last 30 days',
      col: 'Took',
      note: 'How many days each one took. Slowest first.',
      rows: items
        .filter((i) => {
          const c = ts(i.completedDate);
          return (
            i.stateCategory === 'Completed' &&
            c != null &&
            c >= thirtyDaysAgo &&
            i.cycleTimeDays != null
          );
        })
        .sort((a, b) => (b.cycleTimeDays ?? 0) - (a.cycleTimeDays ?? 0))
        .map((i) => ({
          item: i,
          right: `${Math.round(i.cycleTimeDays ?? 0)} days`,
          sortValue: i.cycleTimeDays ?? 0,
          status: 'Completed' as const,
        })),
    },
    open: {
      title: 'In progress',
      col: 'Waiting',
      note: 'Days since the last update. Longest first.',
      rows: [...open]
        .sort((a, b) => b.days - a.days)
        .map((o) => ({
          item: o.item,
          right: `${o.days} days`,
          sortValue: o.days,
          status: openStatus(o),
          bad: o.days >= STALL_DAYS,
        })),
    },
    done: {
      title: 'Done this month',
      col: 'Done on',
      note: 'Newest first.',
      rows: items
        .filter((i) => {
          const c = ts(i.completedDate);
          return i.stateCategory === 'Completed' && c != null && c >= monthStart(0);
        })
        .sort((a, b) => (ts(b.completedDate) ?? 0) - (ts(a.completedDate) ?? 0))
        .map((i) => ({
          item: i,
          sortValue: ts(i.completedDate) ?? 0,
          status: 'Completed' as const,
          right: new Date(i.completedDate!).toLocaleDateString(undefined, {
            day: 'numeric',
            month: 'short',
          }),
        })),
    },
  };
  const list = listKey ? lists[listKey] : null;
  const listRows = sortRows(list?.rows ?? [], listSort.sort, (r, k) =>
    k === 'task'
      ? r.item.title
      : k === 'person'
        ? firstName(r.item.assignedTo)
        : k === 'status'
          ? r.status
          : r.sortValue,
  );
  const personRows = sortRows(sheet?.items ?? [], personSort.sort, (o, k) => {
    if (k === 'task') return o.item.title;
    if (k === 'days') return o.days;
    const cause = causeById.get(o.item.id);
    return cause ? workStateOf(o.item, cause) : 'On track';
  });

  // Plain facts for the AI team summary: only what this page already shows.
  const summaryFacts = [
    `Project: ${project.name}.`,
    `Stuck (no update in ${STALL_DAYS}+ working days): ${stalled.length} tasks.`,
    ...[...stalled]
      .sort((a, b) => b.days - a.days)
      .slice(0, 15)
      .map(
        (s) =>
          `- "${s.item.title}" · ${firstName(s.item.assignedTo)} · ${s.days} days · ${
            s.cause.reason ??
            (s.cause.likely
              ? `no reason given (likely ${s.cause.likely}, unconfirmed)`
              : 'no reason given')
          }`,
      ),
    `In progress: ${open.length} tasks (same day last month: ${openThen}).`,
    `Tasks per person: ${perPerson} across ${busyPeople} people.`,
    ...team.map(
      (p) =>
        `- ${firstName(p.person)}: ${p.items.length} tasks, ${
          p.items.filter((o) => o.days >= STALL_DAYS).length
        } stuck`,
    ),
    cycleNow != null
      ? `Time to finish (median, last 30 days): ${cycleNow.toFixed(1)} days${
          cycleThen != null ? `; normally ${cycleThen.toFixed(1)} days` : ''
        }.`
      : 'Time to finish: no tasks finished in the last 30 days.',
    `Done this month: ${finishedNow} (same day last month: ${finishedThen}).`,
  ].join('\n');

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="font-display text-3xl font-semibold tracking-tight text-ink">
            {stalled.length ? (
              <>
                <span className="text-danger">{stalled.length}</span>{' '}
                {stalled.length === 1 ? 'task needs' : 'tasks need'} your attention
              </>
            ) : (
              'All clear. Nothing is stuck'
            )}
          </h2>
          <p className="mt-1 text-sm text-ink-soft">No update in 4+ days. Check them today.</p>
        </div>
        <div className="flex items-center gap-3">
          <HeaderSearch />
          <button
            type="button"
            onClick={() => {
              setSummaryOpen(true);
              aiSummary.mutate(summaryFacts);
            }}
            className="inline-flex items-center gap-1.5 rounded-lg bg-ink px-3 py-2 text-sm font-medium text-white transition-opacity hover:opacity-90"
          >
            <Lightbulb aria-hidden className="size-4" />
            Summarize
          </button>
        </div>
      </div>

      <StatPanel>
        <StatCard
          tint="rose"
          label="Stuck longest"
          footer={
            longest ? (
              <>
                No update since{' '}
                <span className="font-medium text-ink">
                  {new Date(longest.item.changedDate).toLocaleDateString(undefined, {
                    day: 'numeric',
                    month: 'short',
                  })}
                </span>
                {veryStuck > 1 ? (
                  <>
                    {' '}
                    ·{' '}
                    <button
                      type="button"
                      onClick={() => setListKey('veryStuck')}
                      className="font-medium text-danger underline-offset-2 hover:underline"
                    >
                      {veryStuck - 1} more
                    </button>{' '}
                    stuck 10+ days
                  </>
                ) : null}
              </>
            ) : undefined
          }
          icon={<SandClock />}
          value={longest ? `${longest.days}d` : '–'}
          hint={
            longest
              ? `${longest.item.title} · ${firstName(longest.item.assignedTo)}`
              : 'Nothing in progress'
          }
          hintTone="bad"
        />
        <StatCard
          label="Tasks per person"
          viewLabel="See team"
          onView={() =>
            document.getElementById('team')?.scrollIntoView({ behavior: 'smooth', block: 'start' })
          }
          icon={<Users />}
          value={perPerson}
          unit="each"
          hint={`${pluralize(open.length, 'task')} · ${pluralize(busyPeople, 'person', 'people')}`}
          footer={
            busiest ? (
              <>
                Most:{' '}
                <button
                  type="button"
                  onClick={() => setSheetKey(busiest.key)}
                  className="font-medium text-ink underline-offset-2 hover:underline"
                >
                  {firstName(busiest.person)}
                </button>{' '}
                · {pluralize(busiest.items.length, 'task')}
              </>
            ) : undefined
          }
        />
        <StatCard
          tint="amber"
          label="Time to finish"
          viewLabel="See slowest"
          onView={() => setListKey('time')}
          icon={<TimerIcon />}
          value={cycleNow != null ? `${cycleNow.toFixed(1)}d` : '–'}
          hint={cycleThen != null ? `Normally ${cycleThen.toFixed(1)} days` : 'Last 30 days'}
        />
        <StatCard
          tint="sky"
          label="In progress"
          viewLabel={`See all ${open.length}`}
          onView={() => setListKey('open')}
          icon={<LayersIcon />}
          unit="tasks"
          value={open.length}
          hint={
            openDelta != null
              ? `${openDelta > 0 ? 'Up' : 'Down'} ${Math.abs(openDelta)}% from last month`
              : undefined
          }
        />
        <StatCard
          tint="green"
          label="Done this month"
          viewLabel="See finished"
          onView={() => setListKey('done')}
          icon={<DoneIcon />}
          unit="tasks"
          value={finishedNow}
          hint={`Last month: ${finishedThen}`}
        />
      </StatPanel>

      <TableCard
        icon={<Hourglass className="size-3.5" />}
        iconClass="bg-danger"
        title="Stuck work"
        meta={`· no update in ${STALL_DAYS}+ days`}
      >
        {stalled.length === 0 ? (
          <p className="px-3 py-4 text-sm text-ink-soft">
            Nothing is stalled. Every open item was updated in the last {STALL_DAYS} working days.
          </p>
        ) : (
          <div className="max-h-[30rem] overflow-y-auto">
            <table className="w-full table-fixed text-sm">
              <thead className="sticky top-0 bg-card">
                <tr className="border-b border-line">
                  <Th
                    icon={<FileText />}
                    sort={stuckSort.dirOf('task')}
                    onSort={() => stuckSort.toggle('task')}
                    className="w-[46%] border-r"
                  >
                    Task
                  </Th>
                  <Th
                    icon={<User />}
                    sort={stuckSort.dirOf('person')}
                    onSort={() => stuckSort.toggle('person')}
                    className="w-[18%] border-r"
                  >
                    Person
                  </Th>
                  <Th
                    icon={<Clock />}
                    sort={stuckSort.dirOf('days')}
                    onSort={() => stuckSort.toggle('days')}
                    className="w-[18%] border-r"
                  >
                    Stuck for
                  </Th>
                  <Th
                    icon={<Star />}
                    sort={stuckSort.dirOf('status')}
                    onSort={() => stuckSort.toggle('status')}
                    className="w-[18%]"
                  >
                    Status
                  </Th>
                </tr>
              </thead>
              <tbody>
                {sorted.map((s) => (
                  <tr
                    key={s.item.id}
                    className="border-b border-line last:border-0 hover:bg-sidebar"
                  >
                    <td className="border-r border-line px-4 py-3">
                      <ItemTitle item={s.item} base={base} />
                    </td>
                    <td className="border-r border-line px-4 py-3">
                      <PersonCell
                        person={s.item.assignedTo}
                        onClick={() => setSheetKey(s.item.assignedTo?.id ?? 'none')}
                      />
                    </td>
                    <td className="border-r border-line px-4 py-3">
                      <DaysText days={s.days} />
                    </td>
                    <td className="px-4 py-3">
                      <WorkStatus item={s.item} cause={s.cause} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </TableCard>

      <TableCard
        icon={<Users className="size-3.5" />}
        iconClass="bg-ink-soft"
        id="team"
        title="Team"
        meta={`· ${pluralize(open.length, 'task')}`}
        action={
          <TableSearch value={query} onChange={setQuery} placeholder="Search people or tasks" />
        }
      >
        <table className="w-full table-fixed text-sm">
          <thead>
            <tr className="border-b border-line">
              <Th
                icon={<FileText />}
                sort={teamSort.dirOf('task')}
                onSort={() => teamSort.toggle('task')}
                className="w-[40%] border-r"
              >
                Oldest task
              </Th>
              <Th
                icon={<User />}
                sort={teamSort.dirOf('name')}
                onSort={() => teamSort.toggle('name')}
                className="w-[15%] border-r"
              >
                Person
              </Th>
              <Th
                icon={<Clock />}
                sort={teamSort.dirOf('days')}
                onSort={() => teamSort.toggle('days')}
                className="w-[15%] border-r"
              >
                Stuck for
              </Th>
              <Th
                icon={<Layers />}
                sort={teamSort.dirOf('count')}
                onSort={() => teamSort.toggle('count')}
                className="w-[15%] border-r"
              >
                Load
              </Th>
              <Th
                icon={<Star />}
                sort={teamSort.dirOf('status')}
                onSort={() => teamSort.toggle('status')}
                className="w-[15%]"
              >
                Status
              </Th>
            </tr>
          </thead>
          <tbody>
            {shownTeam.length === 0 ? (
              <tr>
                <td colSpan={5} className="px-3 py-4 text-ink-soft">
                  No one matches “{query}”.
                </td>
              </tr>
            ) : null}
            {teamRows.map((p) => {
              const top = p.items[0];
              const isOpen = expanded.has(p.key);
              return (
                <Fragment key={p.key}>
                  <tr className="border-b border-line last:border-0 hover:bg-sidebar">
                    <td className="border-r border-line px-4 py-3">
                      <div className="flex min-w-0 items-center gap-1">
                        <button
                          type="button"
                          aria-label={isOpen ? 'Hide tasks' : 'Show all tasks'}
                          aria-expanded={isOpen}
                          disabled={p.items.length < 2}
                          onClick={() =>
                            setExpanded((s) => {
                              const n = new Set(s);
                              if (n.has(p.key)) n.delete(p.key);
                              else n.add(p.key);
                              return n;
                            })
                          }
                          className="shrink-0 text-muted-foreground disabled:opacity-0"
                        >
                          <ChevronRight
                            aria-hidden
                            className={clsx('size-4 transition-transform', isOpen && 'rotate-90')}
                          />
                        </button>
                        {top ? <ItemTitle item={top.item} base={base} /> : null}
                      </div>
                    </td>
                    <td className="border-r border-line px-4 py-3">
                      <PersonCell person={p.person} onClick={() => setSheetKey(p.key)} />
                    </td>
                    <td className="border-r border-line px-4 py-3">
                      {top ? <DaysText days={top.days} /> : null}
                    </td>
                    <td className="border-r border-line px-4 py-3">
                      <LoadBar
                        total={p.items.length}
                        stuck={p.items.filter((o) => o.days >= STALL_DAYS).length}
                        max={maxLoad}
                      />
                    </td>
                    <td className="px-4 py-3">
                      <Status stalled={p.items.filter((o) => o.days >= STALL_DAYS).length} />
                    </td>
                  </tr>
                  {isOpen
                    ? p.items.slice(1).map((o, i, rest) => (
                        <tr
                          key={o.item.id}
                          className="border-b border-line bg-sidebar/50 text-muted-foreground"
                        >
                          <td className="relative border-r border-line py-2 pr-4 pl-11">
                            {/* Tree line back to the parent row, so it reads as one person's tasks. */}
                            <span
                              aria-hidden
                              className={clsx(
                                'absolute top-0 left-6 w-px bg-line-strong',
                                i === rest.length - 1 ? 'h-1/2' : 'h-full',
                              )}
                            />
                            <span
                              aria-hidden
                              className="absolute top-1/2 left-6 h-px w-3 bg-line-strong"
                            />
                            <span className="[&_a]:text-muted-foreground">
                              <ItemTitle item={o.item} base={base} />
                            </span>
                          </td>
                          <td className="border-r border-line px-4 py-2">
                            <span className="flex min-w-0 items-center gap-2.5 opacity-70">
                              <Initial name={firstName(p.person)} seed={p.person?.id} />
                              <span className="truncate" title={firstName(p.person)}>
                                {firstName(p.person)}
                              </span>
                            </span>
                          </td>
                          <td className="border-r border-line px-4 py-2 tabular-nums">
                            {o.days} days
                          </td>
                          <td className="border-r border-line" />
                          <td />
                        </tr>
                      ))
                    : null}
                </Fragment>
              );
            })}
          </tbody>
        </table>
      </TableCard>

      <Sheet open={summaryOpen} onOpenChange={setSummaryOpen}>
        <SheetContent side="right" className="flex w-full flex-col gap-0 p-0 sm:max-w-xl">
          <SheetHeader className="border-b px-6 pt-6 pb-4">
            <SheetTitle className="flex items-center gap-2 font-display text-lg">
              <Lightbulb aria-hidden className="size-4" />
              Team summary
            </SheetTitle>
            <SheetDescription>Written by AI from the numbers on this page.</SheetDescription>
          </SheetHeader>
          <div className="flex-1 overflow-y-auto px-6 py-5 text-sm">
            {aiSummary.isPending ? (
              <div className="flex flex-col gap-3" role="status">
                <span className="sr-only">Writing the summary…</span>
                <Skeleton className="h-6 w-4/5" />
                <Skeleton className="h-4 w-full" />
                <Skeleton className="h-4 w-11/12" />
                <Skeleton className="h-4 w-3/4" />
                <Skeleton className="h-16 w-full" />
              </div>
            ) : aiSummary.isError ? (
              <div className="rounded-xl border border-line p-4">
                <p className="font-medium text-ink">Couldn't write the summary</p>
                <p className="mt-1 text-ink-soft">
                  {aiSummary.error instanceof Error
                    ? aiSummary.error.message
                    : 'Something went wrong.'}
                </p>
                <button
                  type="button"
                  onClick={() => aiSummary.mutate(summaryFacts)}
                  className="mt-3 rounded-md px-2 py-1 text-xs font-medium text-ink-soft hover:bg-muted hover:text-ink"
                >
                  Try again
                </button>
              </div>
            ) : aiSummary.data ? (
              <div className="flex flex-col gap-5">
                <p className="font-display text-lg leading-snug font-medium text-ink">
                  {aiSummary.data.headline}
                </p>

                {aiSummary.data.actions.length ? (
                  <section className="rounded-xl border border-line p-4">
                    <h3 className="text-xs font-medium text-muted-foreground">Today</h3>
                    <ol className="mt-2 flex flex-col gap-2">
                      {aiSummary.data.actions.map((act, i) => (
                        <li key={act} className="flex gap-2.5 text-ink">
                          <span className="w-4 shrink-0 text-muted-foreground tabular-nums">
                            {i + 1}
                          </span>
                          {act}
                        </li>
                      ))}
                    </ol>
                  </section>
                ) : null}

                <dl className="flex flex-col divide-y divide-line rounded-xl border border-line">
                  {(
                    [
                      ['Why stuck', aiSummary.data.why],
                      ['Load', aiSummary.data.load],
                      ['Trend', aiSummary.data.trend],
                    ] as const
                  )
                    .filter(([, v]) => v)
                    .map(([k, v]) => (
                      <div key={k} className="grid grid-cols-[5.5rem_1fr] gap-3 px-4 py-3">
                        <dt className="text-xs font-medium text-muted-foreground">{k}</dt>
                        <dd className="text-ink">{v}</dd>
                      </div>
                    ))}
                </dl>

                {aiSummary.data.upward ? (
                  <section className="rounded-xl border border-line bg-muted/60 p-4">
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="text-xs font-medium text-muted-foreground">
                        Share with leadership
                      </h3>
                      <button
                        type="button"
                        onClick={() =>
                          void navigator.clipboard.writeText(aiSummary.data!.upward).then(
                            () => toast.success('Copied'),
                            () => toast.error("Couldn't copy"),
                          )
                        }
                        className="rounded-md px-2 py-1 text-xs font-medium text-ink-soft hover:bg-card hover:text-ink"
                      >
                        Copy line
                      </button>
                    </div>
                    <p className="mt-1.5 text-ink">“{aiSummary.data.upward}”</p>
                  </section>
                ) : null}

                <div className="flex items-center justify-between border-t border-line pt-3 text-xs text-muted-foreground">
                  <span>AI can make mistakes. Check the numbers on the page.</span>
                  <span className="flex gap-1">
                    <button
                      type="button"
                      onClick={() => {
                        const d = aiSummary.data!;
                        void navigator.clipboard
                          .writeText(
                            [
                              d.headline,
                              '',
                              'Today:',
                              ...d.actions.map((x, i) => `${i + 1}. ${x}`),
                              '',
                              `Why stuck: ${d.why}`,
                              `Load: ${d.load}`,
                              `Trend: ${d.trend}`,
                              '',
                              `For leadership: ${d.upward}`,
                            ].join('\n'),
                          )
                          .then(
                            () => toast.success('Summary copied'),
                            () => toast.error("Couldn't copy"),
                          );
                      }}
                      className="rounded-md px-2 py-1 font-medium text-ink-soft hover:bg-muted hover:text-ink"
                    >
                      Copy all
                    </button>
                  </span>
                </div>
              </div>
            ) : null}
          </div>
        </SheetContent>
      </Sheet>

      <Sheet open={list !== null} onOpenChange={(o) => !o && setListKey(null)}>
        <SheetContent side="right" className="flex w-full flex-col gap-0 p-0 sm:max-w-4xl">
          <SheetHeader className="border-b px-6 pt-6 pb-4">
            <SheetTitle className="font-display text-lg">
              {list?.title} · {list?.rows.length ?? 0}
            </SheetTitle>
            <SheetDescription>{list?.note}</SheetDescription>
          </SheetHeader>
          <div className="flex-1 overflow-y-auto p-4">
            <div className="overflow-hidden rounded-xl border border-line">
              <table className="w-full table-fixed text-sm">
                <thead>
                  <tr className="border-b border-line">
                    <Th
                      icon={<FileText />}
                      sort={listSort.dirOf('task')}
                      onSort={() => listSort.toggle('task')}
                      className="w-[46%] border-r"
                    >
                      Task
                    </Th>
                    <Th
                      icon={<User />}
                      sort={listSort.dirOf('person')}
                      onSort={() => listSort.toggle('person')}
                      className="w-[18%] border-r"
                    >
                      Person
                    </Th>
                    <Th
                      icon={<Clock />}
                      sort={listSort.dirOf('value')}
                      onSort={() => listSort.toggle('value')}
                      className="w-[18%] border-r"
                    >
                      {list?.col}
                    </Th>
                    <Th
                      icon={<Star />}
                      sort={listSort.dirOf('status')}
                      onSort={() => listSort.toggle('status')}
                      className="w-[18%]"
                    >
                      Status
                    </Th>
                  </tr>
                </thead>
                <tbody>
                  {listRows.length === 0 ? (
                    <tr>
                      <td colSpan={4} className="px-4 py-10 text-center">
                        <FileText aria-hidden className="mx-auto size-5 text-muted-foreground" />
                        <p className="mt-2 text-sm font-medium text-ink">No tasks found</p>
                        <p className="mt-0.5 text-xs text-muted-foreground">
                          Nothing matches this list right now.
                        </p>
                      </td>
                    </tr>
                  ) : null}
                  {listRows.map((r) => (
                    <tr
                      key={r.item.id}
                      className="border-b border-line last:border-0 hover:bg-sidebar"
                    >
                      <td className="border-r border-line px-4 py-3">
                        <ItemTitle item={r.item} base={base} />
                      </td>
                      <td className="border-r border-line px-4 py-3">
                        <PersonCell
                          person={r.item.assignedTo}
                          onClick={() => {
                            setListKey(null);
                            setSheetKey(r.item.assignedTo?.id ?? 'none');
                          }}
                        />
                      </td>
                      <td
                        className={clsx(
                          'border-r border-line px-4 py-3 tabular-nums',
                          r.bad ? 'font-medium text-danger' : 'text-ink',
                        )}
                      >
                        {r.right}
                      </td>
                      <td className="px-4 py-3">
                        <StatusLabel state={r.status} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </SheetContent>
      </Sheet>

      <Sheet open={sheetKey !== null} onOpenChange={(o) => !o && setSheetKey(null)}>
        <SheetContent side="right" className="flex w-full flex-col gap-0 p-0 sm:max-w-4xl">
          <SheetHeader className="border-b px-6 pt-6 pb-4">
            <SheetTitle className="flex items-center gap-2 font-display text-lg">
              <Avatar name={sheet?.person?.displayName} seed={sheet?.person?.id} size="sm" />
              {firstName(sheet?.person ?? null)}
            </SheetTitle>
            <SheetDescription>{pluralize(sheet?.items.length ?? 0, 'open item')}</SheetDescription>
          </SheetHeader>
          <div className="flex-1 overflow-y-auto p-4">
            <div className="overflow-hidden rounded-xl border border-line">
              <table className="w-full table-fixed text-sm">
                <thead>
                  <tr className="border-b border-line">
                    <Th
                      icon={<FileText />}
                      sort={personSort.dirOf('task')}
                      onSort={() => personSort.toggle('task')}
                      className="w-[46%] border-r"
                    >
                      Task
                    </Th>
                    <Th
                      icon={<Clock />}
                      sort={personSort.dirOf('days')}
                      onSort={() => personSort.toggle('days')}
                      className="w-[27%] border-r"
                    >
                      Stuck for
                    </Th>
                    <Th
                      icon={<Star />}
                      sort={personSort.dirOf('status')}
                      onSort={() => personSort.toggle('status')}
                      className="w-[27%]"
                    >
                      Status
                    </Th>
                  </tr>
                </thead>
                <tbody>
                  {personRows.map((o) => {
                    const cause = causeById.get(o.item.id);
                    return (
                      <tr
                        key={o.item.id}
                        className="border-b border-line last:border-0 hover:bg-sidebar"
                      >
                        <td className="border-r border-line px-4 py-3">
                          <ItemTitle item={o.item} base={base} />
                        </td>
                        <td className="border-r border-line px-4 py-3">
                          <DaysText days={o.days} />
                        </td>
                        <td className="px-4 py-3">
                          {cause ? (
                            <WorkStatus item={o.item} cause={cause} />
                          ) : (
                            <StatusLabel state="On track" />
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </SheetContent>
      </Sheet>
    </div>
  );
}

function ItemTitle({ item, base }: { item: WorkItemSummary; base: string }) {
  return (
    <Link
      to={`${base}/work-items/${item.id}`}
      className="flex min-w-0 items-center gap-1.5 text-sm text-ink hover:underline"
    >
      <span className="truncate" title={item.title}>
        {item.title}
      </span>
    </Link>
  );
}

function PersonCell({ person, onClick }: { person: PersonRef | null; onClick: () => void }) {
  const name = firstName(person);
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex min-w-0 items-center gap-2.5 text-left text-ink hover:underline"
    >
      <Initial name={name} seed={person?.id} />
      <span className="truncate" title={name}>
        {name}
      </span>
    </button>
  );
}

function Status({ stalled }: { stalled: number }) {
  return (
    <StatusLabel
      state={stalled ? 'Delayed' : 'On track'}
      title={stalled ? `${stalled} stuck` : 'Nothing stuck'}
    />
  );
}

type WorkState = 'Pending' | 'Review' | 'Delayed' | 'Completed' | 'On track';
const WORK_STATE: Record<WorkState, { icon: typeof Eye; fill: string }> = {
  Completed: { icon: CircleCheck, fill: 'fill-success' },
  'On track': { icon: CircleCheck, fill: 'fill-ink-soft' },
  Pending: { icon: Clock3, fill: 'fill-ink-soft' },
  Delayed: { icon: CircleX, fill: 'fill-danger' },
  Review: { icon: Eye, fill: 'fill-ink-soft' },
};

/** Pending = waiting on someone else; Review = in a review state; Delayed = stuck with no outside cause. */
function workStateOf(item: WorkItemSummary, cause: Cause): WorkState {
  if (item.stateCategory === 'Completed') return 'Completed';
  if (
    /review/i.test(`${item.state} ${item.boardColumn ?? ''}`) ||
    cause.likely === 'waiting on review'
  )
    return 'Review';
  if (cause.group === 'Upstream' || cause.likely) return 'Pending';
  return 'Delayed';
}

/** Solid round icon + label, one line, like a status pill without the pill. */
function StatusLabel({ state, title }: { state: WorkState; title?: string }) {
  const { icon: Icon, fill } = WORK_STATE[state];
  if (state === 'Completed')
    return (
      <span
        className="inline-flex items-center gap-1.5 rounded-full bg-success-soft px-2 py-0.5 text-xs font-medium text-success"
        title={title}
      >
        <CircleCheck aria-hidden className="size-3.5 fill-success text-white" strokeWidth={2.5} />
        Completed
      </span>
    );
  return (
    <span className="flex items-center gap-2 text-ink" title={title}>
      {state === 'Review' ? (
        <span className="grid size-4 shrink-0 place-items-center rounded-full bg-ink-soft">
          <Icon aria-hidden className="size-2.5 text-white" strokeWidth={3} />
        </span>
      ) : (
        <Icon aria-hidden className={clsx('size-4 shrink-0 text-white', fill)} strokeWidth={2.5} />
      )}
      {state}
    </span>
  );
}

function WorkStatus({ item, cause }: { item: WorkItemSummary; cause: Cause }) {
  const detail = cause.reason ?? (cause.likely ? `Maybe ${cause.likely}` : 'No reason given yet');
  return <StatusLabel state={workStateOf(item, cause)} title={detail} />;
}

function DaysText({ days }: { days: number }) {
  return (
    <span className="text-ink tabular-nums" title={`${days} working days since the last update`}>
      {days} days
    </span>
  );
}

/** Load: one block per task, red when stuck, so heavy and stuck loads stand out at a glance. */
function LoadBar({ total, stuck, max }: { total: number; stuck: number; max: number }) {
  return (
    <span
      className="flex items-center gap-2"
      title={`${total} ${total === 1 ? 'task' : 'tasks'}, ${stuck} stuck`}
    >
      <span className="w-4 text-ink tabular-nums">{total}</span>
      <span className="flex flex-1 gap-0.5" aria-hidden>
        {Array.from({ length: max }, (_, i) => (
          <span
            key={i}
            className={clsx(
              'h-2 flex-1 rounded-sm',
              i < stuck ? 'bg-danger' : i < total ? 'bg-ink-soft' : 'bg-muted',
            )}
          />
        ))}
      </span>
    </span>
  );
}

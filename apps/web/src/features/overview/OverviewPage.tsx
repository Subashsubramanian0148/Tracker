import { createPortal } from 'react-dom';
import clsx from 'clsx';
import type { PersonRef, WorkItemSummary } from '@ado-metrics/shared';
import { Lightbulb, X, Star, Clock, FileText, User, TrendingUp } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router';
import { Select } from '../../components/ui/Select';
import { mergeFeatures, useFeatureOwners, useTeamSummary, useWorkItems } from '../../api/workItems';
import { useProject } from '../../app/projectContext';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from '@/components/shadcn/sheet';
import { Avatar } from '../../components/ui/Avatar';
import { useToast } from '../../components/ui/Toast';
import { ErrorState } from '../../components/ui/ErrorState';
import { Skeleton } from '../../components/ui/Skeleton';
import { pluralize } from '../../lib/format';
import { useNow } from '../../lib/hooks';
import { predictDelays } from './predict';
import { STALL_DAYS, causeOf, daysWaiting, isInProgress, useDetails, type Cause } from './stalls';
import {
  PerformanceSummary,
  type SummaryMetric,
  TABLE_STYLE,
  TableCard,
  Th,
  ViewAllButton,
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

type ListKey = 'stuck' | 'veryStuck' | 'time' | 'open' | 'done' | 'delayed' | 'pending' | 'review';
interface ListRow {
  item: WorkItemSummary;
  right: string;
  sortValue: number;
  status: WorkState;
  bad?: boolean;
}

const firstName = (p: PersonRef | null) => p?.displayName ?? 'Unassigned';

/** People on the board who are not in the UX team; their work is left out of the Overview. */
const NOT_IN_UX = ['vignesh', 'annamalai', 'senthil'];
const isOutsideUx = (name: string | null | undefined) =>
  !!name && NOT_IN_UX.some((n) => name.toLowerCase().startsWith(n));

/** Home: what is stalled and why, then every person A–Z with what they are on. */
export function OverviewPage() {
  const [tabSlot, setTabSlot] = useState<HTMLElement | null>(null);
  // The alert strip only shows while the Stuck work table is off-screen, so it never repeats it.
  const [stuckInView, setStuckInView] = useState(false);
  useEffect(() => {
    const id = requestAnimationFrame(() => setTabSlot(document.getElementById('page-tab-actions')));
    return () => cancelAnimationFrame(id);
  }, []);
  const { project, teamId } = useProject();
  const now = useNow();
  const toast = useToast();
  const q = useWorkItems(project.id, { teamId, pageSize: 200 });
  const featuresQ = useWorkItems(project.id, { teamId, pageSize: 200, type: 'Feature' });
  const featureOwners = useFeatureOwners(project.id);
  useEffect(() => {
    let io: IntersectionObserver | undefined;
    const id = requestAnimationFrame(() => {
      const el = document.getElementById('stuck-work');
      if (!el) return;
      io = new IntersectionObserver(([e]) => setStuckInView(Boolean(e?.isIntersecting)), {
        threshold: 0.2,
      });
      io.observe(el);
    });
    return () => {
      cancelAnimationFrame(id);
      io?.disconnect();
    };
  }, [q.data]);
  const [personFilter, setPersonFilter] = useState('');
  const allItems = useMemo(
    () =>
      q.data
        ? mergeFeatures(
            q.data.items.filter((i) => !isOutsideUx(i.assignedTo?.displayName)),
            featuresQ.data?.items ?? [],
            featureOwners.data,
          )
        : undefined,
    [q.data, featuresQ.data, featureOwners.data],
  );
  const items = useMemo(
    () =>
      personFilter
        ? allItems?.filter((i) => (i.assignedTo?.id ?? 'none') === personFilter)
        : allItems,
    [allItems, personFilter],
  );
  const peopleOptions = useMemo(() => {
    const seen = new Map<string, string>();
    for (const i of allItems ?? []) {
      const id = i.assignedTo?.id ?? 'none';
      if (!seen.has(id)) seen.set(id, firstName(i.assignedTo));
    }
    return [
      { value: '', label: 'All people' },
      ...[...seen]
        .sort((a, b) => a[1].localeCompare(b[1]))
        .map(([value, label]) => ({ value, label })),
    ];
  }, [allItems]);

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

  const listSort = useTableSort<'task' | 'person' | 'value' | 'status'>();
  const personSort = useTableSort<'task' | 'days' | 'status'>();
  const [sheetKey, setSheetKey] = useState<string | null>(null);
  const [listKey, setListKey] = useState<ListKey | null>(null);
  const [summaryOpen, setSummaryOpen] = useState(false);
  const [memberSearch, setMemberSearch] = useState('');
  const memberSort = useTableSort<'name' | 'progress'>();
  const [alertHidden, setAlertHidden] = useState(
    () => sessionStorage.getItem('overview.alertHidden') ?? '',
  );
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

  const STUCK_TOP = 5;
  const stuckShown = [...stalled].sort((a, b) => b.days - a.days).slice(0, STUCK_TOP);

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
  // Load: open tasks shared by the people who have any.
  const busyPeople = team.length;
  const perPerson = busyPeople ? (open.length / busyPeople).toFixed(1) : '0';
  const sheet = team.find((p) => p.key === sheetKey);

  // This month vs last month, day by day, for the selected tile.
  const today = new Date(now);
  const monthStart = (back: number) =>
    new Date(today.getFullYear(), today.getMonth() - back, 1).getTime();
  const ts = (iso: string | null) => (iso ? new Date(iso).getTime() : null);
  // Done per week, last 8 weeks (oldest first).
  const weeklyDone = Array.from({ length: 12 }, (_, k) => {
    const back = 11 - k;
    const end = now - back * 7 * DAY;
    const start = end - 7 * DAY;
    return {
      start,
      count: (items ?? []).filter((i) => {
        const c = ts(i.completedDate);
        return c != null && c > start && c <= end;
      }).length,
    };
  });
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

  // What each card's "View tasks" opens: the tasks behind that number.
  const thirtyDaysAgo = now - 30 * DAY;
  const openStatus = (o: Open): WorkState => {
    const cause = causeById.get(o.item.id);
    return cause ? workStateOf(o.item, cause) : 'On track';
  };
  const byState = (state: WorkState) =>
    [...open]
      .filter((o) => openStatus(o) === state)
      .sort((a, b) => b.days - a.days)
      .map((o) => ({
        item: o.item,
        right: `${o.days} days`,
        sortValue: o.days,
        status: state,
        bad: state === 'Delayed',
      }));
  const delayedRows = byState('Delayed');
  const pendingRows = byState('Pending');
  const reviewRows = byState('Review');
  const onTrackRows = byState('On track');
  // "Pending" in the summary: everything still in progress that is not delayed.
  const notDoneRows = [...pendingRows, ...reviewRows, ...onTrackRows].sort(
    (x, y) => y.sortValue - x.sortValue,
  );
  const lists: Record<ListKey, { title: string; note: string; col: string; rows: ListRow[] }> = {
    stuck: {
      title: 'Delayed',
      note: 'No update for 4+ days. Oldest first.',
      col: 'Delayed for',
      rows: [...stalled]
        .sort((a, b) => b.days - a.days)
        .map((o) => ({
          item: o.item,
          right: `${o.days} days`,
          sortValue: o.days,
          status: workStateOf(o.item, o.cause),
          bad: true,
        })),
    },
    delayed: {
      title: 'Delayed tasks',
      note: 'No update for 4+ days. Oldest first.',
      col: 'Waiting',
      rows: delayedRows,
    },
    pending: {
      title: 'In progress',
      note: 'Still in progress and not delayed. Oldest first.',
      col: 'Waiting',
      rows: notDoneRows,
    },
    review: {
      title: 'In review',
      note: 'Waiting for someone to check. Oldest first.',
      col: 'Waiting',
      rows: reviewRows,
    },
    veryStuck: {
      title: 'Stuck 10+ days',
      note: 'No update in 10 or more days. Longest first.',
      col: 'Delayed for',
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

  // Performance summary: three key numbers, each with an 8-week sparkline.
  const weekEnds = Array.from({ length: 8 }, (_, k) => now - (7 - k) * 7 * DAY);
  const pctChange = (a: number, b: number) => (b ? Math.round(((a - b) / b) * 100) : null);
  const donePct = pctChange(finishedNow, finishedThen);
  // Roughly how many tasks had gone 4+ working days without an update at a past moment.
  const stuckAt = (t: number) =>
    items.filter((i) => {
      const changed = ts(i.changedDate);
      const started = ts(i.activatedDate ?? i.createdDate);
      const done = ts(i.completedDate);
      const openThenAt =
        started != null &&
        started < t &&
        (i.stateCategory === 'InProgress' || (done != null && done >= t));
      return openThenAt && changed != null && changed <= t && daysWaiting(i, t) >= STALL_DAYS;
    }).length;
  const delayedPct = pctChange(delayedRows.length, stuckAt(lastMonthSameDay));
  const summaryMetrics: SummaryMetric[] = [
    {
      label: 'Delayed',
      value: delayedRows.length,
      unit: 'tasks',
      change:
        delayedPct == null || delayedPct === 0
          ? undefined
          : {
              text: `${Math.abs(delayedPct)}%`,
              tone: delayedPct > 0 ? 'bad' : 'good',
              up: delayedPct > 0,
            },
      note:
        delayedPct == null
          ? 'no update in 4+ days'
          : delayedPct === 0
            ? 'Same as last month'
            : 'than last month',
      series: weekEnds.map(stuckAt),
      sparkTone: delayedRows.length ? 'bad' : 'neutral',
      alert: delayedRows.length > 0,
      onView: () => setListKey('delayed'),
    },
    {
      label: 'In progress',
      value: notDoneRows.length,
      unit: 'tasks',
      note: 'not delayed',
      series: weekEnds.map((t) => Math.max(0, openAt(t) - stuckAt(t))),
      sparkTone: 'good',
      onView: () => setListKey('pending'),
    },
    {
      label: 'Completed this month',
      value: finishedNow,
      unit: 'tasks',
      // Always framed positively: ahead of last month, or progress toward it.
      change:
        donePct == null
          ? undefined
          : donePct >= 0
            ? { text: `${donePct}%`, tone: 'good', up: true }
            : { text: `${100 + donePct}%`, tone: 'good', up: true },
      note: donePct == null ? 'this month' : donePct >= 0 ? 'than last month' : 'of last month',
      series: weeklyDone.slice(-8).map((w) => w.count),
      onView: () => setListKey('done'),
    },
  ];

  // Team table: each person's open, delayed and done-this-month work, plus progress.
  const memberMap = new Map<
    string,
    { key: string; person: PersonRef | null; open: number; delayed: number; done: number }
  >();
  const memberOf = (person: PersonRef | null) => {
    const key = person?.id ?? 'none';
    const m = memberMap.get(key) ?? { key, person, open: 0, delayed: 0, done: 0 };
    memberMap.set(key, m);
    return m;
  };
  for (const o of open) memberOf(o.item.assignedTo).open++;
  for (const r of delayedRows) memberOf(r.item.assignedTo).delayed++;
  for (const r of lists.done.rows) memberOf(r.item.assignedTo).done++;
  const members = [...memberMap.values()].map((m) => ({
    ...m,
    name: firstName(m.person),
    progress: m.done + m.open ? Math.round((m.done / (m.done + m.open)) * 100) : 0,
  }));
  const teamDone = members.reduce((n, m) => n + m.done, 0);
  const teamProgress =
    teamDone + open.length ? Math.round((teamDone / (teamDone + open.length)) * 100) : 0;
  const memberNeedle = memberSearch.trim().toLowerCase();
  const memberRows = sortRows(
    members
      .filter((m) => !memberNeedle || m.name.toLowerCase().includes(memberNeedle))
      // Default: people who need help first, then most open work.
      .sort((a, b) => b.delayed - a.delayed || b.open - a.open || a.name.localeCompare(b.name)),
    memberSort.sort,
    (m, k) => (k === 'name' ? m.name : m[k]),
  );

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

  // Early delay prediction: open tasks likely to cross the 4-day line soon.
  const risks = predictDelays(open, allItems ?? [], now);
  const RISK_TOP = 5;

  return (
    <div className="flex flex-col gap-6 pb-20">
      {stalled.length && !stuckInView && alertHidden !== String(stalled.length) ? (
        <div
          role="status"
          className="fixed inset-x-0 bottom-6 z-30 mx-auto flex w-fit max-w-[calc(100%-2rem)] items-center gap-3 rounded-full border border-danger/15 bg-danger-soft/95 py-2 pr-2 pl-4 text-sm shadow-lg backdrop-blur"
        >
          <span aria-hidden className="size-2 shrink-0 rounded-full bg-danger" />
          <p className="min-w-0 flex-1 truncate text-ink">
            <span className="font-medium">Delayed work needs your attention</span>
            <span className="text-ink-soft"> · No update in 4+ days</span>
          </p>
          <button
            type="button"
            onClick={() => setListKey('stuck')}
            className="shrink-0 rounded-md px-2 py-1 text-xs font-medium text-ink underline decoration-ink/30 underline-offset-2 hover:decoration-ink"
          >
            View tasks
          </button>
          <button
            type="button"
            aria-label="Dismiss"
            onClick={() => {
              const v = String(stalled.length);
              sessionStorage.setItem('overview.alertHidden', v);
              setAlertHidden(v);
            }}
            className="grid size-7 shrink-0 place-items-center rounded-md text-ink-soft hover:bg-card/70 hover:text-ink"
          >
            <X aria-hidden className="size-4" />
          </button>
        </div>
      ) : null}

      <h2 className="sr-only">Overview</h2>
      {tabSlot
        ? createPortal(
            <>
              <Select
                label="Filter by person"
                hideLabel
                options={peopleOptions}
                value={personFilter}
                onChange={setPersonFilter}
                triggerClassName="h-9 min-w-40 rounded-lg text-sm"
              />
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
            </>,
            tabSlot,
          )
        : null}

      <PerformanceSummary
        title="Performance summary"
        subtitle="How the team is doing this month."
        metrics={summaryMetrics}
      />

      <TableCard
        id="stuck-work"
        title="Delayed tasks"
        action={
          stalled.length > STUCK_TOP ? <ViewAllButton onClick={() => setListKey('stuck')} /> : null
        }
      >
        {stalled.length === 0 ? (
          <p className="px-3 py-4 text-sm text-ink-soft">
            Nothing is stalled. Every open item was updated in the last {STALL_DAYS} working days.
          </p>
        ) : (
          <div>
            <table className="w-full text-sm [&_td]:whitespace-nowrap [&_td:first-child]:w-full [&_td:first-child]:max-w-0">
              <thead className="sticky top-0 bg-card">
                <tr className="border-b border-line">
                  <Th icon={<FileText />} className="w-full">
                    Task
                  </Th>
                  <Th icon={<User />}>Person</Th>
                  <Th icon={<Clock />}>Delayed for</Th>
                </tr>
              </thead>
              <tbody>
                {stuckShown.map((s) => (
                  <tr
                    key={s.item.id}
                    className="group border-b border-line last:border-0 hover:bg-sidebar"
                  >
                    <td className="px-4 py-3">
                      <ItemTitle item={s.item} base={base} />
                    </td>
                    <td className="px-4 py-3">
                      <PersonCell
                        person={s.item.assignedTo}
                        onClick={() => setSheetKey(s.item.assignedTo?.id ?? 'none')}
                      />
                    </td>
                    <td className="px-4 py-3">
                      <span className="inline-flex items-center gap-1.5 text-ink-soft">
                        <Clock aria-hidden className="size-3.5" />
                        <DaysText days={s.days} />
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </TableCard>

      <TableCard title="May slip soon">
        {risks.length === 0 ? (
          <p className="px-4 py-4 text-sm text-ink-soft">Nothing at risk right now.</p>
        ) : (
          <table className="w-full text-sm [&_td]:whitespace-nowrap [&_td:first-child]:w-full [&_td:first-child]:max-w-0">
            <thead>
              <tr className="border-b border-line">
                <Th icon={<FileText />} className="w-full">
                  Task
                </Th>
                <Th icon={<User />}>Person</Th>
                <Th icon={<TrendingUp />}>Risk</Th>
                <Th>Why</Th>
              </tr>
            </thead>
            <tbody>
              {risks.slice(0, RISK_TOP).map((r) => (
                <tr key={r.item.id} className="border-b border-line last:border-0 hover:bg-sidebar">
                  <td className="px-4 py-3">
                    <ItemTitle item={r.item} base={base} />
                  </td>
                  <td className="px-4 py-3">
                    <PersonCell
                      person={r.item.assignedTo}
                      onClick={() => setSheetKey(r.item.assignedTo?.id ?? 'none')}
                    />
                  </td>
                  <td className="px-4 py-3">
                    <span
                      className={clsx(
                        'inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-xs font-medium tabular-nums',
                        r.level === 'high'
                          ? 'bg-danger-soft text-danger'
                          : 'bg-warn-soft text-warn',
                      )}
                    >
                      {r.level === 'high' ? 'High' : 'Medium'} · {r.score}%
                    </span>
                  </td>
                  <td className="max-w-72 px-4 py-3">
                    <span className="block truncate text-ink-soft" title={r.reasons.join(' · ')}>
                      {r.reasons[0]}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </TableCard>

      <TableCard
        title="Team"
        meta={
          <span className="flex items-center gap-3">
            <span>{`${members.length} people · ${teamProgress}% done this month`}</span>
            <span aria-hidden className="h-3 w-px bg-line-strong" />
            {(
              [
                ['Done', 'bg-teal-500'],
                ['In progress', 'bg-blue-500'],
                ['Delayed', 'bg-red-500'],
              ] as const
            ).map(([label, dot]) => (
              <span key={label} className="flex items-center gap-1.5 font-normal text-ink-soft">
                <span className={`size-2 rounded-full ${dot}`} />
                {label}
              </span>
            ))}
          </span>
        }
        action={
          <input
            type="search"
            value={memberSearch}
            onChange={(e) => setMemberSearch(e.target.value)}
            placeholder="Find a person…"
            aria-label="Find a person"
            className="h-9 w-48 rounded-lg border border-line bg-card px-3 text-sm text-ink placeholder:text-ink-soft focus:border-line-strong focus:outline-none"
          />
        }
      >
        {memberRows.length === 0 ? (
          <p className="px-4 py-6 text-sm text-ink-soft">
            {memberSearch ? 'Nobody matches your search.' : 'No one has tasks yet.'}
          </p>
        ) : (
          <table className="w-full text-sm [&_td]:whitespace-nowrap [&_td:first-child]:w-full [&_td:first-child]:max-w-0">
            <thead>
              <tr>
                <Th
                  sort={memberSort.dirOf('name')}
                  onSort={() => memberSort.toggle('name')}
                  className="w-full"
                >
                  Member
                </Th>
                <Th
                  sort={memberSort.dirOf('progress')}
                  onSort={() => memberSort.toggle('progress')}
                >
                  Progress
                </Th>
              </tr>
            </thead>
            <tbody>
              {memberRows.map((m) => (
                <tr
                  key={m.key}
                  onClick={() => setSheetKey(m.key)}
                  className="cursor-pointer hover:bg-muted/40"
                >
                  <td>
                    <button
                      type="button"
                      onClick={() => setSheetKey(m.key)}
                      className="flex min-w-0 items-center gap-3 text-left text-ink hover:underline"
                    >
                      <Avatar name={m.person?.displayName} seed={m.person?.id} size="md" />
                      <span className="truncate">{m.person?.displayName ?? 'Unassigned'}</span>
                    </button>
                  </td>
                  <td>
                    <span className="flex items-center gap-2.5">
                      <SegmentBar done={m.done} pending={m.open - m.delayed} delayed={m.delayed} />
                      <span className="w-20 text-right text-ink-soft tabular-nums">
                        {m.done}/{m.done + m.open} done
                      </span>
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </TableCard>

      {/* Load per person is hidden for now. To bring it back, restore:
      <LoadChart
      rows={team.map((p) => ({
      key: p.key,
      name: firstName(p.person),
      total: p.items.length,
      stuck: p.items.filter((o) => o.days >= STALL_DAYS).length,
      }))}
      onPick={(k) => setSheetKey(k)}
      />
      */}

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
              <div className="flex flex-col" role="status">
                <span className="sr-only">Writing the summary…</span>
                <SummarySkeleton />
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
                    <h3 className="text-xs font-medium text-ink-soft">Today</h3>
                    <ol className="mt-2 flex flex-col gap-2">
                      {aiSummary.data.actions.map((act, i) => (
                        <li key={act} className="flex gap-2.5 text-ink">
                          <span className="w-4 shrink-0 text-ink-soft tabular-nums">{i + 1}</span>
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
                        <dt className="text-xs font-medium text-ink-soft">{k}</dt>
                        <dd className="text-ink">{v}</dd>
                      </div>
                    ))}
                </dl>

                {aiSummary.data.upward ? (
                  <section className="rounded-xl border border-line bg-muted/60 p-4">
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="text-xs font-medium text-ink-soft">Share with leadership</h3>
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

                <div className="flex items-center justify-between border-t border-line pt-3 text-xs text-ink-soft">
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
            <div className={TABLE_STYLE}>
              <table className="w-full text-sm [&_td]:whitespace-nowrap [&_td:first-child]:w-full [&_td:first-child]:max-w-0">
                <thead>
                  <tr className="border-b border-line">
                    <Th
                      icon={<FileText />}
                      sort={listSort.dirOf('task')}
                      onSort={() => listSort.toggle('task')}
                      className="w-full"
                    >
                      Task
                    </Th>
                    <Th
                      icon={<User />}
                      sort={listSort.dirOf('person')}
                      onSort={() => listSort.toggle('person')}
                    >
                      Person
                    </Th>
                    <Th
                      icon={<Clock />}
                      sort={listSort.dirOf('value')}
                      onSort={() => listSort.toggle('value')}
                    >
                      {list?.col}
                    </Th>
                    <Th
                      icon={<Star />}
                      sort={listSort.dirOf('status')}
                      onSort={() => listSort.toggle('status')}
                    >
                      Status
                    </Th>
                  </tr>
                </thead>
                <tbody>
                  {listRows.length === 0 ? (
                    <tr>
                      <td colSpan={4} className="px-4 py-10 text-center">
                        <FileText aria-hidden className="mx-auto size-5 text-ink-soft" />
                        <p className="mt-2 text-sm font-medium text-ink">No tasks found</p>
                        <p className="mt-0.5 text-xs text-ink-soft">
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
                      <td className="px-4 py-3">
                        <ItemTitle item={r.item} base={base} />
                      </td>
                      <td className="px-4 py-3">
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
                          'px-4 py-3 tabular-nums',
                          r.bad ? 'font-medium text-ink' : 'text-ink',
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
            <div className={TABLE_STYLE}>
              <table className="w-full text-sm [&_td]:whitespace-nowrap [&_td:first-child]:w-full [&_td:first-child]:max-w-0">
                <thead>
                  <tr className="border-b border-line">
                    <Th
                      icon={<FileText />}
                      sort={personSort.dirOf('task')}
                      onSort={() => personSort.toggle('task')}
                      className="w-full"
                    >
                      Task
                    </Th>
                    <Th
                      icon={<Clock />}
                      sort={personSort.dirOf('days')}
                      onSort={() => personSort.toggle('days')}
                    >
                      Delayed for
                    </Th>
                    <Th
                      icon={<Star />}
                      sort={personSort.dirOf('status')}
                      onSort={() => personSort.toggle('status')}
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
                        <td className="px-4 py-3">
                          <ItemTitle item={o.item} base={base} />
                        </td>
                        <td className="px-4 py-3">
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
      <Avatar name={person?.displayName} seed={person?.id} size="xs" />
      <span className="truncate" title={name}>
        {name}
      </span>
    </button>
  );
}

type WorkState = 'Pending' | 'Review' | 'Delayed' | 'Completed' | 'On track';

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

const STATE_PILL: Record<WorkState, string> = {
  Delayed: 'border-danger/20 bg-danger-soft text-danger',
  Pending: 'border-warn/25 bg-warn-soft text-warn',
  Review: 'border-primary/20 bg-brand-soft text-primary',
  'On track': 'border-success/20 bg-success-soft text-success',
  Completed: 'border-success/20 bg-success-soft text-success',
};

/** Status: black text with one coloured dot, so colour marks the state without shouting. */
function StatusLabel({ state, title }: { state: WorkState; title?: string }) {
  return (
    <span
      className={clsx(
        'inline-flex items-center rounded-md border px-2 py-0.5 text-xs font-medium',
        STATE_PILL[state],
      )}
      title={title}
    >
      {state === 'Review' ? 'In review' : state}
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

function SummarySkeleton() {
  return (
    <div className="flex flex-col gap-5" aria-hidden>
      <Skeleton className="h-6 w-3/4" />
      <div className="rounded-xl border border-line p-4">
        <Skeleton className="h-3 w-12" />
        <div className="mt-3 flex flex-col gap-3">
          {['w-11/12', 'w-4/5', 'w-2/3'].map((w, i) => (
            <div key={w} className="flex items-center gap-2.5">
              <span className="w-4 shrink-0 text-ink-soft/50 tabular-nums">{i + 1}</span>
              <Skeleton className={`h-4 ${w}`} />
            </div>
          ))}
        </div>
      </div>
      <div className="flex flex-col divide-y divide-line rounded-xl border border-line">
        {['w-3/4', 'w-2/3', 'w-5/6'].map((w) => (
          <div key={w} className="grid grid-cols-[5.5rem_1fr] items-center gap-3 px-4 py-3.5">
            <Skeleton className="h-3 w-14" />
            <Skeleton className={`h-4 ${w}`} />
          </div>
        ))}
      </div>
      <div className="rounded-xl border border-line bg-muted/60 p-4">
        <div className="flex items-center justify-between">
          <Skeleton className="h-3 w-28" />
          <Skeleton className="h-3 w-14" />
        </div>
        <Skeleton className="mt-3 h-4 w-4/5" />
      </div>
    </div>
  );
}

const SEGMENTS = 30;

/** Tick-style bar: completed (teal), in progress (blue), delayed (red), split by share of tasks. */
function SegmentBar({
  done,
  pending,
  delayed,
  segments = SEGMENTS,
  className = 'h-5',
}: {
  done: number;
  pending: number;
  delayed: number;
  segments?: number;
  className?: string;
}) {
  const total = done + pending + delayed;
  const nDone = total ? Math.round((done / total) * segments) : 0;
  const nDelayed = total ? Math.round((delayed / total) * segments) : 0;
  const nPending = total ? Math.max(0, segments - nDone - nDelayed) : 0;
  const colorAt = (i: number) =>
    i < nDone
      ? 'bg-teal-500'
      : i < nDone + nPending
        ? 'bg-blue-500'
        : i < nDone + nPending + nDelayed
          ? 'bg-red-500'
          : 'bg-muted';
  return (
    <span
      className={`flex items-stretch gap-[2px] ${className}`}
      title={`${done} completed · ${pending} in progress · ${delayed} delayed`}
      aria-label={`${done} completed, ${pending} in progress, ${delayed} delayed`}
      role="img"
    >
      {Array.from({ length: segments }, (_, i) => (
        <span key={i} className={`w-[3px] rounded-[1px] ${colorAt(i)}`} />
      ))}
    </span>
  );
}

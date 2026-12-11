import { createPortal } from 'react-dom';
import clsx from 'clsx';
import { useClickBurst } from '@/components/ui/ClickBurst';
import { AiPet } from '@/components/ui/AiPet';
import type { PersonRef, WorkItemSummary } from '@ado-metrics/shared';
import {
  ArrowDownRight,
  ArrowUpRight,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Clock,
  ExternalLink,
  FileText,
  GanttChart,
  History,
  Lightbulb,
  Sheet as SheetIcon,
  Star,
  User,
} from 'lucide-react';
import { Fragment, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { Select } from '../../components/ui/Select';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/shadcn/tooltip';
import {
  mergeFeatures,
  useCreateDelayReason,
  useFeatureOwners,
  useSummaryEnabled,
  useTeamSummary,
  useWhyStuck,
  useHistoryStart,
  useWorkItems,
  useWorkItemsAsOf,
} from '../../api/workItems';
import { useProject } from '../../app/projectContext';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from '@/components/shadcn/sheet';
import { useDelayCategories } from '../../api/delays';
import { Avatar } from '../../components/ui/Avatar';
import { Badge } from '../../components/ui/Badge';
import { useToast } from '../../components/ui/Toast';
import { ErrorState } from '../../components/ui/ErrorState';
import { Skeleton } from '../../components/ui/Skeleton';
import { formatDate, formatRelative, pluralize } from '../../lib/format';
import { useNow } from '../../lib/hooks';
import { predictDelays } from './predict';
import { StorySheet } from './StorySheet';
import { StoryTaskRows, StoryTasksToggle } from './StoryTasks';
import { stageOf } from '../board/stages';
import { STALL_DAYS, causeOf, daysWaiting, isInProgress, useDetails, type Cause } from './stalls';
import {
  PerformanceSummary,
  type SummaryMetric,
  TABLE_STYLE,
  TableCard,
  Th,
  sortRows,
  useTableSort,
  Sparkline,
} from './DashboardParts';

/** Shortest time Summarize shows its status words before the answer opens. */
const SUMMARY_MIN_WAIT = 2500;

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
  useEffect(() => {
    const id = requestAnimationFrame(() => setTabSlot(document.getElementById('page-tab-actions')));
    return () => cancelAnimationFrame(id);
  }, []);
  const { project, teamId } = useProject();
  const liveNow = useNow();
  const toast = useToast();
  // Month filter: ?month=YYYY-MM shows that month as it was on its last day. None = live.
  const [params, setParams] = useSearchParams();
  const month = pastMonth(params.get('month'), liveNow);
  const setMonth = (m: string | null) =>
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        if (m) next.set('month', m);
        else next.delete('month');
        return next;
      },
      { replace: true },
    );
  const monthEnd = month ? endOfMonth(month) : null;
  const now = monthEnd ?? liveNow;
  const isPast = monthEnd != null;
  const asOfQ = useWorkItemsAsOf(
    project.id,
    monthEnd ? new Date(monthEnd).toISOString() : null,
    teamId,
  );
  const historyStart = useHistoryStart(project.id).data?.from ?? null;
  const q = useWorkItems(project.id, { teamId, pageSize: 200 });
  const featuresQ = useWorkItems(project.id, { teamId, pageSize: 200, type: 'Feature' });
  const featureOwners = useFeatureOwners(project.id);
  const aiEnabled = useSummaryEnabled(project.id).data?.enabled ?? false;
  const allItems = useMemo(() => {
    if (isPast) {
      if (!asOfQ.data) return undefined;
      const past = asOfQ.data.filter((i) => !isOutsideUx(i.assignedTo?.displayName));
      return mergeFeatures(
        past.filter((i) => i.type !== 'Feature'),
        past.filter((i) => i.type === 'Feature'),
        featureOwners.data,
      );
    }
    return q.data
      ? mergeFeatures(
          q.data.items.filter((i) => !isOutsideUx(i.assignedTo?.displayName)),
          featuresQ.data?.items ?? [],
          featureOwners.data,
        )
      : undefined;
  }, [isPast, asOfQ.data, q.data, featuresQ.data, featureOwners.data]);
  const items = allItems;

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
  // People whose other open stories are shown under their row.
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  // Main stories whose child items are listed under their row.
  const [tasksOpen, setTasksOpen] = useState<Set<number>>(new Set());
  const [teamView, setTeamView] = useState<TeamView>('table');
  // Timeline: its range, and whether finished tasks are drawn too.
  const [timelineScale, setTimelineScale] = useState<TimelineScale>('weeks');
  const [timelineShift, setTimelineShift] = useState(0);
  const [listKey, setListKey] = useState<ListKey | null>(null);
  // AI guesses for delayed stories with no recorded reason, by work item id.
  const [guesses, setGuesses] = useState<Record<number, string>>({});
  const [story, setStory] = useState<{
    id: number;
    problem: string | null;
    ux: PersonRef | null;
  } | null>(null);
  const [summaryOpen, setSummaryOpen] = useState(false);
  // Summarize shows its own wait on the button, at least SUMMARY_MIN_WAIT, then opens the sheet.
  // progress: 0-100 while waiting (fills the button), null when idle.
  const [progress, setProgress] = useState<number | null>(null);
  const thinking = progress !== null;
  const thinkTimer = useRef<number | undefined>(undefined);
  const thinkTick = useRef<number | undefined>(undefined);
  useEffect(
    () => () => {
      window.clearTimeout(thinkTimer.current);
      window.clearInterval(thinkTick.current);
    },
    [],
  );
  const { fire: fireBurst, burst: clickBurst } = useClickBurst();
  // The pet tilts its head curiously while the pointer (or keyboard focus) is on Summarize.
  const [petCurious, setPetCurious] = useState(false);
  const thinkStep = progress == null ? 0 : progress < 34 ? 0 : progress < 67 ? 1 : 2;
  const [memberSearch, setMemberSearch] = useState('');
  // Team filter: a status, or Done (people who finished work this month).
  const [teamStatus, setTeamStatus] = useState<'All' | TeamStatus | 'Done'>('All');
  const showDone = teamStatus === 'Done';
  const memberSort = useTableSort<'name' | 'open'>();
  const aiSummary = useTeamSummary(project.id);

  if (q.isError) return <ErrorState error={q.error} onRetry={() => void q.refetch()} />;
  if (asOfQ.isError) return <ErrorState error={asOfQ.error} onRetry={() => void asOfQ.refetch()} />;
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
  // Words for the cards: "this month / last month" live, or the month names for a past month.
  const monthName = (t: number) => new Date(t).toLocaleDateString(undefined, { month: 'long' });
  const endDay = monthEnd
    ? new Date(monthEnd).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })
    : '';
  const thisLabel = monthEnd ? `in ${monthName(monthEnd)}` : 'this month';
  const lastLabel = monthEnd
    ? monthName(
        new Date(new Date(monthEnd).getFullYear(), new Date(monthEnd).getMonth() - 1, 1).getTime(),
      )
    : 'last month';
  const onDay = (label: string) => (isPast ? `${label} on ${endDay}` : label);
  const stalled: Stalled[] = open
    .filter((o) => o.days >= STALL_DAYS)
    .map((o) => ({ ...o, cause: causeOf(details.byId.get(o.item.id)) }));
  const causeById = new Map(stalled.map((s) => [s.item.id, s.cause]));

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
  // Stuck for STALL_DAYS or more is Delayed, whatever the reason, so the Delayed card, the
  // Team status and Needs attention always agree. The reason explains the delay; it doesn't
  // make it on time.
  const openStatus = (o: Open): WorkState => (causeById.has(o.item.id) ? 'Delayed' : 'On track');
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
      title: `Done ${thisLabel}`,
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
  const showReason = listKey === 'delayed' || listKey === 'stuck';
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
  const progressPct = pctChange(
    notDoneRows.length,
    Math.max(0, openThen - stuckAt(lastMonthSameDay)),
  );
  const delayedPct = pctChange(delayedRows.length, stuckAt(lastMonthSameDay));
  // In progress and Completed first; Delayed last.
  const summaryMetrics: SummaryMetric[] = [
    {
      label: onDay('In progress'),
      value: notDoneRows.length,
      unit: notDoneRows.length === 1 ? 'task' : 'tasks',
      change:
        progressPct == null || progressPct === 0
          ? undefined
          : { text: `${Math.abs(progressPct)}%`, tone: 'good', up: progressPct > 0 },
      note: progressPct == null || progressPct === 0 ? 'not delayed' : `than ${lastLabel}`,
      series: weekEnds.map((t) => Math.max(0, openAt(t) - stuckAt(t))),
      sparkTone: 'good',
      onView: () => setListKey('pending'),
    },
    {
      label: `Completed ${thisLabel}`,
      value: finishedNow,
      unit: finishedNow === 1 ? 'task' : 'tasks',
      // Always framed positively: ahead of last month, or progress toward it.
      change:
        donePct == null
          ? undefined
          : donePct >= 0
            ? { text: `${donePct}%`, tone: 'good', up: true }
            : { text: `${100 + donePct}%`, tone: 'good', up: true },
      note: donePct == null ? thisLabel : donePct >= 0 ? `than ${lastLabel}` : `of ${lastLabel}`,
      series: weeklyDone.slice(-8).map((w) => w.count),
      onView: () => setListKey('done'),
    },
    {
      label: onDay('Delayed'),
      value: delayedRows.length,
      unit: delayedRows.length === 1 ? 'task' : 'tasks',
      // Last month had none: a percentage means nothing, so show the plain count instead.
      change:
        delayedPct == null
          ? delayedRows.length
            ? { text: `${delayedRows.length}`, tone: 'bad', up: true }
            : undefined
          : delayedPct === 0
            ? undefined
            : {
                text: `${Math.abs(delayedPct)}%`,
                tone: delayedPct > 0 ? 'bad' : 'good',
                up: delayedPct > 0,
              },
      note:
        delayedPct == null
          ? delayedRows.length
            ? `vs 0 ${isPast ? 'in ' : ''}${lastLabel}`
            : `none then or ${isPast ? 'in ' : ''}${lastLabel}`
          : delayedPct === 0
            ? `Same as ${lastLabel}`
            : `than ${lastLabel}`,
      series: weekEnds.map(stuckAt),
      sparkTone: delayedRows.length ? 'bad' : 'neutral',
      alert: delayedRows.length > 0,
      // Delayed stories are already listed in Needs attention: go there rather than open a copy.
      onView: () =>
        document
          .getElementById('attention')
          ?.scrollIntoView({ behavior: 'smooth', block: 'start' }),
    },
  ];

  // Team table: each person's open, delayed and done-this-month work, plus progress.
  const memberMap = new Map<
    string,
    {
      key: string;
      person: PersonRef | null;
      open: number;
      delayed: number;
      done: number;
      review: number;
      current: WorkItemSummary | null;
      lastChanged: string | null;
    }
  >();
  const memberOf = (person: PersonRef | null) => {
    const key = person?.id ?? 'none';
    const m = memberMap.get(key) ?? {
      key,
      person,
      open: 0,
      delayed: 0,
      done: 0,
      review: 0,
      current: null,
      lastChanged: null,
    };
    memberMap.set(key, m);
    return m;
  };
  for (const o of open) {
    const m = memberOf(o.item.assignedTo);
    m.open++;
    if (stageOf(o.item) === 'review') m.review++;
    if (!m.lastChanged || o.item.changedDate > m.lastChanged) m.lastChanged = o.item.changedDate;
    // Current task: the most recently touched item that is being worked on.
    const better =
      !m.current ||
      (isInProgress(o.item) && !isInProgress(m.current)) ||
      (isInProgress(o.item) === isInProgress(m.current) &&
        o.item.changedDate > m.current.changedDate);
    if (better) m.current = o.item;
  }
  const itemsBy = new Map<string, WorkItemSummary[]>();
  for (const o of open) {
    const k = o.item.assignedTo?.id ?? 'none';
    itemsBy.set(k, [...(itemsBy.get(k) ?? []), o.item]);
  }
  const delayedIds = new Set(delayedRows.map((r) => r.item.id));
  for (const r of delayedRows) memberOf(r.item.assignedTo).delayed++;
  for (const r of lists.done.rows) memberOf(r.item.assignedTo).done++;
  const members = [...memberMap.values()].map((m) => ({
    ...m,
    name: firstName(m.person),
    progress: m.done + m.open ? Math.round((m.done / (m.done + m.open)) * 100) : 0,
  }));
  // Widest workload bar: open plus done this month.
  const maxLoad = Math.max(0, ...members.map((m) => m.open + m.done));
  const statusOf = (m: { key: string; delayed: number; open: number }) =>
    m.delayed ? (
      <Badge tone="danger" className="!px-3 !py-1 !text-sm">
        Delayed
      </Badge>
    ) : atRiskBy.get(m.key) ? (
      <span title={atRiskWhy.get(m.key)?.join('\n')}>
        <Badge tone="amber" className="!px-3 !py-1 !text-sm">
          May slip
        </Badge>
      </span>
    ) : (
      // Only problems get colour; the rest stays quiet.
      <span className="text-sm text-ink-soft">{m.open ? 'On track' : 'Free'}</span>
    );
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
  // What the Summarize button says while it works.
  const thinkSteps = [
    `Reading ${pluralize(open.length, 'open task')}…`,
    'Finding who’s stuck…',
    'Writing your summary…',
  ];
  const summaryFacts = [
    `Project: ${project.name}.`,
    ...(isPast ? [`These are the figures as they were on ${endDay}.`] : []),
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
    `Done ${thisLabel}: ${finishedNow} (same day ${lastLabel}: ${finishedThen}).`,
  ].join('\n');

  // Early delay prediction: open tasks likely to cross the 4-day line soon.
  const risks = predictDelays(open, allItems ?? [], now);

  // Needs attention: delayed stories first (longest first), then ones likely to slip.
  const attention = [
    ...[...stalled]
      .sort((a, b) => b.days - a.days)
      .map((o) => {
        // Recorded reason first, then what the data shows; the AI only fills in after that.
        const why = o.cause.reason
          ? `${o.cause.reason}${o.cause.note ? ` — ${o.cause.note}` : ''}`
          : o.cause.likely
            ? o.cause.likely[0]!.toUpperCase() + o.cause.likely.slice(1)
            : null;
        return {
          kind: 'Delayed' as const,
          item: o.item,
          days: o.days,
          why,
          cause: o.cause,
          waitingOn:
            o.cause.group === 'Upstream'
              ? (o.cause.reason?.replace(/^(waiting on|dependency on) /i, '') ?? null)
              : o.cause.likely?.startsWith('waiting on ')
                ? o.cause.likely.slice('waiting on '.length)
                : null,
          problemText: `Delayed · no update for ${o.days} working days${o.cause.reason ? ` · ${o.cause.reason}` : ''}`,
        };
      }),
    ...risks
      .filter((r) => !stalled.some((s2) => s2.item.id === r.item.id))
      .map((r) => {
        // How long it has been open: May slip is about age, not quiet time.
        const days = Math.max(
          0,
          Math.floor((now - Date.parse(r.item.activatedDate ?? r.item.createdDate)) / DAY),
        );
        return {
          kind: 'May slip' as const,
          item: r.item,
          days,
          why: r.reasons[0] ?? null,
          cause: null,
          waitingOn: null,
          problemText: `May slip · ${r.reasons[0] ?? 'likely to be delayed soon'}`,
        };
      }),
  ];

  const slipIds = new Set(attention.filter((a) => a.kind === 'May slip').map((a) => a.item.id));
  const atRiskBy = new Map<string, number>();
  const atRiskWhy = new Map<string, string[]>();
  for (const r of risks) {
    const k = r.item.assignedTo?.id ?? 'none';
    atRiskBy.set(k, (atRiskBy.get(k) ?? 0) + 1);
    atRiskWhy.set(k, [...(atRiskWhy.get(k) ?? []), `${r.item.title}: ${r.reasons[0] ?? ''}`]);
  }

  // Team filter: each person's status, the same rule as the Status column.
  const statusOfMember = (m: { key: string; delayed: number; open: number }): TeamStatus =>
    m.delayed ? 'Delayed' : atRiskBy.get(m.key) ? 'May slip' : m.open ? 'On track' : 'Free';
  const inFilter = (m: (typeof memberRows)[number], st: 'All' | TeamStatus | 'Done') =>
    st === 'All' || (st === 'Done' ? m.done > 0 : statusOfMember(m) === st);
  const statusCount = (st: 'All' | TeamStatus | 'Done') =>
    memberRows.filter((m) => inFilter(m, st)).length;
  // A story already in Needs attention is not repeated here: show the person's next story.
  const attentionIds = new Set(attention.map((a) => a.item.id));
  for (const m of memberRows) {
    if (!m.current || !attentionIds.has(m.current.id)) continue;
    const next = (itemsBy.get(m.key) ?? [])
      .filter((i) => !attentionIds.has(i.id))
      .sort((a, b) => b.changedDate.localeCompare(a.changedDate))[0];
    if (next) m.current = next;
  }
  // End date only helps when someone has a current sprint; otherwise it is a column of dashes.
  const showEnd = memberRows.some(
    (m) => m.current?.dueDate && now - Date.parse(m.current.dueDate) < 30 * DAY,
  );
  const teamRows = memberRows.filter((m) => inFilter(m, teamStatus));

  // Tasks finished inside the timeline's range: what the Done chip adds to it.
  const range = timelineRange(timelineScale, now, timelineShift);
  const doneInRange = items.filter((i) => {
    const c = i.completedDate ? Date.parse(i.completedDate) : NaN;
    return i.stateCategory === 'Completed' && c >= range.from && c < range.to && c <= now;
  });
  const stuckDays = new Map(stalled.map((o) => [o.item.id, o.days]));

  return (
    <div className="flex flex-col gap-10 pb-20">
      <h2 className="sr-only">Overview</h2>
      {tabSlot
        ? createPortal(
            <>
              <MonthPicker value={month} onChange={setMonth} from={historyStart} now={liveNow} />
              {/* The button itself shows the wait; the slide-out opens once the answer (or an error) is in. */}
              <button
                type="button"
                aria-busy={thinking}
                onPointerEnter={() => setPetCurious(true)}
                onPointerLeave={() => setPetCurious(false)}
                onFocus={() => setPetCurious(true)}
                onBlur={() => setPetCurious(false)}
                onClick={(e) => {
                  if (thinking) return;
                  fireBurst(e);
                  const started = Date.now();
                  setProgress(0);
                  // Fill steadily over the wait; hold at 99% if the answer is slower than that.
                  thinkTick.current = window.setInterval(
                    () =>
                      setProgress(
                        Math.min(99, Math.floor(((Date.now() - started) / SUMMARY_MIN_WAIT) * 100)),
                      ),
                    50,
                  );
                  aiSummary.mutate(summaryFacts, {
                    // Even a quick answer waits until SUMMARY_MIN_WAIT has passed, so it feels considered.
                    onSettled: () => {
                      thinkTimer.current = window.setTimeout(
                        () => {
                          window.clearInterval(thinkTick.current);
                          setProgress(100);
                          // A beat at 100% so the full button is seen, then the answer.
                          thinkTimer.current = window.setTimeout(() => {
                            setProgress(null);
                            setSummaryOpen(true);
                          }, 250);
                        },
                        Math.max(0, SUMMARY_MIN_WAIT - (Date.now() - started)),
                      );
                    },
                  });
                }}
                className={clsx(
                  // A glossy orange pill: deeper edges, a lighter glow in the middle, a soft halo.
                  'relative inline-flex items-center gap-2 overflow-hidden rounded-full py-1 pr-4 pl-2 text-sm font-semibold text-white [text-shadow:0_1px_1px_rgb(124_45_18/0.5)] transition-[filter]',
                  'bg-[radial-gradient(120%_160%_at_50%_50%,#fb8a3c_0%,#e8590c_40%,#b8400b_100%)]',
                  'shadow-[inset_0_1px_0_rgb(255_255_255/0.35),inset_0_-3px_8px_rgb(255_255_255/0.18),inset_0_0_14px_rgb(124_45_18/0.3),0_0_0_3px_rgb(251_146_60/0.22),0_10px_22px_-8px_rgb(234_88_12/0.55)]',
                  thinking ? 'cursor-progress' : 'hover:brightness-110',
                )}
              >
                {thinking ? (
                  // A lighter band fills the pill from left to right, 0 to 100%.
                  <span
                    aria-hidden
                    className="absolute inset-y-0 left-0 bg-linear-to-r from-white/10 to-white/30 transition-[width] duration-100 ease-linear"
                    style={{ width: `${progress}%` }}
                  />
                ) : null}
                <AiPet
                  busy={thinking}
                  curious={petCurious}
                  className="relative size-8 drop-shadow-[0_1px_1px_rgb(124_45_18/0.4)]"
                />
                {thinking ? (
                  // Says what it is doing, one step per third of the wait. All three sit in
                  // the same grid cell (the others hidden) so the button keeps one width.
                  <span className="relative inline-grid">
                    {thinkSteps.map((w, i) => (
                      <span
                        key={i}
                        aria-hidden={i !== thinkStep}
                        className={clsx(
                          '[grid-area:1/1]',
                          i === thinkStep ? 'keep-motion animate-word-in' : 'invisible',
                        )}
                      >
                        {w}
                      </span>
                    ))}
                  </span>
                ) : (
                  <span className="relative">Summarize</span>
                )}
              </button>
              <span role="status" className="sr-only">
                {thinking ? thinkSteps[thinkStep] : ''}
              </span>
              {clickBurst}
            </>,
            tabSlot,
          )
        : null}

      {isPast ? (
        <p
          role="status"
          className="-mb-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-blue-200 bg-linear-to-r from-blue-50 to-indigo-50/60 px-4 py-2.5 text-sm text-blue-900"
        >
          <span className="flex items-center gap-2">
            <History aria-hidden className="size-4" />
            Showing {monthName(monthEnd!)} {new Date(monthEnd!).getFullYear()} as it was on {endDay}
            . Read only.
          </span>
          <button
            type="button"
            onClick={() => setMonth(null)}
            className="font-medium underline underline-offset-2 hover:text-blue-700"
          >
            Back to this month
          </button>
        </p>
      ) : null}

      <PerformanceSummary
        title={isPast ? `${monthName(monthEnd!)} at a glance` : 'This month at a glance'}
        subtitle={
          isPast
            ? `How the team did in ${monthName(monthEnd!)}, compared with ${lastLabel}.`
            : 'How the team is doing so far, compared with last month.'
        }
        metrics={summaryMetrics}
      />

      <TableCard
        id="team"
        panel
        tabs={
          <span className="flex flex-wrap items-center gap-3">
            <span
              role="group"
              aria-label="Team view"
              className="flex max-w-full overflow-x-auto rounded-lg border border-line bg-muted/60 p-1"
            >
              {TEAM_VIEWS.map(({ key: v, icon: Icon }) => (
                <button
                  key={v}
                  type="button"
                  aria-pressed={teamView === v}
                  onClick={() => setTeamView(v)}
                  className={clsx(
                    'flex h-7 items-center gap-2 rounded-md px-3 text-sm whitespace-nowrap capitalize [&_svg]:size-4',
                    teamView === v
                      ? 'bg-card font-medium text-ink shadow-xs'
                      : 'text-ink-soft hover:text-ink',
                  )}
                >
                  <Icon aria-hidden />
                  {v}
                </button>
              ))}
            </span>
            <span role="group" aria-label="Filter by status" className="flex flex-wrap gap-2">
              {(['All', ...TEAM_STATUSES, 'Done'] as const)
                .filter((st) => st === 'All' || st === teamStatus || statusCount(st) > 0)
                .map((st) => (
                  <button
                    key={st}
                    type="button"
                    aria-pressed={teamStatus === st}
                    onClick={() => setTeamStatus(st)}
                    className={clsx(
                      'rounded-full border px-3 py-1 text-xs font-normal',
                      teamStatus !== st
                        ? 'border-line text-ink-soft hover:border-line-strong hover:text-ink'
                        : st === 'Done'
                          ? 'border-green-300 bg-linear-to-r from-emerald-50 to-green-100 font-medium text-green-800'
                          : 'border-ink/25 bg-muted font-medium text-ink',
                    )}
                  >
                    {st} <span className="tabular-nums opacity-70">{statusCount(st)}</span>
                  </button>
                ))}
            </span>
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
        {teamRows.length === 0 ? (
          <p className="px-4 py-6 text-sm text-ink-soft">
            {teamStatus === 'Done'
              ? `Nobody has finished work ${isPast ? `in ${monthName(monthEnd!)}` : 'this month'}.`
              : teamStatus !== 'All'
                ? `Nobody is ${teamStatus.toLowerCase()} right now.`
                : memberSearch
                  ? 'Nobody matches your search.'
                  : 'No one has tasks yet.'}
          </p>
        ) : teamView === 'timeline' ? (
          <TeamTimeline
            members={teamRows}
            itemsBy={itemsBy}
            delayedIds={delayedIds}
            done={doneInRange}
            showDone={showDone}
            scale={timelineScale}
            onScale={(v) => {
              setTimelineScale(v);
              setTimelineShift(0);
            }}
            shift={timelineShift}
            onShift={setTimelineShift}
            stuckDays={stuckDays}
            slipReasons={
              new Map(
                attention
                  .filter((a) => a.kind === 'May slip')
                  .map((a) => [a.item.id, a.why ?? 'likely to be delayed soon']),
              )
            }
            onOpenStory={(i) =>
              setStory({
                id: i.id,
                problem: attention.find((a) => a.item.id === i.id)?.problemText ?? null,
                ux: i.assignedTo,
              })
            }
            now={now}
            nowLabel={isPast ? endDay : 'Today'}
            onOpen={setSheetKey}
          />
        ) : (
          <table className="w-full text-sm [&_td]:whitespace-nowrap">
            <thead className="[&_th]:!bg-muted/70 [&_th]:!py-3">
              <tr>
                <Th className="w-[38%]">Task</Th>
                <Th
                  className="w-[20%]"
                  sort={memberSort.dirOf('name')}
                  onSort={() => memberSort.toggle('name')}
                >
                  Person
                </Th>
                <Th className="w-[11%]">Start</Th>
                {showEnd ? <Th className="w-[8%]">End</Th> : null}
                <Th
                  className="w-[15%]"
                  sort={memberSort.dirOf('open')}
                  onSort={() => memberSort.toggle('open')}
                >
                  Workload
                </Th>
                <Th className="w-[8%]">Status</Th>
              </tr>
            </thead>
            <tbody>
              {teamRows.map((m) => {
                const isOpen = expanded.has(m.key);
                const others = isOpen
                  ? (itemsBy.get(m.key) ?? [])
                      .filter((i) => i.id !== m.current?.id)
                      .sort((a, b) => b.changedDate.localeCompare(a.changedDate))
                  : [];
                return (
                  <Fragment key={m.key}>
                    <tr
                      onClick={() => setSheetKey(m.key)}
                      className="cursor-pointer border-b border-line hover:bg-muted/40"
                    >
                      <td
                        className="relative w-[38%] max-w-0 min-w-56 !py-4"
                        onClick={(e) => {
                          if (!m.current) return;
                          e.stopPropagation();
                          setStory({ id: m.current.id, problem: null, ux: m.current.assignedTo });
                        }}
                      >
                        {others.length || (m.current && tasksOpen.has(m.current.id)) ? (
                          <span
                            aria-hidden
                            className="absolute bottom-0 left-7 h-3 w-px bg-ink/25"
                          />
                        ) : null}
                        {m.current ? (
                          <span className="flex min-w-0 flex-col">
                            <span
                              className="truncate text-base font-semibold text-ink"
                              title={m.current.title}
                            >
                              {m.current.title}
                            </span>
                            <span className="mt-1 truncate text-sm text-ink-soft">
                              {attentionIds.has(m.current.id) ? (
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    document
                                      .getElementById('attention')
                                      ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                                  }}
                                  className="font-medium text-ink-soft underline decoration-dotted underline-offset-2 hover:text-ink"
                                >
                                  In Needs attention ↓
                                </button>
                              ) : m.lastChanged ? (
                                `Updated ${formatRelative(m.lastChanged, now)}`
                              ) : (
                                ''
                              )}
                              <StoryTasksToggle
                                projectId={project.id}
                                storyId={m.current.id}
                                open={tasksOpen.has(m.current.id)}
                                onToggle={() =>
                                  setTasksOpen((prev) => {
                                    const next = new Set(prev);
                                    const id = m.current!.id;
                                    if (next.has(id)) next.delete(id);
                                    else next.add(id);
                                    return next;
                                  })
                                }
                              />
                              {m.open > 1 ? (
                                <>
                                  {' · '}
                                  <button
                                    type="button"
                                    aria-expanded={isOpen}
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      setExpanded((prev) => {
                                        const next = new Set(prev);
                                        if (next.has(m.key)) next.delete(m.key);
                                        else next.add(m.key);
                                        return next;
                                      });
                                    }}
                                    className="font-medium text-blue-700 hover:underline"
                                  >
                                    {isOpen ? 'Show less' : `+${m.open - 1} more`}
                                    <ChevronDown
                                      aria-hidden
                                      className={clsx(
                                        'ml-0.5 inline size-3.5 align-[-2px] transition-transform',
                                        isOpen && 'rotate-180',
                                      )}
                                    />
                                  </button>
                                </>
                              ) : null}
                            </span>
                          </span>
                        ) : (
                          <span className="text-ink-soft">Nothing open</span>
                        )}
                      </td>
                      <td className="!py-4">
                        <span className="flex items-center gap-3">
                          <Avatar name={m.person?.displayName} seed={m.person?.id} size="md" />
                          <span className="flex flex-col">
                            <span className="text-base text-ink">
                              {m.person?.displayName ?? 'Unassigned'}
                            </span>
                          </span>
                        </span>
                      </td>
                      <td className="!py-4 text-sm text-ink/80 tabular-nums">
                        {m.current
                          ? formatDate(m.current.activatedDate ?? m.current.createdDate)
                          : '—'}
                      </td>
                      {showEnd ? (
                        <td
                          className={clsx(
                            '!py-4 tabular-nums',
                            m.delayed &&
                              m.current?.dueDate &&
                              m.current.dueDate < new Date(now).toISOString()
                              ? 'font-medium text-danger'
                              : 'text-ink/80',
                          )}
                        >
                          {m.current?.dueDate &&
                          now - Date.parse(m.current.dueDate) < 30 * 86_400_000 ? (
                            formatDate(m.current.dueDate)
                          ) : (
                            <span className="text-ink-soft" title="No current sprint">
                              —
                            </span>
                          )}
                        </td>
                      ) : null}
                      <td className="!py-4">
                        <span className="flex w-40 flex-col gap-2">
                          <span className="text-sm text-ink tabular-nums">
                            <span className="font-medium">{m.open} open</span>
                            {m.done ? (
                              <span className="text-green-700"> · {m.done} done</span>
                            ) : null}
                          </span>
                          <LoadSegments
                            delayed={m.delayed}
                            slip={
                              (itemsBy.get(m.key) ?? []).filter(
                                (i) => slipIds.has(i.id) && !delayedIds.has(i.id),
                              ).length
                            }
                            open={m.open}
                            review={m.review}
                            done={m.done}
                            max={maxLoad}
                          />
                        </span>
                      </td>
                      <td className="!py-4">{statusOf(m)}</td>
                    </tr>
                    {m.current && tasksOpen.has(m.current.id) ? (
                      <StoryTaskRows
                        projectId={project.id}
                        storyId={m.current.id}
                        blankCells={(showEnd ? 1 : 0) + 1}
                        continues={others.length > 0}
                        onOpen={(c) => setStory({ id: c.id, problem: null, ux: c.assignedTo })}
                      />
                    ) : null}
                    {others.map((i, n) => (
                      <tr
                        key={i.id}
                        onClick={() => setStory({ id: i.id, problem: null, ux: i.assignedTo })}
                        className="cursor-pointer border-b border-line bg-muted/30 hover:bg-muted/60"
                      >
                        <td className="relative max-w-0 !py-3 !pl-12">
                          {/* Tree line: runs down from the parent, with a branch to each story. */}
                          <span
                            aria-hidden
                            className={clsx(
                              'absolute top-0 left-7 w-px bg-ink/25',
                              n === others.length - 1 ? 'h-1/2' : 'h-full',
                            )}
                          />
                          <span
                            aria-hidden
                            className="absolute top-1/2 left-7 h-px w-3 bg-ink/25"
                          />
                          <span className="flex min-w-0 flex-col">
                            <span className="truncate text-sm font-medium text-ink" title={i.title}>
                              {i.title}
                            </span>
                            <span className="mt-0.5 truncate text-sm text-ink-soft">
                              Updated {formatRelative(i.changedDate, now)}
                            </span>
                          </span>
                        </td>
                        <td />
                        <td className="!py-3 text-sm text-ink/80 tabular-nums">
                          {formatDate(i.activatedDate ?? i.createdDate)}
                        </td>
                        {showEnd ? <td /> : null}
                        <td />
                        <td className="!py-3">
                          {delayedIds.has(i.id) ? (
                            <Badge tone="danger" className="!px-3 !py-1 !text-sm">
                              Delayed
                            </Badge>
                          ) : (
                            <span className="text-sm text-ink-soft">{i.state}</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </Fragment>
                );
              })}
            </tbody>
          </table>
        )}
      </TableCard>

      <TableCard id="attention" panel title={onDay('Needs attention')}>
        {attention.length === 0 ? (
          <p className="rounded-xl border border-line px-5 py-6 text-sm text-ink-soft">
            Nothing needs attention. Every story has moved in the last {STALL_DAYS} working days.
          </p>
        ) : (
          <table className="w-full min-w-[56rem] text-sm">
            <thead className="[&_th]:!bg-muted/70 [&_th]:!py-3">
              <tr>
                <Th className="w-[28%]">Story</Th>
                <Th className="w-[12%]">Problem</Th>
                <Th className="w-[20%]">Who</Th>
                <Th className="w-[10%]">For</Th>
                <Th className="w-[30%]">Why</Th>
              </tr>
            </thead>
            <tbody>
              {attention.map((a) => (
                <tr
                  key={a.item.id}
                  onClick={() =>
                    setStory({
                      id: a.item.id,
                      ux: a.item.assignedTo,
                      problem:
                        !a.why && guesses[a.item.id]
                          ? `${a.problemText} · Likely: ${guesses[a.item.id]} (AI guess)`
                          : a.problemText,
                    })
                  }
                  className="cursor-pointer border-b border-line hover:bg-muted/40"
                >
                  <td className="max-w-0 !py-4">
                    <span className="block truncate font-semibold text-ink" title={a.item.title}>
                      {a.item.title}
                    </span>
                  </td>
                  <td className="!py-4">
                    <Badge
                      tone={a.kind === 'Delayed' ? 'danger' : 'amber'}
                      className="!px-3 !py-1 !text-sm"
                    >
                      {a.kind}
                    </Badge>
                  </td>
                  <td className="!py-4">
                    <span className="flex items-center gap-3">
                      <Avatar
                        name={a.item.assignedTo?.displayName}
                        seed={a.item.assignedTo?.id}
                        size="md"
                      />
                      <span className="flex min-w-0 flex-col">
                        <span className="truncate text-ink">
                          {a.item.assignedTo?.displayName ?? 'Unassigned'}
                        </span>
                        {a.waitingOn ? (
                          <span className="truncate text-ink-soft">Waiting on {a.waitingOn}</span>
                        ) : null}
                      </span>
                    </span>
                  </td>
                  <td
                    className={clsx(
                      '!py-4 whitespace-nowrap tabular-nums',
                      a.kind === 'Delayed' ? 'font-medium text-danger' : 'text-ink',
                    )}
                  >
                    {a.days} {a.days === 1 ? 'day' : 'days'}
                  </td>
                  <td
                    className="max-w-0 !py-4"
                    onClick={a.cause && !a.why ? (e) => e.stopPropagation() : undefined}
                  >
                    {a.why ? (
                      <span className="line-clamp-2 text-ink" title={a.why}>
                        {a.why}
                      </span>
                    ) : a.cause && isPast ? (
                      <ReasonText cause={a.cause} />
                    ) : a.cause ? (
                      <ReasonCell
                        item={a.item}
                        days={a.days}
                        cause={a.cause}
                        aiEnabled={aiEnabled}
                        auto
                        onGuess={(g) =>
                          setGuesses((prev) =>
                            prev[a.item.id] === g ? prev : { ...prev, [a.item.id]: g },
                          )
                        }
                      />
                    ) : (
                      <span className="text-ink-soft">Not recorded</span>
                    )}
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

      <StorySheet
        projectId={project.id}
        workItemId={story?.id ?? null}
        problem={story?.problem}
        uxEngineer={story?.ux}
        onClose={() => setStory(null)}
      />

      <Sheet open={summaryOpen} onOpenChange={setSummaryOpen}>
        <SheetContent side="right" className="flex w-full flex-col gap-0 p-0 sm:max-w-2xl">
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
                        <li key={act} className="flex gap-3 text-ink">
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

                <TrendChart
                  rows={[
                    {
                      label: 'Open tasks',
                      then: openThen,
                      now: open.length,
                      better: null,
                      series: weekEnds.map(openAt),
                    },
                    {
                      label: 'Completed',
                      then: finishedThen,
                      now: finishedNow,
                      better: 'up',
                      series: weeklyDone.slice(-8).map((w) => w.count),
                    },
                    {
                      label: 'Median finish',
                      unit: 'days',
                      then: cycleThen,
                      now: cycleNow,
                      better: 'down',
                      // Weeks with nothing finished have no median: leave them out, don't draw a 0.
                      series: weekEnds.flatMap((t) => {
                        const v = cycleIn(t - 30 * DAY, t);
                        return v == null ? [] : [v];
                      }),
                    },
                  ]}
                />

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
                    <p className="mt-2 text-ink">“{aiSummary.data.upward}”</p>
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
                    {showReason ? <Th>Reason</Th> : null}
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
                      <td colSpan={showReason ? 5 : 4} className="px-4 py-10 text-center">
                        <FileText aria-hidden className="mx-auto size-5 text-ink-soft" />
                        <p className="mt-2 text-sm font-medium text-ink">No tasks found</p>
                        <p className="mt-1 text-xs text-ink-soft">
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
                      {showReason ? (
                        <td className="px-4 py-3">
                          {causeById.get(r.item.id) && isPast ? (
                            <ReasonText cause={causeById.get(r.item.id)!} />
                          ) : causeById.get(r.item.id) ? (
                            <ReasonCell
                              item={r.item}
                              days={stalled.find((o) => o.item.id === r.item.id)?.days ?? 0}
                              cause={causeById.get(r.item.id)!}
                              aiEnabled={aiEnabled}
                            />
                          ) : (
                            <span className="text-ink-soft">—</span>
                          )}
                        </td>
                      ) : null}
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
    <span className="group/title flex min-w-0 items-center gap-2">
      <Link
        to={`${base}/work-items/${item.id}`}
        className="min-w-0 truncate text-sm text-ink hover:underline"
        title={item.title}
      >
        {item.title}
      </Link>
      <a
        href={`/api${base}/work-items/${item.id}/open`}
        target="_blank"
        rel="noopener noreferrer"
        aria-label={`Open ${item.title} in Azure DevOps`}
        title="Open in Azure DevOps"
        className="shrink-0 rounded p-1 text-ink-soft opacity-0 transition-opacity group-hover/title:opacity-100 hover:text-ink focus-visible:opacity-100"
      >
        <ExternalLink aria-hidden className="size-4" />
      </a>
    </span>
  );
}

function PersonCell({ person, onClick }: { person: PersonRef | null; onClick: () => void }) {
  const name = firstName(person);
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex min-w-0 items-center gap-3 text-left text-ink hover:underline"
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
        'inline-flex items-center rounded-md border px-2 py-1 text-xs font-medium',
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
            <div key={w} className="flex items-center gap-3">
              <span className="w-4 shrink-0 text-ink-soft/50 tabular-nums">{i + 1}</span>
              <Skeleton className={`h-4 ${w}`} />
            </div>
          ))}
        </div>
      </div>
      <div className="flex flex-col divide-y divide-line rounded-xl border border-line">
        {['w-3/4', 'w-2/3', 'w-5/6'].map((w) => (
          <div key={w} className="grid grid-cols-[5.5rem_1fr] items-center gap-3 px-4 py-4">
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

/** Why a task is stuck: the team's recorded reason, else the app's guess in grey. */
function ReasonText({ cause }: { cause: Cause }) {
  if (cause.reason)
    return (
      <span className="text-ink" title={cause.note ?? undefined}>
        {cause.reason}
      </span>
    );
  if (cause.likely)
    return (
      <span className="text-ink-soft" title="A guess from the task's state and comments">
        Likely {cause.likely}
      </span>
    );
  return <span className="text-ink-soft">No comments or changes since the last update</span>;
}

/**
 * Reason for a delayed task. With nothing recorded, "Ask AI" opens a slide-out where the AI
 * suggests one from the task's comments and history; it is saved only when someone confirms it.
 */
function ReasonCell({
  item,
  days,
  cause,
  aiEnabled,
  auto = false,
  onGuess,
}: {
  item: WorkItemSummary;
  days: number;
  cause: Cause;
  aiEnabled: boolean;
  /** Ask the AI straight away and show its guess in the row. */
  auto?: boolean;
  /** Called with the AI's guessed category once it arrives. */
  onGuess?: (category: string) => void;
}) {
  const { project } = useProject();
  const toast = useToast();
  const ask = useWhyStuck(project.id, item.id);
  const save = useCreateDelayReason(project.id, item.id);
  const categories = useDelayCategories();
  const [open, setOpen] = useState(false);
  // The reason to save: the AI's pick until the person chooses another.
  const [picked, setPicked] = useState<string | null>(null);
  const s = ask.data;
  const categoryId = picked ?? s?.categoryId ?? '';
  const usable = !!categoryId && (s?.comment.length ?? 0) >= 10;
  const evidence = s?.evidence.replace(/\s*\[(UX|OTHER)\]\s*/g, ' ').trim();
  const needsAi = !cause.reason && aiEnabled;
  const { mutate: askNow, isIdle } = ask;
  useEffect(() => {
    if (auto && needsAi && isIdle) askNow();
  }, [auto, needsAi, isIdle, askNow]);
  const guess = ask.data?.category;
  useEffect(() => {
    if (guess) onGuess?.(guess);
  }, [guess, onGuess]);

  if (!needsAi) return <ReasonText cause={cause} />;

  const start = () => {
    setOpen(true);
    if (!ask.data && !ask.isPending) {
      setPicked(null);
      ask.mutate();
    }
  };

  return (
    <>
      <span className="flex items-center gap-2">
        {auto ? (
          ask.isPending ? (
            <span className="text-ink-soft">Finding the reason…</span>
          ) : s?.category ? (
            <span className="flex min-w-0 flex-col">
              <span className="line-clamp-2 whitespace-normal text-ink" title={s.comment}>
                {s.category}
              </span>
              <span className="text-xs whitespace-nowrap text-ink-soft">
                AI guess · not confirmed
              </span>
            </span>
          ) : (
            <ReasonText cause={cause} />
          )
        ) : (
          <ReasonText cause={cause} />
        )}
        {auto && s?.category && usable ? (
          // One click turns the guess into the recorded reason; Change opens the full review.
          <span className="flex shrink-0 items-center gap-1">
            <button
              type="button"
              disabled={save.isPending}
              onClick={() =>
                save.mutate(
                  { categoryId, comment: s.comment },
                  {
                    onSuccess: () => toast.success('Reason confirmed'),
                    onError: (e) => toast.error(`Could not save: ${e.message}`),
                  },
                )
              }
              className="inline-flex items-center gap-1 rounded-md bg-ink px-2 py-1 text-xs font-medium text-white hover:bg-ink/85 disabled:opacity-50"
              title="Record this as the reason in DesignFlow"
            >
              <Check aria-hidden className="size-3.5" />
              {save.isPending ? 'Saving…' : 'Confirm'}
            </button>
            <button
              type="button"
              onClick={start}
              className="rounded-md px-2 py-1 text-xs font-medium text-blue-600 hover:bg-blue-50"
              title="See the evidence and pick a different reason"
            >
              Change
            </button>
          </span>
        ) : (
          <button
            type="button"
            onClick={start}
            className="inline-flex shrink-0 items-center gap-1 rounded-md border border-blue-200 px-2 py-1 text-xs font-medium text-blue-600 hover:bg-blue-50"
            title="Let AI read the comments and history and suggest why it is stuck"
          >
            <Lightbulb aria-hidden className="size-4" />
            {auto && s ? 'Review' : 'Ask AI'}
          </button>
        )}
      </span>
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent side="right" className="flex w-full flex-col gap-0 p-0 sm:max-w-2xl">
          <SheetHeader className="border-b px-6 pt-6 pb-5">
            <SheetTitle className="flex items-center gap-2 font-display text-lg">
              <Lightbulb aria-hidden className="size-4" />
              Why is it stuck?
            </SheetTitle>
            <SheetDescription className="flex flex-col gap-1">
              <span className="truncate font-medium text-ink" title={item.title}>
                {item.title}
              </span>
              <span>
                {item.assignedTo?.displayName ?? 'Unassigned'} · no update for {days}{' '}
                {days === 1 ? 'day' : 'days'}
              </span>
            </SheetDescription>
          </SheetHeader>
          <div className="flex-1 overflow-y-auto px-6 py-6 text-sm whitespace-normal">
            {ask.isPending ? (
              <div className="flex flex-col gap-3" role="status">
                <span className="text-ink-soft">Reading the comments and history…</span>
                <Skeleton className="h-5 w-2/3" />
                <Skeleton className="h-4 w-full" />
                <Skeleton className="h-4 w-5/6" />
              </div>
            ) : ask.isError ? (
              <div className="rounded-xl border border-line p-4">
                <p className="font-medium text-ink">AI could not answer</p>
                <p className="mt-1 text-ink-soft">{ask.error.message}</p>
                <button
                  type="button"
                  onClick={() => ask.mutate()}
                  className="mt-3 text-sm font-medium text-blue-600 hover:underline"
                >
                  Try again
                </button>
              </div>
            ) : s ? (
              <div className="-mx-6 -my-6 divide-y divide-line">
                <section className="px-6 py-6">
                  <div className="flex items-center justify-between gap-3">
                    <h3 className="text-xs font-medium tracking-wide text-ink-soft uppercase">
                      Likely reason
                    </h3>
                    <Badge
                      tone={
                        s.confidence === 'high'
                          ? 'success'
                          : s.confidence === 'medium'
                            ? 'amber'
                            : 'neutral'
                      }
                    >
                      {s.confidence[0]!.toUpperCase() + s.confidence.slice(1)} confidence
                    </Badge>
                  </div>
                  <p className="mt-3 text-lg font-medium text-ink">
                    {s.category ?? 'No clear reason'}
                  </p>
                  <p className="mt-2 leading-relaxed text-ink-soft">
                    {s.comment || 'Not enough in the comments to tell.'}
                  </p>
                </section>
                {evidence ? (
                  <section className="px-6 py-6">
                    <h3 className="text-xs font-medium tracking-wide text-ink-soft uppercase">
                      Based on
                    </h3>
                    <p className="mt-3 border-l-2 border-line-strong pl-3 leading-relaxed text-ink">
                      {evidence}
                    </p>
                  </section>
                ) : null}
                <section className="px-6 py-6">
                  <h3 className="text-xs font-medium tracking-wide text-ink-soft uppercase">
                    Save as
                  </h3>
                  <Select
                    label="Delay reason"
                    hideLabel
                    options={(categories.data ?? [])
                      .filter((c) => c.active)
                      .map((c) => ({ value: c.id, label: c.name }))}
                    value={categoryId}
                    onChange={setPicked}
                    className="mt-3"
                    triggerClassName="h-10 w-full rounded-lg text-sm"
                  />
                  <p className="mt-3 text-xs leading-relaxed text-ink-soft">
                    Change it if the AI got it wrong. Nothing is saved until you confirm.
                  </p>
                </section>
              </div>
            ) : null}
          </div>
          {s && !ask.isPending ? (
            <div className="flex justify-end gap-3 border-t border-line px-6 py-5">
              <button
                type="button"
                onClick={() => {
                  ask.reset();
                  setPicked(null);
                  setOpen(false);
                }}
                className="h-9 rounded-md border border-line px-3 text-sm text-ink hover:bg-sidebar"
              >
                Dismiss
              </button>
              {usable ? (
                <button
                  type="button"
                  disabled={save.isPending}
                  onClick={() =>
                    save.mutate(
                      { categoryId, comment: s.comment },
                      {
                        onSuccess: () => {
                          toast.success('Reason saved');
                          setOpen(false);
                        },
                        onError: (e) => toast.error(`Could not save: ${e.message}`),
                      },
                    )
                  }
                  className="inline-flex h-9 items-center gap-2 rounded-md bg-ink px-3 text-sm font-medium text-white hover:bg-ink/85 disabled:opacity-50"
                >
                  <Check aria-hidden className="size-4" />
                  {save.isPending ? 'Saving…' : 'Confirm reason'}
                </button>
              ) : null}
            </div>
          ) : null}
        </SheetContent>
      </Sheet>
    </>
  );
}

type TeamMember = {
  key: string;
  person: PersonRef | null;
  open: number;
  delayed: number;
  review: number;
  done: number;
  current: WorkItemSummary | null;
  lastChanged: string | null;
};

/** Each person's open tasks on a time axis (start to due date, or to today). */
function TeamTimeline({
  members,
  itemsBy,
  delayedIds,
  done,
  showDone,
  scale,
  onScale,
  shift,
  onShift,
  stuckDays,
  slipReasons,
  onOpenStory,
  now,
  nowLabel,
  onOpen,
}: {
  members: TeamMember[];
  itemsBy: Map<string, WorkItemSummary[]>;
  delayedIds: Set<number>;
  /** Finished tasks in the range, drawn when the Done chip is on. */
  done: WorkItemSummary[];
  showDone: boolean;
  scale: TimelineScale;
  onScale: (scale: TimelineScale) => void;
  /** How many steps the window is moved back (negative) or forward from now. */
  shift: number;
  onShift: (shift: number) => void;
  /** Working days without an update, for delayed stories. */
  stuckDays: Map<number, number>;
  /** Stories likely to be delayed soon, with the main reason. */
  slipReasons: Map<number, string>;
  onOpenStory: (item: WorkItemSummary) => void;
  now: number;
  /** The marker on the "now" line: Today, or the last day of a past month. */
  nowLabel: string;
  onOpen: (key: string) => void;
}) {
  const DAY = 86_400_000;
  const startOf = (i: WorkItemSummary) => Date.parse(i.activatedDate ?? i.createdDate);
  // A sprint end before the task started is an old sprint: treat it as no due date.
  const dueOf = (i: WorkItemSummary) => {
    const due = i.dueDate ? Date.parse(i.dueDate) : NaN;
    return Number.isFinite(due) && due > startOf(i) ? due : null;
  };
  const endOf = (i: WorkItemSummary) => dueOf(i) ?? now;
  // Width of the bar area in pixels, so short bars can share a line without their names touching.
  const areaRef = useRef<HTMLSpanElement>(null);
  const [areaW, setAreaW] = useState(900);
  useEffect(() => {
    const el = areaRef.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => e && setAreaW(e.contentRect.width));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const all = members.flatMap((m) => itemsBy.get(m.key) ?? []);
  if (!all.length && !done.length)
    return <p className="px-4 py-6 text-sm text-ink-soft">No open tasks.</p>;
  const { from, to, ticks } = timelineRange(scale, now, shift);
  const pct = (t: number) => Math.min(100, Math.max(0, ((t - from) / (to - from)) * 100));
  /**
   * Bars packed onto as few lines as fit: a bar joins the first line where it, and its name when
   * the name sits beside it, clear the bar before. Items keep their order, so open work stays on top.
   */
  const lanesOf = (list: WorkItemSummary[]) => {
    const px = (p: number) => (p / 100) * areaW;
    const lanes: { right: number; items: WorkItemSummary[] }[] = [];
    for (const i of list) {
      const isDone = i.stateCategory === 'Completed' && !!i.completedDate;
      const start = startOf(i);
      const end = isDone ? Date.parse(i.completedDate!) : endOf(i);
      if (end < from || start > to) continue;
      const left = pct(start);
      const width = pct(end) - left;
      let a = px(left);
      let b = Math.max(px(left + width), a + 28);
      if (width < 12) {
        const label = Math.min(i.title.length * 6.4 + 40, 250);
        if (left + width > 70) a -= label;
        else b += label;
      }
      const lane = lanes.find((l) => l.right + 10 <= a);
      if (lane) {
        lane.items.push(i);
        lane.right = b;
      } else lanes.push({ right: b, items: [i] });
    }
    return lanes.map((l) => l.items);
  };
  // Done tasks that finished inside the window, by person.
  const doneIn = done;
  const doneBy = new Map<string, WorkItemSummary[]>();
  for (const i of doneIn) {
    const k = i.assignedTo?.id ?? 'none';
    doneBy.set(k, [...(doneBy.get(k) ?? []), i]);
  }
  // With Done on, people who only finished work in the window get a row too.
  const rows: TeamMember[] = showDone
    ? [
        ...members,
        ...[...doneBy.keys()]
          .filter((k) => !members.some((m) => m.key === k))
          .map((k) => ({
            key: k,
            person: doneBy.get(k)![0]!.assignedTo,
            open: 0,
            delayed: 0,
            review: 0,
            done: 0,
            current: null,
            lastChanged: null,
          }))
          .sort((a, b) => (a.person?.displayName ?? '').localeCompare(b.person?.displayName ?? '')),
      ]
    : members;
  return (
    <div className="overflow-x-auto">
      <div className="flex items-center justify-between gap-3 border-b border-line px-5 py-3">
        <span className="flex flex-wrap items-center gap-x-5 gap-y-1 text-sm text-ink-soft">
          {/* Move the window back and forward; jump back to now when moved. */}
          <span className="flex items-center gap-1">
            <button
              type="button"
              aria-label="Earlier"
              title="Earlier"
              onClick={() => onShift(shift - 1)}
              className="grid size-7 place-items-center rounded-md text-ink-soft hover:bg-muted hover:text-ink [&_svg]:size-4"
            >
              <ChevronLeft aria-hidden />
            </button>
            <span className="min-w-44 text-center text-ink tabular-nums">
              {formatDate(new Date(from).toISOString())} –{' '}
              {formatDate(new Date(to - DAY).toISOString())}
            </span>
            <button
              type="button"
              aria-label="Later"
              title="Later"
              onClick={() => onShift(shift + 1)}
              className="grid size-7 place-items-center rounded-md text-ink-soft hover:bg-muted hover:text-ink [&_svg]:size-4"
            >
              <ChevronRight aria-hidden />
            </button>
            {shift ? (
              <button
                type="button"
                onClick={() => onShift(0)}
                className="ml-1 rounded-md border border-line px-2 py-0.5 text-xs text-ink hover:bg-muted"
              >
                Back to {nowLabel === 'Today' ? 'today' : nowLabel}
              </button>
            ) : null}
          </span>
          {/* Colour key for the bars, kept to one quiet line. */}
          <span className="flex items-center gap-3 text-xs">
            <span className="flex items-center gap-1.5">
              <span aria-hidden className="size-2 rounded-full bg-danger" />
              Delayed
            </span>
            <span className="flex items-center gap-1.5">
              <span aria-hidden className="size-2 rounded-full bg-amber-500" />
              May slip
            </span>
            <span className="flex items-center gap-1.5">
              <span aria-hidden className="size-2 rounded-full bg-blue-500" />
              On track
            </span>
            {showDone ? (
              <span className="flex items-center gap-1.5">
                <span aria-hidden className="size-2 rounded-full bg-success" />
                Done
              </span>
            ) : null}
          </span>
        </span>
        <span
          role="group"
          aria-label="Time range"
          className="flex rounded-lg border border-line bg-muted/60 p-1"
        >
          {(['days', 'weeks', 'months'] as const).map((v) => (
            <button
              key={v}
              type="button"
              aria-pressed={scale === v}
              onClick={() => onScale(v)}
              className={clsx(
                'h-7 rounded-md px-3 text-sm capitalize',
                scale === v
                  ? 'bg-card font-medium text-ink shadow-xs'
                  : 'text-ink-soft hover:text-ink',
              )}
            >
              {v}
            </button>
          ))}
        </span>
      </div>
      <div className="min-w-[760px]">
        {/* Axis: quiet date labels, with a Today marker on the line it draws below. */}
        <div className="grid grid-cols-[15rem_1fr] border-b border-line">
          <span className="px-5 py-3 text-xs font-medium tracking-wide text-ink-soft uppercase">
            Person
          </span>
          <span ref={areaRef} className="relative mr-6 h-10">
            {ticks.map(({ t, label }) => (
              <span
                key={t}
                className="absolute top-3 -translate-x-1/2 text-xs whitespace-nowrap text-ink-soft"
                style={{ left: `${pct(t)}%` }}
              >
                {label}
              </span>
            ))}
            {now >= from && now <= to ? (
              <span
                className="absolute bottom-0 z-10 -translate-x-1/2 translate-y-1/2 rounded-full bg-ink px-2 py-0.5 text-[10px] font-medium text-white"
                style={{ left: `${pct(now)}%` }}
              >
                {nowLabel}
              </span>
            ) : null}
          </span>
        </div>
        {rows.map((m) => {
          const finished = showDone ? (doneBy.get(m.key) ?? []) : [];
          // Open work on top (delayed first, then by start), finished work below (by start).
          const open = [...(itemsBy.get(m.key) ?? [])].sort(
            (a, b) =>
              Number(delayedIds.has(b.id)) - Number(delayedIds.has(a.id)) ||
              startOf(a) - startOf(b),
          );
          const closed = [...finished].sort((a, b) => startOf(a) - startOf(b));
          const items = [...open, ...closed];
          return (
            <div
              key={m.key}
              className="grid grid-cols-[15rem_1fr] border-b border-line/70 last:border-0"
            >
              <button
                type="button"
                onClick={() => onOpen(m.key)}
                title={`See all of ${m.person?.displayName ?? 'Unassigned'}'s work`}
                className="flex items-center gap-3 px-5 py-5 text-left hover:bg-muted/40"
              >
                <Avatar name={m.person?.displayName} seed={m.person?.id} size="md" />
                <span className="flex min-w-0 flex-col">
                  <span className="truncate text-sm font-medium text-ink">
                    {m.person?.displayName ?? 'Unassigned'}
                  </span>
                  <span className="text-xs text-ink-soft">
                    {m.open} open{m.delayed ? ` · ${m.delayed} delayed` : ''}
                    {finished.length ? ` · ${finished.length} done` : ''}
                  </span>
                </span>
              </button>
              <span className="relative mr-6 flex flex-col justify-center gap-2 py-4">
                {now >= from && now <= to ? (
                  <span
                    aria-hidden
                    className="absolute inset-y-0 z-10 w-px bg-ink/50"
                    style={{ left: `${pct(now)}%` }}
                  />
                ) : null}
                {lanesOf(items).map((lane, n) => (
                  <span key={n} className="relative h-7">
                    {lane.map((i) => {
                      const isDone = i.stateCategory === 'Completed' && !!i.completedDate;
                      const late = !isDone && delayedIds.has(i.id);
                      const due = isDone ? null : dueOf(i);
                      const start = startOf(i);
                      const end = isDone ? Date.parse(i.completedDate!) : endOf(i);
                      // Outside the window entirely: nothing to draw on this row.
                      if (end < from || start > to) return null;
                      const left = pct(start);
                      const width = pct(end) - left;
                      const cutLeft = start < from;
                      const cutRight = end > to;
                      // Too short to hold its name: draw a small bar and put the name beside it.
                      const narrow = width < 12;
                      const stuck = late ? stuckDays.get(i.id) : undefined;
                      // Same words as the table: Delayed, May slip, On track, Done.
                      const slip = !isDone && !late ? slipReasons.get(i.id) : undefined;
                      const tone = isDone
                        ? {
                            bar: 'bg-linear-to-r from-emerald-50 to-green-100/80 ring-green-200 text-green-900 hover:ring-green-400',
                            dot: 'bg-success',
                          }
                        : late
                          ? {
                              bar: 'bg-linear-to-r from-danger-soft to-red-100/80 ring-danger/25 text-danger hover:ring-danger/60',
                              dot: 'bg-danger',
                            }
                          : slip
                            ? {
                                bar: 'bg-linear-to-r from-amber-50 to-yellow-100/80 ring-amber-300/70 text-amber-900 hover:ring-amber-400',
                                dot: 'bg-amber-500',
                              }
                            : {
                                bar: 'bg-linear-to-r from-blue-50 to-indigo-100/80 ring-blue-200 text-blue-900 hover:ring-blue-400',
                                dot: 'bg-blue-500',
                              };
                      const when = `${formatDate(new Date(start).toISOString())} → ${
                        isDone
                          ? `done ${formatDate(i.completedDate!)}`
                          : due
                            ? `due ${formatDate(i.dueDate!)}`
                            : 'no due date'
                      }${stuck ? ` · no update for ${stuck} days` : ''}`;
                      return (
                        <Fragment key={i.id}>
                          <Tooltip delayDuration={0}>
                            <TooltipTrigger asChild>
                              <button
                                type="button"
                                onClick={() => onOpenStory(i)}
                                aria-label={`${i.title}, ${when}`}
                                className={clsx(
                                  'absolute inset-y-0 z-20 flex items-center gap-2 overflow-hidden px-2.5 text-xs font-medium shadow-xs ring-1 transition-shadow hover:shadow-sm focus-visible:ring-2 focus-visible:outline-none',
                                  cutLeft ? 'rounded-l-md' : 'rounded-l-full',
                                  cutRight ? 'rounded-r-md' : 'rounded-r-full',
                                  tone.bar,
                                )}
                                style={{ left: `${left}%`, width: `max(${width}%, 1.75rem)` }}
                              >
                                {cutLeft ? (
                                  // Started before this window.
                                  <ChevronLeft
                                    aria-hidden
                                    className="-ml-1 size-3 shrink-0 opacity-60"
                                  />
                                ) : isDone ? (
                                  <Check aria-hidden className="size-3 shrink-0" />
                                ) : (
                                  <span
                                    aria-hidden
                                    className={clsx('size-1.5 shrink-0 rounded-full', tone.dot)}
                                  />
                                )}
                                {narrow ? null : <span className="truncate">{i.title}</span>}
                                {!narrow && stuck ? (
                                  <span className="ml-auto shrink-0 rounded-full bg-danger/10 px-1.5 tabular-nums">
                                    {stuck}d
                                  </span>
                                ) : null}
                              </button>
                            </TooltipTrigger>
                            <TooltipContent
                              side="top"
                              sideOffset={6}
                              className="flex max-w-80 flex-col items-start px-3 py-2.5 text-left text-pretty"
                            >
                              <span className="block text-sm leading-snug font-medium">
                                {i.title}
                              </span>
                              <span
                                className={clsx(
                                  'mt-1.5 flex items-center gap-1.5 font-medium',
                                  isDone
                                    ? 'text-green-300'
                                    : late
                                      ? 'text-red-300'
                                      : slip
                                        ? 'text-amber-300'
                                        : 'text-blue-200',
                                )}
                              >
                                <span
                                  aria-hidden
                                  className={clsx('size-1.5 shrink-0 rounded-full', tone.dot)}
                                />
                                {isDone
                                  ? 'Done'
                                  : late
                                    ? `Delayed · no update for ${stuck ?? 0} working days`
                                    : slip
                                      ? `May slip · ${slip}`
                                      : 'On track'}
                              </span>
                              <span className="mt-1 block text-background/70">
                                {i.assignedTo?.displayName ?? 'Unassigned'}
                              </span>
                              {/* Start and end, with how long it took or has been open. */}
                              <span className="mt-2 grid w-full grid-cols-[3rem_1fr] gap-x-3 gap-y-0.5 border-t border-background/15 pt-2 tabular-nums">
                                <span className="text-background/60">Start</span>
                                <span>{formatDate(new Date(start).toISOString())}</span>
                                <span className="text-background/60">End</span>
                                <span>
                                  {isDone ? (
                                    <>
                                      {formatDate(i.completedDate!)}{' '}
                                      <span className="text-background/60">(done)</span>
                                    </>
                                  ) : due ? (
                                    <>
                                      {formatDate(i.dueDate!)}{' '}
                                      <span className="text-background/60">(due)</span>
                                    </>
                                  ) : (
                                    <span className="text-background/60">Not set</span>
                                  )}
                                </span>
                                <span className="text-background/60">
                                  {isDone ? 'Took' : 'Open'}
                                </span>
                                <span>
                                  {pluralize(
                                    Math.max(
                                      1,
                                      Math.round(
                                        ((isDone ? Date.parse(i.completedDate!) : now) - start) /
                                          DAY,
                                      ),
                                    ),
                                    'day',
                                  )}
                                  {isDone ? '' : ' so far'}
                                </span>
                              </span>
                              <span className="mt-1.5 block text-background/50">Click to open</span>
                            </TooltipContent>
                          </Tooltip>
                          {narrow ? (
                            // Name beside the bar: to the right, or to the left near the edge.
                            <span
                              className={clsx(
                                'pointer-events-none absolute inset-y-0 flex max-w-60 items-center text-xs whitespace-nowrap text-ink-soft',
                                left + width > 70 ? 'justify-end pr-2' : 'pl-2',
                              )}
                              style={
                                left + width > 70
                                  ? { right: `${100 - left}%` }
                                  : { left: `calc(max(${left + width}%, ${left}% + 1.75rem))` }
                              }
                            >
                              <span className="truncate">{i.title}</span>
                              {stuck ? <span className="ml-1 text-danger">· {stuck}d</span> : null}
                            </span>
                          ) : null}
                        </Fragment>
                      );
                    })}
                  </span>
                ))}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

type TeamView = 'table' | 'timeline';

const TEAM_STATUSES = ['Delayed', 'May slip', 'On track', 'Free'] as const;
type TeamStatus = (typeof TEAM_STATUSES)[number];

const TEAM_VIEWS: { key: TeamView; icon: typeof SheetIcon }[] = [
  { key: 'table', icon: SheetIcon },
  { key: 'timeline', icon: GanttChart },
];

/** The team trend as small cards, like the summary cards at the top of the page. */
function TrendChart({
  rows,
}: {
  rows: {
    label: string;
    unit?: string;
    then: number | null;
    now: number | null;
    better: 'up' | 'down' | null;
    series: number[];
  }[];
}) {
  const fmt = (v: number | null) => (v == null ? '—' : Number.isInteger(v) ? `${v}` : v.toFixed(1));
  return (
    <section aria-label="Trend" className="flex flex-col gap-2">
      <h3 className="text-xs font-medium text-ink-soft">Trend vs last month</h3>
      <div className="grid gap-2 sm:grid-cols-3">
        {rows.map((r) => {
          const delta = r.then != null && r.now != null ? r.now - r.then : null;
          const good =
            delta == null || delta === 0 || !r.better ? null : (r.better === 'up') === delta > 0;
          const Arrow = delta != null && delta > 0 ? ArrowUpRight : ArrowDownRight;
          return (
            <div key={r.label} className="flex flex-col rounded-xl border border-line bg-card p-4">
              <span className="text-sm text-ink-soft">{r.label}</span>
              <span className="mt-1 flex items-baseline gap-1">
                <span className="font-display text-2xl leading-none font-semibold text-ink tabular-nums">
                  {fmt(r.now)}
                </span>
                {r.unit ? <span className="text-sm text-ink-soft">{r.unit}</span> : null}
              </span>
              <span
                className={clsx(
                  'mt-1 flex items-center gap-1 text-xs',
                  good === true ? 'text-success' : good === false ? 'text-danger' : 'text-ink-soft',
                )}
              >
                {delta == null || delta === 0 ? (
                  'Same as last month'
                ) : (
                  <>
                    <Arrow aria-hidden className="size-3.5" />
                    {fmt(Math.abs(delta))} <span className="text-ink-soft">vs {fmt(r.then)}</span>
                  </>
                )}
              </span>
              <Sparkline
                values={r.series}
                tone={good === false ? 'bad' : good === true ? 'good' : 'neutral'}
                className="mt-3 h-10 w-full"
              />
            </div>
          );
        })}
      </div>
    </section>
  );
}

/**
 * Workload as a row of blocks, one per story, coloured like the Status column: red Delayed,
 * yellow May slip, blue On track, then green for what was done this month. Scaled down when
 * the busiest person has more than fits.
 */
function LoadSegments({
  delayed,
  slip,
  open,
  review,
  done,
  max,
}: {
  delayed: number;
  slip: number;
  open: number;
  review: number;
  done: number;
  max: number;
}) {
  const total = Math.min(Math.max(max, 6), 16);
  const scale = max > total ? total / max : 1;
  const n = (k: number) => Math.round(k * scale);
  const tones = [
    ...Array<string>(n(delayed)).fill(
      'bg-linear-to-b from-red-100 to-red-200 ring-1 ring-inset ring-red-300/50',
    ),
    ...Array<string>(n(slip)).fill(
      'bg-linear-to-b from-amber-50 to-yellow-200 ring-1 ring-inset ring-amber-300/60',
    ),
    ...Array<string>(Math.max(0, n(open) - n(delayed) - n(slip))).fill(
      'bg-linear-to-b from-blue-100 to-indigo-200 ring-1 ring-inset ring-blue-300/50',
    ),
    ...Array<string>(n(done)).fill(
      'bg-linear-to-b from-emerald-50 to-green-200 ring-1 ring-inset ring-green-300/60',
    ),
  ].slice(0, total);
  const onTrack = Math.max(0, open - delayed - slip);
  const parts = [
    delayed && `${delayed} delayed`,
    slip && `${slip} may slip`,
    onTrack && `${onTrack} on track`,
    review && `${review} in review`,
    done && `${done} done this month`,
  ].filter(Boolean);
  return (
    <span
      className="flex h-3 gap-[3px]"
      role="img"
      aria-label={parts.join(', ') || 'No work'}
      title={`${parts.join(' · ') || 'No work'}\nBusiest person has ${max}`}
    >
      {Array.from({ length: total }, (_, k) => (
        <span key={k} className={clsx('flex-1 rounded-[3px]', tones[k] ?? 'bg-ink/[0.07]')} />
      ))}
    </span>
  );
}

/** "YYYY-MM" of a month, from a timestamp (local time). */
const monthKey = (t: number) => {
  const d = new Date(t);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
};

/** The month in the URL when it is a valid month before the current one; otherwise none (live). */
function pastMonth(raw: string | null, now: number): string | null {
  if (!raw || !/^\d{4}-(0[1-9]|1[0-2])$/.test(raw)) return null;
  return raw < monthKey(now) ? raw : null;
}

/** The last moment of a "YYYY-MM" month, local time. */
function endOfMonth(key: string): number {
  const [y, m] = key.split('-').map(Number) as [number, number];
  return new Date(y, m, 1).getTime() - 1;
}

/**
 * Pick the month the Overview shows: this month (live) or a past one, back to the first month
 * with change history (at most two years). Arrows step one month at a time.
 */
function MonthPicker({
  value,
  onChange,
  from,
  now,
}: {
  value: string | null;
  onChange: (month: string | null) => void;
  from: string | null;
  now: number;
}) {
  const today = new Date(now);
  const oldest = Math.max(
    from ? Date.parse(from) : now,
    new Date(today.getFullYear() - 2, today.getMonth(), 1).getTime(),
  );
  const months: string[] = [];
  for (let k = 1; k <= 24; k++) {
    const t = new Date(today.getFullYear(), today.getMonth() - k, 1).getTime();
    if (endOfMonth(monthKey(t)) < oldest) break;
    months.push(monthKey(t));
  }
  const label = (key: string) =>
    new Date(endOfMonth(key)).toLocaleDateString(undefined, { month: 'long', year: 'numeric' });
  const options = [
    { value: '', label: `${label(monthKey(now))} · now` },
    ...months.map((m) => ({ value: m, label: label(m) })),
  ];
  const at = value ? months.indexOf(value) : -1;
  const older = months[at + 1];
  const newer = at <= 0 ? null : months[at - 1];
  const arrow =
    'grid size-9 place-items-center rounded-lg border border-line bg-card text-ink-soft hover:bg-muted hover:text-ink disabled:opacity-40 disabled:hover:bg-card [&_svg]:size-4';
  return (
    <span className="flex items-center gap-1.5">
      <button
        type="button"
        aria-label="Previous month"
        title="Previous month"
        disabled={!older}
        onClick={() => older && onChange(older)}
        className={arrow}
      >
        <ChevronLeft aria-hidden />
      </button>
      <Select
        label="Month"
        hideLabel
        options={options}
        value={value ?? ''}
        onChange={(v) => onChange(v || null)}
        triggerClassName="h-9 w-48"
      />
      <button
        type="button"
        aria-label="Next month"
        title="Next month"
        disabled={!value}
        onClick={() => onChange(newer ?? null)}
        className={arrow}
      >
        <ChevronRight aria-hidden />
      </button>
    </span>
  );
}

type TimelineScale = 'days' | 'weeks' | 'months';

/** The timeline's window and tick marks for the chosen range, around `now`, moved `shift` steps. */
function timelineRange(scale: TimelineScale, now: number, shift = 0) {
  const DAY = 86_400_000;
  // Each step moves the window by about a third of its width: 1 week, 4 weeks or 2 months.
  const today =
    scale === 'months'
      ? new Date(new Date(now).getFullYear(), new Date(now).getMonth() + shift * 2, 15)
      : new Date(now + shift * (scale === 'days' ? 7 : 28) * DAY);
  const dayStart = new Date(today.getFullYear(), today.getMonth(), today.getDate()).getTime();
  const ticks: { t: number; label: string }[] = [];
  let from: number;
  let to: number;
  if (scale === 'days') {
    from = dayStart - 13 * DAY;
    to = dayStart + 8 * DAY;
    for (let t = from; t < to; t += DAY) {
      const d = new Date(t);
      ticks.push({
        t,
        label:
          t === from || d.getDate() === 1
            ? formatDate(d.toISOString()).replace(/ \d{4}$/, '')
            : `${d.getDate()}`,
      });
    }
  } else if (scale === 'weeks') {
    from = dayStart - 8 * 7 * DAY;
    to = dayStart + 3 * 7 * DAY;
    for (let t = from; t < to; t += 7 * DAY)
      ticks.push({ t, label: formatDate(new Date(t).toISOString()).replace(/ \d{4}$/, '') });
  } else {
    from = new Date(today.getFullYear(), today.getMonth() - 5, 1).getTime();
    to = new Date(today.getFullYear(), today.getMonth() + 2, 1).getTime();
    for (let k = -5; k <= 1; k++) {
      const d = new Date(today.getFullYear(), today.getMonth() + k, 1);
      ticks.push({ t: d.getTime(), label: d.toLocaleDateString(undefined, { month: 'short' }) });
    }
  }
  return { from, to, ticks };
}

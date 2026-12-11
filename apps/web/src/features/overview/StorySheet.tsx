import clsx from 'clsx';
import { useState } from 'react';
import { Link } from 'react-router';
import type { PersonRef, WorkItemDetail, WorkItemSummary } from '@ado-metrics/shared';
import {
  Briefcase,
  FolderTree,
  Gauge,
  Repeat,
  Tag,
  CalendarClock,
  CircleDot,
  Clock,
  Layers,
  LogIn,
  Maximize2,
  CircleAlert,
  CircleCheck,
  ExternalLink,
  MessageSquare,
  Play,
  Plus,
  UserRound,
  ArrowRightLeft,
  Ban,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from '@/components/shadcn/sheet';
import { useWorkItem } from '../../api/workItems';
import { Avatar } from '../../components/ui/Avatar';
import { Skeleton } from '../../components/ui/Skeleton';
import { formatDate, formatRelative } from '../../lib/format';
import { useNow } from '../../lib/hooks';

const DAY = 86_400_000;

/** One story at a glance: what it is, who is on it, what is blocking it, and what happened when. */
export function StorySheet({
  projectId,
  workItemId,
  problem,
  uxEngineer,
  onClose,
}: {
  projectId: string;
  workItemId: number | null;
  /**
   * The UX person doing the work, when the caller knows it. A Feature is assigned to its owner
   * outside UX, so the Overview passes the UX person from the Feature's child items instead.
   */
  uxEngineer?: PersonRef | null;
  /** Shown as a red line at the top when the story is in trouble, e.g. "Delayed · 6 days". */
  problem?: string | null;
  onClose: () => void;
}) {
  return (
    <Sheet open={workItemId !== null} onOpenChange={(o) => !o && onClose()}>
      <SheetContent side="right" className="flex w-full flex-col gap-0 p-0 sm:max-w-3xl">
        {workItemId !== null ? (
          <StoryBody
            projectId={projectId}
            id={workItemId}
            problem={problem ?? null}
            uxEngineer={uxEngineer ?? null}
          />
        ) : null}
      </SheetContent>
    </Sheet>
  );
}

/**
 * The story's content. In the slide-out it sits in a Sheet; with `page` it is a plain card,
 * used by the Board's story page so both read the same.
 */
export function StoryBody({
  projectId,
  id,
  problem,
  uxEngineer,
  page = false,
}: {
  projectId: string;
  id: number;
  problem: string | null;
  uxEngineer: PersonRef | null;
  page?: boolean;
}) {
  const Header = page ? PageHeader : SheetHeader;
  const Title = page ? PageTitle : SheetTitle;
  const Description = page ? PageDescription : SheetDescription;
  const q = useWorkItem(projectId, id);
  const now = useNow();
  const [filter, setFilter] = useState<'all' | EventKind>('all');
  const item = q.data;

  if (!item) {
    return (
      <>
        <Header className="border-b px-6 pt-6 pb-4">
          <Title className="font-display text-lg">
            {q.isError ? "Couldn't load this story" : 'Loading story…'}
          </Title>
          <Description className="sr-only">Story details</Description>
        </Header>
        {q.isError ? null : (
          <div className="flex flex-col gap-3 p-6">
            <Skeleton className="h-6" />
            <Skeleton className="h-24" />
            <Skeleton className="h-48" />
          </div>
        )}
      </>
    );
  }

  const reasons = item.delayReasons.filter((r) => !r.supersededAt);
  const flagged = item.comments.filter(
    (c) => !c.ignored && (c.signals.includes('BLOCKED') || c.signals.includes('REOPEN')),
  );
  const lastBlocked = [...item.changes].reverse().find((c) => c.field.toLowerCase() === 'blocked');
  const blockedNow = lastBlocked?.newValue === 'Yes';
  const blockers = [
    ...reasons.map((r) => ({
      key: `r${r.id}`,
      title: r.category.name,
      text: r.comment,
      who: r.createdBy.displayName,
      at: r.createdAt,
    })),
    ...(blockedNow
      ? [
          {
            key: 'blocked',
            title: 'Marked blocked in Azure DevOps',
            text: '',
            who: lastBlocked?.changedBy?.displayName ?? null,
            at: lastBlocked!.changedAt,
          },
        ]
      : []),
    ...flagged.map((c) => ({
      key: `c${c.id}`,
      title: c.signals.includes('REOPEN') ? 'Reopened' : 'Flagged as blocked',
      text: c.text,
      who: c.author?.displayName ?? null,
      at: c.createdAt,
    })),
  ].sort((a, b) => b.at.localeCompare(a.at));

  const events = timelineOf(item);
  const shown = filter === 'all' ? events : events.filter((e) => e.kinds.includes(filter));

  // A Feature is assigned to its owner outside UX; the UX person is on its child items.
  const ux =
    uxEngineer ??
    (item.type === 'Feature'
      ? item.children.find((c) => c.assignedTo && c.assignedTo.id !== item.assignedTo?.id)
          ?.assignedTo
      : null) ??
    item.assignedTo;
  const facts: { label: string; value: React.ReactNode }[] = [
    {
      label: item.story?.type === 'Feature' || item.story?.type === 'Epic' ? 'Feature' : 'Story',
      value: item.story ? (
        <span title={item.story.title}>{item.story.title}</span>
      ) : (
        <span className="text-ink-soft">None</span>
      ),
    },
    // Only shown when a known BA wrote the story or something above it.
    ...(item.ba ? [{ label: 'BA', value: <Person p={item.ba} /> }] : []),
    {
      label: 'Came to UX',
      value: item.reachedUxAt ? formatDate(item.reachedUxAt) : '—',
    },
    // Where it sits in Azure DevOps, as on the work item there.
    {
      label: 'Area',
      value: item.areaPath ? (
        <span title={item.areaPath}>{item.areaPath}</span>
      ) : (
        <span className="text-ink-soft">—</span>
      ),
    },
    {
      label: 'Sprint',
      value: item.iterationPath ? (
        <span title={item.iterationPath}>
          {item.iterationPath}
          {item.iterationFromParent ? <span className="text-ink-soft"> (from parent)</span> : null}
        </span>
      ) : (
        <span className="text-ink-soft">—</span>
      ),
    },
    {
      label: 'Efforts',
      value:
        item.effort != null ? (
          <span className="tabular-nums">{item.effort}</span>
        ) : (
          <span className="text-ink-soft">—</span>
        ),
    },
    ...(item.tags.length
      ? [
          {
            label: 'Tags',
            value: (
              <span className="flex flex-wrap gap-1.5">
                {item.tags.map((t) => (
                  <span
                    key={t}
                    className="rounded-full bg-muted px-2 py-0.5 text-xs font-medium text-ink/80"
                  >
                    {t}
                  </span>
                ))}
              </span>
            ),
          },
        ]
      : []),
  ];

  const counts = (k: 'all' | EventKind) =>
    k === 'all' ? events.length : events.filter((e) => e.kinds.includes(k)).length;
  const late = item.isDelayed || !!problem;
  const sprintEnd = item.dueDate && now - Date.parse(item.dueDate) < 30 * DAY ? item.dueDate : null;

  return (
    <>
      <Header className={clsx('gap-0 px-8 pb-0', page ? 'pt-6' : 'pt-4')}>
        {/* Toolbar, as in a peek view: open the full page or the item in Azure DevOps. */}
        <span className="flex items-center gap-1 pr-8 text-ink-soft">
          {page ? null : (
            <IconLink
              href={`/projects/${encodeURIComponent(projectId)}/work-items/${item.id}`}
              label="Open as full page"
              internal
            >
              <Maximize2 />
            </IconLink>
          )}
          <IconLink
            href={`/api/projects/${encodeURIComponent(projectId)}/work-items/${item.id}/open`}
            label="Open in Azure DevOps"
          >
            <ExternalLink />
          </IconLink>
        </span>
        <span className="mt-6 text-xs font-medium tracking-wide text-ink-soft tabular-nums">
          {item.type} · {item.id}
        </span>
        <Title className="mt-1.5 font-display text-2xl leading-snug font-semibold text-ink">
          {item.title}
        </Title>
        <Description className="sr-only">Story details and activity</Description>
      </Header>

      <div className={clsx('px-8 pb-10', !page && 'flex-1 overflow-y-auto')}>
        {/* Key properties in one row, each a quiet chip. */}
        <div className="mt-5 flex flex-wrap items-center gap-x-1 gap-y-2 border-b border-line pb-5 text-sm">
          <Chip>
            <span
              aria-hidden
              className={clsx(
                'size-2.5 rounded-full',
                item.stateCategory === 'Completed'
                  ? 'bg-success'
                  : item.stateCategory === 'Proposed'
                    ? 'bg-ink/30'
                    : 'bg-blue-500',
              )}
            />
            {item.state}
          </Chip>
          {late ? (
            <Chip className="text-danger">
              <CircleAlert aria-hidden className="size-4" />
              Delayed
            </Chip>
          ) : null}
          <Chip>
            {ux ? (
              <>
                <Avatar name={ux.displayName} seed={ux.id} size="xs" />
                {ux.displayName}
              </>
            ) : (
              <>
                <UserRound aria-hidden className="size-4 text-ink-soft" />
                <span className="text-ink-soft">No one yet</span>
              </>
            )}
          </Chip>
          <Chip>
            <Play aria-hidden className="size-4 text-ink-soft" />
            {item.activatedDate ? (
              formatDate(item.activatedDate)
            ) : (
              <span className="text-ink-soft">Not started</span>
            )}
          </Chip>
          <Chip>
            <CalendarClock aria-hidden className="size-4 text-ink-soft" />
            {sprintEnd ? formatDate(sprintEnd) : <span className="text-ink-soft">No due date</span>}
          </Chip>
        </div>

        {problem ? (
          <p className="mt-4 flex items-start gap-2 rounded-lg bg-danger-soft px-3 py-2 text-sm text-danger">
            <CircleAlert aria-hidden className="mt-0.5 size-4 shrink-0" />
            {problem}
          </p>
        ) : null}

        <AboutText html={item.description} />

        <section aria-labelledby="story-properties" className="mt-8">
          <h3 id="story-properties" className="text-sm font-semibold text-ink">
            Properties
          </h3>
          <dl className="mt-3 grid grid-cols-[11rem_1fr] gap-x-4 gap-y-1 text-sm">
            {facts.map((f) => (
              <div key={f.label} className="contents">
                <dt className="flex items-center gap-2 py-1.5 text-ink-soft">
                  <FactIcon label={f.label} />
                  {f.label}
                </dt>
                <dd className="min-w-0 truncate py-1.5 text-ink">{f.value}</dd>
              </div>
            ))}
          </dl>
        </section>

        <ChildItems projectId={projectId} items={item.children} />

        <section aria-labelledby="story-blockers" className="mt-8">
          <h3
            id="story-blockers"
            className="flex items-center gap-2 text-sm font-semibold text-ink"
          >
            Blockers
            {blockers.length ? (
              <span className="rounded-full bg-danger-soft px-2 text-xs font-medium text-danger">
                {blockers.length}
              </span>
            ) : null}
          </h3>
          {blockers.length === 0 ? (
            <p className="mt-2 text-sm text-ink-soft">Nothing is blocking this story.</p>
          ) : (
            <ul className="mt-3 flex flex-col gap-2">
              {blockers.map((b) => (
                <li key={b.key} className="rounded-lg border border-line px-4 py-3 text-sm">
                  <p className="font-medium text-ink">{b.title}</p>
                  {b.text ? <p className="mt-1 line-clamp-3 text-ink/80">{b.text}</p> : null}
                  <p className="mt-1 text-xs text-ink-soft">
                    {b.who ? `${b.who} · ` : ''}
                    {formatRelative(b.at, now)}
                  </p>
                </li>
              ))}
            </ul>
          )}
        </section>

        {/* Record of the item, like a footer of facts. */}
        <ul className="mt-8 flex flex-col gap-1.5 text-xs text-ink-soft">
          <li className="flex items-center gap-2">
            <UserRound aria-hidden className="size-3.5" />
            Created by {item.createdBy?.displayName ?? 'someone'}
          </li>
          <li className="flex items-center gap-2">
            <Clock aria-hidden className="size-3.5" />
            Created on {formatDate(item.createdDate)}
          </li>
          <li className="flex items-center gap-2">
            <Clock aria-hidden className="size-3.5" />
            Updated {formatRelative(item.changedDate, now)}
          </li>
          {item.completedDate ? (
            <li className="flex items-center gap-2">
              <CircleCheck aria-hidden className="size-3.5" />
              Completed on {formatDate(item.completedDate)}
            </li>
          ) : null}
        </ul>

        <section aria-labelledby="story-timeline" className="mt-10">
          <h3 id="story-timeline" className="sr-only">
            Activity
          </h3>
          {/* Underlined tabs filter the activity. */}
          <div
            role="tablist"
            aria-label="Filter the activity"
            className="flex gap-5 overflow-x-auto border-b border-line"
          >
            {FILTERS.map((f) => (
              <button
                key={f.key}
                type="button"
                role="tab"
                aria-selected={filter === f.key}
                onClick={() => setFilter(f.key)}
                className={clsx(
                  '-mb-px flex items-center gap-1.5 border-b-2 pb-2.5 text-sm whitespace-nowrap',
                  filter === f.key
                    ? 'border-ink font-medium text-ink'
                    : 'border-transparent text-ink-soft hover:text-ink',
                )}
              >
                {f.label}
                <span className="text-xs tabular-nums opacity-60">{counts(f.key)}</span>
              </button>
            ))}
          </div>
          {shown.length === 0 ? (
            <p className="mt-4 text-sm text-ink-soft">Nothing of this kind yet.</p>
          ) : null}
          <ol className="mt-5 flex flex-col">
            {shown.map((e, n, all) => (
              <li key={e.key} className="relative flex gap-3 pb-5 last:pb-0">
                {n < all.length - 1 ? (
                  <span
                    aria-hidden
                    className="absolute top-7 bottom-0 left-3.5 border-l border-line"
                  />
                ) : null}
                <span
                  aria-hidden
                  className={clsx(
                    'grid size-7 shrink-0 place-items-center rounded-full border border-line bg-card [&_svg]:size-3.5',
                    e.tone === 'bad'
                      ? 'text-danger'
                      : e.tone === 'good'
                        ? 'text-success'
                        : 'text-ink-soft',
                  )}
                >
                  <e.icon />
                </span>
                <span className="min-w-0 pt-1 text-sm">
                  <span className="text-ink">
                    {e.who ? <span className="font-medium">{e.who} </span> : null}
                    {e.what}
                    <span className="text-xs text-ink-soft">
                      {' · '}
                      {formatRelative(e.at, now)}
                    </span>
                  </span>
                  {e.detail ? (
                    <span className="mt-1.5 line-clamp-3 block rounded-lg border border-line bg-muted/40 px-3 py-2 text-ink/80">
                      {e.detail}
                    </span>
                  ) : null}
                </span>
              </li>
            ))}
          </ol>
        </section>
      </div>
    </>
  );
}

/** The story's child items (tasks, bugs…): how many are done, and each one's state and owner. */
function ChildItems({ projectId, items }: { projectId: string; items: WorkItemSummary[] }) {
  // Open work first, then done; within each, in the order Azure DevOps lists them.
  const sorted = [...items].sort(
    (a, b) =>
      Number(a.stateCategory === 'Completed') - Number(b.stateCategory === 'Completed') ||
      Number(a.stateCategory === 'Removed') - Number(b.stateCategory === 'Removed'),
  );
  const done = items.filter((c) => c.stateCategory === 'Completed').length;
  return (
    <section aria-labelledby="story-children" className="mt-8">
      <h3 id="story-children" className="flex items-center gap-2 text-sm font-semibold text-ink">
        Child items
        {items.length ? (
          <span className="text-xs font-normal text-ink-soft tabular-nums">
            {done} of {items.length} done
          </span>
        ) : null}
      </h3>
      {items.length === 0 ? (
        <p className="mt-2 text-sm text-ink-soft">This story has no child items.</p>
      ) : (
        <>
          <div aria-hidden className="mt-3 h-1.5 overflow-hidden rounded-full bg-muted">
            <div
              className="h-full rounded-full bg-success transition-[width]"
              style={{ width: `${(done / items.length) * 100}%` }}
            />
          </div>
          <ul className="mt-3 divide-y divide-line overflow-hidden rounded-lg border border-line">
            {sorted.map((c) => {
              const finished = c.stateCategory === 'Completed' || c.stateCategory === 'Removed';
              return (
                <li key={c.id}>
                  <Link
                    to={`/projects/${encodeURIComponent(projectId)}/work-items/${c.id}`}
                    className="flex items-center gap-3 px-4 py-2.5 text-sm hover:bg-muted/50"
                  >
                    {finished ? (
                      <CircleCheck aria-hidden className="size-4 shrink-0 text-success" />
                    ) : (
                      <span
                        aria-hidden
                        className={clsx(
                          'mx-[3px] size-2.5 shrink-0 rounded-full',
                          c.stateCategory === 'Proposed' ? 'bg-ink/30' : 'bg-blue-500',
                        )}
                      />
                    )}
                    <span className="flex min-w-0 flex-1 flex-col">
                      <span
                        className={clsx(
                          'truncate',
                          finished ? 'text-ink-soft line-through decoration-ink/30' : 'text-ink',
                        )}
                        title={c.title}
                      >
                        {c.title}
                      </span>
                      <span className="text-xs text-ink-soft tabular-nums">
                        {c.type} · {c.id}
                      </span>
                    </span>
                    {c.isDelayed && !finished ? (
                      <span className="rounded-full bg-danger-soft px-2 py-0.5 text-xs font-medium text-danger">
                        Delayed
                      </span>
                    ) : null}
                    <span className="w-24 shrink-0 truncate text-right text-ink-soft">
                      {c.state}
                    </span>
                    {c.assignedTo ? (
                      <span title={c.assignedTo.displayName} className="shrink-0">
                        <Avatar name={c.assignedTo.displayName} seed={c.assignedTo.id} size="xs" />
                      </span>
                    ) : (
                      <span title="No one yet" className="grid size-6 shrink-0 place-items-center">
                        <UserRound aria-hidden className="size-4 text-ink-soft" />
                      </span>
                    )}
                  </Link>
                </li>
              );
            })}
          </ul>
        </>
      )}
    </section>
  );
}

function Person({ p }: { p: PersonRef | null }) {
  if (!p) return <span className="text-ink-soft">Not known</span>;
  return (
    <span className="flex min-w-0 items-center gap-2">
      <Avatar name={p.displayName} seed={p.id} size="sm" />
      <span className="truncate">{p.displayName}</span>
    </span>
  );
}

type EventKind = 'status' | 'comment' | 'blocker' | 'people';

const FILTERS: { key: 'all' | EventKind; label: string }[] = [
  { key: 'all', label: 'All' },
  { key: 'comment', label: 'Comments' },
  { key: 'status', label: 'Status' },
  { key: 'blocker', label: 'Blockers' },
  { key: 'people', label: 'People' },
];

interface Event {
  key: string;
  kinds: EventKind[];
  at: string;
  icon: LucideIcon;
  tone: 'plain' | 'good' | 'bad';
  who: string | null;
  what: string;
  detail?: string;
}

/** Who did what and when, newest first. */
function timelineOf(item: WorkItemDetail): Event[] {
  const near = (x: string, y: string) => Math.abs(Date.parse(x) - Date.parse(y)) < 5 * 60_000;
  // Created straight in the UX area: one event says both.
  let uxShown = !!item.reachedUxAt && near(item.createdDate, item.reachedUxAt);
  const ev: Event[] = [
    {
      key: 'created',
      kinds: ['people'],
      at: item.createdDate,
      icon: Plus,
      tone: 'plain',
      who: item.createdBy?.displayName ?? null,
      what: uxShown ? 'created it for the UX team' : 'created it',
    },
  ];
  // State moves: one per day (the last one), and only when the state really changed.
  const moves: typeof item.stateTimeline = [];
  for (const seg of item.stateTimeline.slice(1)) {
    const prev = moves[moves.length - 1];
    if (prev && prev.enteredAt.slice(0, 10) === seg.enteredAt.slice(0, 10)) moves.pop();
    const before = moves[moves.length - 1] ?? item.stateTimeline[0];
    if (before && before.state === seg.state) continue;
    moves.push(seg);
  }
  for (const s of moves) {
    ev.push({
      key: `s${s.enteredAt}`,
      kinds: ['status'],
      at: s.enteredAt,
      icon: s.category === 'Completed' ? CircleCheck : Play,
      tone: s.category === 'Completed' ? 'good' : 'plain',
      who: null,
      what: `Moved to ${s.state}`,
    });
  }
  for (const c of item.changes) {
    const f = c.field.toLowerCase();
    if (f === 'blocked') {
      ev.push({
        key: `c${c.rev}-${c.field}`,
        kinds: ['blocker'],
        at: c.changedAt,
        icon: Ban,
        tone: c.newValue === 'Yes' ? 'bad' : 'good',
        who: c.changedBy?.displayName ?? null,
        what: c.newValue === 'Yes' ? 'marked it blocked' : 'unblocked it',
      });
    } else if (f.includes('assigned')) {
      ev.push({
        key: `c${c.rev}-${c.field}`,
        kinds: ['people'],
        at: c.changedAt,
        icon: ArrowRightLeft,
        tone: 'plain',
        who: c.changedBy?.displayName ?? null,
        what:
          c.newValue && c.newValue === c.changedBy?.displayName
            ? 'took it on'
            : `${c.oldValue ? 'reassigned' : 'assigned'} it${c.newValue ? ` to ${c.newValue}` : ''}`,
        detail:
          !uxShown && item.reachedUxAt && near(c.changedAt, item.reachedUxAt)
            ? ((uxShown = true), 'Came to the UX team')
            : undefined,
      });
    }
  }
  if (item.reachedUxAt && !uxShown) {
    ev.push({
      key: 'ux',
      kinds: ['people'],
      at: item.reachedUxAt,
      icon: UserRound,
      tone: 'plain',
      who: null,
      what: 'Came to the UX team',
    });
  }
  for (const c of item.comments) {
    const bad = !c.ignored && (c.signals.includes('BLOCKED') || c.signals.includes('REOPEN'));
    ev.push({
      key: `m${c.id}`,
      kinds: bad ? ['comment', 'blocker'] : ['comment'],
      at: c.createdAt,
      icon: bad ? CircleAlert : MessageSquare,
      tone: bad ? 'bad' : 'plain',
      who: c.author?.displayName ?? null,
      what: bad ? 'flagged a problem' : 'commented',
      detail: c.text,
    });
  }
  for (const r of item.delayReasons) {
    ev.push({
      key: `r${r.id}`,
      kinds: ['blocker'],
      at: r.createdAt,
      icon: CircleAlert,
      tone: 'bad',
      who: r.createdBy.displayName,
      what: `recorded the delay reason: ${r.category.name}`,
      detail: r.comment || undefined,
    });
  }
  return ev.sort((a, b) => b.at.localeCompare(a.at));
}

type Slot = { className?: string; children?: React.ReactNode };
function PageHeader({ className, children }: Slot) {
  return <header className={clsx('flex flex-col', className)}>{children}</header>;
}
function PageTitle({ className, children }: Slot) {
  return <h1 className={className}>{children}</h1>;
}
function PageDescription({ className, children }: Slot) {
  return <p className={className}>{children}</p>;
}

/** A property in the top row: icon and value, no box until hovered. */
function Chip({ className, children }: { className?: string; children: React.ReactNode }) {
  return (
    <span
      className={clsx(
        'flex h-8 items-center gap-2 rounded-md px-2.5 text-ink hover:bg-muted/60',
        className,
      )}
    >
      {children}
    </span>
  );
}

function IconLink({
  href,
  label,
  internal,
  children,
}: {
  href: string;
  label: string;
  internal?: boolean;
  children: React.ReactNode;
}) {
  const cls =
    'grid size-8 place-items-center rounded-md hover:bg-muted hover:text-ink [&_svg]:size-4';
  return internal ? (
    <Link to={href} aria-label={label} title={label} className={cls}>
      {children}
    </Link>
  ) : (
    <a
      href={href}
      target="_blank"
      rel="noreferrer"
      aria-label={label}
      title={label}
      className={cls}
    >
      {children}
    </a>
  );
}

const FACT_ICONS: Record<string, LucideIcon> = {
  Story: Layers,
  Feature: Layers,
  BA: Briefcase,
  'UX engineer': UserRound,
  'Came to UX': LogIn,
  Started: Play,
  'Sprint ends': CalendarClock,
  Area: FolderTree,
  Sprint: Repeat,
  Efforts: Gauge,
  Tags: Tag,
};
function FactIcon({ label }: { label: string }) {
  const Icon = FACT_ICONS[label] ?? CircleDot;
  return <Icon aria-hidden className="size-4" />;
}

/** The story's description as plain text, three lines until opened. */
function AboutText({ html }: { html: string | null }) {
  const [open, setOpen] = useState(false);
  const text = html
    ? (new DOMParser().parseFromString(html, 'text/html').body.textContent ?? '').trim()
    : '';
  if (!text) {
    return <p className="mt-5 text-sm text-ink-soft italic">No description in Azure DevOps.</p>;
  }
  const long = text.length > 280;
  return (
    <div className="mt-5">
      <p
        className={clsx(
          'text-[15px] leading-relaxed whitespace-pre-line text-ink',
          !open && long && 'line-clamp-3',
        )}
      >
        {text}
      </p>
      {long ? (
        <button
          type="button"
          onClick={() => setOpen((o) => !o)}
          className="mt-2 text-sm font-medium text-blue-600 hover:underline"
        >
          {open ? 'Show less' : 'Show all'}
        </button>
      ) : null}
    </div>
  );
}

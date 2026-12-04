import type { WorkItemSummary } from '@ado-metrics/shared';
import clsx from 'clsx';
import { CircleX, RotateCcw } from 'lucide-react';
import { Link } from 'react-router';
import { Initial } from '../../components/ui/Initial';
import {
  daysBetween,
  formatDate,
  formatShortDate,
  isOverdue,
  typeShortCode,
} from '../../lib/format';
import { isReopened, stageOf, STAGES } from './stages';

interface StoryCardProps {
  item: WorkItemSummary;
  projectId: string;
  now: number;
}

/** Step n of the team's stages, with that stage's name and colour. */
function progressOf(item: WorkItemSummary) {
  const key = stageOf(item);
  const index = STAGES.findIndex((s) => s.key === key);
  if (index < 0) return null;
  const stage = STAGES[index]!;
  return { step: index + 1, steps: STAGES.length, label: stage.label, color: stage.color };
}

function ago(days: number): string {
  if (days === 0) return 'today';
  if (days === 1) return 'yesterday';
  return `${days} days ago`;
}

function tookText(days: number): string {
  if (days === 0) return 'done the same day';
  return `took ${days} ${days === 1 ? 'day' : 'days'}`;
}

/**
 * The sprint end, unless that sprint ended before the story was created: then the sprint field
 * is a leftover, not a real deadline, so there is no expected date.
 */
export function expectedDate(item: WorkItemSummary): string | null {
  if (!item.dueDate) return null;
  return item.dueDate.slice(0, 10) >= item.createdDate.slice(0, 10) ? item.dueDate : null;
}

/** In-progress story: when it came in, who has it, how far along it is and when it is due. */
export function StoryCard({ item, projectId, now }: StoryCardProps) {
  const progress = progressOf(item);
  // Last segment of the Iteration path; the project root alone is not a sprint.
  const sprint = item.iterationPath?.includes('\\') ? item.iterationPath.split('\\').pop() : null;
  const due = expectedDate(item);
  const overdue = isOverdue(due, now, item.stateCategory === 'Completed');
  const received = daysBetween(item.createdDate, now) ?? 0;
  // Handed over: how long it took matters, not how long ago it arrived.
  const done = item.stateCategory === 'Completed';
  const took = done
    ? daysBetween(item.createdDate, item.completedDate ? Date.parse(item.completedDate) : now)
    : null;
  const dateOf = (iso: string) =>
    new Date(iso).getFullYear() === new Date(now).getFullYear()
      ? formatShortDate(iso)
      : formatDate(iso);

  // One short line that says how it stands, in the words a manager would use.
  const when = done
    ? `Done · ${tookText(took ?? 0)}`
    : overdue && due
      ? `Late · was due ${dateOf(due)}`
      : due
        ? `Due ${dateOf(due)}`
        : `Came in ${ago(received)}`;

  return (
    <Link
      to={`/projects/${encodeURIComponent(projectId)}/work-items/${item.id}`}
      className="group flex h-full flex-col gap-3 rounded-2xl border border-line bg-card p-4 shadow-sm transition-transform duration-300 hover:-translate-y-0.5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
    >
      <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
        <span className="tabular-nums" title={sprint ?? undefined}>
          {typeShortCode(item.type)} · {item.id}
        </span>
        {isReopened(item) ? (
          <span className="inline-flex items-center gap-1.5 font-medium text-ink">
            <span className="grid size-4 place-items-center rounded-full bg-ink-soft">
              <RotateCcw aria-hidden className="size-2.5 text-white" strokeWidth={3} />
            </span>
            Reopened
          </span>
        ) : item.isDelayed ? (
          <span className="inline-flex items-center gap-1.5 font-medium text-ink">
            <CircleX aria-hidden className="size-4 fill-danger text-white" strokeWidth={2.5} />
            Delayed
          </span>
        ) : null}
      </div>

      <h3
        title={item.title}
        className="line-clamp-2 text-[15px] leading-snug font-semibold text-ink"
      >
        {item.title}
      </h3>

      {progress ? (
        <div
          className="flex gap-1"
          title={`Step ${progress.step} of ${progress.steps}: ${progress.label}`}
        >
          {Array.from({ length: progress.steps }, (_, i) => (
            <span
              key={i}
              className={clsx(
                'h-1 flex-1 rounded-full',
                i < progress.step ? 'bg-ink-soft' : 'bg-muted',
              )}
            />
          ))}
        </div>
      ) : null}

      <div className="mt-auto flex items-center justify-between gap-3 text-sm">
        {item.assignedTo ? (
          <span className="flex min-w-0 items-center gap-2 text-ink">
            <Initial name={item.assignedTo.displayName} seed={item.assignedTo.id} />
            <span className="truncate" title={item.assignedTo.displayName}>
              {item.assignedTo.displayName}
            </span>
          </span>
        ) : (
          <span className="text-muted-foreground">No one yet</span>
        )}
        <span
          className={clsx(
            'shrink-0 text-xs',
            overdue && !done ? 'font-medium text-danger' : 'text-muted-foreground',
          )}
        >
          {when}
        </span>
      </div>
    </Link>
  );
}

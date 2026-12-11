import type { WorkItemSummary } from '@ado-metrics/shared';
import clsx from 'clsx';
import { ChevronDown, CircleCheck } from 'lucide-react';
import { useWorkItem } from '../../api/workItems';
import { Avatar } from '../../components/ui/Avatar';
import { Badge } from '../../components/ui/Badge';
import { formatDate } from '../../lib/format';

/**
 * " · 2/6 tasks" after a story's title: opens its child items under the row.
 * `lazy`: don't load until first opened (long tables), so it reads " · Tasks" until then.
 */
export function StoryTasksToggle({
  projectId,
  storyId,
  open,
  onToggle,
  lazy = false,
}: {
  projectId: string;
  storyId: number;
  open: boolean;
  onToggle: () => void;
  lazy?: boolean;
}) {
  const q = useWorkItem(projectId, storyId, { enabled: !lazy || open });
  const kids = q.data?.children;
  // Loaded and childless: nothing to open.
  if (kids && kids.length === 0) return null;
  if (!kids && !lazy) return null;
  const done = kids?.filter((c) => c.stateCategory === 'Completed').length ?? 0;
  return (
    <>
      {' · '}
      <button
        type="button"
        aria-expanded={open}
        onClick={(e) => {
          e.stopPropagation();
          onToggle();
        }}
        className="font-medium text-blue-700 tabular-nums hover:underline"
      >
        {kids ? `${done}/${kids.length} ${kids.length === 1 ? 'task' : 'tasks'}` : 'Tasks'}
        <ChevronDown
          aria-hidden
          className={clsx(
            'ml-0.5 inline size-3.5 align-[-2px] transition-transform',
            open && 'rotate-180',
          )}
        />
      </button>
    </>
  );
}

/**
 * A story's child items as tree rows under it: open ones first, then done.
 * Columns: title, person, start, `blankCells` empty cells, then status.
 */
export function StoryTaskRows({
  projectId,
  storyId,
  blankCells,
  continues = false,
  onOpen,
}: {
  projectId: string;
  storyId: number;
  blankCells: number;
  /** More tree rows follow (e.g. the person's other stories), so the line runs past the last task. */
  continues?: boolean;
  onOpen: (c: WorkItemSummary) => void;
}) {
  const q = useWorkItem(projectId, storyId);
  const colSpan = 4 + blankCells;
  if (!q.data) {
    return (
      <tr className="border-b border-line bg-muted/30">
        <td colSpan={colSpan} className="!py-2.5 !pl-12 text-sm text-ink-soft">
          {q.isError ? 'Couldn’t load the tasks.' : 'Loading tasks…'}
        </td>
      </tr>
    );
  }
  const kids = q.data.children;
  if (kids.length === 0) {
    return (
      <tr className="border-b border-line bg-muted/30">
        <td colSpan={colSpan} className="!py-2.5 !pl-12 text-sm text-ink-soft">
          No child tasks.
        </td>
      </tr>
    );
  }
  const finished = (c: WorkItemSummary) =>
    c.stateCategory === 'Completed' || c.stateCategory === 'Removed';
  const sorted = [...kids].sort((a, b) => Number(finished(a)) - Number(finished(b)));
  return (
    <>
      {sorted.map((c, n) => (
        <tr
          key={c.id}
          onClick={() => onOpen(c)}
          className="cursor-pointer border-b border-line bg-muted/30 hover:bg-muted/60"
        >
          <td className="relative max-w-0 !py-2.5 !pl-12">
            <span
              aria-hidden
              className={clsx(
                'absolute top-0 left-7 w-px bg-ink/25',
                n === sorted.length - 1 && !continues ? 'h-1/2' : 'h-full',
              )}
            />
            <span aria-hidden className="absolute top-1/2 left-7 h-px w-3 bg-ink/25" />
            <span className="flex min-w-0 items-center gap-2.5">
              {finished(c) ? (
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
              <span className="flex min-w-0 flex-col">
                <span
                  className={clsx(
                    'truncate text-sm',
                    finished(c) ? 'text-ink-soft line-through decoration-ink/30' : 'text-ink',
                  )}
                  title={c.title}
                >
                  {c.title}
                </span>
                <span className="text-xs text-ink-soft tabular-nums">
                  {c.type} · {c.id}
                </span>
              </span>
            </span>
          </td>
          <td className="!py-2.5">
            {c.assignedTo ? (
              <span className="flex items-center gap-2 text-sm text-ink/80">
                <Avatar name={c.assignedTo.displayName} seed={c.assignedTo.id} size="xs" />
                <span className="truncate">{c.assignedTo.displayName}</span>
              </span>
            ) : (
              <span className="text-sm text-ink-soft">No one yet</span>
            )}
          </td>
          <td className="!py-2.5 text-sm text-ink/80 tabular-nums">
            {c.activatedDate ? formatDate(c.activatedDate) : '—'}
          </td>
          {Array.from({ length: blankCells }, (_, k) => (
            <td key={k} />
          ))}
          <td className="!py-2.5">
            {c.isDelayed && !finished(c) ? (
              <Badge tone="danger" className="!px-3 !py-1 !text-sm">
                Delayed
              </Badge>
            ) : (
              <span className="text-sm text-ink-soft">{c.state}</span>
            )}
          </td>
        </tr>
      ))}
    </>
  );
}

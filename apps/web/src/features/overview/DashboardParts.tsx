import clsx from 'clsx';
import { ArrowDown, ArrowRight, ArrowUp, ArrowUpDown } from 'lucide-react';
import { useState, type ReactNode } from 'react';

type Tone = 'good' | 'bad' | 'neutral';
const TONE_TEXT: Record<Tone, string> = {
  good: 'text-success',
  bad: 'text-danger',
  neutral: 'text-ink',
};

export type Tint = 'green' | 'amber' | 'rose' | 'violet' | 'sky';
const ICON: Record<Tint, string> = {
  // Only the stuck card is coloured, so the eye lands there first; the rest stay grey.
  green: 'bg-muted text-ink-soft',
  amber: 'bg-muted text-ink-soft',
  rose: 'bg-danger-soft text-danger',
  violet: 'bg-muted text-ink-soft',
  sky: 'bg-muted text-ink-soft',
};

/** Soft grey panel that holds the row of stat cards. */
export function StatPanel({ children }: { children: ReactNode }) {
  return (
    <div className="grid grid-cols-2 gap-3 rounded-2xl border border-line bg-muted/60 p-4 lg:grid-cols-5">
      {children}
    </div>
  );
}

/** White card: label with a round icon on the right, a big number, and a one-line hint. */
export function StatCard({
  label,
  value,
  unit,
  hint,
  tone = 'neutral',
  hintTone,
  tint = 'green',
  icon,
  onView,
  viewLabel = 'View tasks',
  footer,
}: {
  label: string;
  value: ReactNode;
  unit?: string;
  hint?: ReactNode;
  tone?: Tone;
  hintTone?: Tone;
  tint?: Tint;
  icon?: ReactNode;
  /** Shows a "View tasks" link that opens the list behind the number. */
  onView?: () => void;
  viewLabel?: string;
  /** Extra line at the bottom, used instead of the "View tasks" link. */
  footer?: ReactNode;
}) {
  return (
    <div className="flex flex-col rounded-xl border border-white bg-card px-4 py-3.5 shadow-sm">
      <div className="flex items-start justify-between gap-2">
        <p className="truncate text-sm text-ink-soft">{label}</p>
        {icon ? (
          <span
            className={clsx(
              'grid size-7 shrink-0 place-items-center rounded-full border border-line [&_svg]:size-3.5',
              ICON[tint],
            )}
          >
            {icon}
          </span>
        ) : null}
      </div>
      <p className="mt-1 flex items-baseline gap-1.5 truncate">
        <span className={clsx('font-display text-2xl font-semibold tabular-nums', TONE_TEXT[tone])}>
          {value}
        </span>
        {unit ? <span className="text-sm text-muted-foreground">{unit}</span> : null}
      </p>
      {hint ? (
        <p
          title={typeof hint === 'string' ? hint : undefined}
          className={clsx(
            'mt-1 truncate text-xs',
            hintTone ? TONE_TEXT[hintTone] : 'text-muted-foreground',
          )}
        >
          {hint}
        </p>
      ) : null}
      {footer || onView ? (
        <div className="mt-3 flex min-h-7 items-center justify-between gap-2 border-t border-line pt-2">
          {footer ? <p className="min-w-0 truncate text-xs text-ink-soft">{footer}</p> : <span />}
          {onView ? (
            <button
              type="button"
              onClick={onView}
              className="inline-flex shrink-0 items-center gap-1 rounded-md px-2 py-1 text-xs font-medium text-ink-soft transition-colors hover:bg-muted hover:text-ink focus-visible:outline-2 focus-visible:outline-primary"
            >
              {viewLabel}
              <ArrowRight aria-hidden className="size-3.5" />
            </button>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

/** Card with an icon title, optional right-side action, and a bordered table inside. */
export function TableCard({
  id,
  icon,
  iconClass,
  title,
  meta,
  action,
  children,
}: {
  id?: string;
  icon: ReactNode;
  iconClass: string;
  title: string;
  meta?: ReactNode;
  action?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section id={id} className="scroll-mt-4 rounded-2xl border border-line bg-card p-4 shadow-sm">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <h3 className="flex items-center gap-2.5 text-base font-semibold text-ink">
          <span
            className={clsx(
              'grid size-6 place-items-center rounded-md text-white [&_svg]:size-3.5',
              iconClass,
            )}
          >
            {icon}
          </span>
          {title}
          {meta ? <span className="text-sm font-normal text-muted-foreground">{meta}</span> : null}
        </h3>
        {action}
      </div>
      <div className="overflow-hidden rounded-xl border border-line">{children}</div>
    </section>
  );
}

export type SortDir = 'asc' | 'desc';
export interface SortState<K extends string> {
  key: K;
  dir: SortDir;
}

/** Click a header: A→Z, then Z→A, then back to the table's own order. */
export function useTableSort<K extends string>() {
  const [sort, setSort] = useState<SortState<K> | null>(null);
  const toggle = (key: K) =>
    setSort((s) =>
      s?.key !== key ? { key, dir: 'asc' } : s.dir === 'asc' ? { key, dir: 'desc' } : null,
    );
  const dirOf = (key: K) => (sort?.key === key ? sort.dir : null);
  return { sort, toggle, dirOf };
}

/** Rows in the chosen order; unchanged when nothing is chosen. */
export function sortRows<T, K extends string>(
  rows: T[],
  sort: SortState<K> | null,
  value: (row: T, key: K) => string | number,
): T[] {
  if (!sort) return rows;
  const sign = sort.dir === 'asc' ? 1 : -1;
  return [...rows].sort((a, b) => {
    const x = value(a, sort.key);
    const y = value(b, sort.key);
    return (
      sign *
      (typeof x === 'number' && typeof y === 'number' ? x - y : String(x).localeCompare(String(y)))
    );
  });
}

/** Table header cell with a small leading icon, and a sort button when onSort is given. */
export function Th({
  icon,
  children,
  className,
  sort,
  onSort,
}: {
  icon?: ReactNode;
  children?: ReactNode;
  className?: string;
  /** Current direction for this column, or null when another column (or none) is sorted. */
  sort?: SortDir | null;
  onSort?: () => void;
}) {
  const SortIcon = sort === 'asc' ? ArrowUp : sort === 'desc' ? ArrowDown : ArrowUpDown;
  const label = (
    <span className="flex items-center gap-1.5 [&_svg]:size-3.5 [&_svg]:text-muted-foreground">
      {icon}
      {children}
    </span>
  );
  return (
    <th
      aria-sort={sort === 'asc' ? 'ascending' : sort === 'desc' ? 'descending' : undefined}
      className={clsx(
        'border-line px-4 py-3 text-left text-sm font-medium whitespace-nowrap text-ink',
        className,
      )}
    >
      {onSort ? (
        <button
          type="button"
          onClick={onSort}
          className="group flex w-full items-center justify-between gap-2 text-left"
        >
          {label}
          <SortIcon
            aria-hidden
            className={clsx(
              'size-3.5 shrink-0',
              sort ? 'text-primary' : 'text-muted-foreground/60 group-hover:text-muted-foreground',
            )}
          />
        </button>
      ) : (
        label
      )}
    </th>
  );
}

/** Small search box for a table card header. */
export function TableSearch({
  value,
  onChange,
  placeholder,
}: {
  value: string;
  onChange: (v: string) => void;
  placeholder: string;
}) {
  return (
    <input
      type="search"
      value={value}
      onChange={(e) => onChange(e.target.value)}
      placeholder={placeholder}
      aria-label={placeholder}
      className="w-56 rounded-lg border border-line bg-card px-3 py-1.5 text-sm placeholder:text-muted-foreground focus:ring-2 focus:ring-ring/30 focus:outline-none"
    />
  );
}

/** Sand clock that drains top to bottom, then flips over, forever. */
export function SandClock() {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
      className="hourglass-spin"
    >
      <defs>
        <clipPath id="sand-top">
          <path d="M7.5 4h9L12 11.2z" />
        </clipPath>
        <clipPath id="sand-bottom">
          <path d="M7.5 20h9L12 12.8z" />
        </clipPath>
      </defs>
      <g clipPath="url(#sand-top)">
        <rect
          className="hourglass-top"
          x="6"
          y="4"
          width="12"
          height="8"
          fill="currentColor"
          stroke="none"
        />
      </g>
      <g clipPath="url(#sand-bottom)">
        <rect
          className="hourglass-bottom"
          x="6"
          y="12"
          width="12"
          height="8"
          fill="currentColor"
          stroke="none"
        />
      </g>
      <line className="hourglass-stream" x1="12" y1="11.5" x2="12" y2="19.5" strokeWidth={1} />
      <path d="M5 22h14" />
      <path d="M5 2h14" />
      <path d="M17 22v-4.17a2 2 0 0 0-.59-1.42L12 12l-4.41 4.41A2 2 0 0 0 7 17.83V22" />
      <path d="M7 2v4.17a2 2 0 0 0 .59 1.42L12 12l4.41-4.41A2 2 0 0 0 17 6.17V2" />
    </svg>
  );
}

const ICON_SVG = {
  viewBox: '0 0 24 24',
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 2,
  strokeLinecap: 'round' as const,
  strokeLinejoin: 'round' as const,
  'aria-hidden': true,
};

/** Tick that draws itself inside the circle. */
export function DoneIcon() {
  return (
    <svg {...ICON_SVG}>
      <circle cx="12" cy="12" r="10" />
      <path className="icon-draw" pathLength={1} d="m9 12 2 2 4-4" />
    </svg>
  );
}

/** Stopwatch with a hand that keeps going round. */
export function TimerIcon() {
  return (
    <svg {...ICON_SVG}>
      <path d="M10 2h4" />
      <path d="M12 2v2" />
      <circle cx="12" cy="14" r="8" />
      <path className="icon-hand" d="M12 14V9.5" />
    </svg>
  );
}

/** Stack of work, with the top layer gently landing on the pile. */
export function LayersIcon() {
  return (
    <svg {...ICON_SVG}>
      <path d="m2 17 10 5 10-5" />
      <path d="m2 12 10 5 10-5" />
      <path className="icon-bob" d="M12 2 2 7l10 5 10-5z" />
    </svg>
  );
}

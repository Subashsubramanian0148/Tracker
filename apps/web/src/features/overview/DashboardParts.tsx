import clsx from 'clsx';
import { SortIcon, TABLE_CARD, TH_CLASS, type SortDir } from '../../components/ui/Table';
import { ArrowDownRight, ArrowUpRight, ChevronRight, TrendingDown, TrendingUp } from 'lucide-react';
import { useState, type ReactNode } from 'react';

type Tone = 'good' | 'bad' | 'neutral';
const TONE_TEXT: Record<Tone, string> = {
  good: 'text-success',
  bad: 'text-danger',
  neutral: 'text-ink',
};

export type Tint = 'green' | 'amber' | 'rose' | 'violet' | 'sky';

/** Reference table look: grey rounded header strip, row lines only. */
export const TABLE_STYLE = clsx(
  TABLE_CARD,
  'overflow-x-auto',
  '[&>div]:rounded-none [&>div]:border-0 [&_thead_tr]:border-0 [&_tbody_td]:border-b [&_tbody_td]:border-line [&_tbody_td]:px-5 [&_tbody_td]:py-4 [&_tbody_tr:last-child_td]:border-b-0',
);

/** Row of stat cards. */
export function StatPanel({ children }: { children: ReactNode }) {
  return (
    <div className="grid overflow-hidden rounded-2xl border border-line bg-card shadow-xs sm:grid-cols-3 [&>*]:rounded-none [&>*]:border-0 [&>*]:shadow-none max-sm:[&>*:not(:last-child)]:border-b sm:[&>*:not(:last-child)]:border-r [&>*]:border-line">
      {children}
    </div>
  );
}

/** One cell of the stat strip: label, big number, and a trend line. Click opens the list. */
export function StatCard({
  label,
  value,
  unit,
  tone = 'neutral',
  badge,
  note,
  icon,
  onView,
  viewLabel = 'View tasks',
}: {
  label: string;
  value: ReactNode;
  unit?: string;
  tone?: Tone;
  /** Short change shown first in the trend line, e.g. "-3". Green or red when it has a tone. */
  badge?: { text: string; tone?: Tone };
  /** Grey words after the change, e.g. "vs last month". */
  note?: string;
  accent?: string;
  icon?: ReactNode;
  onView?: () => void;
  viewLabel?: string;
}) {
  const Arrow = badge?.tone === 'bad' ? TriangleDown : TriangleUp;
  const body = (
    <span className="flex items-center gap-4">
      {icon ? (
        <span
          aria-hidden
          className="grid size-11 shrink-0 place-items-center rounded-lg border border-line bg-card text-ink-soft shadow-xs [&_svg]:size-5"
        >
          {icon}
        </span>
      ) : null}
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm font-medium text-ink/60">{label}</span>
        <span className="mt-1 flex items-baseline gap-2">
          <span
            className={clsx(
              'font-display text-2xl leading-none font-semibold tracking-tight tabular-nums',
              TONE_TEXT[tone],
            )}
          >
            {value}
          </span>
          {unit ? <span className="text-sm text-ink-soft">{unit}</span> : null}
          {badge ? (
            <span
              className={clsx(
                'ml-auto inline-flex items-center gap-1 text-xs font-medium',
                badge.tone === 'bad'
                  ? 'text-danger'
                  : badge.tone === 'good'
                    ? 'text-success'
                    : 'text-ink-soft',
              )}
            >
              {badge.tone && badge.tone !== 'neutral' ? <Arrow /> : null}
              {badge.text}
              {note ? <span className="font-normal text-ink-soft">{note}</span> : null}
            </span>
          ) : null}
        </span>
      </span>
    </span>
  );
  const shell = 'rounded-xl border border-line bg-card px-4 py-4 text-left shadow-xs';
  return onView ? (
    <button
      type="button"
      onClick={onView}
      aria-label={`${label}: ${viewLabel}`}
      className={clsx(
        shell,
        'transition-colors hover:bg-muted/50 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary',
      )}
    >
      {body}
    </button>
  ) : (
    <div className={shell}>{body}</div>
  );
}

function TriangleUp() {
  return (
    <svg aria-hidden viewBox="0 0 10 10" className="size-3 fill-current">
      <path d="M5 1.5 9 8.5H1z" />
    </svg>
  );
}
function TriangleDown() {
  return (
    <svg aria-hidden viewBox="0 0 10 10" className="size-3 fill-current">
      <path d="M5 8.5 1 1.5h8z" />
    </svg>
  );
}

/** Card with an icon title, optional right-side action, and a bordered table inside. */
export function TableCard({
  id,
  icon,
  iconClass,
  title,
  plain,
  panel,
  tabs,
  meta,
  action,
  children,
}: {
  id?: string;
  icon?: ReactNode;
  iconClass?: string;
  title?: string;
  /** No grey frame: heading on the page, then the table. */
  plain?: boolean;
  /** A section of its own: a little more room under the heading, no background. */
  panel?: boolean;
  /** Replaces the title with a switch between views. */
  tabs?: ReactNode;
  meta?: ReactNode;
  action?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section
      id={id}
      className={clsx(
        'scroll-mt-4',
        panel ? '' : tabs || plain ? '' : 'rounded-2xl border border-line bg-muted/60 p-2',
      )}
    >
      <div
        className={clsx(
          'flex min-h-11 flex-wrap items-center justify-between gap-x-3 gap-y-2',
          panel ? 'pb-4' : tabs || plain ? 'pb-3' : 'px-2 pb-2',
        )}
      >
        <h3 className="flex flex-wrap items-center gap-x-3 gap-y-2 text-base font-semibold text-ink">
          {icon ? (
            <span
              className={clsx(
                'grid size-6 place-items-center rounded-md text-white [&_svg]:size-4',
                iconClass,
              )}
            >
              {icon}
            </span>
          ) : null}
          {tabs ?? title}
          {meta ? <span className="text-sm font-normal text-ink-soft">{meta}</span> : null}
        </h3>
        {action}
      </div>
      <div className={TABLE_STYLE}>{children}</div>
    </section>
  );
}

export type { SortDir } from '../../components/ui/Table';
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
  icon: _icon,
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
  const label = <span className="flex items-center gap-2">{children}</span>;
  return (
    <th
      aria-sort={sort === 'asc' ? 'ascending' : sort === 'desc' ? 'descending' : undefined}
      className={clsx(TH_CLASS, className)}
    >
      {onSort ? (
        <button type="button" onClick={onSort} className="group inline-flex items-center gap-1">
          {label}
          <SortIcon dir={sort} />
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
      className="w-56 rounded-lg border border-line bg-card px-3 py-2 text-sm placeholder:text-ink-soft focus:ring-2 focus:ring-ring/30 focus:outline-none"
    />
  );
}

export interface DonutSlice {
  key: string;
  label: string;
  value: number;
  /** Tailwind stroke + fill classes, e.g. "stroke-danger" / "bg-danger". */
  stroke: string;
  swatch: string;
  onClick?: () => void;
}

/** Breakdown card: total with a trend, then one row + thin bar per status. */
export function BreakdownCard({
  title,
  total,
  trend,
  onViewAll,
  slices,
  footer,
}: {
  title: string;
  total: ReactNode;
  trend?: { text: string; tone?: Tone };
  onViewAll?: () => void;
  slices: DonutSlice[];
  /** Extra block pinned to the bottom of the card. */
  footer?: ReactNode;
}) {
  const sum = slices.reduce((n, s) => n + s.value, 0);
  const TrendIcon = trend?.tone === 'bad' ? TrendingUp : TrendingDown;
  return (
    <section>
      <div className="mb-3 flex min-h-9 items-center justify-between gap-2">
        <h3 className="text-base font-semibold text-ink">{title}</h3>
        {onViewAll ? <ViewAllButton onClick={onViewAll} /> : null}
      </div>
      <div className="grid gap-8 rounded-2xl border border-line bg-card p-5 shadow-xs lg:grid-cols-[12rem_minmax(0,1fr)_minmax(0,1fr)]">
        <div>
          <p className="font-display text-3xl leading-none font-semibold tracking-tight text-ink tabular-nums">
            {total}
          </p>
          {trend ? (
            <p className="mt-2 flex items-center gap-1 text-xs">
              {trend.tone && trend.tone !== 'neutral' ? (
                <TrendIcon
                  aria-hidden
                  className={clsx('size-4', trend.tone === 'bad' ? 'text-danger' : 'text-success')}
                />
              ) : null}
              <span
                className={clsx(
                  'font-medium',
                  trend.tone === 'bad'
                    ? 'text-danger'
                    : trend.tone === 'good'
                      ? 'text-success'
                      : 'text-ink-soft',
                )}
              >
                {trend.text === 'Same' ? 'No change' : trend.text}
              </span>
              <span className="text-ink-soft">
                {trend.text === 'Same' ? 'from last month' : 'vs last month'}
              </span>
            </p>
          ) : null}
        </div>
        <ul className="flex flex-col gap-5">
          {slices
            .filter((s) => s.value > 0)
            .map((s) => {
              const pct = sum ? Math.round((s.value / sum) * 100) : 0;
              return (
                <li key={s.key}>
                  <button
                    type="button"
                    onClick={s.onClick}
                    disabled={!s.onClick}
                    className="w-full rounded-md px-1 py-1 text-left text-sm transition-colors hover:bg-muted/60 disabled:hover:bg-transparent"
                  >
                    <span className="flex items-center justify-between gap-2">
                      <span className="flex items-center gap-2 font-medium text-ink">
                        <span aria-hidden className={clsx('size-3 rounded-full', s.swatch)} />
                        {s.label}
                      </span>
                      <span className="tabular-nums">
                        <span className="text-ink-soft">{s.value}</span>{' '}
                        <span className="font-medium text-ink">({pct}%)</span>
                      </span>
                    </span>
                    <span className="mt-2 block h-2 overflow-hidden rounded-full bg-muted">
                      <span
                        className={clsx('block h-full rounded-full', s.swatch)}
                        style={{ width: `${pct}%` }}
                      />
                    </span>
                  </button>
                </li>
              );
            })}
        </ul>
        {footer ? (
          <div className="border-line max-lg:border-t max-lg:pt-5 lg:border-l lg:pl-8">
            {footer}
          </div>
        ) : null}
      </div>
    </section>
  );
}

/** Load per person bars (currently not shown on the Overview). */
export function LoadChart({
  rows,
  onPick,
}: {
  rows: { key: string; name: string; total: number; stuck: number }[];
  onPick: (key: string) => void;
}) {
  const max = Math.max(1, ...rows.map((r) => r.total));
  const sortedRows = [...rows].sort((a, b) => b.total - a.total || a.name.localeCompare(b.name));
  return (
    <section id="team" className="scroll-mt-4 rounded-2xl border border-line bg-card p-4 shadow-xs">
      <div className="mb-4 flex flex-wrap items-start justify-between gap-2">
        <div>
          <h3 className="text-base font-semibold text-ink">Load per person</h3>
          <p className="mt-1 text-xs text-ink-soft">Click a name to see their tasks</p>
        </div>
        <div className="flex items-center gap-3 text-xs text-ink-soft">
          <span className="inline-flex items-center gap-2">
            <span className="size-2 rounded-sm bg-ink-soft/20" /> Moving
          </span>
          <span className="inline-flex items-center gap-2">
            <span className="size-2 rounded-sm bg-danger/45" /> Stuck
          </span>
        </div>
      </div>
      <ul className="flex flex-col gap-2">
        {sortedRows.map((r) => (
          <li key={r.key}>
            <button
              type="button"
              onClick={() => onPick(r.key)}
              title={`${r.name}: ${r.total} tasks, ${r.stuck} stuck`}
              className="group grid w-full grid-cols-[7rem_1fr_6.5rem_1rem] items-center gap-3 rounded-md px-2 py-1 text-left text-sm transition-colors hover:bg-muted"
            >
              <span className="truncate text-ink">{r.name}</span>
              <span className="flex h-3 overflow-hidden rounded-full bg-muted">
                <span
                  className="h-full bg-ink-soft/20"
                  style={{ width: `${((r.total - r.stuck) / max) * 100}%` }}
                />
                <span
                  className="h-full bg-danger/45"
                  style={{ width: `${(r.stuck / max) * 100}%` }}
                />
              </span>
              <span className="text-right text-xs whitespace-nowrap text-ink-soft tabular-nums">
                {r.total} {r.total === 1 ? 'task' : 'tasks'}
                {r.stuck ? <span className="text-ink-soft"> · {r.stuck} stuck</span> : null}
              </span>
              <ChevronRight
                aria-hidden
                className="size-4 text-ink-soft opacity-40 transition-opacity group-hover:opacity-100"
              />
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** The one "View all" control used across the Overview. */
export function ViewAllButton({ onClick }: { onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="inline-flex h-9 items-center gap-1 rounded-lg border border-line px-3 text-xs font-medium text-ink transition-colors hover:bg-muted"
    >
      View all
      <ArrowUpRight aria-hidden className="size-4" />
    </button>
  );
}

export interface SummaryMetric {
  label: string;
  value: ReactNode;
  unit?: string;
  /** e.g. "12%"; shown in green or red with an arrow. */
  change?: { text: string; tone: 'good' | 'bad'; up: boolean };
  note: string;
  /** Oldest first; drawn as a small sparkline. */
  series: number[];
  /** Sparkline colour when there is no change to take it from. */
  sparkTone?: 'good' | 'bad' | 'neutral';
  /** 'alert' paints the label and value red to draw the eye first. */
  alert?: boolean;
  /** Icon on the card's tinted left panel. */
  icon?: ReactNode;
  /** Classes for that panel, e.g. 'bg-danger-soft text-danger'. */
  tint?: string;
  onView?: () => void;
}

/** "Performance summary": a few key numbers, each with its change and a sparkline. */
export function PerformanceSummary({
  title,
  subtitle,
  metrics,
  counts,
  footer,
}: {
  footer?: ReactNode;
  title?: string;
  subtitle?: string;
  metrics: SummaryMetric[];
  /** Small status counts shown in a row under the main numbers. */
  counts?: { label: string; value: number; onView?: () => void }[];
}) {
  // The corner glow sits behind the last number, so it takes that number's mood:
  // soft red when it needs attention (e.g. Delayed with tasks in it), mint otherwise.
  const last = metrics.at(-1);
  const glow = last?.alert || last?.change?.tone === 'bad' ? '240 68 56' : '52 211 153';
  return (
    <section aria-label={title ?? 'Performance summary'}>
      {/* A white card with a round glow at the bottom right, and a faint round sky glow at the top. */}
      <div
        className="overflow-hidden rounded-2xl border border-line bg-card px-8 py-7 shadow-xs"
        style={{
          backgroundImage: [
            `radial-gradient(circle 16rem at 94% 100%, rgb(${glow} / 0.16), rgb(${glow} / 0.05) 55%, transparent 100%)`,
            'radial-gradient(circle 12rem at 40% 0%, rgb(56 189 248 / 0.09), transparent 100%)',
          ].join(', '),
        }}
      >
        {title ? (
          <div className="border-b border-ink/10 pb-5">
            <h2 className="font-display text-2xl font-semibold tracking-tight text-ink">{title}</h2>
            {subtitle ? <p className="mt-1 text-sm text-ink-soft">{subtitle}</p> : null}
          </div>
        ) : null}
        <div className={clsx('grid gap-y-6 sm:grid-cols-3', title && 'pt-5')}>
          {metrics.map((m) => {
            const good = m.change?.tone !== 'bad';
            const Arrow = m.change?.up ? ArrowUpRight : ArrowDownRight;
            const tone = m.change ? (good ? 'good' : 'bad') : (m.sparkTone ?? 'good');
            return (
              <button
                key={m.label}
                type="button"
                onClick={m.onView}
                disabled={!m.onView}
                className={clsx(
                  'flex items-end justify-between gap-6 rounded-lg border-ink/10 text-left outline-none sm:px-6 sm:first:pl-0 sm:last:pr-0 sm:[&:not(:last-child)]:border-r',
                  m.onView && 'focus-visible:ring-2 focus-visible:ring-ink/20',
                )}
              >
                <span className="min-w-0">
                  <span
                    className={clsx(
                      'flex items-center gap-2 text-sm',
                      m.alert ? 'font-medium text-danger' : 'text-ink-soft',
                    )}
                  >
                    {m.alert ? (
                      <span aria-hidden className="size-2 rounded-full bg-danger" />
                    ) : null}
                    {m.label}
                  </span>
                  <span className="mt-1 flex items-baseline gap-2">
                    <span
                      className={clsx(
                        'font-display text-2xl leading-none font-semibold tracking-tight tabular-nums',
                        m.alert ? 'text-danger' : 'text-ink',
                      )}
                    >
                      {m.value}
                    </span>
                    {m.unit ? <span className="text-sm text-ink-soft">{m.unit}</span> : null}
                  </span>
                  <span className="mt-1 flex items-center gap-1 text-sm">
                    {m.change ? (
                      <span
                        className={clsx(
                          'inline-flex items-center gap-1 font-medium',
                          good ? 'text-success' : 'text-danger',
                        )}
                      >
                        <Arrow aria-hidden className="size-4" />
                        {m.change.text}
                      </span>
                    ) : null}
                    <span className="truncate text-ink-soft">{m.note}</span>
                  </span>
                </span>
                <Sparkline values={m.series} tone={tone} />
              </button>
            );
          })}
        </div>
      </div>
      {footer ? <div className="mt-8 border-t border-line pt-8">{footer}</div> : null}
      {counts?.length ? (
        <div className="mt-5 grid gap-5 border-t border-line pt-4 sm:grid-cols-2 lg:grid-cols-3 lg:divide-x lg:divide-line">
          {counts.map((c) => (
            <button
              key={c.label}
              type="button"
              onClick={c.onView}
              disabled={!c.onView}
              className="group flex items-center justify-between gap-3 text-left lg:px-5 lg:first:pl-0 lg:last:pr-0"
            >
              <span className="text-sm font-medium text-ink/60">{c.label}</span>
              <span className="flex items-center gap-2">
                <span className="text-lg font-semibold text-ink tabular-nums">{c.value}</span>
                <span className="text-sm text-ink-soft">tasks</span>
                {c.onView ? (
                  <ArrowUpRight
                    aria-hidden
                    className="size-4 text-ink-soft opacity-0 transition-opacity group-hover:opacity-100"
                  />
                ) : null}
              </span>
            </button>
          ))}
        </div>
      ) : null}
    </section>
  );
}

/** Pill switch between views of one table, e.g. Delayed / May slip. */
export function TableTabs<K extends string>({
  tabs,
  value,
  onChange,
  label,
}: {
  tabs: { key: K; label: string; count: number; dot?: string }[];
  value: K;
  onChange: (key: K) => void;
  label: string;
}) {
  return (
    <span
      role="tablist"
      aria-label={label}
      className="inline-flex shrink-0 rounded-lg border border-line bg-card p-1"
    >
      {tabs.map((t) => {
        const active = t.key === value;
        return (
          <button
            key={t.key}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => onChange(t.key)}
            className={clsx(
              'inline-flex h-8 items-center gap-2 rounded-md px-3 text-sm whitespace-nowrap transition-colors',
              active
                ? 'bg-ink/[0.06] font-semibold text-ink'
                : 'font-medium text-ink-soft hover:text-ink',
            )}
          >
            {t.dot && t.count > 0 ? (
              <span aria-hidden className={clsx('size-2 rounded-full', t.dot)} />
            ) : null}
            {t.label}
            <span
              className={clsx(
                'min-w-5 rounded-full px-2 text-xs tabular-nums',
                active ? 'bg-ink/[0.08] text-ink' : 'bg-ink/[0.05] text-ink-soft',
              )}
            >
              {t.count}
            </span>
          </button>
        );
      })}
    </span>
  );
}

/** Tiny trend line that stretches to fill the space beside a metric. */
export function Sparkline({
  values,
  tone,
  className,
}: {
  values: number[];
  tone: 'good' | 'bad' | 'neutral';
  /** Replaces the default sizing (hidden below xl, up to 10rem wide). */
  className?: string;
}) {
  if (values.length < 2) return null;
  const max = Math.max(...values, 1);
  const w = 100;
  const h = 40;
  const pts = values.map((v, i): [number, number] => [
    (i / (values.length - 1)) * w,
    h - 4 - (v / max) * (h - 8),
  ]);
  // A smooth curve through the points: each segment bends halfway between them.
  const line = pts
    .map(([x, y], i) => {
      if (!i) return `M${x.toFixed(1)} ${y.toFixed(1)}`;
      const [px, py] = pts[i - 1]!;
      const mx = ((px + x) / 2).toFixed(1);
      return `C${mx} ${py.toFixed(1)} ${mx} ${y.toFixed(1)} ${x.toFixed(1)} ${y.toFixed(1)}`;
    })
    .join(' ');
  const colour =
    tone === 'bad'
      ? 'var(--color-danger)'
      : tone === 'neutral'
        ? 'var(--color-ink-soft)'
        : 'var(--color-success)';
  const id = `spark-${tone}`;
  return (
    <svg
      aria-hidden
      viewBox={`0 0 ${w} ${h}`}
      preserveAspectRatio="none"
      className={clsx(
        className ?? 'hidden h-10 max-w-40 min-w-16 flex-1 xl:block',
        'animate-spark-reveal',
      )}
    >
      <defs>
        <linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor={colour} stopOpacity="0.28" />
          <stop offset="0.6" stopColor={colour} stopOpacity="0.06" />
          <stop offset="1" stopColor={colour} stopOpacity="0" />
        </linearGradient>
      </defs>
      <path d={`${line} L${w} ${h} L0 ${h} Z`} fill={`url(#${id})`} />
      <path
        d={line}
        fill="none"
        stroke={colour}
        strokeWidth="1.75"
        strokeLinecap="round"
        vectorEffect="non-scaling-stroke"
      />
    </svg>
  );
}

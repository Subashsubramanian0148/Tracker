import clsx from 'clsx';
import { ChevronDown, ChevronUp, ChevronsUpDown } from 'lucide-react';
import type { HTMLAttributes, ReactNode, TdHTMLAttributes, ThHTMLAttributes } from 'react';

/**
 * The one table look used on every screen: white card with a thin border, light grey header
 * row with small grey labels, roomy rows split by hairlines.
 */
export const TABLE_CARD = 'overflow-hidden rounded-xl border border-line bg-card';
export const TH_CLASS =
  'h-12 border-b border-line bg-muted/70 px-5 text-left align-middle text-sm font-medium whitespace-nowrap text-ink-soft';
export const TD_CLASS = 'border-b border-line px-5 py-4 align-middle text-ink';

export type SortDir = 'asc' | 'desc';

/** Sort arrows for a table header: both chevrons when unsorted, one when sorted. */
export function SortIcon({
  dir,
  className,
}: {
  dir: SortDir | null | undefined;
  className?: string;
}) {
  const Icon = dir === 'asc' ? ChevronUp : dir === 'desc' ? ChevronDown : ChevronsUpDown;
  return (
    <Icon
      aria-hidden
      className={clsx(
        'size-4 shrink-0',
        dir ? 'text-ink' : 'text-ink-soft/60 group-hover:text-ink-soft',
        className,
      )}
    />
  );
}

/** Scrollable table wrapper: wide tables scroll inside the card, never the page. */
export function Table({
  caption,
  children,
  className,
}: {
  caption: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={clsx('relative overflow-x-auto', TABLE_CARD, className)}
      tabIndex={0}
      role="region"
      aria-label={caption}
    >
      <table className="w-full min-w-max border-collapse text-sm">
        <caption className="sr-only">{caption}</caption>
        {children}
      </table>
    </div>
  );
}

export function Th({
  className,
  children,
  sort,
  onSort,
  ...rest
}: ThHTMLAttributes<HTMLTableCellElement> & {
  /** Current direction when this column is sorted; null when it is not. */
  sort?: SortDir | null;
  /** Makes the header a sort button. */
  onSort?: () => void;
}) {
  return (
    <th
      scope="col"
      aria-sort={sort === 'asc' ? 'ascending' : sort === 'desc' ? 'descending' : undefined}
      className={clsx(TH_CLASS, className)}
      {...rest}
    >
      {onSort ? (
        <button type="button" onClick={onSort} className="group inline-flex items-center gap-1">
          {children}
          <SortIcon dir={sort} />
        </button>
      ) : (
        children
      )}
    </th>
  );
}

export function Td({ className, children, ...rest }: TdHTMLAttributes<HTMLTableCellElement>) {
  return (
    <td className={clsx(TD_CLASS, className)} {...rest}>
      {children}
    </td>
  );
}

export function Tr({ className, children, ...rest }: HTMLAttributes<HTMLTableRowElement>) {
  return (
    <tr
      className={clsx('transition-colors hover:bg-muted/40 last:[&>td]:border-b-0', className)}
      {...rest}
    >
      {children}
    </tr>
  );
}

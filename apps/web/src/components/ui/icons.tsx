import clsx from 'clsx';
import { useId } from 'react';

/** Small diamond used for tab markers and the active-nav marker. */
export function DiamondMark({ filled, className }: { filled?: boolean; className?: string }) {
  return (
    <svg aria-hidden viewBox="0 0 10 10" className={clsx('size-3 shrink-0', className)}>
      <path
        d="M5 0.8 9.2 5 5 9.2 0.8 5Z"
        fill={filled ? 'currentColor' : 'none'}
        stroke="currentColor"
        strokeWidth="1.3"
        strokeLinejoin="round"
      />
    </svg>
  );
}

/**
 * The Core mark: a red ring and a navy disc, cut into quarters by a cross, with a tick at each end
 * of the cross. The cuts are transparent, so it sits on any background.
 */
export function LogoMark({ className }: { className?: string }) {
  const id = useId();
  return (
    <svg aria-hidden viewBox="0 0 100 100" className={clsx('shrink-0', className ?? 'size-8')}>
      <mask id={`${id}-cut`}>
        <rect width="100" height="100" fill="#fff" />
        <rect x="48.25" y="0" width="3.5" height="100" fill="#000" />
        <rect x="0" y="48.25" width="100" height="3.5" fill="#000" />
      </mask>
      <g mask={`url(#${id}-cut)`}>
        <circle cx="50" cy="50" r="38.8" fill="none" stroke="#bb1a1f" strokeWidth="12.4" />
        <circle cx="50" cy="50" r="22" fill="#2a2a72" />
      </g>
      {/* Ticks just outside the ring, on the cross. */}
      <g fill="#bb1a1f">
        <rect x="48.25" y="0" width="3.5" height="4.8" />
        <rect x="48.25" y="95.2" width="3.5" height="4.8" />
        <rect x="0" y="48.25" width="4.8" height="3.5" />
        <rect x="95.2" y="48.25" width="4.8" height="3.5" />
      </g>
    </svg>
  );
}

/** The CORE wordmark: navy letters with the Core mark standing in for the O. Sized by font size. */
export function CoreWordmark({ className }: { className?: string }) {
  return (
    <span
      role="img"
      aria-label="CORE"
      className={clsx(
        'inline-flex items-center font-display leading-none font-semibold tracking-tight text-[#2a2a72]',
        className,
      )}
    >
      <span aria-hidden>C</span>
      <LogoMark className="mx-[0.04em] size-[1.08em]" />
      <span aria-hidden>RE</span>
    </span>
  );
}

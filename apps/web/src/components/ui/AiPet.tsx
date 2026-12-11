import clsx from 'clsx';
import { useEffect, useId, useRef, useState } from 'react';

/** How far the eyes can move inside the face, in SVG units. */
const REACH = 1.1;

/**
 * A small robot head: a white shell with a dark screen face, two white eyes and little ears.
 * The eyes follow the pointer around the page; while `busy` they scan left and right instead.
 * It blinks now and then, and tilts its head curiously when `curious`.
 */
export function AiPet({
  busy = false,
  curious = false,
  className,
}: {
  busy?: boolean;
  /** Tilts its head to one side, one eye a bit bigger, as if asking a question (e.g. on hover). */
  curious?: boolean;
  className?: string;
}) {
  const ref = useRef<SVGSVGElement>(null);
  const [look, setLook] = useState({ x: 0, y: 0 });

  useEffect(() => {
    let frame = 0;
    const onMove = (e: PointerEvent) => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const r = ref.current?.getBoundingClientRect();
        if (!r) return;
        const dx = e.clientX - (r.left + r.width / 2);
        const dy = e.clientY - (r.top + r.height / 2);
        const dist = Math.hypot(dx, dy) || 1;
        // Nearby, the eyes move a little; far away, all the way to the edge.
        const pull = Math.min(1, dist / 160) * REACH;
        setLook({ x: (dx / dist) * pull, y: (dy / dist) * pull });
      });
    };
    window.addEventListener('pointermove', onMove);
    return () => {
      window.removeEventListener('pointermove', onMove);
      cancelAnimationFrame(frame);
    };
  }, []);

  const id = useId();
  const tilt = curious && !busy;
  return (
    <svg
      ref={ref}
      aria-hidden
      viewBox="0 0 24 24"
      className={clsx('shrink-0 overflow-visible', className)}
    >
      <defs>
        <linearGradient id={`${id}-shell`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#ffffff" />
          <stop offset="1" stopColor="#dde2e4" />
        </linearGradient>
        <linearGradient id={`${id}-ear`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#ffffff" />
          <stop offset="1" stopColor="#cfd5d8" />
        </linearGradient>
        <linearGradient id={`${id}-screen`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#4a4543" />
          <stop offset="1" stopColor="#1d1a19" />
        </linearGradient>
      </defs>
      {/* The whole head tilts when curious, springing a little past and settling. */}
      <g
        className="transition-transform duration-300 ease-[cubic-bezier(0.34,1.56,0.64,1)]"
        style={{
          transformBox: 'fill-box',
          transformOrigin: 'center',
          transform: tilt ? 'rotate(-12deg)' : undefined,
        }}
      >
        {/* Ears, peeking out on both sides. */}
        <ellipse cx="2.3" cy="14.2" rx="1.7" ry="2.5" fill={`url(#${id}-ear)`} />
        <ellipse cx="21.7" cy="14.2" rx="1.7" ry="2.5" fill={`url(#${id}-ear)`} />
        {/* The back of the head, a touch darker, so it reads as a solid block. */}
        <rect x="4.6" y="3.4" width="16.4" height="15.6" rx="4.6" fill="#c4cbce" />
        {/* The white shell and the dark screen face. */}
        <rect x="3.6" y="4.2" width="16.8" height="15.8" rx="4.6" fill={`url(#${id}-shell)`} />
        <rect x="5.6" y="6.2" width="12.8" height="11.8" rx="3.4" fill={`url(#${id}-screen)`} />
        <ellipse cx="9" cy="7.6" rx="3" ry="0.9" fill="#ffffff" opacity="0.12" />
        {/* Eyes: look toward the pointer, or scan while busy. */}
        <g
          className={clsx(busy && 'keep-motion animate-pet-scan')}
          style={busy ? undefined : { transform: `translate(${look.x}px, ${look.y}px)` }}
        >
          <g
            className="keep-motion animate-pet-blink"
            style={{ transformBox: 'fill-box', transformOrigin: 'center' }}
          >
            <rect
              x="8.7"
              y="10.2"
              width="1.9"
              height="3.8"
              rx="0.95"
              fill="#f5f5f5"
              className="transition-transform duration-300"
              style={{
                transformBox: 'fill-box',
                transformOrigin: 'center',
                transform: tilt ? 'scale(1.3)' : undefined,
              }}
            />
            <rect
              x="13.4"
              y="10.2"
              width="1.9"
              height="3.8"
              rx="0.95"
              fill="#f5f5f5"
              className="transition-transform duration-300"
              style={{
                transformBox: 'fill-box',
                transformOrigin: 'center',
                transform: tilt ? 'scaleY(0.7)' : undefined,
              }}
            />
          </g>
        </g>
      </g>
    </svg>
  );
}

import { useCallback, useState, type MouseEvent } from 'react';
import { createPortal } from 'react-dom';

interface Burst {
  x: number;
  y: number;
  key: number;
}

const RAYS = 8;

/**
 * A small burst of rays where the pointer clicked, for one special button (Summarize).
 * `fire` goes in the button's onClick; `burst` is rendered anywhere (it portals to the body).
 * Keyboard presses burst from the button's centre.
 */
export function useClickBurst() {
  const [burst, setBurst] = useState<Burst | null>(null);
  const fire = useCallback((e: MouseEvent<HTMLElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    const fromKeyboard = e.detail === 0;
    setBurst({
      x: fromKeyboard ? r.left + r.width / 2 : e.clientX,
      y: fromKeyboard ? r.top + r.height / 2 : e.clientY,
      key: Date.now(),
    });
  }, []);
  const node = burst
    ? createPortal(
        <span
          key={burst.key}
          aria-hidden
          className="pointer-events-none fixed z-[100] size-0"
          style={{ left: burst.x, top: burst.y }}
        >
          <span className="absolute top-0 left-0 size-3 animate-click-ring rounded-full border-2 border-orange-500" />
          {Array.from({ length: RAYS }, (_, i) => (
            <span
              key={i}
              className="absolute top-0 left-0 size-0"
              style={{ transform: `rotate(${(360 / RAYS) * i}deg)` }}
            >
              <span
                className="absolute top-0 left-0 block h-[3px] w-3 origin-left animate-click-ray rounded-full bg-orange-500"
                onAnimationEnd={i === 0 ? () => setBurst(null) : undefined}
              />
            </span>
          ))}
        </span>,
        document.body,
      )
    : null;
  return { fire, burst: node };
}

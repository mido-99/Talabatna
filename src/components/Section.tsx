import { type ReactNode, useLayoutEffect, useRef } from 'react';
import { readableInk } from '../ink';

interface SectionProps {
  readonly title: string;
  readonly color: string;
  readonly meta?: string;
  readonly collapsed?: boolean;
  readonly onToggle?: () => void;
  readonly children: ReactNode;
}

/**
 * A saturated appliqué field. Patches that change position (a Bought card
 * sinking, a sibling leaving) slide to their new place with a short ease-out,
 * which reduced motion turns into an instant move.
 */
export function Section({
  title,
  color,
  meta,
  collapsed = false,
  onToggle,
  children,
}: SectionProps) {
  const ink = readableInk(color);
  const countPill =
    meta === undefined ? null : (
      <span className="rounded-full bg-[#fffaf0] px-2.5 py-1 text-sm font-black text-[#1c2a5e]">
        {meta}
      </span>
    );
  const listRef = useRef<HTMLDivElement>(null);
  const previousTops = useRef(new Map<string, number>());

  useLayoutEffect(() => {
    const container = listRef.current;
    if (container === null) {
      previousTops.current = new Map();
      return;
    }

    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const nextTops = new Map<string, number>();
    const containerTop = container.getBoundingClientRect().top;

    for (const child of container.children) {
      const key = child.getAttribute('data-flip-key');
      if (key === null) {
        continue;
      }
      // Container-relative, so page scroll between renders is not a move.
      const top = child.getBoundingClientRect().top - containerTop;
      nextTops.set(key, top);
      const previousTop = previousTops.current.get(key);
      if (!reducedMotion && previousTop !== undefined && Math.abs(previousTop - top) > 4) {
        child.animate(
          [{ transform: `translateY(${previousTop - top}px)` }, { transform: 'translateY(0)' }],
          { duration: 150, easing: 'ease-out' },
        );
      }
    }
    previousTops.current = nextTops;
  });

  return (
    <section
      className="rounded-[22px] p-3 shadow-[0_2px_10px_rgba(28,42,94,0.2)]"
      style={{ backgroundColor: color }}
    >
      {onToggle === undefined ? (
        <header className="flex min-h-12 items-center justify-between gap-2 px-1">
          <h2 className="text-xl font-black" style={{ color: ink }}>
            {title}
          </h2>
          {countPill}
        </header>
      ) : (
        <header className="flex min-h-12 items-center px-1">
          <h2 className="w-full">
            <button
              type="button"
              aria-expanded={!collapsed}
              onClick={onToggle}
              className="flex min-h-12 w-full items-center gap-2 text-start"
              style={{ color: ink }}
            >
              <span className="text-xl font-black">{title}</span>
              {countPill}
              <span
                aria-hidden="true"
                className={`ms-auto text-xl leading-none transition-transform motion-reduce:transition-none ${
                  collapsed ? 'rotate-90' : ''
                }`}
              >
                ▾
              </span>
            </button>
          </h2>
        </header>
      )}
      {collapsed ? null : (
        <div ref={listRef} className="mt-2 flex flex-col gap-2.5">
          {children}
        </div>
      )}
    </section>
  );
}

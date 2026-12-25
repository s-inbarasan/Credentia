import React, { useEffect, useRef, useState } from 'react';
import { ArrowUp } from 'lucide-react';
import { cn } from '../../utils/cn';

const SIZE = 48;
const STROKE = 2.5;
const RADIUS = (SIZE - STROKE) / 2;
const CIRCUMFERENCE = 2 * Math.PI * RADIUS;
const STORAGE_KEY = 'credentia_scroll_btn_corner_v1';

type Corner = 'bottom-right' | 'bottom-left' | 'top-right' | 'top-left';

const CORNER_OPTIONS: Corner[] = ['top-left', 'top-right', 'bottom-left', 'bottom-right'];

function isCorner(value: string | null): value is Corner {
  return value !== null && (CORNER_OPTIONS as string[]).includes(value);
}

function getCornerOffset(corner: Corner, vw: number, vh: number): { x: number; y: number } {
  const padX = vw < 640 ? 16 : 24;
  const padBottom = vw < 640 ? 20 : 24;
  // Clear sticky 64px top header when snapped to a top corner
  const padTop = 80;
  const x = corner.endsWith('right') ? Math.max(padX, vw - SIZE - padX) : padX;
  const y = corner.startsWith('bottom') ? Math.max(padTop, vh - SIZE - padBottom) : padTop;
  return { x, y };
}

function resolveNearestCorner(centerX: number, centerY: number, vw: number, vh: number): Corner {
  const isRight = centerX >= vw / 2;
  const isBottom = centerY >= vh / 2;
  if (isBottom) return isRight ? 'bottom-right' : 'bottom-left';
  return isRight ? 'top-right' : 'top-left';
}

interface ScrollToTopButtonProps {
  resetKey?: string;
}

/**
 * Floating scroll-to-top button with a live circular reading progress ring.
 * Press, hold, and drag to reposition it to any of the four viewport corners;
 * the chosen corner persists locally in this browser.
 */
export const ScrollToTopButton: React.FC<ScrollToTopButtonProps> = ({ resetKey }) => {
  const [progress, setProgress] = useState(0);
  const [visible, setVisible] = useState(false);
  const [corner, setCorner] = useState<Corner>(() => {
    try {
      const saved = window.localStorage.getItem(STORAGE_KEY);
      return isCorner(saved) ? saved : 'bottom-right';
    } catch {
      return 'bottom-right';
    }
  });
  const [dragging, setDragging] = useState(false);
  const [dragPos, setDragPos] = useState<{ x: number; y: number } | null>(null);
  const [snapPreview, setSnapPreview] = useState<Corner | null>(null);

  const dragRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    originX: number;
    originY: number;
    moved: boolean;
  } | null>(null);
  const suppressClickRef = useRef(false);

  // Track scroll depth cleanly across dynamic page heights
  useEffect(() => {
    let rafId: number | null = null;

    const update = () => {
      rafId = null;
      const scrollTop = window.scrollY || document.documentElement.scrollTop || 0;
      const docHeight =
        Math.max(document.documentElement.scrollHeight, document.body.scrollHeight) -
        window.innerHeight;
      const ratio = docHeight > 0 ? Math.min(1, Math.max(0, scrollTop / docHeight)) : 0;
      setProgress(ratio);
      setVisible(scrollTop > 160);
    };

    const schedule = () => {
      if (rafId === null) {
        rafId = window.requestAnimationFrame(update);
      }
    };

    update();
    window.addEventListener('scroll', schedule, { passive: true });
    window.addEventListener('resize', schedule, { passive: true });

    const ro =
      typeof ResizeObserver !== 'undefined' ? new ResizeObserver(schedule) : null;
    if (ro) ro.observe(document.body);

    return () => {
      if (rafId !== null) window.cancelAnimationFrame(rafId);
      window.removeEventListener('scroll', schedule);
      window.removeEventListener('resize', schedule);
      ro?.disconnect();
    };
  }, [resetKey]);

  const handlePointerDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const origin = getCornerOffset(corner, vw, vh);
    dragRef.current = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      originX: origin.x,
      originY: origin.y,
      moved: false,
    };
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Ignore synthetic events without active pointer
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLButtonElement>) => {
    const state = dragRef.current;
    if (!state || state.pointerId !== e.pointerId) return;

    const dx = e.clientX - state.startX;
    const dy = e.clientY - state.startY;
    if (!state.moved && Math.hypot(dx, dy) < 8) return;

    if (!state.moved) {
      state.moved = true;
      setDragging(true);
    }

    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const nextX = Math.min(vw - SIZE - 8, Math.max(8, state.originX + dx));
    const nextY = Math.min(vh - SIZE - 8, Math.max(68, state.originY + dy));
    setDragPos({ x: nextX, y: nextY });
    setSnapPreview(resolveNearestCorner(nextX + SIZE / 2, nextY + SIZE / 2, vw, vh));
  };

  const finishDrag = (e: React.PointerEvent<HTMLButtonElement>, cancelled = false) => {
    const state = dragRef.current;
    if (!state || state.pointerId !== e.pointerId) return;
    dragRef.current = null;

    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // noop
    }

    if (state.moved) {
      suppressClickRef.current = true;
      if (!cancelled) {
        const vw = window.innerWidth;
        const vh = window.innerHeight;
        const nextX = Math.min(vw - SIZE - 8, Math.max(8, state.originX + (e.clientX - state.startX)));
        const nextY = Math.min(vh - SIZE - 8, Math.max(68, state.originY + (e.clientY - state.startY)));
        const target = resolveNearestCorner(nextX + SIZE / 2, nextY + SIZE / 2, vw, vh);
        setCorner(target);
        try {
          window.localStorage.setItem(STORAGE_KEY, target);
        } catch {
          // storage disabled
        }
      }
      setDragging(false);
      setDragPos(null);
      setSnapPreview(null);
      window.setTimeout(() => {
        suppressClickRef.current = false;
      }, 60);
    }
  };

  const handleClick = () => {
    if (suppressClickRef.current) return;
    const prefersReduced =
      window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    window.scrollTo({ top: 0, behavior: prefersReduced ? 'auto' : 'smooth' });
  };

  const pct = Math.round(progress * 100);
  const dashOffset = CIRCUMFERENCE * (1 - progress);

  const cornerClass: Record<Corner, string> = {
    'bottom-right': 'bottom-[max(1.25rem,env(safe-area-inset-bottom,0px))] right-4 sm:right-6 sm:bottom-6',
    'bottom-left': 'bottom-[max(1.25rem,env(safe-area-inset-bottom,0px))] left-4 sm:left-6 sm:bottom-6',
    'top-right': 'top-20 right-4 sm:right-6',
    'top-left': 'top-20 left-4 sm:left-6',
  };

  const previewPosition: Record<Corner, string> = {
    'bottom-right': 'bottom-5 right-4 sm:right-6 sm:bottom-6',
    'bottom-left': 'bottom-5 left-4 sm:left-6 sm:bottom-6',
    'top-right': 'top-20 right-4 sm:right-6',
    'top-left': 'top-20 left-4 sm:left-6',
  };

  return (
    <>
      {dragging && snapPreview && (
        <div
          aria-hidden="true"
          className={cn(
            'pointer-events-none fixed z-30 w-12 h-12 rounded-full border-2 border-dashed border-accent bg-accent-soft/50 transition-all duration-150',
            previewPosition[snapPreview]
          )}
        />
      )}

      <button
        type="button"
        onClick={handleClick}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={(e) => finishDrag(e, false)}
        onPointerCancel={(e) => finishDrag(e, true)}
        aria-label={`Scroll to top (${pct}% scrolled). Hold and drag to move to any corner.`}
        title={`Back to top (${pct}%) — hold & drag to move`}
        tabIndex={visible ? 0 : -1}
        style={
          dragging && dragPos
            ? {
                left: `${dragPos.x}px`,
                top: `${dragPos.y}px`,
                right: 'auto',
                bottom: 'auto',
              }
            : undefined
        }
        className={cn(
          'fixed z-40 w-12 h-12 rounded-full bg-surface text-ink hover:text-accent-ink shadow-popover flex items-center justify-center touch-none select-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]',
          dragging
            ? 'cursor-grabbing scale-105 transition-none'
            : 'cursor-grab transition-[opacity,transform,left,top,right,bottom] duration-200',
          !dragging && cornerClass[corner],
          visible
            ? 'opacity-100 pointer-events-auto'
            : 'opacity-0 pointer-events-none translate-y-2'
        )}
      >
        <svg
          width={SIZE}
          height={SIZE}
          viewBox={`0 0 ${SIZE} ${SIZE}`}
          aria-hidden="true"
          className="absolute inset-0 -rotate-90 pointer-events-none"
        >
          <circle
            cx={SIZE / 2}
            cy={SIZE / 2}
            r={RADIUS}
            fill="none"
            stroke="var(--border-hairline)"
            strokeWidth={STROKE}
          />
          <circle
            cx={SIZE / 2}
            cy={SIZE / 2}
            r={RADIUS}
            fill="none"
            stroke="var(--accent)"
            strokeWidth={STROKE}
            strokeLinecap="round"
            strokeDasharray={CIRCUMFERENCE}
            strokeDashoffset={dashOffset}
            style={{ transition: 'stroke-dashoffset 80ms linear' }}
          />
        </svg>
        <ArrowUp aria-hidden="true" className="w-4 h-4 relative z-10 pointer-events-none" />
      </button>
    </>
  );
};

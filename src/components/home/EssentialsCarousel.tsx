import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowUpRight, ChevronLeft, ChevronRight, Link2, Pause, Play } from 'lucide-react';
import { ToolDefinition, getCategoryById } from '../../data/toolsRegistry';
import { StatusBadge } from '../ui/WorkbenchUI';
import { cn } from '../../utils/cn';

interface EssentialsCarouselProps {
  tools: ToolDefinition[];
  onNavigate: (e: React.MouseEvent<HTMLAnchorElement>, href: string) => void;
  onShare: (e: React.MouseEvent, tool: ToolDefinition) => void;
  footer?: React.ReactNode;
}

const AUTO_SPEED_PX_PER_SEC = 34;
const FRICTION_PER_FRAME = 0.94;
const DRAG_THRESHOLD_PX = 8;

function wrapOffset(value: number, period: number): number {
  if (period <= 0) return 0;
  return ((value % period) + period) % period;
}

/**
 * Infinite horizontal marquee carousel with native-feeling touch swipe,
 * mouse drag inertia, keyboard nudging, and hover/focus pause.
 */
export const EssentialsCarousel: React.FC<EssentialsCarouselProps> = ({
  tools,
  onNavigate,
  onShare,
  footer,
}) => {
  const viewportRef = useRef<HTMLDivElement>(null);
  const trackRef = useRef<HTMLDivElement>(null);
  const firstSetRef = useRef<HTMLDivElement>(null);

  const offsetRef = useRef(0);
  const periodRef = useRef(0);
  const velocityRef = useRef(0);
  const isHoveredRef = useRef(false);
  const isFocusedRef = useRef(false);
  const isPausedRef = useRef(false);
  const reducedMotionRef = useRef(false);

  // Drag / touch tracking refs (kept outside React state for 60fps updates)
  const pointerActiveRef = useRef(false);
  const pointerIdRef = useRef<number | null>(null);
  const dragDecidedRef = useRef<'none' | 'horizontal' | 'vertical'>('none');
  const startXRef = useRef(0);
  const startYRef = useRef(0);
  const startOffsetRef = useRef(0);
  const lastXRef = useRef(0);
  const lastTimeRef = useRef(0);
  const didDragRef = useRef(false);

  const [isPaused, setIsPaused] = useState(false);
  const [isDragging, setIsDragging] = useState(false);

  const applyTransform = useCallback(() => {
    const track = trackRef.current;
    if (!track) return;
    track.style.transform = `translate3d(${-offsetRef.current}px, 0, 0)`;
  }, []);

  const measurePeriod = useCallback(() => {
    const firstSet = firstSetRef.current;
    if (!firstSet) return;
    // Measure exact width of one full loop copy including its trailing gap
    periodRef.current = firstSet.getBoundingClientRect().width;
    offsetRef.current = wrapOffset(offsetRef.current, periodRef.current);
    applyTransform();
  }, [applyTransform]);

  useEffect(() => {
    isPausedRef.current = isPaused;
  }, [isPaused]);

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const sync = () => {
      reducedMotionRef.current = mq.matches;
    };
    sync();
    mq.addEventListener?.('change', sync);
    return () => mq.removeEventListener?.('change', sync);
  }, []);

  useEffect(() => {
    measurePeriod();
    if (typeof ResizeObserver === 'undefined') {
      window.addEventListener('resize', measurePeriod);
      return () => window.removeEventListener('resize', measurePeriod);
    }
    const ro = new ResizeObserver(() => measurePeriod());
    if (firstSetRef.current) ro.observe(firstSetRef.current);
    if (viewportRef.current) ro.observe(viewportRef.current);
    return () => ro.disconnect();
  }, [measurePeriod, tools.length]);

  // Continuous 60fps loop handling auto-drift + post-swipe inertia
  useEffect(() => {
    let rafId = 0;
    let prevTime = performance.now();

    const tick = (now: number) => {
      const dt = Math.min(48, Math.max(0, now - prevTime));
      prevTime = now;
      const period = periodRef.current;

      if (period > 0 && !pointerActiveRef.current) {
        if (Math.abs(velocityRef.current) > 0.01) {
          offsetRef.current = wrapOffset(
            offsetRef.current + velocityRef.current * dt,
            period
          );
          const decay = Math.pow(FRICTION_PER_FRAME, dt / 16.67);
          velocityRef.current *= decay;
          applyTransform();
        } else {
          velocityRef.current = 0;
          const canAutoDrift =
            !isHoveredRef.current &&
            !isFocusedRef.current &&
            !isPausedRef.current &&
            !reducedMotionRef.current;
          if (canAutoDrift) {
            offsetRef.current = wrapOffset(
              offsetRef.current + (AUTO_SPEED_PX_PER_SEC * dt) / 1000,
              period
            );
            applyTransform();
          }
        }
      }

      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, [applyTransform]);

  const nudgeByCard = (direction: -1 | 1) => {
    const firstSet = firstSetRef.current;
    const cardCount = Math.max(1, tools.length);
    const step = firstSet
      ? firstSet.getBoundingClientRect().width / cardCount
      : 320;
    // Give smooth inertial kick rather than a jarring snap
    velocityRef.current = direction * Math.max(0.55, Math.min(1.4, step / 360));
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    // Don't hijack clicks on secondary share icon buttons
    if ((e.target as HTMLElement).closest('button[data-no-drag="true"]')) return;

    pointerActiveRef.current = true;
    pointerIdRef.current = e.pointerId;
    dragDecidedRef.current = e.pointerType === 'mouse' ? 'horizontal' : 'none';
    startXRef.current = e.clientX;
    startYRef.current = e.clientY;
    startOffsetRef.current = offsetRef.current;
    lastXRef.current = e.clientX;
    lastTimeRef.current = performance.now();
    velocityRef.current = 0;
    didDragRef.current = false;
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!pointerActiveRef.current || pointerIdRef.current !== e.pointerId) return;

    const dx = e.clientX - startXRef.current;
    const dy = e.clientY - startYRef.current;

    if (dragDecidedRef.current === 'none') {
      if (Math.hypot(dx, dy) < DRAG_THRESHOLD_PX) return;
      if (Math.abs(dx) > Math.abs(dy)) {
        dragDecidedRef.current = 'horizontal';
        setIsDragging(true);
        e.currentTarget.setPointerCapture?.(e.pointerId);
      } else {
        // Vertical gesture — yield to normal page scroll on mobile
        dragDecidedRef.current = 'vertical';
        pointerActiveRef.current = false;
        pointerIdRef.current = null;
        return;
      }
    }

    if (dragDecidedRef.current !== 'horizontal') return;

    if (Math.abs(dx) >= DRAG_THRESHOLD_PX) {
      didDragRef.current = true;
      if (!isDragging) setIsDragging(true);
    }

    const now = performance.now();
    const dt = Math.max(8, now - lastTimeRef.current);
    const instVx = (lastXRef.current - e.clientX) / dt;
    // Light smoothing for reliable fling direction & speed
    velocityRef.current = velocityRef.current * 0.4 + instVx * 0.6;
    lastXRef.current = e.clientX;
    lastTimeRef.current = now;

    offsetRef.current = wrapOffset(startOffsetRef.current - dx, periodRef.current);
    applyTransform();
  };

  const finishPointer = (e: React.PointerEvent<HTMLDivElement>) => {
    if (pointerIdRef.current !== e.pointerId) return;
    if (e.currentTarget.hasPointerCapture?.(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    pointerActiveRef.current = false;
    pointerIdRef.current = null;
    dragDecidedRef.current = 'none';
    setIsDragging(false);

    // Clear click-guard shortly after release so subsequent taps navigate normally
    if (didDragRef.current) {
      window.setTimeout(() => {
        didDragRef.current = false;
      }, 60);
    }
  };

  const handleCardClick = (e: React.MouseEvent<HTMLAnchorElement>, href: string) => {
    if (didDragRef.current) {
      e.preventDefault();
      e.stopPropagation();
      return;
    }
    onNavigate(e, href);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.key === 'ArrowRight') {
      e.preventDefault();
      nudgeByCard(1);
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault();
      nudgeByCard(-1);
    }
  };

  const renderCard = (tool: ToolDefinition, key: string, duplicate = false) => {
    const cat = getCategoryById(tool.category);
    return (
      <a
        key={key}
        href={`/tools/${tool.id}`}
        onClick={(e) => handleCardClick(e, `/tools/${tool.id}`)}
        draggable={false}
        tabIndex={duplicate ? -1 : undefined}
        aria-hidden={duplicate ? true : undefined}
        className="card-editorial p-4 sm:p-5 flex flex-col justify-between gap-4 group shrink-0 w-[min(80vw,296px)] sm:w-[320px] lg:w-[344px] mr-3.5 sm:mr-4 select-none min-w-0"
      >
        <div className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <span className="font-mono text-[10px] uppercase tracking-[0.12em] text-ink-muted truncate">
              {cat?.shortLabel}
            </span>
            <StatusBadge tone={tool.executionMode === 'client' ? 'safe' : 'info'}>
              {tool.executionMode === 'client' ? 'On-Device' : 'Live'}
            </StatusBadge>
          </div>
          <h3 className="text-sm sm:text-[15px] font-semibold text-ink group-hover:text-accent-ink transition-colors leading-snug">
            {tool.name}
          </h3>
          <p className="text-xs text-ink-muted leading-relaxed line-clamp-2">
            {tool.description}
          </p>
        </div>

        <div className="flex items-center justify-between pt-3 border-t border-hairline text-[11px] font-mono text-ink-muted gap-2">
          <span className="truncate">{tool.technicalTerm}</span>
          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              data-no-drag="true"
              tabIndex={duplicate ? -1 : undefined}
              onClick={(e) => {
                e.stopPropagation();
                onShare(e, tool);
              }}
              aria-label={`Copy link for ${tool.shortName}`}
              title="Copy direct tool link"
              className="inline-flex items-center justify-center rounded-full p-1.5 text-ink-muted hover:text-ink hover:bg-surface-raised transition-colors cursor-pointer min-w-[32px] min-h-[32px]"
            >
              <Link2 className="w-3.5 h-3.5" />
            </button>
            <ArrowUpRight className="w-4 h-4 text-ink-subtle group-hover:text-ink arrow-diag" />
          </div>
        </div>
      </a>
    );
  };

  return (
    <div className="flex flex-col gap-5 sm:gap-6">
      <div
        ref={viewportRef}
        role="region"
        aria-roledescription="carousel"
        aria-label="Essential utilities"
        tabIndex={0}
        onKeyDown={handleKeyDown}
        onMouseEnter={() => {
          isHoveredRef.current = true;
        }}
        onMouseLeave={() => {
          isHoveredRef.current = false;
        }}
        onFocus={() => {
          isFocusedRef.current = true;
        }}
        onBlur={() => {
          isFocusedRef.current = false;
        }}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={finishPointer}
        onPointerCancel={finishPointer}
        className={cn(
          'relative w-full overflow-hidden touch-pan-y carousel-edge-mask focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-accent rounded-md',
          isDragging ? 'cursor-grabbing' : 'cursor-grab'
        )}
      >
        <div
          ref={trackRef}
          className="flex w-max will-change-transform"
        >
          <div ref={firstSetRef} className="flex shrink-0">
            {tools.map((tool) => renderCard(tool, `primary-${tool.id}`, false))}
          </div>
          <div className="flex shrink-0" aria-hidden="true">
            {tools.map((tool) => renderCard(tool, `clone-${tool.id}`, true))}
          </div>
        </div>
      </div>

      {/* Minimal Centered Player Control Pill (< | || | >) — flat hairline with exact equal vertical spacing */}
      <div className="flex justify-center">
        <div
          role="group"
          aria-label="Carousel playback controls"
          className="inline-flex items-center gap-0.5 rounded-full border border-hairline bg-surface p-0.5"
        >
          <button
            type="button"
            onClick={() => nudgeByCard(-1)}
            aria-label="Previous card"
            className="inline-flex items-center justify-center rounded-full text-ink-2 hover:text-ink hover:bg-surface-raised active:scale-95 transition-all cursor-pointer w-8 h-8 sm:w-7 sm:h-7 focus:outline-none focus-visible:ring-2 focus-visible:ring-accent"
          >
            <ChevronLeft className="w-3.5 h-3.5" />
          </button>

          <span aria-hidden="true" className="w-px h-3 bg-hairline shrink-0" />

          <button
            type="button"
            onClick={() => setIsPaused((p) => !p)}
            aria-pressed={isPaused}
            aria-label={isPaused ? 'Play scrolling cards' : 'Pause scrolling cards'}
            className={cn(
              'inline-flex items-center justify-center rounded-full active:scale-95 transition-all cursor-pointer w-8 h-8 sm:w-7 sm:h-7 focus:outline-none focus-visible:ring-2 focus-visible:ring-accent',
              isPaused
                ? 'bg-accent text-on-accent hover:bg-accent-hover'
                : 'bg-surface-raised text-ink hover:bg-ink hover:text-canvas'
            )}
          >
            {isPaused ? (
              <Play className="w-3 h-3 translate-x-[0.5px]" fill="currentColor" />
            ) : (
              <Pause className="w-3 h-3" fill="currentColor" />
            )}
          </button>

          <span aria-hidden="true" className="w-px h-3 bg-hairline shrink-0" />

          <button
            type="button"
            onClick={() => nudgeByCard(1)}
            aria-label="Next card"
            className="inline-flex items-center justify-center rounded-full text-ink-2 hover:text-ink hover:bg-surface-raised active:scale-95 transition-all cursor-pointer w-8 h-8 sm:w-7 sm:h-7 focus:outline-none focus-visible:ring-2 focus-visible:ring-accent"
          >
            <ChevronRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {footer}
    </div>
  );
};

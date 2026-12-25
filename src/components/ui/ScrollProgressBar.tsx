import React, { useEffect, useRef } from 'react';
import gsap from 'gsap';
import { prefersReducedMotion } from '../../hooks/useGsapReveal';

interface ScrollProgressBarProps {
  routeKey: string;
}

/**
 * Razor-thin top scroll progress indicator powered by GSAP `quickTo` for
 * instant, accurate tracking across dynamic route and filter height changes.
 */
export const ScrollProgressBar: React.FC<ScrollProgressBarProps> = ({ routeKey }) => {
  const barRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const bar = barRef.current;
    if (!bar) return;

    if (prefersReducedMotion()) {
      bar.style.transform = 'scaleX(0)';
      return;
    }

    const setScale = gsap.quickTo(bar, 'scaleX', { duration: 0.14, ease: 'power2.out' });

    const update = () => {
      const doc = document.documentElement;
      const maxScroll = Math.max(0, doc.scrollHeight - window.innerHeight);
      const ratio = maxScroll > 0 ? Math.min(1, Math.max(0, window.scrollY / maxScroll)) : 0;
      setScale(ratio);
    };

    update();
    window.addEventListener('scroll', update, { passive: true });
    window.addEventListener('resize', update, { passive: true });

    const rafId = window.requestAnimationFrame(update);
    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener('scroll', update);
      window.removeEventListener('resize', update);
    };
  }, [routeKey]);

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute inset-x-0 bottom-[-1px] h-[2px] overflow-hidden bg-transparent"
    >
      <div
        ref={barRef}
        style={{ transform: 'scaleX(0)', transformOrigin: 'left center' }}
        className="h-full w-full bg-accent will-change-transform"
      />
    </div>
  );
};

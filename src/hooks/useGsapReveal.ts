import { useEffect } from 'react';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';

let scrollTriggerRegistered = false;

/** Register ScrollTrigger once across the client session. */
export function ensureGsapRegistered(): void {
  if (typeof window === 'undefined' || scrollTriggerRegistered) return;
  gsap.registerPlugin(ScrollTrigger);
  scrollTriggerRegistered = true;
}

/** Check whether the visitor requested reduced motion. */
export function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined') return true;
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/** Reset inline reveal styles so content is always readable. */
function clearInlineRevealStyles(container: HTMLElement): void {
  const els = container.querySelectorAll<HTMLElement>(
    '[data-hero-item], [data-reveal], [data-stagger-item], [data-rule-expand]'
  );
  els.forEach((el) => {
    el.style.opacity = '';
    el.style.transform = '';
    el.style.visibility = '';
  });
}

/**
 * Reliable, GPU-accelerated GSAP scroll and hero choreography scoped to a
 * container element.
 *
 * Guarantees:
 * - Elements already inside or above the current viewport animate in immediately
 *   (never wait for a scroll event or get stuck at opacity: 0).
 * - Below-the-fold sections and card groups reveal crisply as they enter view.
 * - Cleans up properly on route changes and respects `prefers-reduced-motion`.
 */
export function useGsapReveal(
  containerRef: React.RefObject<HTMLElement | null>,
  depKey: string
): void {
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    ensureGsapRegistered();

    if (prefersReducedMotion()) {
      clearInlineRevealStyles(container);
      return;
    }

    const viewportH = window.innerHeight || 900;

    const ctx = gsap.context(() => {
      // 1. Above-the-fold hero sequence
      const heroItems = gsap.utils.toArray<HTMLElement>('[data-hero-item]', container);
      if (heroItems.length > 0) {
        gsap.fromTo(
          heroItems,
          { y: 16, autoAlpha: 0 },
          {
            y: 0,
            autoAlpha: 1,
            duration: 0.52,
            ease: 'power3.out',
            stagger: 0.055,
            clearProps: 'transform,opacity,visibility',
            overwrite: 'auto',
          }
        );
      }

      // 2. Hairline horizontal rule draw-ins
      const rules = gsap.utils.toArray<HTMLElement>('[data-rule-expand]', container);
      rules.forEach((rule) => {
        const rect = rule.getBoundingClientRect();
        if (rect.top < viewportH * 0.98) {
          gsap.fromTo(
            rule,
            { scaleX: 0, transformOrigin: 'left center' },
            { scaleX: 1, duration: 0.6, ease: 'power3.out', clearProps: 'transform' }
          );
          return;
        }
        gsap.fromTo(
          rule,
          { scaleX: 0, transformOrigin: 'left center' },
          {
            scaleX: 1,
            duration: 0.65,
            ease: 'power3.out',
            clearProps: 'transform',
            scrollTrigger: {
              trigger: rule,
              start: 'top 92%',
              once: true,
            },
          }
        );
      });

      // 3. Individual editorial section reveals
      const reveals = gsap.utils.toArray<HTMLElement>('[data-reveal]', container);
      reveals.forEach((el) => {
        const rect = el.getBoundingClientRect();
        if (rect.top < viewportH * 0.95) {
          gsap.fromTo(
            el,
            { y: 14, autoAlpha: 0 },
            {
              y: 0,
              autoAlpha: 1,
              duration: 0.45,
              ease: 'power2.out',
              clearProps: 'transform,opacity,visibility',
              overwrite: 'auto',
            }
          );
          return;
        }
        gsap.fromTo(
          el,
          { y: 18, autoAlpha: 0 },
          {
            y: 0,
            autoAlpha: 1,
            duration: 0.5,
            ease: 'power2.out',
            clearProps: 'transform,opacity,visibility',
            overwrite: 'auto',
            scrollTrigger: {
              trigger: el,
              start: 'top 90%',
              once: true,
            },
          }
        );
      });

      // 4. Staggered card grids — animate visible cards immediately, reveal rest per container
      const groups = gsap.utils.toArray<HTMLElement>('[data-stagger]', container);
      groups.forEach((group) => {
        const items = gsap.utils.toArray<HTMLElement>('[data-stagger-item]', group);
        if (items.length === 0) return;

        const rect = group.getBoundingClientRect();
        const groupVisible = rect.top < viewportH * 0.95;

        if (groupVisible) {
          const initialSlice = items.slice(0, 12);
          const restSlice = items.slice(12);
          gsap.fromTo(
            initialSlice,
            { y: 14, autoAlpha: 0 },
            {
              y: 0,
              autoAlpha: 1,
              duration: 0.42,
              ease: 'power2.out',
              stagger: { amount: Math.min(0.24, initialSlice.length * 0.03) },
              clearProps: 'transform,opacity,visibility',
              overwrite: 'auto',
            }
          );
          // Leave very long tail grids immediately visible so fast scrolling never shows blanks
          if (restSlice.length > 0) {
            gsap.set(restSlice, { clearProps: 'transform,opacity,visibility' });
          }
          return;
        }

        const revealSlice = items.slice(0, 12);
        const tailSlice = items.slice(12);
        if (tailSlice.length > 0) {
          gsap.set(tailSlice, { clearProps: 'transform,opacity,visibility' });
        }

        gsap.fromTo(
          revealSlice,
          { y: 18, autoAlpha: 0 },
          {
            y: 0,
            autoAlpha: 1,
            duration: 0.46,
            ease: 'power2.out',
            stagger: { amount: Math.min(0.26, revealSlice.length * 0.035) },
            clearProps: 'transform,opacity,visibility',
            overwrite: 'auto',
            scrollTrigger: {
              trigger: group,
              start: 'top 90%',
              once: true,
            },
          }
        );
      });
    }, container);

    // Refresh ScrollTrigger once images/fonts/lazy routes settle
    const rafId = window.requestAnimationFrame(() => {
      ScrollTrigger.refresh();
    });

    // Safety net: guarantee nothing stays hidden if a browser skips a ScrollTrigger frame
    const safetyTimer = window.setTimeout(() => {
      if (!containerRef.current) return;
      const stuck = containerRef.current.querySelectorAll<HTMLElement>(
        '[data-hero-item], [data-reveal], [data-stagger-item]'
      );
      stuck.forEach((el) => {
        const rect = el.getBoundingClientRect();
        if (rect.top < (window.innerHeight || 900) * 1.15 && getComputedStyle(el).opacity === '0') {
          gsap.to(el, {
            y: 0,
            autoAlpha: 1,
            duration: 0.25,
            clearProps: 'transform,opacity,visibility',
            overwrite: 'auto',
          });
        }
      });
      ScrollTrigger.refresh();
    }, 650);

    return () => {
      window.cancelAnimationFrame(rafId);
      window.clearTimeout(safetyTimer);
      ctx.revert();
    };
  }, [containerRef, depKey]);
}

import React, { useEffect, useRef } from 'react';
import type { ResolvedTheme } from '../../../context/ThemeContext';
import type { ShowcaseKind } from './types';

/**
 * Lightweight frameless 2D canvas fallback mirroring each 3D motif
 * when WebGL is disabled or unavailable. Zero background box, zero labels.
 */
export const ShowcaseCanvasFallback: React.FC<{
  kind: ShowcaseKind;
  theme: ResolvedTheme;
}> = ({ kind, theme }) => {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const reduce =
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    let rafId = 0;
    let visible = true;
    const start = performance.now();

    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.max(1, Math.round(rect.width * dpr));
      canvas.height = Math.max(1, Math.round(rect.height * dpr));
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    resize();
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(resize) : null;
    ro?.observe(canvas);

    const io =
      typeof IntersectionObserver !== 'undefined'
        ? new IntersectionObserver(
            (entries) => {
              visible = entries[0]?.isIntersecting ?? true;
            },
            { threshold: 0.05 }
          )
        : null;
    io?.observe(canvas);

    const draw = (now: number) => {
      if (visible && !document.hidden) {
        const rect = canvas.getBoundingClientRect();
        const w = rect.width;
        const h = rect.height;
        const t = reduce ? 1.4 : (now - start) / 1000;
        const isDark = theme === 'dark';
        const accent = isDark ? '#ef4444' : '#dc2626';
        const hi = isDark ? 'rgba(228,228,231,0.85)' : 'rgba(24,24,27,0.82)';
        const mid = isDark ? 'rgba(113,113,122,0.55)' : 'rgba(82,82,91,0.45)';
        const cx = w * 0.5;
        const cy = h * 0.5;
        const unit = Math.min(w, h);

        ctx.clearRect(0, 0, w, h);

        if (kind === 'media') {
          // Minimalist almond human eye silhouette with breathing crimson iris & pupil
          const rw = unit * 0.38;
          const rh = unit * 0.22;
          const lookX = Math.sin(t * 0.8) * unit * 0.03;
          ctx.strokeStyle = hi;
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.moveTo(cx - rw, cy);
          ctx.quadraticCurveTo(cx, cy - rh * 1.45, cx + rw, cy);
          ctx.quadraticCurveTo(cx, cy + rh * 1.25, cx - rw, cy);
          ctx.stroke();

          ctx.strokeStyle = accent;
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.arc(cx + lookX, cy, unit * 0.135, 0, Math.PI * 2);
          ctx.stroke();

          ctx.fillStyle = hi;
          ctx.beginPath();
          ctx.arc(cx + lookX, cy, unit * (0.05 + Math.sin(t * 1.4) * 0.008), 0, Math.PI * 2);
          ctx.fill();

          ctx.fillStyle = '#ffffff';
          ctx.beginPath();
          ctx.arc(cx + lookX + unit * 0.035, cy - unit * 0.035, unit * 0.018, 0, Math.PI * 2);
          ctx.fill();
        } else if (kind === 'network') {
          // Precision magnifying glass over faint matrix rows with gliding scan bar
          const r = unit * 0.24;
          const lx = cx - unit * 0.05 + Math.sin(t * 0.55) * unit * 0.04;
          const ly = cy - unit * 0.06;
          ctx.strokeStyle = mid;
          ctx.lineWidth = 1;
          for (let i = -2; i <= 2; i += 1) {
            ctx.beginPath();
            ctx.moveTo(cx - unit * 0.34, cy + i * unit * 0.075);
            ctx.lineTo(cx + unit * 0.34, cy + i * unit * 0.075);
            ctx.stroke();
          }
          const scanY = Math.sin(t * 1.15) * (r * 0.65);
          const halfChord = Math.sqrt(Math.max(1, r * r - scanY * scanY)) * 0.88;
          ctx.strokeStyle = accent;
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.moveTo(lx - halfChord, ly + scanY);
          ctx.lineTo(lx + halfChord, ly + scanY);
          ctx.stroke();

          ctx.strokeStyle = hi;
          ctx.lineWidth = 4;
          ctx.beginPath();
          ctx.arc(lx, ly, r, 0, Math.PI * 2);
          ctx.stroke();
          ctx.strokeStyle = accent;
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.arc(lx, ly, r + 4, 0, Math.PI * 2);
          ctx.stroke();
          ctx.strokeStyle = hi;
          ctx.lineWidth = 6;
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(lx + r * 0.72, ly + r * 0.72);
          ctx.lineTo(lx + r * 1.55, ly + r * 1.55);
          ctx.stroke();
        } else {
          // Clean dual-hemisphere human brain silhouette with pulsing synaptic nodes
          ctx.strokeStyle = hi;
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.ellipse(cx - unit * 0.08, cy - unit * 0.04, unit * 0.2, unit * 0.24, -0.1, 0, Math.PI * 2);
          ctx.stroke();
          ctx.beginPath();
          ctx.ellipse(cx + unit * 0.08, cy - unit * 0.04, unit * 0.2, unit * 0.24, 0.1, 0, Math.PI * 2);
          ctx.stroke();
          ctx.strokeStyle = accent;
          ctx.lineWidth = 1.5;
          const pts = [
            [-0.14, -0.12],
            [0.02, -0.18],
            [0.14, -0.06],
            [-0.08, 0.06],
            [0.08, 0.08],
          ];
          ctx.beginPath();
          pts.forEach(([px, py], i) => {
            const sx = cx + px * unit;
            const sy = cy + py * unit;
            if (i === 0) ctx.moveTo(sx, sy);
            else ctx.lineTo(sx, sy);
          });
          ctx.stroke();
          pts.forEach(([px, py], i) => {
            ctx.fillStyle = accent;
            const rad = 2.6 + (Math.sin(t * 2.4 + i * 1.1) + 1) * 1.1;
            ctx.beginPath();
            ctx.arc(cx + px * unit, cy + py * unit, rad, 0, Math.PI * 2);
            ctx.fill();
          });
        }
      }

      if (!reduce) rafId = window.requestAnimationFrame(draw);
    };

    rafId = window.requestAnimationFrame(draw);
    return () => {
      window.cancelAnimationFrame(rafId);
      ro?.disconnect();
      io?.disconnect();
    };
  }, [kind, theme]);

  return <canvas ref={ref} className="w-full h-full block" aria-hidden="true" />;
};

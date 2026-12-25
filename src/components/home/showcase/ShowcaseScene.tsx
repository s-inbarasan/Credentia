import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { useTheme, type ResolvedTheme } from '../../../context/ThemeContext';
import { SHOWCASE_PALETTES, type ShowcaseController, type ShowcaseKind } from './types';
import { buildMediaApertureScene } from './scenes/mediaAperture';
import { buildNetworkLatticeScene } from './scenes/networkLattice';
import { buildEngineClusterScene } from './scenes/engineCluster';
import { ShowcaseCanvasFallback } from './canvasFallback';

interface ShowcaseSceneProps {
  kind: ShowcaseKind;
  label: string;
}

const CAMERA_Z: Record<ShowcaseKind, number> = {
  media: 9.6,
  network: 9.5,
  engine: 9.6,
};

function createController(kind: ShowcaseKind, theme: ResolvedTheme): ShowcaseController {
  const palette = SHOWCASE_PALETTES[theme];
  switch (kind) {
    case 'media':
      return buildMediaApertureScene(palette);
    case 'network':
      return buildNetworkLatticeScene(palette);
    case 'engine':
      return buildEngineClusterScene(palette);
  }
}

/**
 * Frameless, zero-text, zero-network Three.js showcase renderer.
 * Transparent background integrates directly onto light and dark page surfaces,
 * automatically pauses when offscreen or tab-hidden, and adapts to reduced motion.
 */
export const ShowcaseScene: React.FC<ShowcaseSceneProps> = ({ kind, label }) => {
  const { resolvedTheme } = useTheme();
  const [webglFailed, setWebglFailed] = useState(false);

  const containerRef = useRef<HTMLDivElement>(null);
  const themeRef = useRef<ResolvedTheme>(resolvedTheme);
  const syncThemeRef = useRef<((next: ResolvedTheme) => void) | null>(null);

  useEffect(() => {
    themeRef.current = resolvedTheme;
    syncThemeRef.current?.(resolvedTheme);
  }, [resolvedTheme]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container || webglFailed) return;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: true,
        alpha: true,
        powerPreference: 'default',
      });
    } catch {
      setWebglFailed(true);
      return;
    }

    const isMobile = typeof window !== 'undefined' && window.innerWidth < 768;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, isMobile ? 1.5 : 2));
    renderer.setClearColor(0x000000, 0);
    renderer.domElement.className = 'w-full h-full block';
    renderer.domElement.setAttribute('aria-hidden', 'true');
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(34, 16 / 10, 0.1, 50);
    camera.position.set(0, 0.25, CAMERA_Z[kind]);
    camera.lookAt(0, 0.25, 0);

    // Studio 3-point lighting calibrated per theme
    const pInit = SHOWCASE_PALETTES[themeRef.current];
    const hemi = new THREE.HemisphereLight(pInit.hemiSky, pInit.hemiGround, pInit.hemiIntensity);
    scene.add(hemi);

    const keyLight = new THREE.DirectionalLight(0xffffff, pInit.keyIntensity);
    keyLight.position.set(6, 7, 8);
    scene.add(keyLight);

    const fillLight = new THREE.DirectionalLight(0xffffff, pInit.fillIntensity);
    fillLight.position.set(-5, 3, 6);
    scene.add(fillLight);

    const rimColor = kind === 'media' ? 0xe4e4e7 : 0xdc2626;
    const rimMult = kind === 'media' ? 0.35 : 1;
    const rimLight = new THREE.DirectionalLight(rimColor, pInit.rimIntensity * rimMult);
    rimLight.position.set(-6, -4, 4);
    scene.add(rimLight);

    const controller = createController(kind, themeRef.current);
    scene.add(controller.root);

    // Seamless Light ↔ Dark updates without remounting WebGL context
    const applyTheme = (next: ResolvedTheme) => {
      const p = SHOWCASE_PALETTES[next];
      hemi.color.setHex(p.hemiSky);
      hemi.groundColor.setHex(p.hemiGround);
      hemi.intensity = p.hemiIntensity;
      keyLight.intensity = p.keyIntensity;
      fillLight.intensity = p.fillIntensity;
      rimLight.intensity = p.rimIntensity * rimMult;
      controller.applyPalette(p, next);
    };
    syncThemeRef.current = applyTheme;

    // Responsive framing across mobile, tablet, laptop, desktop, and 4K TV
    const handleResize = () => {
      const rect = container.getBoundingClientRect();
      const w = Math.max(1, rect.width);
      const h = Math.max(1, rect.height);
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      const baseZ = controller.cameraZ ?? CAMERA_Z[kind];
      // Gently pull camera back slightly on narrower aspect ratios so silhouettes never clip
      const narrowBoost = Math.max(0, (1.45 - camera.aspect) * 3.4);
      camera.position.z = baseZ + narrowBoost;
      camera.updateProjectionMatrix();
    };
    handleResize();

    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(handleResize) : null;
    ro?.observe(container);
    if (!ro) window.addEventListener('resize', handleResize);

    // Pause GPU/CPU completely when scrolled out of view or tab is hidden
    let isVisible = true;
    const io =
      typeof IntersectionObserver !== 'undefined'
        ? new IntersectionObserver(
            (entries) => {
              isVisible = entries[0]?.isIntersecting ?? true;
            },
            { threshold: 0.04 }
          )
        : null;
    io?.observe(container);

    // Subtle pointer tilt + gentle drag orbit (mobile vertical scroll stays free via touch-pan-y)
    let targetYaw = controller.defaultYaw;
    let targetPitch = controller.defaultPitch;
    let currentYaw = targetYaw;
    let currentPitch = targetPitch;
    let dragging = false;
    let startX = 0;
    let startY = 0;
    let dragBaseYaw = targetYaw;
    let dragBasePitch = targetPitch;

    let pointerPressed = false;
    let lastNx = 0.06;
    let lastNy = 0.02;

    const dispatchPointerFromClient = (clientX: number, clientY: number) => {
      const rect = container.getBoundingClientRect();
      const cx = rect.left + rect.width * 0.5;
      const cy = rect.top + rect.height * 0.5;
      // Smoothly normalize relative to container size (clamped so far-away moves still track gently)
      const nx = THREE.MathUtils.clamp((clientX - cx) / Math.max(120, rect.width * 0.6), -1.25, 1.25);
      const ny = THREE.MathUtils.clamp((clientY - cy) / Math.max(100, rect.height * 0.6), -1.15, 1.15);
      lastNx = nx;
      lastNy = ny;
      targetYaw = controller.defaultYaw + nx * 0.24;
      targetPitch = controller.defaultPitch + ny * 0.14;
      controller.onPointer?.(nx, ny, pointerPressed);
    };

    const onPointerMove = (e: PointerEvent) => {
      if (dragging) {
        const dx = e.clientX - startX;
        const dy = e.clientY - startY;
        targetYaw = THREE.MathUtils.clamp(dragBaseYaw + dx * 0.006, -1.1, 1.1);
        targetPitch = THREE.MathUtils.clamp(dragBasePitch + dy * 0.005, -0.7, 0.7);
        const rect = container.getBoundingClientRect();
        const nx = THREE.MathUtils.clamp(((e.clientX - rect.left) / Math.max(1, rect.width) - 0.5) * 2, -1.2, 1.2);
        const ny = THREE.MathUtils.clamp(((e.clientY - rect.top) / Math.max(1, rect.height) - 0.5) * 2, -1.2, 1.2);
        controller.onPointer?.(nx, ny, true);
        return;
      }
      if (e.pointerType !== 'mouse' || !isVisible) return;
      dispatchPointerFromClient(e.clientX, e.clientY);
    };

    const onPointerDown = (e: PointerEvent) => {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      pointerPressed = true;
      dragging = true;
      startX = e.clientX;
      startY = e.clientY;
      dragBaseYaw = targetYaw;
      dragBasePitch = targetPitch;
      dispatchPointerFromClient(e.clientX, e.clientY);
      controller.onPointerAction?.(lastNx, lastNy);
    };

    const onPointerUp = () => {
      pointerPressed = false;
      dragging = false;
      controller.onPointer?.(lastNx, lastNy, false);
    };

    const onPointerLeave = () => {
      pointerPressed = false;
      dragging = false;
      targetYaw = controller.defaultYaw;
      targetPitch = controller.defaultPitch;
      controller.onPointer?.(0.06, 0.02, false);
    };

    window.addEventListener('pointermove', onPointerMove, { passive: true });
    container.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('pointerup', onPointerUp);
    document.addEventListener('mouseleave', onPointerLeave);

    const reduceMotion =
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    const renderFrame = (t: number) => {
      controller.update(t);
      const driftYaw = reduceMotion ? 0 : Math.sin(t * 0.38) * 0.09;
      const driftPitch = reduceMotion ? 0 : Math.cos(t * 0.29) * 0.045;
      currentYaw += (targetYaw + driftYaw - currentYaw) * 0.06;
      currentPitch += (targetPitch + driftPitch - currentPitch) * 0.06;
      controller.root.rotation.y = currentYaw;
      controller.root.rotation.x = currentPitch;
      renderer.render(scene, camera);
    };

    // Paint initial frame immediately
    renderFrame(1.4);

    let rafId = 0;
    let lastTime = performance.now();
    let elapsed = 1.4;

    const onVisibilityChange = () => {
      // Prevent time jump after returning from background tab
      lastTime = performance.now();
    };
    document.addEventListener('visibilitychange', onVisibilityChange);

    const tick = (now: number) => {
      const dt = Math.min(0.05, Math.max(0, (now - lastTime) / 1000));
      lastTime = now;
      if (isVisible && !document.hidden) {
        elapsed += dt;
        renderFrame(elapsed);
      }
      rafId = window.requestAnimationFrame(tick);
    };

    if (!reduceMotion) {
      rafId = window.requestAnimationFrame(tick);
    } else {
      const prevSync = syncThemeRef.current;
      syncThemeRef.current = (next) => {
        prevSync?.(next);
        renderFrame(1.4);
      };
    }

    return () => {
      window.cancelAnimationFrame(rafId);
      syncThemeRef.current = null;
      document.removeEventListener('visibilitychange', onVisibilityChange);
      ro?.disconnect();
      if (!ro) window.removeEventListener('resize', handleResize);
      io?.disconnect();
      window.removeEventListener('pointermove', onPointerMove);
      container.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('pointerup', onPointerUp);
      document.removeEventListener('mouseleave', onPointerLeave);
      controller.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, [kind, webglFailed]);

  return (
    <div
      className="relative w-full h-full select-none touch-pan-y cursor-grab active:cursor-grabbing overflow-visible"
      role="img"
      aria-label={label}
    >
      {webglFailed ? (
        <ShowcaseCanvasFallback kind={kind} theme={resolvedTheme} />
      ) : (
        <div
          ref={containerRef}
          className="absolute -inset-x-6 -inset-y-10 w-[calc(100%+3rem)] h-[calc(100%+5rem)] pointer-events-auto touch-pan-y"
        />
      )}
    </div>
  );
};

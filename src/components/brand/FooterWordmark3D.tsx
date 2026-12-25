import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { useTheme, type ResolvedTheme } from '../../context/ThemeContext';
import { BrandMark } from './BrandLogo';

/**
 * Build the exact Credentia geometric BrandMark polygons as TRUE beveled 3D ExtrudeGeometry.
 * Coordinates match /src/components/brand/BrandLogo.tsx verbatim (64×64 viewBox → centered Y-up).
 */
function createLogoGeometries(): {
  shellGeo: THREE.ExtrudeGeometry;
  coreGeo: THREE.ExtrudeGeometry;
} {
  const s = 1 / 64; // normalize emblem to ~1×1 unit box before scaling
  const toPt = (x: number, y: number): [number, number] => [(x - 31) * s, (32 - y) * s];

  // Outer chamfered monolith C
  const shellPts: [number, number][] = [
    toPt(18, 6),
    toPt(52, 6),
    toPt(44, 18),
    toPt(22, 18),
    toPt(16, 24),
    toPt(16, 40),
    toPt(22, 46),
    toPt(44, 46),
    toPt(52, 58),
    toPt(18, 58),
    toPt(4, 44),
    toPt(4, 20),
  ];
  const shellShape = new THREE.Shape();
  shellShape.moveTo(shellPts[0][0], shellPts[0][1]);
  for (let i = 1; i < shellPts.length; i += 1) {
    shellShape.lineTo(shellPts[i][0], shellPts[i][1]);
  }
  shellShape.closePath();

  // Inner precision crimson directional core chevron
  const corePts: [number, number][] = [
    toPt(34, 23),
    toPt(58, 23),
    toPt(48, 32),
    toPt(58, 41),
    toPt(34, 41),
    toPt(26, 32),
  ];
  const coreShape = new THREE.Shape();
  coreShape.moveTo(corePts[0][0], corePts[0][1]);
  for (let i = 1; i < corePts.length; i += 1) {
    coreShape.lineTo(corePts[i][0], corePts[i][1]);
  }
  coreShape.closePath();

  const shellGeo = new THREE.ExtrudeGeometry(shellShape, {
    depth: 0.22,
    bevelEnabled: true,
    bevelThickness: 0.032,
    bevelSize: 0.022,
    bevelSegments: 3,
    curveSegments: 1,
  });
  shellGeo.translate(0, 0, -0.22);

  const coreGeo = new THREE.ExtrudeGeometry(coreShape, {
    depth: 0.2,
    bevelEnabled: true,
    bevelThickness: 0.036,
    bevelSize: 0.018,
    bevelSegments: 3,
    curveSegments: 1,
  });
  coreGeo.translate(0, 0, -0.17);

  return { shellGeo, coreGeo };
}

/**
 * Render tightly-cropped, ultra-crisp local "redentia." typography to CanvasTexture
 * using the app's already-loaded IBM Plex Sans font (ZERO extra network downloads!).
 */
function createWordmarkTextures(theme: ResolvedTheme): {
  frontTex: THREE.CanvasTexture;
  sideTex: THREE.CanvasTexture;
  aspect: number;
} {
  const text = 'redentia.';
  const fontSpec = '600 310px "IBM Plex Sans", "Inter", system-ui, -apple-system, sans-serif';
  const tracking = -16;

  // Measure exact drawn width so letters fill ~98% of the texture with zero wasted padding
  const measureCanvas = document.createElement('canvas');
  const mCtx = measureCanvas.getContext('2d');
  let charWidths: number[] = [];
  let totalW = 1400;
  if (mCtx) {
    mCtx.font = fontSpec;
    charWidths = Array.from(text).map((ch) => mCtx.measureText(ch).width);
    totalW = charWidths.reduce((sum, cw) => sum + cw, 0) + tracking * (text.length - 1);
  }

  const padX = 28;
  const w = Math.max(512, Math.ceil(totalW + padX * 2));
  const h = 380;
  const isDark = theme === 'dark';

  const makeCanvas = (mode: 'front' | 'side') => {
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) return new THREE.CanvasTexture(canvas);

    ctx.clearRect(0, 0, w, h);
    ctx.font = fontSpec;
    ctx.textBaseline = 'alphabetic';
    ctx.textAlign = 'left';

    const baselineY = h * 0.785;
    const grad = ctx.createLinearGradient(padX, 0, w - padX, h);

    if (mode === 'front') {
      if (isDark) {
        grad.addColorStop(0.0, '#f87171');
        grad.addColorStop(0.28, '#ef4444');
        grad.addColorStop(0.68, '#dc2626');
        grad.addColorStop(1.0, '#991b1b');
      } else {
        grad.addColorStop(0.0, '#e11d2a');
        grad.addColorStop(0.32, '#b91c1c');
        grad.addColorStop(0.7, '#7f1d1d');
        grad.addColorStop(1.0, '#2c0507');
      }
    } else {
      if (isDark) {
        grad.addColorStop(0.0, '#7f1d1d');
        grad.addColorStop(0.55, '#450a0a');
        grad.addColorStop(1.0, '#180304');
      } else {
        grad.addColorStop(0.0, '#6e1114');
        grad.addColorStop(0.55, '#3b0709');
        grad.addColorStop(1.0, '#140203');
      }
    }

    ctx.fillStyle = grad;
    let cursorX = padX;
    for (let i = 0; i < text.length; i += 1) {
      const cw = charWidths[i] ?? 150;
      ctx.fillText(text[i], cursorX, baselineY);
      cursorX += cw + tracking;
    }

    // Crisp subtle top-edge studio bevel sheen on front face
    if (mode === 'front') {
      ctx.globalCompositeOperation = 'source-atop';
      const sheen = ctx.createLinearGradient(0, h * 0.14, 0, h * 0.56);
      sheen.addColorStop(0.0, isDark ? 'rgba(255,255,255,0.28)' : 'rgba(255,255,255,0.22)');
      sheen.addColorStop(1.0, 'rgba(255,255,255,0)');
      ctx.fillStyle = sheen;
      ctx.fillRect(0, 0, w, h);
      ctx.globalCompositeOperation = 'source-over';
    }

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 4;
    return tex;
  };

  return {
    frontTex: makeCanvas('front'),
    sideTex: makeCanvas('side'),
    aspect: w / h,
  };
}

/**
 * Monumental full-width 3D footer wordmark pairing the real beveled 3D Credentia
 * emblem (replacing the "C") with deeply extruded crimson-to-obsidian "redentia."
 * Zero external asset downloads, pauses offscreen, live Light/Dark themes, and
 * full cursor tilt, specular sweep, chevron slide, and click pop interactions.
 */
export const FooterWordmark3D: React.FC = () => {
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
    const camera = new THREE.PerspectiveCamera(26, 4, 0.1, 60);
    camera.position.set(0, 0, 12);

    // Calibrated studio lighting for the real 3D beveled Credentia logo
    const hemi = new THREE.HemisphereLight(0xffffff, 0x201518, 1.05);
    scene.add(hemi);
    const keyLight = new THREE.DirectionalLight(0xffffff, 2.2);
    keyLight.position.set(4, 6, 9);
    scene.add(keyLight);
    const fillLight = new THREE.DirectionalLight(0xffffff, 0.85);
    fillLight.position.set(-5, 2, 6);
    scene.add(fillLight);
    const rimLight = new THREE.DirectionalLight(0xef4444, 1.35);
    rimLight.position.set(-4, -3, 5);
    scene.add(rimLight);

    const root = new THREE.Group();
    scene.add(root);

    // Build real 3D extruded Credentia emblem (replaces the "C")
    const { shellGeo, coreGeo } = createLogoGeometries();
    const initialDark = themeRef.current === 'dark';

    const shellMat = new THREE.MeshStandardMaterial({
      color: initialDark ? '#f4f4f1' : '#0b0b0e',
      roughness: initialDark ? 0.28 : 0.22,
      metalness: initialDark ? 0.35 : 0.65,
    });
    const coreMat = new THREE.MeshStandardMaterial({
      color: initialDark ? '#ef4444' : '#dc2626',
      emissive: initialDark ? '#dc2626' : '#991b1b',
      emissiveIntensity: initialDark ? 0.32 : 0.18,
      roughness: 0.24,
      metalness: 0.38,
    });

    const logoGroup = new THREE.Group();
    const shellMesh = new THREE.Mesh(shellGeo, shellMat);
    const coreMesh = new THREE.Mesh(coreGeo, coreMat);
    logoGroup.add(shellMesh, coreMesh);
    root.add(logoGroup);

    // Build monumental extruded "redentia." typography right next to the 3D emblem
    let { frontTex, sideTex, aspect } = createWordmarkTextures(themeRef.current);
    const textHeight = 2.68;
    let textWidth = textHeight * aspect;
    const textGroup = new THREE.Group();
    root.add(textGroup);

    const LAYERS = 18;
    const DEPTH_STEP = 0.036;
    let textGeo = new THREE.PlaneGeometry(textWidth, textHeight);
    const sideMats: THREE.MeshBasicMaterial[] = [];
    const sideMeshes: THREE.Mesh[] = [];

    for (let i = 0; i < LAYERS - 1; i += 1) {
      const f = i / (LAYERS - 1);
      const shade = 0.32 + f * 0.65;
      const mat = new THREE.MeshBasicMaterial({
        map: sideTex,
        color: new THREE.Color(shade, shade * 0.88, shade * 0.88),
        transparent: true,
        alphaTest: 0.08,
        depthWrite: true,
      });
      sideMats.push(mat);
      const mesh = new THREE.Mesh(textGeo, mat);
      mesh.position.z = -((LAYERS - 1 - i) * DEPTH_STEP);
      sideMeshes.push(mesh);
      textGroup.add(mesh);
    }

    const frontMat = new THREE.MeshBasicMaterial({
      map: frontTex,
      transparent: true,
      alphaTest: 0.05,
    });
    const frontMesh = new THREE.Mesh(textGeo, frontMat);
    textGroup.add(frontMesh);

    // Silhouette-masked cursor specular sheen strictly clipped to "redentia." letterforms
    const sheenUniforms = {
      uMap: { value: frontTex },
      uSheenX: { value: 0.5 },
      uOpacity: { value: 0.0 },
      uTint: { value: new THREE.Color(initialDark ? '#ffe4e6' : '#ffffff') },
    };
    const sheenMat = new THREE.ShaderMaterial({
      uniforms: sheenUniforms,
      transparent: true,
      depthWrite: false,
      vertexShader: `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        uniform sampler2D uMap;
        uniform float uSheenX;
        uniform float uOpacity;
        uniform vec3 uTint;
        varying vec2 vUv;
        void main() {
          float mask = texture2D(uMap, vUv).a;
          if (mask < 0.05) discard;
          // Diagonal studio specular sweep clipped cleanly to letter alpha
          float diag = vUv.x + (vUv.y - 0.5) * 0.22;
          float band = smoothstep(0.22, 0.0, abs(diag - uSheenX));
          float alpha = mask * band * uOpacity;
          gl_FragColor = vec4(uTint, alpha);
        }
      `,
    });
    const sheenMesh = new THREE.Mesh(textGeo, sheenMat);
    sheenMesh.position.z = 0.012;
    textGroup.add(sheenMesh);

    // Position the 3D logo seamlessly replacing the "C" at the left of "redentia."
    // Optical match: IBM Plex Sans ascender spans ~+0.83 to baseline ~-0.764 in textHeight=2.68 space
    let totalSpanW = 10;
    const layoutLockup = () => {
      const logoScale = 1.88;
      logoGroup.scale.setScalar(logoScale);
      const logoVisualW = logoScale * 0.884;
      // Pull left slightly to absorb texture padX (28/380*2.68 ≈ 0.197) for tight optical kerning
      const gap = -0.1;
      totalSpanW = logoVisualW + gap + textWidth;
      const leftEdge = -totalSpanW * 0.5;
      logoGroup.position.set(leftEdge + logoVisualW * 0.5, 0.032, 0.22);
      textGroup.position.set(leftEdge + logoVisualW + gap + textWidth * 0.5, 0, 0);
    };
    layoutLockup();

    const refreshWordmarkTextures = (nextTheme: ResolvedTheme) => {
      const next = createWordmarkTextures(nextTheme);
      const nextWidth = textHeight * next.aspect;
      if (Math.abs(nextWidth - textWidth) > 0.02) {
        textWidth = nextWidth;
        const nextGeo = new THREE.PlaneGeometry(nextWidth, textHeight);
        sideMeshes.forEach((m) => {
          m.geometry = nextGeo;
        });
        frontMesh.geometry = nextGeo;
        sheenMesh.geometry = nextGeo;
        textGeo.dispose();
        textGeo = nextGeo;
        layoutLockup();
      }
      frontMat.map = next.frontTex;
      frontMat.needsUpdate = true;
      sheenUniforms.uMap.value = next.frontTex;
      sheenUniforms.uTint.value.set(nextTheme === 'dark' ? '#ffe4e6' : '#ffffff');
      sideMats.forEach((m) => {
        m.map = next.sideTex;
        m.needsUpdate = true;
      });
      frontTex.dispose();
      sideTex.dispose();
      frontTex = next.frontTex;
      sideTex = next.sideTex;
      aspect = next.aspect;
    };

    // Re-bake once webfont IBM Plex Sans finishes loading so wordmark uses exact brand font
    let disposed = false;
    if (typeof document !== 'undefined' && document.fonts?.ready) {
      void document.fonts.ready.then(() => {
        if (!disposed) {
          refreshWordmarkTextures(themeRef.current);
          handleResize();
        }
      });
    }

    syncThemeRef.current = (next: ResolvedTheme) => {
      const isDark = next === 'dark';
      shellMat.color.set(isDark ? '#f4f4f1' : '#0b0b0e');
      shellMat.roughness = isDark ? 0.28 : 0.22;
      shellMat.metalness = isDark ? 0.35 : 0.65;
      coreMat.color.set(isDark ? '#ef4444' : '#dc2626');
      coreMat.emissive.set(isDark ? '#dc2626' : '#991b1b');
      coreMat.emissiveIntensity = isDark ? 0.32 : 0.18;
      refreshWordmarkTextures(next);
    };

    // Precisely fit the ENTIRE monumental lockup to fill the footer width cleanly
    const handleResize = () => {
      const rect = container.getBoundingClientRect();
      const w = Math.max(1, rect.width);
      const h = Math.max(1, rect.height);
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      const tanHalfFov = Math.tan(THREE.MathUtils.degToRad(camera.fov * 0.5));
      const fitH = (textHeight * 0.88) / (2 * tanHalfFov);
      const fitW = (totalSpanW * 1.03) / (2 * tanHalfFov * Math.max(0.45, camera.aspect));
      camera.position.z = Math.max(fitH, fitW);
      camera.updateProjectionMatrix();
    };
    handleResize();

    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(handleResize) : null;
    ro?.observe(container);
    if (!ro) window.addEventListener('resize', handleResize);

    let isVisible = true;
    const io =
      typeof IntersectionObserver !== 'undefined'
        ? new IntersectionObserver(
            (entries) => {
              isVisible = entries[0]?.isIntersecting ?? true;
            },
            { threshold: 0.02 }
          )
        : null;
    io?.observe(container);

    let targetRotX = 0.06;
    let targetRotY = -0.05;
    let curRotX = targetRotX;
    let curRotY = targetRotY;
    let hoverAmt = 0;
    let targetHover = 0;
    let clickPulse = 0;
    let pointerX = 0;

    const onPointerMove = (e: PointerEvent) => {
      if (e.pointerType !== 'mouse' || !isVisible) return;
      const rect = container.getBoundingClientRect();
      const nx = THREE.MathUtils.clamp(((e.clientX - rect.left) / Math.max(1, rect.width) - 0.5) * 2, -1.2, 1.2);
      const ny = THREE.MathUtils.clamp(((e.clientY - rect.top) / Math.max(1, rect.height) - 0.5) * 2, -1.2, 1.2);
      pointerX = nx;
      targetRotY = nx * 0.18;
      targetRotX = -ny * 0.22 + 0.05;
      // Dynamically glide the key specular light following cursor across the 3D beveled logo
      keyLight.position.set(nx * 6, -ny * 4 + 4, 9);
      const inside =
        e.clientX >= rect.left - 24 &&
        e.clientX <= rect.right + 24 &&
        e.clientY >= rect.top - 56 &&
        e.clientY <= rect.bottom + 56;
      targetHover = inside ? 1 : 0;
    };

    const onPointerDown = () => {
      clickPulse = 1;
    };

    const onLeave = () => {
      targetRotX = 0.06;
      targetRotY = -0.05;
      targetHover = 0;
    };

    window.addEventListener('pointermove', onPointerMove, { passive: true });
    container.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('mouseleave', onLeave);

    const reduceMotion =
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    const renderFrame = (t: number) => {
      hoverAmt += (targetHover - hoverAmt) * 0.085;
      clickPulse *= 0.9;

      const driftY = reduceMotion ? 0 : Math.sin(t * 0.52) * 0.03;
      const driftX = reduceMotion ? 0 : Math.cos(t * 0.38) * 0.02;

      curRotY += (targetRotY + driftY - curRotY) * 0.09;
      curRotX += (targetRotX + driftX - curRotX) * 0.09;

      root.rotation.y = curRotY;
      root.rotation.x = curRotX;

      const lift = 1 + hoverAmt * 0.022 + clickPulse * 0.035;
      root.scale.set(lift, lift, 1 + hoverAmt * 0.32 + clickPulse * 0.45);

      // Kinetic machined action: crimson directional core slides outward & forward on hover/click
      const slide = hoverAmt * 0.06 + clickPulse * 0.09;
      coreMesh.position.set(slide * 0.65, 0, slide * 1.45);
      coreMat.emissiveIntensity =
        (themeRef.current === 'dark' ? 0.32 : 0.18) + hoverAmt * 0.25 + clickPulse * 0.4;

      // Silhouette-masked cursor light sheen gliding strictly across "redentia."
      const sheenTargetU = THREE.MathUtils.clamp((pointerX + 1) * 0.5, 0, 1);
      sheenUniforms.uSheenX.value += (sheenTargetU - sheenUniforms.uSheenX.value) * 0.12;
      sheenUniforms.uOpacity.value =
        (themeRef.current === 'dark' ? 0.28 : 0.38) * hoverAmt + clickPulse * 0.32;

      renderer.render(scene, camera);
    };

    renderFrame(0.6);

    let rafId = 0;
    let lastTime = performance.now();
    let elapsed = 0.6;
    const onVisibility = () => {
      lastTime = performance.now();
    };
    document.addEventListener('visibilitychange', onVisibility);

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
    }

    return () => {
      disposed = true;
      window.cancelAnimationFrame(rafId);
      syncThemeRef.current = null;
      document.removeEventListener('visibilitychange', onVisibility);
      ro?.disconnect();
      if (!ro) window.removeEventListener('resize', handleResize);
      io?.disconnect();
      window.removeEventListener('pointermove', onPointerMove);
      container.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('mouseleave', onLeave);
      shellGeo.dispose();
      coreGeo.dispose();
      shellMat.dispose();
      coreMat.dispose();
      textGeo.dispose();
      sideMats.forEach((m) => m.dispose());
      frontMat.dispose();
      sheenMat.dispose();
      frontTex.dispose();
      sideTex.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, [webglFailed]);

  if (webglFailed) {
    return (
      <div
        aria-label="Credentia"
        role="img"
        className="select-none overflow-hidden pt-1 pb-12 sm:pb-2 flex items-center justify-center sm:justify-start gap-1 text-[clamp(3.1rem,17vw,13rem)] font-semibold leading-[0.88] tracking-[-0.06em]"
      >
        <BrandMark className="w-[0.78em] h-[0.78em] shrink-0 text-ink" title="" />
        <span className="footer-wordmark">redentia.</span>
      </div>
    );
  }

  return (
    <div
      ref={containerRef}
      aria-label="Credentia"
      role="img"
      className="w-full h-[clamp(5.6rem,18vw,15.5rem)] select-none cursor-pointer mb-10 sm:mb-2 touch-pan-y"
    />
  );
};

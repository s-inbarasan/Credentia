import * as THREE from 'three';
import type { ResolvedTheme } from '../../../../context/ThemeContext';
import type { ShowcaseController, ShowcasePalette } from '../types';

/** Deterministic seeded PRNG so procedural textures look identical across sessions. */
function makeRng(seedStart: number) {
  let seed = seedStart;
  return () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };
}

/**
 * High-resolution 1024×1024 procedural photographic iris texture:
 * feathered obsidian limbus, layered multi-tone crimson/slate/silver stroma fibers,
 * organic iris crypts, scalloped collarette ring, contraction furrows, and soft
 * baked upper-lid shadow across the top crescent.
 */
function createIrisTexture(theme: ResolvedTheme): THREE.CanvasTexture {
  const size = 1024;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return new THREE.CanvasTexture(canvas);

  const cx = size / 2;
  const cy = size / 2;
  const rOuter = size * 0.49;
  const isDark = theme === 'dark';
  const rand = makeRng(9041);

  ctx.clearRect(0, 0, size, size);

  const base = ctx.createRadialGradient(cx, cy, rOuter * 0.12, cx, cy, rOuter);
  if (isDark) {
    base.addColorStop(0.0, '#020203');
    base.addColorStop(0.24, '#240709');
    base.addColorStop(0.36, '#991b1b');
    base.addColorStop(0.49, '#dc2626');
    base.addColorStop(0.62, '#523438');
    base.addColorStop(0.76, '#2e2e36');
    base.addColorStop(0.9, '#111115');
    base.addColorStop(1.0, '#070709');
  } else {
    base.addColorStop(0.0, '#020203');
    base.addColorStop(0.25, '#3b080c');
    base.addColorStop(0.37, '#991b1b');
    base.addColorStop(0.48, '#c81e2b');
    base.addColorStop(0.61, '#4b3034');
    base.addColorStop(0.76, '#2a2a31');
    base.addColorStop(0.9, '#101014');
    base.addColorStop(1.0, '#08080a');
  }
  ctx.fillStyle = base;
  ctx.beginPath();
  ctx.arc(cx, cy, rOuter, 0, Math.PI * 2);
  ctx.fill();

  // Concentric contraction furrows in outer third
  for (let ring = 0; ring < 5; ring += 1) {
    const r = rOuter * (0.64 + ring * 0.055);
    ctx.strokeStyle = `rgba(0,0,0,${0.14 + ring * 0.03})`;
    ctx.lineWidth = 2.5 + rand() * 3.5;
    ctx.beginPath();
    for (let i = 0; i <= 140; i += 1) {
      const a = (i / 140) * Math.PI * 2;
      const dr = Math.sin(a * 9 + ring * 1.4) * 5 + Math.cos(a * 17 - ring) * 3;
      const px = cx + Math.cos(a) * (r + dr);
      const py = cy + Math.sin(a) * (r + dr);
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.stroke();
  }

  // Deep organic dark stroma fibers
  for (let i = 0; i < 620; i += 1) {
    const a = (i / 620) * Math.PI * 2 + (rand() - 0.5) * 0.015;
    const inner = rOuter * (0.2 + rand() * 0.14);
    const outer = rOuter * (0.76 + rand() * 0.2);
    const bend = (rand() - 0.5) * 0.055;
    ctx.strokeStyle = `rgba(5,5,7,${0.28 + rand() * 0.42})`;
    ctx.lineWidth = 1.4 + rand() * 3.6;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * inner, cy + Math.sin(a) * inner);
    ctx.quadraticCurveTo(
      cx + Math.cos(a + bend) * ((inner + outer) * 0.5),
      cy + Math.sin(a + bend) * ((inner + outer) * 0.5),
      cx + Math.cos(a + bend * 0.35) * outer,
      cy + Math.sin(a + bend * 0.35) * outer
    );
    ctx.stroke();
  }

  // Organic iris crypts (almond dark lacunae pockets)
  for (let i = 0; i < 42; i += 1) {
    const a = rand() * Math.PI * 2;
    const r = rOuter * (0.38 + rand() * 0.34);
    const rx = 5 + rand() * 14;
    const ry = 18 + rand() * 44;
    ctx.save();
    ctx.translate(cx + Math.cos(a) * r, cy + Math.sin(a) * r);
    ctx.rotate(a + Math.PI / 2);
    ctx.fillStyle = `rgba(4,4,6,${0.32 + rand() * 0.38})`;
    ctx.beginPath();
    ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // Mid-layer crimson & silver-graphite radial stroma filaments
  for (let i = 0; i < 900; i += 1) {
    const a = rand() * Math.PI * 2;
    const inner = rOuter * (0.24 + rand() * 0.16);
    const outer = rOuter * (0.58 + rand() * 0.34);
    const bend = (rand() - 0.5) * 0.048;
    const t = rand();

    if (t > 0.62) {
      ctx.strokeStyle = isDark
        ? `rgba(239, 68, 68, ${0.22 + rand() * 0.38})`
        : `rgba(220, 38, 38, ${0.2 + rand() * 0.36})`;
    } else if (t > 0.25) {
      ctx.strokeStyle = `rgba(228, 228, 232, ${0.12 + rand() * 0.24})`;
    } else {
      ctx.strokeStyle = `rgba(248, 113, 113, ${0.14 + rand() * 0.22})`;
    }

    ctx.lineWidth = 0.8 + rand() * 2.2;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * inner, cy + Math.sin(a) * inner);
    ctx.quadraticCurveTo(
      cx + Math.cos(a + bend) * ((inner + outer) * 0.53),
      cy + Math.sin(a + bend) * ((inner + outer) * 0.53),
      cx + Math.cos(a + bend * 0.3) * outer,
      cy + Math.sin(a + bend * 0.3) * outer
    );
    ctx.stroke();
  }

  // Scalloped luminous collarette ring
  ctx.strokeStyle = isDark ? 'rgba(248, 113, 113, 0.58)' : 'rgba(239, 68, 68, 0.52)';
  ctx.lineWidth = 3.0;
  ctx.beginPath();
  for (let i = 0; i <= 180; i += 1) {
    const a = (i / 180) * Math.PI * 2;
    const r =
      rOuter *
      (0.42 + Math.sin(a * 13) * 0.018 + Math.cos(a * 7) * 0.014 + Math.sin(a * 23) * 0.008);
    if (i === 0) ctx.moveTo(cx + Math.cos(a) * r, cy + Math.sin(a) * r);
    else ctx.lineTo(cx + Math.cos(a) * r, cy + Math.sin(a) * r);
  }
  ctx.closePath();
  ctx.stroke();

  // Inner soft pupil collar shading
  const pupShade = ctx.createRadialGradient(cx, cy, rOuter * 0.16, cx, cy, rOuter * 0.34);
  pupShade.addColorStop(0.0, 'rgba(0,0,0,1)');
  pupShade.addColorStop(0.55, 'rgba(0,0,0,0.45)');
  pupShade.addColorStop(1.0, 'rgba(0,0,0,0)');
  ctx.fillStyle = pupShade;
  ctx.beginPath();
  ctx.arc(cx, cy, rOuter * 0.34, 0, Math.PI * 2);
  ctx.fill();

  // Soft dark limbus border
  const limbus = ctx.createRadialGradient(cx, cy, rOuter * 0.74, cx, cy, rOuter);
  limbus.addColorStop(0.0, 'rgba(0,0,0,0)');
  limbus.addColorStop(0.6, 'rgba(8,8,10,0.58)');
  limbus.addColorStop(1.0, 'rgba(5,5,7,0.96)');
  ctx.fillStyle = limbus;
  ctx.beginPath();
  ctx.arc(cx, cy, rOuter, 0, Math.PI * 2);
  ctx.fill();

  // Subtle baked upper-eyelid shadow across top crescent of iris
  const lidShadow = ctx.createLinearGradient(0, cy - rOuter, 0, cy + rOuter * 0.12);
  lidShadow.addColorStop(0.0, 'rgba(0,0,0,0.58)');
  lidShadow.addColorStop(0.45, 'rgba(0,0,0,0.14)');
  lidShadow.addColorStop(1.0, 'rgba(0,0,0,0)');
  ctx.fillStyle = lidShadow;
  ctx.beginPath();
  ctx.arc(cx, cy, rOuter, 0, Math.PI * 2);
  ctx.fill();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

/**
 * Clean porcelain-ivory sclera texture with zero blotches, zero wireframe grids,
 * subtle inner-corner warmth, and whisper-faint peripheral micro-capillaries.
 */
function createScleraTexture(theme: ResolvedTheme): THREE.CanvasTexture {
  const w = 512;
  const h = 512;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) return new THREE.CanvasTexture(canvas);

  const isDark = theme === 'dark';
  ctx.fillStyle = isDark ? '#d8d8d4' : '#f7f6f2';
  ctx.fillRect(0, 0, w, h);

  // Subtle soft vignette shadow far back toward the outer socket rim
  const shadeGrad = ctx.createLinearGradient(0, 0, 0, h);
  shadeGrad.addColorStop(0.0, isDark ? 'rgba(22,22,26,0.42)' : 'rgba(130,126,120,0.18)');
  shadeGrad.addColorStop(0.32, isDark ? 'rgba(140,128,128,0.08)' : 'rgba(180,165,165,0.05)');
  shadeGrad.addColorStop(0.6, 'rgba(0,0,0,0)');
  shadeGrad.addColorStop(1.0, 'rgba(0,0,0,0)');
  ctx.fillStyle = shadeGrad;
  ctx.fillRect(0, 0, w, h);

  // Delicate faint peripheral capillaries only far near the socket edges
  const rand = makeRng(6113);
  ctx.lineCap = 'round';
  for (let i = 0; i < 20; i += 1) {
    let x = rand() * w;
    let y = h * (0.04 + rand() * 0.16);
    ctx.strokeStyle = isDark
      ? `rgba(170, 50, 56, ${0.11 + rand() * 0.1})`
      : `rgba(185, 58, 62, ${0.07 + rand() * 0.08})`;
    ctx.lineWidth = 0.6 + rand() * 0.8;
    ctx.beginPath();
    ctx.moveTo(x, y);
    for (let s = 0; s < 5; s += 1) {
      x += (rand() - 0.5) * 24;
      y += 12 + rand() * 16;
      if (y > h * 0.34) break;
      ctx.lineTo(x, y);
    }
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

/**
 * Curved studio softbox reflection texture mapped onto the outer cornea dome.
 */
function createCorneaReflectionTexture(): THREE.CanvasTexture {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return new THREE.CanvasTexture(canvas);

  ctx.clearRect(0, 0, size, size);

  ctx.save();
  ctx.translate(size * 0.62, size * 0.36);
  ctx.rotate(-0.42);
  const g1 = ctx.createLinearGradient(-46, -34, 46, 34);
  g1.addColorStop(0.0, 'rgba(255,255,255,0.95)');
  g1.addColorStop(0.65, 'rgba(255,255,255,0.72)');
  g1.addColorStop(1.0, 'rgba(255,255,255,0.08)');
  ctx.fillStyle = g1;
  ctx.beginPath();
  ctx.roundRect(-48, -32, 96, 64, 18);
  ctx.fill();
  ctx.restore();

  ctx.save();
  ctx.strokeStyle = 'rgba(255,255,255,0.42)';
  ctx.lineWidth = 10;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.arc(size * 0.5, size * 0.5, size * 0.31, Math.PI * 0.66, Math.PI * 1.04);
  ctx.stroke();
  ctx.restore();

  const g2 = ctx.createRadialGradient(
    size * 0.35,
    size * 0.61,
    1,
    size * 0.35,
    size * 0.61,
    16
  );
  g2.addColorStop(0.0, 'rgba(255,255,255,0.92)');
  g2.addColorStop(1.0, 'rgba(255,255,255,0)');
  ctx.fillStyle = g2;
  ctx.beginPath();
  ctx.arc(size * 0.35, size * 0.61, 16, 0, Math.PI * 2);
  ctx.fill();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Compute anatomical almond eyelid opening point for u ∈ [-1, 1].
 */
function lidRimPoint(
  u: number,
  isUpper: boolean,
  openFactor: number,
  gazeYOffset: number,
  out: THREE.Vector3
): THREE.Vector3 {
  const halfW = 1.44;
  const x = u * halfW;
  const baseArch = Math.pow(Math.max(0, 1 - u * u), 0.72);
  const asym = isUpper ? 1 - u * 0.12 : 1 + u * 0.1;
  const canthusTilt = u * 0.055;
  const height = isUpper ? 0.76 * openFactor : -0.58 * (0.48 + openFactor * 0.52);
  const y = height * baseArch * asym + canthusTilt + gazeYOffset * baseArch;
  const blinkLift = (1 - openFactor) * 0.16;
  const rSq = (1.58 + blinkLift) ** 2 - Math.min(2.25, x * x * 0.8 + y * y * 0.8);
  const z = Math.sqrt(Math.max(0.28, rSq));
  return out.set(x, y, z);
}

/**
 * Reusable gracefully curved & needle-tapered eyelash geometry.
 */
function createCurvedLashGeometry(): THREE.BufferGeometry {
  const curve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(0.01, 0.08, 0.14),
    new THREE.Vector3(0.025, 0.24, 0.22),
    new THREE.Vector3(0.04, 0.44, 0.2),
  ]);
  const radialSegs = 6;
  const tubularSegs = 10;
  const geo = new THREE.TubeGeometry(curve, tubularSegs, 0.018, radialSegs, false);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const center = new THREE.Vector3();

  for (let i = 0; i <= tubularSegs; i += 1) {
    const t = i / tubularSegs;
    curve.getPointAt(t, center);
    // Keep tip thick enough (0.18 floor) to eliminate thin-pixel shimmering/dashing on 1x displays
    const scale = Math.max(0.18, Math.pow(1 - t, 1.15));
    for (let j = 0; j <= radialSegs; j += 1) {
      const idx = i * (radialSegs + 1) + j;
      pos.setXYZ(
        idx,
        center.x + (pos.getX(idx) - center.x) * scale,
        center.y + (pos.getY(idx) - center.y) * scale,
        center.z + (pos.getZ(idx) - center.z) * scale
      );
    }
  }
  geo.computeVertexNormals();
  return geo;
}

/**
 * Build a smoothly tapered ribbon-tube geometry along a curve (thick in the middle,
 * gracefully tapering to crisp razor-fine points at both eye corners — ZERO blunt ends!).
 */
function buildTaperedRimGeometry(
  curve: THREE.CatmullRomCurve3,
  tubularSegs: number,
  maxRadius: number
): THREE.TubeGeometry {
  const radialSegs = 10;
  const geo = new THREE.TubeGeometry(curve, tubularSegs, maxRadius, radialSegs, false);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const center = new THREE.Vector3();

  for (let i = 0; i <= tubularSegs; i += 1) {
    const t = i / tubularSegs;
    curve.getPointAt(t, center);
    const taper = Math.pow(Math.max(0.05, Math.sin(t * Math.PI)), 0.52);
    for (let j = 0; j <= radialSegs; j += 1) {
      const idx = i * (radialSegs + 1) + j;
      pos.setXYZ(
        idx,
        center.x + (pos.getX(idx) - center.x) * taper,
        center.y + (pos.getY(idx) - center.y) * taper,
        center.z + (pos.getZ(idx) - center.z) * taper
      );
    }
  }
  geo.computeVertexNormals();
  return geo;
}

/**
 * Allocate an invisible depth-cloak BufferGeometry that clips the eyeball cleanly
 * to the exact almond opening on a 100% transparent canvas — ZERO fake skin egg,
 * ZERO flat bottom crop, ZERO horizontal corner seam!
 */
function createDepthMaskGeometry(uSegs: number, vSegs: number): THREE.BufferGeometry {
  const vertCount = (uSegs + 1) * (vSegs + 1);
  const positions = new Float32Array(vertCount * 3);
  const indices: number[] = [];

  for (let iv = 0; iv < vSegs; iv += 1) {
    for (let iu = 0; iu < uSegs; iu += 1) {
      const a = iv * (uSegs + 1) + iu;
      const b = a + 1;
      const c = a + (uSegs + 1);
      const d = c + 1;
      indices.push(a, b, d, a, d, c);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setIndex(indices);
  return geo;
}

/**
 * 01 / Files & Media:
 * Pure, frameless, razor-clean 3D sculptural human eye suspended directly in open space.
 * An invisible depth cloak masks the eyeball cleanly to the exact blinking almond aperture
 * (zero beige skin oval, zero flat bottom clip, zero corner seam, zero fake eyebrow spikes,
 * zero broken red arcs), paired with a 1024px crimson-obsidian iris, velvety jet-black
 * dilating pupil, curved softbox-reflected cornea, gracefully curved tapered eyelashes,
 * tapered almond lid margins, delicate inner tear corner, minimal horizontal viewfinder
 * brackets, natural blinking, gaze-coupled lid movement, and full cursor + click reactivity.
 */
export function buildMediaApertureScene(initialPalette: ShowcasePalette): ShowcaseController {
  const root = new THREE.Group();
  root.position.set(0, 0.14, 0);

  const initialTheme: ResolvedTheme = initialPalette.base === '#202026' ? 'dark' : 'light';

  // Invisible depth-only almond aperture cloak (masks eyeball cleanly onto transparent canvas!)
  const U_SEGS = 44;
  const V_SEGS = 6;
  const upperMaskGeo = createDepthMaskGeometry(U_SEGS, V_SEGS);
  const lowerMaskGeo = createDepthMaskGeometry(U_SEGS, V_SEGS);
  const depthMaskMat = new THREE.MeshBasicMaterial({
    colorWrite: false,
    depthWrite: true,
    side: THREE.DoubleSide,
  });
  const upperMaskMesh = new THREE.Mesh(upperMaskGeo, depthMaskMat);
  const lowerMaskMesh = new THREE.Mesh(lowerMaskGeo, depthMaskMat);
  upperMaskMesh.renderOrder = 0;
  lowerMaskMesh.renderOrder = 0;
  root.add(upperMaskMesh, lowerMaskMesh);

  // Pivoting eyeball assembly (rendered AFTER the depth cloak so outside-almond pixels are clipped cleanly)
  const eyeBall = new THREE.Group();
  root.add(eyeBall);

  const scleraRadius = 1.54;
  const limbusTheta = Math.asin(0.64 / scleraRadius);
  let scleraTex = createScleraTexture(initialTheme);
  const scleraGeo = new THREE.SphereGeometry(
    scleraRadius,
    56,
    40,
    0,
    Math.PI * 2,
    limbusTheta,
    Math.PI - limbusTheta
  );
  scleraGeo.rotateX(Math.PI / 2);
  const scleraMat = new THREE.MeshStandardMaterial({
    map: scleraTex,
    roughness: 0.78, // Matte velvety falloff prevents harsh flashlight specular hotspot on white sclera
    metalness: 0.0,
    side: THREE.DoubleSide,
  });
  const scleraMesh = new THREE.Mesh(scleraGeo, scleraMat);
  scleraMesh.renderOrder = 1;
  eyeBall.add(scleraMesh);

  // High-res 1024×1024 procedural iris (MeshBasicMaterial keeps deep obsidian blacks & glowing ruby fibers!)
  let irisTex = createIrisTexture(initialTheme);
  const irisGeo = new THREE.CircleGeometry(0.675, 72);
  const irisMat = new THREE.MeshBasicMaterial({
    map: irisTex,
    toneMapped: false,
  });
  const irisMesh = new THREE.Mesh(irisGeo, irisMat);
  irisMesh.position.z = 1.385;
  irisMesh.renderOrder = 1;
  eyeBall.add(irisMesh);

  // Crisp feathered limbal ring
  const limbalGeo = new THREE.TorusGeometry(0.65, 0.024, 12, 72);
  const limbalMat = new THREE.MeshBasicMaterial({
    color: 0x09090b,
    transparent: true,
    opacity: 0.88,
  });
  const limbalMesh = new THREE.Mesh(limbalGeo, limbalMat);
  limbalMesh.position.z = 1.4;
  limbalMesh.renderOrder = 2;
  eyeBall.add(limbalMesh);

  // Velvety pure jet-black dilating pupil
  const pupilGeo = new THREE.CircleGeometry(0.22, 48);
  const pupilMat = new THREE.MeshBasicMaterial({
    color: 0x020203,
    toneMapped: false,
  });
  const pupilMesh = new THREE.Mesh(pupilGeo, pupilMat);
  pupilMesh.position.z = 1.404;
  pupilMesh.renderOrder = 2;
  eyeBall.add(pupilMesh);

  // Glossy wet bulging cornea dome (flushed cleanly onto limbal rim)
  const corneaGeo = new THREE.SphereGeometry(0.84, 48, 32, 0, Math.PI * 2, 0, 0.87);
  const corneaMat = new THREE.MeshPhysicalMaterial({
    color: 0xffffff,
    transparent: true,
    opacity: 0.14,
    roughness: 0.03,
    metalness: 0.04,
    clearcoat: 1.0,
    clearcoatRoughness: 0.02,
    depthWrite: false,
  });
  const corneaMesh = new THREE.Mesh(corneaGeo, corneaMat);
  corneaMesh.rotation.x = Math.PI / 2;
  corneaMesh.position.z = 0.86;
  corneaMesh.renderOrder = 3;
  eyeBall.add(corneaMesh);

  // Curved studio softbox window reflection
  const reflTex = createCorneaReflectionTexture();
  const reflGeo = new THREE.SphereGeometry(0.855, 40, 28, 0, Math.PI * 2, 0, 0.72);
  const rPos = reflGeo.attributes.position as THREE.BufferAttribute;
  const rUv = reflGeo.attributes.uv as THREE.BufferAttribute;
  for (let i = 0; i < rPos.count; i += 1) {
    rUv.setXY(i, 0.5 + rPos.getX(i) * 0.82, 0.5 - rPos.getZ(i) * 0.82);
  }
  const reflMat = new THREE.MeshBasicMaterial({
    map: reflTex,
    transparent: true,
    opacity: 0.88,
    depthWrite: false,
  });
  const reflMesh = new THREE.Mesh(reflGeo, reflMat);
  reflMesh.rotation.x = Math.PI / 2;
  reflMesh.position.z = 0.865;
  reflMesh.renderOrder = 4;
  eyeBall.add(reflMesh);

  // Tapered sculptural upper lashline & subtle lower waterline (razor-sharp meeting at corners!)
  const upperRimMat = new THREE.MeshStandardMaterial({
    color: initialTheme === 'dark' ? '#e4e4e7' : '#111114',
    roughness: 0.3,
    metalness: 0.25,
  });
  const lowerRimMat = new THREE.MeshStandardMaterial({
    color: initialTheme === 'dark' ? '#71717a' : '#27272c',
    roughness: 0.38,
    metalness: 0.18,
  });
  const creaseMat = new THREE.LineBasicMaterial({
    color: initialTheme === 'dark' ? '#52525b' : '#a1a1aa',
    transparent: true,
    opacity: 0.24,
  });

  const seedCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-1, 0, 1),
    new THREE.Vector3(0, 0.5, 1.5),
    new THREE.Vector3(1, 0, 1),
  ]);
  let upperRimGeo = buildTaperedRimGeometry(seedCurve, 44, 0.042);
  let lowerRimGeo = buildTaperedRimGeometry(seedCurve, 44, 0.022);
  const upperRimMesh = new THREE.Mesh(upperRimGeo, upperRimMat);
  const lowerRimMesh = new THREE.Mesh(lowerRimGeo, lowerRimMat);
  upperRimMesh.renderOrder = 5;
  lowerRimMesh.renderOrder = 5;
  root.add(upperRimMesh, lowerRimMesh);

  // Whisper-thin delicate upper eyelid crease contour (echoes lid arch cleanly above lash tips? No, sits cleanly at skin fold)
  let upperCreaseGeo = new THREE.BufferGeometry().setFromPoints([
    new THREE.Vector3(-1, 0.2, 1),
    new THREE.Vector3(0, 1, 1),
    new THREE.Vector3(1, 0.2, 1),
  ]);
  const upperCrease = new THREE.Line(upperCreaseGeo, creaseMat);
  upperCrease.renderOrder = 5;
  root.add(upperCrease);

  // Soft baked upper-lid drop shadow strictly hugging INSIDE the almond eye opening (never leaks outside!)
  const lidShadowCanvas = document.createElement('canvas');
  lidShadowCanvas.width = 64;
  lidShadowCanvas.height = 128;
  const lsCtx = lidShadowCanvas.getContext('2d');
  if (lsCtx) {
    // flipY=true: canvas bottom (y=128) is v=0 (upper rim, dark) → top (y=0) is v=1 (transparent fade)
    const sg = lsCtx.createLinearGradient(0, 128, 0, 0);
    sg.addColorStop(0.0, 'rgba(0,0,0,0.46)');
    sg.addColorStop(0.32, 'rgba(0,0,0,0.18)');
    sg.addColorStop(0.7, 'rgba(0,0,0,0.03)');
    sg.addColorStop(1.0, 'rgba(0,0,0,0)');
    lsCtx.fillStyle = sg;
    lsCtx.fillRect(0, 0, 64, 128);
  }
  const lidShadowTex = new THREE.CanvasTexture(lidShadowCanvas);
  const SHADOW_SEGS = 28;
  const shadowVerts = new Float32Array((SHADOW_SEGS + 1) * 2 * 3);
  const shadowUvs = new Float32Array((SHADOW_SEGS + 1) * 2 * 2);
  const shadowIdx: number[] = [];
  for (let i = 0; i <= SHADOW_SEGS; i += 1) {
    const u = i / SHADOW_SEGS;
    shadowUvs[i * 2] = u;
    shadowUvs[i * 2 + 1] = 0;
    const j = i + SHADOW_SEGS + 1;
    shadowUvs[j * 2] = u;
    shadowUvs[j * 2 + 1] = 1;
    if (i < SHADOW_SEGS) {
      shadowIdx.push(i, i + 1, j + 1, i, j + 1, j);
    }
  }
  const lidShadowGeo = new THREE.BufferGeometry();
  lidShadowGeo.setAttribute('position', new THREE.BufferAttribute(shadowVerts, 3));
  lidShadowGeo.setAttribute('uv', new THREE.BufferAttribute(shadowUvs, 2));
  lidShadowGeo.setIndex(shadowIdx);
  const lidShadowMat = new THREE.MeshBasicMaterial({
    map: lidShadowTex,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const lidShadowMesh = new THREE.Mesh(lidShadowGeo, lidShadowMat);
  lidShadowMesh.renderOrder = 4;
  root.add(lidShadowMesh);

  // Recessed soft rose-crimson inner lacrimal corner tucked seamlessly inside the corner seam
  const caruncleGeo = new THREE.SphereGeometry(0.075, 14, 12);
  caruncleGeo.scale(1.15, 0.58, 0.36);
  const caruncleMat = new THREE.MeshStandardMaterial({
    color: initialTheme === 'dark' ? '#7f1d1d' : '#9f3c42',
    roughness: 0.45,
    metalness: 0.0,
  });
  const caruncle = new THREE.Mesh(caruncleGeo, caruncleMat);
  caruncle.position.set(-1.31, -0.048, 0.88);
  caruncle.rotation.y = -0.35;
  caruncle.renderOrder = 2;
  root.add(caruncle);

  // Graceful curved tapered eyelashes (upper + fine shorter lower)
  const UPPER_LASHES = 46;
  const LOWER_LASHES = 24;
  const curvedLashGeo = createCurvedLashGeometry();
  const lashMat = new THREE.MeshStandardMaterial({
    color: initialTheme === 'dark' ? '#e4e4e7' : '#0f0f12',
    roughness: 0.48,
    metalness: 0.1,
  });
  const upperLashMesh = new THREE.InstancedMesh(curvedLashGeo, lashMat, UPPER_LASHES);
  const lowerLashMesh = new THREE.InstancedMesh(curvedLashGeo, lashMat, LOWER_LASHES);
  upperLashMesh.renderOrder = 6;
  lowerLashMesh.renderOrder = 6;
  root.add(upperLashMesh, lowerLashMesh);

  // Clean minimal horizontal optical viewfinder brackets (depthTest: false so mask NEVER clips them!)
  const bracketGeo = new THREE.TorusGeometry(2.04, 0.011, 8, 48, 0.56);
  const bracketMat = new THREE.MeshBasicMaterial({
    color: initialPalette.line,
    transparent: true,
    opacity: initialTheme === 'dark' ? 0.52 : 0.62,
    depthTest: false,
    depthWrite: false,
  });
  const rightBracket = new THREE.Mesh(bracketGeo, bracketMat);
  rightBracket.rotation.z = -0.28;
  rightBracket.position.z = 1.1;
  rightBracket.renderOrder = 7;
  root.add(rightBracket);

  const leftBracket = new THREE.Mesh(bracketGeo, bracketMat);
  leftBracket.rotation.z = Math.PI - 0.28;
  leftBracket.position.z = 1.1;
  leftBracket.renderOrder = 7;
  root.add(leftBracket);

  const BRACKET_TICKS = 14;
  const bTickGeo = new THREE.BoxGeometry(0.068, 0.014, 0.012);
  const bTickMat = new THREE.MeshBasicMaterial({
    color: initialPalette.dot,
    transparent: true,
    opacity: initialTheme === 'dark' ? 0.65 : 0.72,
    depthTest: false,
    depthWrite: false,
  });
  const bTickMesh = new THREE.InstancedMesh(bTickGeo, bTickMat, BRACKET_TICKS);
  bTickMesh.position.z = 1.1;
  bTickMesh.renderOrder = 7;
  root.add(bTickMesh);

  // Subtle tiny crimson focus center-pip sitting cleanly on the horizontal midline of each bracket
  const pipGeo = new THREE.BoxGeometry(0.115, 0.024, 0.018);
  const pipMat = new THREE.MeshBasicMaterial({
    color: initialPalette.accent,
    depthTest: false,
    depthWrite: false,
  });
  const pipLeft = new THREE.Mesh(pipGeo, pipMat);
  pipLeft.position.set(-2.14, 0, 1.1);
  pipLeft.renderOrder = 8;
  const pipRight = new THREE.Mesh(pipGeo, pipMat);
  pipRight.position.set(2.14, 0, 1.1);
  pipRight.renderOrder = 8;
  root.add(pipLeft, pipRight);

  // Pre-allocated math helpers
  const dummy = new THREE.Object3D();
  const tmpPt = new THREE.Vector3();
  const rand = makeRng(2417);

  const uLashSeeds = Array.from({ length: UPPER_LASHES }, () => ({
    lenVar: 0.8 + rand() * 0.42,
    yawVar: (rand() - 0.5) * 0.22,
    pitchVar: (rand() - 0.5) * 0.12,
  }));
  const lLashSeeds = Array.from({ length: LOWER_LASHES }, () => ({
    lenVar: 0.72 + rand() * 0.36,
    yawVar: (rand() - 0.5) * 0.18,
  }));

  /** Update the invisible depth cloak around the exact blinking almond aperture. */
  const updateDepthMask = (
    geo: THREE.BufferGeometry,
    isUpper: boolean,
    openFactor: number,
    gazeYOffset: number
  ) => {
    const pos = geo.attributes.position as THREE.BufferAttribute;
    const sign = isUpper ? 1 : -1;

    for (let iv = 0; iv <= V_SEGS; iv += 1) {
      const v = iv / V_SEGS;
      const expandX = 1.0 + v * 0.95;
      const expandY = v * 1.85;

      for (let iu = 0; iu <= U_SEGS; iu += 1) {
        const u = (iu / U_SEGS) * 2 - 1;
        lidRimPoint(u, isUpper, openFactor, gazeYOffset, tmpPt);
        const x = tmpPt.x * expandX;
        const cornerMask = Math.pow(Math.max(0, 1 - u * u), 0.35);
        const y = tmpPt.y + sign * expandY * cornerMask;
        // Sit just outside the eyeball (masks 100% of sclera) and behind the curved eyelashes
        const z = tmpPt.z - v * 0.04;
        pos.setXYZ(iv * (U_SEGS + 1) + iu, x, y, z);
      }
    }
    pos.needsUpdate = true;
  };

  const populateBracketTicks = () => {
    for (let i = 0; i < BRACKET_TICKS; i += 1) {
      const side = i < BRACKET_TICKS / 2 ? 1 : -1;
      const local = i % (BRACKET_TICKS / 2);
      const a = -0.25 + (local / (BRACKET_TICKS / 2 - 1)) * 0.5 + (side === -1 ? Math.PI : 0);
      const isMid = local === 3;
      const r = 2.13;
      dummy.position.set(Math.cos(a) * r, Math.sin(a) * r, 0);
      dummy.rotation.set(0, 0, a);
      dummy.scale.set(isMid ? 1.5 : 1, isMid ? 1.3 : 1, 1);
      dummy.updateMatrix();
      bTickMesh.setMatrixAt(i, dummy.matrix);
    }
    bTickMesh.instanceMatrix.needsUpdate = true;
  };
  populateBracketTicks();

  const updateLidsAndLashes = (openFactor: number, gazeYOffset: number) => {
    updateDepthMask(upperMaskGeo, true, openFactor, gazeYOffset);
    updateDepthMask(lowerMaskGeo, false, openFactor, gazeYOffset);

    const uPts: THREE.Vector3[] = [];
    const lPts: THREE.Vector3[] = [];
    const cPts: THREE.Vector3[] = [];

    for (let i = 0; i <= 28; i += 1) {
      const u = (i / 28) * 2 - 1;
      const pu = new THREE.Vector3();
      const pl = new THREE.Vector3();
      lidRimPoint(u, true, openFactor, gazeYOffset, pu);
      lidRimPoint(u, false, openFactor, gazeYOffset, pl);
      pu.z += 0.02;
      pl.z += 0.015;
      uPts.push(pu);
      lPts.push(pl);

      // Whisper-thin outer eyelid contour floating cleanly above the lash arch (never slices lashes)
      if (i >= 4 && i <= 24) {
        const archLift = 0.62 * Math.pow(Math.max(0, 1 - u * u), 0.72) * openFactor;
        cPts.push(new THREE.Vector3(pu.x * 1.04, pu.y + archLift, pu.z - 0.04));
      }
    }

    // Update curved upper-lid drop shadow strictly inside the almond opening
    const sPos = lidShadowGeo.attributes.position as THREE.BufferAttribute;
    const pDrop = new THREE.Vector3();
    for (let i = 0; i <= SHADOW_SEGS; i += 1) {
      const u = (i / SHADOW_SEGS) * 2 - 1;
      lidRimPoint(u, true, openFactor, gazeYOffset, pDrop);
      sPos.setXYZ(i, pDrop.x, pDrop.y, pDrop.z + 0.008);
      const dropY = 0.42 * Math.pow(Math.max(0, 1 - u * u), 0.72) * openFactor;
      const ly = pDrop.y - dropY;
      const lz = Math.sqrt(Math.max(0.28, 1.56 ** 2 - Math.min(2.2, pDrop.x * pDrop.x * 0.8 + ly * ly * 0.8)));
      sPos.setXYZ(i + SHADOW_SEGS + 1, pDrop.x, ly, lz + 0.008);
    }
    sPos.needsUpdate = true;

    const upperCurve = new THREE.CatmullRomCurve3(uPts);
    const lowerCurve = new THREE.CatmullRomCurve3(lPts);

    const nextUpperRim = buildTaperedRimGeometry(upperCurve, 44, 0.042);
    upperRimMesh.geometry.dispose();
    upperRimMesh.geometry = nextUpperRim;
    upperRimGeo = nextUpperRim;

    const nextLowerRim = buildTaperedRimGeometry(lowerCurve, 44, 0.022);
    lowerRimMesh.geometry.dispose();
    lowerRimMesh.geometry = nextLowerRim;
    lowerRimGeo = nextLowerRim;

    const nextCrease = new THREE.BufferGeometry().setFromPoints(cPts);
    upperCrease.geometry.dispose();
    upperCrease.geometry = nextCrease;
    upperCreaseGeo = nextCrease;

    // Lush curved upper eyelashes sweeping outward & upward gracefully
    for (let i = 0; i < UPPER_LASHES; i += 1) {
      const f = 0.06 + (i / (UPPER_LASHES - 1)) * 0.88;
      const u = f * 2 - 1;
      const pt = upperCurve.getPointAt(f);
      const sv = uLashSeeds[i];
      const len =
        (0.46 + Math.pow(Math.sin(f * Math.PI), 0.72) * 0.56 + Math.max(0, u) * 0.24) * sv.lenVar;
      dummy.position.copy(pt);
      const blinkPitch = (1 - openFactor) * 1.15;
      dummy.rotation.set(0.28 + blinkPitch + sv.pitchVar, u * 0.4 + sv.yawVar, -0.18 - u * 0.56);
      dummy.scale.set(0.92, len, 0.92);
      dummy.updateMatrix();
      upperLashMesh.setMatrixAt(i, dummy.matrix);
    }
    upperLashMesh.instanceMatrix.needsUpdate = true;

    // Delicate fine curved lower eyelashes arcing downward & forward away from sclera
    for (let i = 0; i < LOWER_LASHES; i += 1) {
      const f = 0.16 + (i / (LOWER_LASHES - 1)) * 0.76;
      const u = f * 2 - 1;
      const pt = lowerCurve.getPointAt(f);
      const sv = lLashSeeds[i];
      const len = (0.26 + Math.sin(f * Math.PI) * 0.2) * sv.lenVar;
      dummy.position.copy(pt);
      dummy.rotation.set(0.14, u * 0.26 + sv.yawVar, Math.PI + u * 0.46);
      dummy.scale.set(0.6, len, 0.6);
      dummy.updateMatrix();
      lowerLashMesh.setMatrixAt(i, dummy.matrix);
    }
    lowerLashMesh.instanceMatrix.needsUpdate = true;
  };

  // Interactive cursor & action states
  let targetLookX = 0.06;
  let targetLookY = 0.02;
  let curLookX = targetLookX;
  let curLookY = targetLookY;
  let pointerDist = 1;
  let isPressed = false;
  let manualBlinkTimer = -1;
  let pulseBoost = 0;

  let lastOpenFactor = -1;
  let lastGazeY = -10;
  updateLidsAndLashes(1, 0);

  const onPointer = (nx: number, ny: number, pressed?: boolean) => {
    targetLookX = THREE.MathUtils.clamp(nx * 0.42, -0.34, 0.34);
    targetLookY = THREE.MathUtils.clamp(ny * 0.28, -0.22, 0.22);
    pointerDist = Math.min(1.5, Math.hypot(nx, ny));
    isPressed = Boolean(pressed);
  };

  const onPointerAction = () => {
    manualBlinkTimer = 0;
    pulseBoost = 1;
  };

  const update = (t: number) => {
    let openFactor = 1;
    if (manualBlinkTimer >= 0) {
      manualBlinkTimer += 0.016;
      const b = manualBlinkTimer / 0.24;
      if (b >= 1) manualBlinkTimer = -1;
      else openFactor = Math.max(0.05, Math.abs(Math.cos(b * Math.PI)));
    } else {
      const cycle = t % 5.4;
      if (cycle > 5.02 && cycle < 5.28) {
        const b = (cycle - 5.02) / 0.26;
        openFactor = Math.max(0.05, Math.abs(Math.cos(b * Math.PI)));
      }
    }

    const sacX = Math.sin(t * 0.72) * 0.02 + Math.sin(t * 2.2) * 0.008;
    const sacY = Math.cos(t * 0.58) * 0.014;
    curLookX += (targetLookX + sacX - curLookX) * 0.12;
    curLookY += (targetLookY + sacY - curLookY) * 0.12;
    eyeBall.rotation.y = curLookX;
    eyeBall.rotation.x = curLookY;

    // Anatomical lid-gaze coupling
    const gazeYOffset = -curLookY * 0.32;
    if (Math.abs(openFactor - lastOpenFactor) > 0.012 || Math.abs(gazeYOffset - lastGazeY) > 0.01) {
      updateLidsAndLashes(openFactor, gazeYOffset);
      lastOpenFactor = openFactor;
      lastGazeY = gazeYOffset;
    }

    // Reactive pupil dilation (proximity + click focus pulse + gentle breathing)
    pulseBoost *= 0.92;
    const proximityDilate = Math.max(0, 1 - pointerDist * 0.7) * 0.24;
    const pressTighten = isPressed ? -0.18 : 0;
    const pupilScale =
      0.92 + Math.sin(t * 1.35) * 0.08 + proximityDilate + pressTighten + pulseBoost * 0.22;
    pupilMesh.scale.setScalar(THREE.MathUtils.clamp(pupilScale, 0.72, 1.38));

    // Follow upper lid drop shadow opacity softly with blink
    lidShadowMat.opacity = Math.max(0.2, openFactor);

    // Smooth parallax reaction on temporal precision brackets & crimson focus pips
    const bx = -curLookX * 0.16;
    const by = curLookY * 0.12;
    rightBracket.position.x = bx;
    rightBracket.position.y = by;
    leftBracket.position.x = bx;
    leftBracket.position.y = by;
    bTickMesh.position.x = bx * 1.25;
    bTickMesh.position.y = by * 1.25;
    pipLeft.position.set(-2.14 + bx * 1.25, by * 1.25, 1.1);
    pipRight.position.set(2.14 + bx * 1.25, by * 1.25, 1.1);
    const pipScale = 1 + pulseBoost * 0.6 + (isPressed ? 0.35 : 0);
    pipLeft.scale.x = pipScale;
    pipRight.scale.x = pipScale;
  };

  const applyPalette = (palette: ShowcasePalette, theme: ResolvedTheme) => {
    const isDark = theme === 'dark';
    const nextSclera = createScleraTexture(theme);
    scleraMat.map = nextSclera;
    scleraMat.needsUpdate = true;
    scleraTex.dispose();
    scleraTex = nextSclera;

    const nextIris = createIrisTexture(theme);
    irisMat.map = nextIris;
    irisMat.needsUpdate = true;
    irisTex.dispose();
    irisTex = nextIris;

    upperRimMat.color.set(isDark ? '#e4e4e7' : '#111114');
    lowerRimMat.color.set(isDark ? '#71717a' : '#27272c');
    creaseMat.color.set(isDark ? '#52525b' : '#a1a1aa');
    caruncleMat.color.set(isDark ? '#7f1d1d' : '#9f3c42');
    lashMat.color.set(isDark ? '#e4e4e7' : '#0f0f12');
    bracketMat.color.set(palette.line);
    bracketMat.opacity = isDark ? 0.52 : 0.62;
    bTickMat.color.set(palette.dot);
    bTickMat.opacity = isDark ? 0.65 : 0.72;
    pipMat.color.set(palette.accent);
  };

  const dispose = () => {
    upperMaskGeo.dispose();
    lowerMaskGeo.dispose();
    depthMaskMat.dispose();
    scleraGeo.dispose();
    scleraMat.dispose();
    scleraTex.dispose();
    irisGeo.dispose();
    irisMat.dispose();
    irisTex.dispose();
    limbalGeo.dispose();
    limbalMat.dispose();
    pupilGeo.dispose();
    pupilMat.dispose();
    corneaGeo.dispose();
    corneaMat.dispose();
    reflGeo.dispose();
    reflMat.dispose();
    reflTex.dispose();
    lidShadowGeo.dispose();
    lidShadowMat.dispose();
    lidShadowTex.dispose();
    upperRimGeo.dispose();
    lowerRimGeo.dispose();
    upperRimMat.dispose();
    lowerRimMat.dispose();
    upperCreaseGeo.dispose();
    creaseMat.dispose();
    caruncleGeo.dispose();
    caruncleMat.dispose();
    curvedLashGeo.dispose();
    lashMat.dispose();
    bracketGeo.dispose();
    bracketMat.dispose();
    bTickGeo.dispose();
    bTickMat.dispose();
    pipGeo.dispose();
    pipMat.dispose();
  };

  return {
    root,
    defaultYaw: -0.02,
    defaultPitch: 0.02,
    cameraZ: 6.4,
    update,
    onPointer,
    onPointerAction,
    applyPalette,
    dispose,
  };
}

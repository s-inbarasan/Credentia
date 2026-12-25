import * as THREE from 'three';
import type { ResolvedTheme } from '../../../../context/ThemeContext';
import type { ShowcaseController, ShowcasePalette } from '../types';

/**
 * Deterministic 3D coherent ridge field simulating authentic cerebral gyri & sulci
 * (broad rounded folds separated by crisp winding fissures).
 */
function corticalFoldNoise(x: number, y: number, z: number, side: number): number {
  const sx = x * side;
  // Domain warp so sulci meander organically instead of aligning on a grid
  const wx = x + 0.24 * Math.sin(y * 3.1 + z * 2.4) + 0.12 * Math.cos(z * 4.3 - sx * 2.1);
  const wy = y + 0.24 * Math.sin(z * 2.9 - sx * 2.6) + 0.12 * Math.cos(wx * 3.7 + z * 2.2);
  const wz = z + 0.24 * Math.cos(sx * 3.0 + y * 2.7) + 0.12 * Math.sin(wx * 2.5 - wy * 3.8);

  const f1 = Math.sin(wx * 6.4 + Math.cos(wy * 5.2) * 1.15);
  const f2 = Math.cos(wz * 5.8 - Math.sin(wx * 4.8) * 1.1);
  const f3 = Math.sin((wx + wy - wz) * 7.6);
  const f4 = Math.cos((wy * 9.2 + wz * 7.4) * 0.85);

  // Convert smooth waves to rounded gyri ridges with crisp deep sulci valleys
  const raw = (f1 * 0.42 + f2 * 0.34 + f3 * 0.16 + f4 * 0.08);
  const ridge = 1.0 - Math.pow(Math.abs(raw), 0.72);
  return ridge; // 0 = deep sulcus valley, 1 = raised gyrus crown
}

/**
 * Sculpt one anatomical cerebral hemisphere (side = -1 left, +1 right)
 * with realistic lobe proportions, flattened medial fissure wall, temporal lobe,
 * Sylvian fissure crease, gyri/sulci displacement, and baked AO fold attributes.
 */
function createHemisphereGeometry(side: -1 | 1): {
  geometry: THREE.BufferGeometry;
  foldFactors: Float32Array;
  sampledNodes: THREE.Vector3[];
} {
  const geo = new THREE.SphereGeometry(1, 58, 42);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const foldFactors = new Float32Array(pos.count);
  const sampledNodes: THREE.Vector3[] = [];
  const colors = new Float32Array(pos.count * 3);

  for (let i = 0; i < pos.count; i += 1) {
    const ux = pos.getX(i);
    const uy = pos.getY(i);
    const uz = pos.getZ(i);

    // Base human hemisphere ellipsoid proportions (front = +Z, back = -Z, top = +Y)
    let x = ux * 0.92;
    let y = uy * 1.18;
    let z = uz * 1.92;

    // Flatten the medial longitudinal fissure wall facing the midline
    const isMedial = ux * side < 0;
    if (isMedial) {
      x *= 0.24;
    }

    // Subtle frontal fullness (+Z) and occipital taper (-Z)
    const frontFactor = THREE.MathUtils.clamp((uz + 1) * 0.5, 0, 1);
    const occipitalTaper = uz < -0.25 ? 1 - Math.abs(uz + 0.25) * 0.32 : 1;
    x *= occipitalTaper * (0.94 + frontFactor * 0.1);
    y *= 0.92 + Math.sin(frontFactor * Math.PI) * 0.14;

    // Subtle arch along the underside (concave ventral base)
    if (uy < -0.15) {
      const baseLift = (Math.abs(uy) - 0.15) * (uz < -0.1 ? 0.56 : 0.24);
      y += baseLift;
    }

    // Distinct anatomical temporal lobe bulge curving laterally & slightly forward
    const tempDist = Math.hypot((uz - 0.08) / 0.55, (uy + 0.38) / 0.36);
    if (!isMedial && tempDist < 1.2) {
      const w = Math.pow(Math.max(0, 1 - tempDist / 1.2), 1.6);
      x += side * w * 0.24;
      y -= w * 0.18;
    }

    // Subtle lateral (Sylvian) fissure indentation separating temporal from frontal/parietal
    const sylvianY = -0.05 - (uz - 0.25) * 0.22;
    if (!isMedial && uz > -0.32 && uz < 0.65) {
      const d = Math.abs(uy - sylvianY);
      if (d < 0.14) {
        const carve = Math.cos((d / 0.14) * (Math.PI / 2)) * 0.1;
        x -= side * carve;
      }
    }

    // Apply organic cortical gyri & sulci folds (shallower on inner medial wall)
    const fold = corticalFoldNoise(x, y, z, side);
    const amp = isMedial ? 0.032 : 0.115;
    const radialPush = (fold - 0.5) * amp;

    const len = Math.max(0.001, Math.hypot(ux, uy, uz));
    x += (ux / len) * radialPush;
    y += (uy / len) * radialPush;
    z += (uz / len) * radialPush;

    // Shift left/right off the central longitudinal fissure gap
    x += side * 0.24;

    pos.setXYZ(i, x, y, z);
    foldFactors[i] = fold;

    // Initial vertex color placeholder (updated immediately via applyThemeColors)
    colors[i * 3] = fold;
    colors[i * 3 + 1] = fold;
    colors[i * 3 + 2] = fold;

    // Collect well-spaced cortical surface anchor points for matrix nodes & synapses
    if (!isMedial && fold > 0.66 && i % 23 === 0) {
      sampledNodes.push(new THREE.Vector3(x * 1.015, y * 1.015, z * 1.015));
    }
  }

  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  return { geometry: geo, foldFactors, sampledNodes };
}

/**
 * Sculpt one cerebellum lobe with fine horizontal folia ridges tucked below occipital cortex.
 */
function createCerebellumGeometry(side: -1 | 1): {
  geometry: THREE.BufferGeometry;
  foldFactors: Float32Array;
} {
  const geo = new THREE.SphereGeometry(1, 32, 24);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const foldFactors = new Float32Array(pos.count);
  const colors = new Float32Array(pos.count * 3);

  for (let i = 0; i < pos.count; i += 1) {
    const ux = pos.getX(i);
    const uy = pos.getY(i);
    const uz = pos.getZ(i);

    // Classic fine parallel horizontal folia grooves
    const folia = 0.5 + 0.5 * Math.sin(uy * 26.0 + Math.cos(ux * 3.0) * 0.6 + uz * 2.2);
    const rPush = (folia - 0.5) * 0.048;

    let x = ux * 0.6 + side * 0.44;
    let y = uy * 0.44 - 0.88;
    let z = uz * 0.58 - 0.88;

    const len = Math.max(0.001, Math.hypot(ux, uy, uz));
    x += (ux / len) * rPush;
    y += (uy / len) * rPush;
    z += (uz / len) * rPush;

    pos.setXYZ(i, x, y, z);
    foldFactors[i] = folia;
    colors[i * 3] = folia;
    colors[i * 3 + 1] = folia;
    colors[i * 3 + 2] = folia;
  }

  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  return { geometry: geo, foldFactors };
}

/**
 * Paint vertex colors directly from precomputed fold depths so sulci grooves stay
 * crisp and sculpted on BOTH Light and Dark backgrounds.
 */
function paintFoldColors(
  geo: THREE.BufferGeometry,
  foldFactors: Float32Array,
  sulcusHex: string,
  gyrusHex: string
): void {
  const attr = geo.attributes.color as THREE.BufferAttribute;
  const sulcus = new THREE.Color(sulcusHex);
  const gyrus = new THREE.Color(gyrusHex);
  const tmp = new THREE.Color();

  for (let i = 0; i < foldFactors.length; i += 1) {
    const f = THREE.MathUtils.clamp(foldFactors[i], 0, 1);
    const shaped = Math.pow(f, 0.85);
    tmp.lerpColors(sulcus, gyrus, shaped);
    attr.setXYZ(i, tmp.r, tmp.g, tmp.b);
  }
  attr.needsUpdate = true;
}

/**
 * 03 / Local Engine & MCP:
 * Sculpted anatomical 3D human brain with dual cerebral hemispheres, gyri & sulci
 * folds, striated cerebellum, curved brainstem (pons + medulla), subtle cortical
 * matrix wireframe, surface-anchored nodes, and live firing synaptic neural pulses.
 */
export function buildEngineClusterScene(initialPalette: ShowcasePalette): ShowcaseController {
  const root = new THREE.Group();
  root.position.set(0.08, 0.58, 0);
  root.rotation.z = -0.04;

  const initialTheme: ResolvedTheme = initialPalette.base === '#202026' ? 'dark' : 'light';

  const brainGroup = new THREE.Group();
  root.add(brainGroup);

  // 1. Dual Cerebral Hemispheres
  const leftHemi = createHemisphereGeometry(-1);
  const rightHemi = createHemisphereGeometry(1);

  // 2. Dual Cerebellum Lobes
  const leftCereb = createCerebellumGeometry(-1);
  const rightCereb = createCerebellumGeometry(1);

  const cortexMat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: initialTheme === 'dark' ? 0.44 : 0.56,
    metalness: initialTheme === 'dark' ? 0.24 : 0.08,
  });

  const leftMesh = new THREE.Mesh(leftHemi.geometry, cortexMat);
  const rightMesh = new THREE.Mesh(rightHemi.geometry, cortexMat);
  const leftCerebMesh = new THREE.Mesh(leftCereb.geometry, cortexMat);
  const rightCerebMesh = new THREE.Mesh(rightCereb.geometry, cortexMat);
  brainGroup.add(leftMesh, rightMesh, leftCerebMesh, rightCerebMesh);

  // 3. Curved Brainstem (pons bulge tapering cleanly into medulla oblongata)
  const stemCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, -0.45, -0.18),
    new THREE.Vector3(0, -0.92, -0.26),
    new THREE.Vector3(0, -1.38, -0.46),
    new THREE.Vector3(0, -1.96, -0.68),
  ]);
  const stemGeo = new THREE.TubeGeometry(stemCurve, 28, 0.24, 18, false);
  // Sculpt pons bulge near top & gentle downward taper
  const stemPos = stemGeo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < stemPos.count; i += 1) {
    const x = stemPos.getX(i);
    const y = stemPos.getY(i);
    const z = stemPos.getZ(i);
    const t = THREE.MathUtils.clamp((-0.45 - y) / 1.5, 0, 1);
    const taper = t < 0.35 ? 1.0 + Math.sin((t / 0.35) * Math.PI) * 0.28 : 1.0 - (t - 0.35) * 0.56;
    const center = stemCurve.getPointAt(t);
    stemPos.setXYZ(
      i,
      center.x + (x - center.x) * taper,
      y,
      center.z + (z - center.z) * taper * (t < 0.38 ? 1.12 : 0.92)
    );
  }
  stemGeo.computeVertexNormals();
  const stemMat = new THREE.MeshStandardMaterial({
    color: initialTheme === 'dark' ? '#3a3a44' : '#c8c8c4',
    roughness: 0.5,
    metalness: initialTheme === 'dark' ? 0.22 : 0.08,
  });
  const stemMesh = new THREE.Mesh(stemGeo, stemMat);
  brainGroup.add(stemMesh);

  // Subtle architectural matrix wireframe drifting just outside the cerebral cortex
  const wireMat = new THREE.MeshBasicMaterial({
    color: initialPalette.line,
    wireframe: true,
    transparent: true,
    opacity: initialTheme === 'dark' ? 0.14 : 0.12,
    depthWrite: false,
  });
  const leftWire = new THREE.Mesh(leftHemi.geometry, wireMat);
  leftWire.scale.setScalar(1.018);
  const rightWire = new THREE.Mesh(rightHemi.geometry, wireMat);
  rightWire.scale.setScalar(1.018);
  brainGroup.add(leftWire, rightWire);

  // 4. Cortical Matrix Nodes anchored directly on raised gyri crowns
  const allNodes = [...leftHemi.sampledNodes, ...rightHemi.sampledNodes];
  const maxNodes = Math.min(allNodes.length, 210);
  const nodes: THREE.Vector3[] = [];
  const step = Math.max(1, Math.floor(allNodes.length / maxNodes));
  for (let i = 0; i < allNodes.length && nodes.length < maxNodes; i += step) {
    nodes.push(allNodes[i]);
  }

  const nodeGeo = new THREE.BoxGeometry(0.052, 0.052, 0.052);
  const nodeMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
  const nodeMesh = new THREE.InstancedMesh(nodeGeo, nodeMat, nodes.length);
  brainGroup.add(nodeMesh);

  // 5. Curved Synaptic Pathways (intra-hemisphere + corpus callosum L↔R bridges!)
  const synapseCurves: THREE.CatmullRomCurve3[] = [];
  const pathPoints: number[] = [];
  const leftCount = nodes.filter((n) => n.x < 0).length;
  let seed = 7331;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };

  for (let i = 0; i < 30; i += 1) {
    let a: THREE.Vector3;
    let b: THREE.Vector3;
    if (i < 10 && leftCount > 2 && nodes.length - leftCount > 2) {
      // Cross-hemisphere corpus callosum bridge
      a = nodes[Math.floor(rand() * leftCount)];
      b = nodes[leftCount + Math.floor(rand() * (nodes.length - leftCount))];
    } else {
      a = nodes[Math.floor(rand() * nodes.length)];
      b = nodes[Math.floor(rand() * nodes.length)];
    }
    if (a.distanceTo(b) < 0.35) continue;
    const mid = new THREE.Vector3()
      .addVectors(a, b)
      .multiplyScalar(0.5)
      .multiplyScalar(1.16);
    mid.y += 0.14;
    const curve = new THREE.CatmullRomCurve3([a.clone(), mid, b.clone()]);
    synapseCurves.push(curve);

    const pts = curve.getPoints(16);
    for (let s = 0; s < pts.length - 1; s += 1) {
      pathPoints.push(pts[s].x, pts[s].y, pts[s].z, pts[s + 1].x, pts[s + 1].y, pts[s + 1].z);
    }
  }

  const synapseLineGeo = new THREE.BufferGeometry();
  synapseLineGeo.setAttribute('position', new THREE.Float32BufferAttribute(pathPoints, 3));
  const synapseLineMat = new THREE.LineBasicMaterial({
    color: initialPalette.accent,
    transparent: true,
    opacity: initialTheme === 'dark' ? 0.34 : 0.28,
  });
  const synapseLines = new THREE.LineSegments(synapseLineGeo, synapseLineMat);
  brainGroup.add(synapseLines);

  // 6. Luminous Traveling Neural Action-Potential Pulses racing along the curves
  const PULSE_COUNT = Math.min(24, synapseCurves.length);
  const pulseGeo = new THREE.SphereGeometry(0.044, 10, 10);
  const pulseMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
  const pulseMesh = new THREE.InstancedMesh(pulseGeo, pulseMat, PULSE_COUNT);
  brainGroup.add(pulseMesh);

  // 7. Delicate outer halo dot ring echoing precision matrix DNA
  const HALO_DOTS = 36;
  const haloGeo = new THREE.BoxGeometry(0.036, 0.036, 0.036);
  const haloMat = new THREE.MeshBasicMaterial({
    color: initialPalette.dot,
    transparent: true,
    opacity: 0.36,
  });
  const haloMesh = new THREE.InstancedMesh(haloGeo, haloMat, HALO_DOTS);
  root.add(haloMesh);

  // Pre-allocated helpers
  const dummy = new THREE.Object3D();
  const tmpColor = new THREE.Color();
  const tmpPos = new THREE.Vector3();
  const accentColor = new THREE.Color(initialPalette.accent);
  const hiColor = new THREE.Color(initialPalette.hi);
  const midColor = new THREE.Color(initialPalette.mid);

  const applyThemeColors = (palette: ShowcasePalette, theme: ResolvedTheme) => {
    const isDark = theme === 'dark';
    const sulcusHex = isDark ? '#101015' : '#585862';
    const gyrusHex = isDark ? '#82828e' : '#e9e9e5';
    const cerebSulcus = isDark ? '#0e0e13' : '#505059';
    const cerebGyrus = isDark ? '#6c6c78' : '#dcdcd6';

    paintFoldColors(leftHemi.geometry, leftHemi.foldFactors, sulcusHex, gyrusHex);
    paintFoldColors(rightHemi.geometry, rightHemi.foldFactors, sulcusHex, gyrusHex);
    paintFoldColors(leftCereb.geometry, leftCereb.foldFactors, cerebSulcus, cerebGyrus);
    paintFoldColors(rightCereb.geometry, rightCereb.foldFactors, cerebSulcus, cerebGyrus);

    cortexMat.roughness = isDark ? 0.44 : 0.56;
    cortexMat.metalness = isDark ? 0.24 : 0.08;
    stemMat.color.set(isDark ? '#3a3a44' : '#c8c8c4');
    wireMat.color.set(isDark ? '#e4e4e7' : '#27272a');
    wireMat.opacity = isDark ? 0.14 : 0.1;
    synapseLineMat.color.set(palette.accent);
    synapseLineMat.opacity = isDark ? 0.36 : 0.28;
    haloMat.color.set(palette.dot);

    accentColor.set(palette.accent);
    hiColor.set(isDark ? '#f4f4f5' : '#18181b');
    midColor.set(palette.mid);
  };

  applyThemeColors(initialPalette, initialTheme);

  // Interactive cursor neural activation & click cascade pulse
  let ptrX = 0;
  let ptrY = 0;
  let curPtrX = 0;
  let curPtrY = 0;
  let isPressed = false;
  let cascadeTimer = -1;

  const onPointer = (nx: number, ny: number, pressed?: boolean) => {
    ptrX = THREE.MathUtils.clamp(nx, -1.2, 1.2);
    ptrY = THREE.MathUtils.clamp(-ny, -1.2, 1.2);
    isPressed = Boolean(pressed);
  };

  const onPointerAction = () => {
    cascadeTimer = 0;
  };

  const update = (t: number) => {
    curPtrX += (ptrX - curPtrX) * 0.08;
    curPtrY += (ptrY - curPtrY) * 0.08;

    let cascadeWave = 0;
    let cascadeRadius = -1;
    if (cascadeTimer >= 0) {
      cascadeTimer += 0.018;
      cascadeRadius = cascadeTimer * 2.8;
      cascadeWave = Math.max(0, 1 - cascadeTimer * 0.85);
      if (cascadeTimer > 1.3) cascadeTimer = -1;
    }

    // Subtle alive neural breathing + gentle responsive lean toward cursor
    const breath = 1.0 + Math.sin(t * 1.1) * 0.014 + cascadeWave * 0.032 + (isPressed ? 0.018 : 0);
    brainGroup.scale.setScalar(breath);
    brainGroup.position.y = Math.sin(t * 0.72) * 0.06;

    // Speed up synaptic line brightness during click cascade
    synapseLineMat.opacity = THREE.MathUtils.clamp(0.32 + cascadeWave * 0.55 + (isPressed ? 0.2 : 0), 0.25, 0.92);

    // Coordinated cortical matrix wave pulsing + cursor-localized ignition hotspot
    for (let i = 0; i < nodes.length; i += 1) {
      const n = nodes[i];
      const wave = Math.sin(t * 2.1 + n.z * 1.9 + n.y * 1.4 - Math.abs(n.x) * 1.2);
      const fire = wave > 0.72 ? (wave - 0.72) / 0.28 : 0;

      // Distance from cursor spotlight projected onto screen-aligned cortex (+Z is screen-left at defaultYaw -0.78)
      const dCursor = Math.hypot(n.z * 0.65 + curPtrX * 1.1, n.y * 0.85 - curPtrY * 0.9);
      const cursorGlow = Math.max(0, 1 - dCursor / 0.95);

      // Expanding spherical cascade wave triggered on click/tap
      const rFromCore = Math.hypot(n.x, n.y, n.z);
      const cascadeHit =
        cascadeRadius >= 0
          ? Math.exp(-Math.pow((rFromCore - cascadeRadius) * 2.4, 2)) * cascadeWave
          : 0;

      const s =
        0.65 +
        (wave * 0.5 + 0.5) * 0.44 +
        fire * 0.55 +
        cursorGlow * 0.72 +
        cascadeHit * 1.05;
      dummy.position.copy(n);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.setScalar(s);
      dummy.updateMatrix();
      nodeMesh.setMatrixAt(i, dummy.matrix);

      if (cascadeHit > 0.25 || cursorGlow > 0.45 || (fire > 0.35 && i % 2 === 0)) {
        tmpColor.copy(accentColor);
      } else {
        tmpColor.lerpColors(midColor, hiColor, wave * 0.5 + 0.5);
      }
      nodeMesh.setColorAt(i, tmpColor);
    }
    nodeMesh.instanceMatrix.needsUpdate = true;
    if (nodeMesh.instanceColor) nodeMesh.instanceColor.needsUpdate = true;

    // Travel luminous neural action-potential pulses along synaptic arcs
    const speedBoost = 1 + cascadeWave * 1.35 + (isPressed ? 0.55 : 0);
    for (let i = 0; i < PULSE_COUNT; i += 1) {
      const curve = synapseCurves[i];
      const speed = (0.34 + (i % 5) * 0.06) * speedBoost;
      const u = (t * speed + i * 0.23) % 1;
      curve.getPointAt(u, tmpPos);
      const fade = Math.sin(u * Math.PI);
      dummy.position.copy(tmpPos);
      dummy.scale.setScalar(0.55 + fade * 0.85 + cascadeWave * 0.45);
      dummy.updateMatrix();
      pulseMesh.setMatrixAt(i, dummy.matrix);

      tmpColor.copy(cascadeWave > 0.2 ? accentColor : i % 3 === 0 ? hiColor : accentColor);
      pulseMesh.setColorAt(i, tmpColor);
    }
    pulseMesh.instanceMatrix.needsUpdate = true;
    if (pulseMesh.instanceColor) pulseMesh.instanceColor.needsUpdate = true;

    // Sleek tilted cinematic orbital datum ring framing the brain
    haloMesh.rotation.y = t * 0.08;
    haloMesh.rotation.x = 0.28;
    haloMesh.rotation.z = -0.18 + Math.sin(t * 0.2) * 0.04;
    for (let i = 0; i < HALO_DOTS; i += 1) {
      const a = (i / HALO_DOTS) * Math.PI * 2;
      const rx = 2.75;
      const rz = 2.45;
      const s = 0.62 + (Math.sin(t * 1.8 + i * 0.7) + 1) * 0.24;
      dummy.position.set(Math.cos(a) * rx, Math.sin(a * 2) * 0.26 - 0.35, Math.sin(a) * rz);
      dummy.rotation.set(0, a, 0);
      dummy.scale.setScalar(s);
      dummy.updateMatrix();
      haloMesh.setMatrixAt(i, dummy.matrix);
    }
    haloMesh.instanceMatrix.needsUpdate = true;
  };

  const applyPalette = (palette: ShowcasePalette, theme: ResolvedTheme) => {
    applyThemeColors(palette, theme);
  };

  const dispose = () => {
    leftHemi.geometry.dispose();
    rightHemi.geometry.dispose();
    leftCereb.geometry.dispose();
    rightCereb.geometry.dispose();
    cortexMat.dispose();
    stemGeo.dispose();
    stemMat.dispose();
    wireMat.dispose();
    nodeGeo.dispose();
    nodeMat.dispose();
    synapseLineGeo.dispose();
    synapseLineMat.dispose();
    pulseGeo.dispose();
    pulseMat.dispose();
    haloGeo.dispose();
    haloMat.dispose();
  };

  return {
    root,
    defaultYaw: -0.96, // Cinematic 3/4 lateral profile showing frontal, temporal, occipital, cerebellum & brainstem
    defaultPitch: 0.18,
    cameraZ: 7.5,
    update,
    onPointer,
    onPointerAction,
    applyPalette,
    dispose,
  };
}

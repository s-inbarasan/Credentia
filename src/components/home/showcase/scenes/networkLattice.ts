import * as THREE from 'three';
import type { ResolvedTheme } from '../../../../context/ThemeContext';
import type { ShowcaseController, ShowcasePalette } from '../types';

interface MatrixCell {
  bx: number;
  by: number;
  baseWidth: number;
  rowSeed: number;
  isAccentSeed: boolean;
}

/**
 * 02 / Web & Code:
 * Precision machined 3D magnifying glass hovering over a frameless floating matrix
 * of diagnostic rows (headers, DNS, tokens, bundles). Rows physically inside the lens
 * aperture magnify smoothly in 3D as a razor-thin crimson scan line sweeps across.
 */
export function buildNetworkLatticeScene(initialPalette: ShowcasePalette): ShowcaseController {
  const root = new THREE.Group();
  root.position.set(-0.08, 0.72, 0);

  const initialTheme: ResolvedTheme = initialPalette.base === '#202026' ? 'dark' : 'light';

  // Floating diagnostic data plane (behind the glass — zero rectangular box/border)
  const matrixGroup = new THREE.Group();
  matrixGroup.position.set(0.18, 0.25, -0.58);
  root.add(matrixGroup);

  const ROWS = 11;
  const COLS = 13;
  const cells: MatrixCell[] = [];
  let seed = 3197;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };

  for (let r = 0; r < ROWS; r += 1) {
    const ny = (r / (ROWS - 1)) * 2 - 1;
    const by = -ny * 1.95;
    for (let c = 0; c < COLS; c += 1) {
      const nx = (c / (COLS - 1)) * 2 - 1;
      const bx = nx * 2.55;
      // Organic radial mask so the plane dissolves cleanly into open space
      if (Math.hypot(nx * 0.96, ny * 1.04) > 1.06) continue;
      // Occasional natural gap simulating tokenized header / DNS / code segments
      if (rand() < 0.14) continue;
      cells.push({
        bx,
        by,
        baseWidth: 0.45 + rand() * 0.68,
        rowSeed: r * 0.63 + c * 0.41,
        isAccentSeed: rand() > 0.87,
      });
    }
  }

  const cellGeo = new THREE.BoxGeometry(0.24, 0.068, 0.04);
  const cellMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.45,
    metalness: 0.22,
  });
  const cellMesh = new THREE.InstancedMesh(cellGeo, cellMat, cells.length);
  matrixGroup.add(cellMesh);

  // Faint horizontal baseline guide wires linking diagnostic rows
  const linePositions: number[] = [];
  for (let r = 0; r < ROWS; r += 2) {
    const ny = (r / (ROWS - 1)) * 2 - 1;
    const by = -ny * 1.95;
    const halfSpan = Math.sqrt(Math.max(0.15, 1.04 - ny * ny)) * 2.45;
    linePositions.push(-halfSpan, by, -0.04, halfSpan, by, -0.04);
  }
  const guideGeo = new THREE.BufferGeometry();
  guideGeo.setAttribute('position', new THREE.Float32BufferAttribute(linePositions, 3));
  const guideMat = new THREE.LineBasicMaterial({
    color: initialPalette.line,
    transparent: true,
    opacity: initialTheme === 'dark' ? 0.32 : 0.36,
  });
  const guideLines = new THREE.LineSegments(guideGeo, guideMat);
  matrixGroup.add(guideLines);

  // Magnifying glass assembly (pivots cleanly around its lens center at origin)
  const glassPivot = new THREE.Group();
  glassPivot.position.set(-0.22, 0.38, 0.38);
  glassPivot.rotation.z = 0.62; // Handle angled gracefully toward bottom-right
  root.add(glassPivot);

  const LENS_RADIUS = 1.28;

  // Materials calibrated per theme
  const bezelMat = new THREE.MeshStandardMaterial({
    color: initialTheme === 'dark' ? '#363640' : '#1f1f24',
    roughness: 0.26,
    metalness: 0.86,
  });
  const collarMat = new THREE.MeshStandardMaterial({
    color: initialTheme === 'dark' ? '#71717a' : '#3f3f46',
    roughness: 0.3,
    metalness: 0.8,
  });
  const gripMat = new THREE.MeshStandardMaterial({
    color: initialTheme === 'dark' ? '#1c1c22' : '#27272e',
    roughness: 0.62,
    metalness: 0.28,
  });
  const accentMat = new THREE.MeshStandardMaterial({
    color: initialPalette.accent,
    roughness: 0.28,
    metalness: 0.35,
    emissive: initialPalette.accent,
    emissiveIntensity: initialTheme === 'dark' ? 0.28 : 0.14,
  });

  // 1. Machined beveled outer bezel rim
  const outerRimGeo = new THREE.TorusGeometry(LENS_RADIUS, 0.135, 24, 96);
  const outerRim = new THREE.Mesh(outerRimGeo, bezelMat);
  glassPivot.add(outerRim);

  // 2. Stepped inner retaining collar holding the glass cleanly
  const innerRimGeo = new THREE.TorusGeometry(LENS_RADIUS - 0.115, 0.048, 16, 84);
  const innerRim = new THREE.Mesh(innerRimGeo, collarMat);
  innerRim.position.z = 0.015;
  glassPivot.add(innerRim);

  // 3. Recessed crimson precision ring crowning the bezel perimeter
  const crimsonRingGeo = new THREE.TorusGeometry(LENS_RADIUS + 0.032, 0.02, 10, 96);
  const crimsonRing = new THREE.Mesh(crimsonRingGeo, accentMat);
  crimsonRing.position.z = 0.115;
  glassPivot.add(crimsonRing);

  // 4. 60 instanced precision degree ticks along bezel crown
  const TICK_COUNT = 60;
  const tickGeo = new THREE.BoxGeometry(0.018, 0.072, 0.022);
  const tickMat = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    transparent: true,
    opacity: 0.85,
  });
  const tickMesh = new THREE.InstancedMesh(tickGeo, tickMat, TICK_COUNT);
  tickMesh.position.z = 0.13;
  glassPivot.add(tickMesh);

  // 5. Curved bi-convex optical glass lens (front & back spherical shells)
  const lensSphereR = 3.25;
  const lensCapTheta = Math.asin((LENS_RADIUS - 0.1) / lensSphereR);
  const lensCapGeo = new THREE.SphereGeometry(lensSphereR, 44, 22, 0, Math.PI * 2, 0, lensCapTheta);
  const lensMat = new THREE.MeshPhysicalMaterial({
    color: initialTheme === 'dark' ? '#e4e4e7' : '#ffffff',
    transparent: true,
    opacity: initialTheme === 'dark' ? 0.14 : 0.2,
    roughness: 0.03,
    metalness: 0.06,
    clearcoat: 1.0,
    clearcoatRoughness: 0.02,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const zOffset = lensSphereR * Math.cos(lensCapTheta) - 0.02;

  const frontLens = new THREE.Mesh(lensCapGeo, lensMat);
  frontLens.rotation.x = Math.PI / 2;
  frontLens.position.z = -zOffset;
  glassPivot.add(frontLens);

  const backLens = new THREE.Mesh(lensCapGeo, lensMat);
  backLens.rotation.x = -Math.PI / 2;
  backLens.position.z = zOffset;
  glassPivot.add(backLens);

  // Subtle translucent edge glass body thickness ring
  const edgeRingGeo = new THREE.CylinderGeometry(LENS_RADIUS - 0.1, LENS_RADIUS - 0.1, 0.04, 64, 1, true);
  edgeRingGeo.rotateX(Math.PI / 2);
  const edgeRingMat = new THREE.MeshBasicMaterial({
    color: initialTheme === 'dark' ? '#e4e4e7' : '#52525b',
    transparent: true,
    opacity: 0.18,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const edgeRing = new THREE.Mesh(edgeRingGeo, edgeRingMat);
  glassPivot.add(edgeRing);

  // 6. Crisp curved specular reflection streak across upper-left glass face
  const specGeo = new THREE.TorusGeometry(LENS_RADIUS - 0.38, 0.024, 8, 36, Math.PI * 0.44);
  const specMat = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    transparent: true,
    opacity: initialTheme === 'dark' ? 0.56 : 0.78,
    depthWrite: false,
  });
  const specArc = new THREE.Mesh(specGeo, specMat);
  specArc.position.z = 0.21;
  specArc.rotation.z = Math.PI * 0.58;
  glassPivot.add(specArc);

  const specSubGeo = new THREE.TorusGeometry(LENS_RADIUS - 0.54, 0.012, 8, 28, Math.PI * 0.26);
  const specSub = new THREE.Mesh(specSubGeo, specMat);
  specSub.position.z = 0.2;
  specSub.rotation.z = Math.PI * 1.56;
  glassPivot.add(specSub);

  // 7. Delicate optical crosshair ticks & center crimson focus point
  const reticleVerts = new Float32Array([
    -0.22, 0, 0.16, -0.08, 0, 0.16,
    0.08, 0, 0.16, 0.22, 0, 0.16,
    0, -0.22, 0.16, 0, -0.08, 0.16,
    0, 0.08, 0.16, 0, 0.22, 0.16,
  ]);
  const reticleGeo = new THREE.BufferGeometry();
  reticleGeo.setAttribute('position', new THREE.BufferAttribute(reticleVerts, 3));
  const reticleMat = new THREE.LineBasicMaterial({
    color: initialTheme === 'dark' ? '#e4e4e7' : '#27272a',
    transparent: true,
    opacity: 0.52,
  });
  const reticle = new THREE.LineSegments(reticleGeo, reticleMat);
  glassPivot.add(reticle);

  const dotGeo = new THREE.CircleGeometry(0.028, 16);
  const dotMat = new THREE.MeshBasicMaterial({ color: initialPalette.accent });
  const focusDot = new THREE.Mesh(dotGeo, dotMat);
  focusDot.position.z = 0.165;
  glassPivot.add(focusDot);

  // 8. Razor-thin horizontal crimson optical scan line inside lens aperture
  const scanGeo = new THREE.PlaneGeometry(1, 0.024);
  const scanMat = new THREE.MeshBasicMaterial({
    color: initialPalette.accent,
    transparent: true,
    opacity: 0.88,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const scanBar = new THREE.Mesh(scanGeo, scanMat);
  scanBar.position.z = 0.175;
  glassPivot.add(scanBar);

  // 9. Solid machined ferrule neck collar joining bezel seamlessly to handle
  const ferruleGroup = new THREE.Group();
  glassPivot.add(ferruleGroup);

  const neckGeo = new THREE.CylinderGeometry(0.165, 0.215, 0.42, 32);
  const neckMesh = new THREE.Mesh(neckGeo, collarMat);
  neckMesh.position.y = -(LENS_RADIUS + 0.26);
  ferruleGroup.add(neckMesh);

  const neckBandGeo = new THREE.TorusGeometry(0.185, 0.028, 12, 36);
  const neckBand = new THREE.Mesh(neckBandGeo, accentMat);
  neckBand.rotation.x = Math.PI / 2;
  neckBand.position.y = -(LENS_RADIUS + 0.12);
  ferruleGroup.add(neckBand);

  const lowerBandGeo = new THREE.TorusGeometry(0.222, 0.026, 12, 36);
  const lowerBand = new THREE.Mesh(lowerBandGeo, bezelMat);
  lowerBand.rotation.x = Math.PI / 2;
  lowerBand.position.y = -(LENS_RADIUS + 0.46);
  ferruleGroup.add(lowerBand);

  // 10. Lathe-turned ergonomic tapered handle with subtle flare & rounded pommel
  const handlePts: THREE.Vector2[] = [
    new THREE.Vector2(0.0, 0.0),
    new THREE.Vector2(0.205, 0.0),
    new THREE.Vector2(0.215, -0.24),
    new THREE.Vector2(0.228, -0.66),
    new THREE.Vector2(0.248, -1.08),
    new THREE.Vector2(0.258, -1.28),
    new THREE.Vector2(0.236, -1.42),
    new THREE.Vector2(0.155, -1.52),
    new THREE.Vector2(0.0, -1.56),
  ];
  const handleGeo = new THREE.LatheGeometry(handlePts, 40);
  const handleMesh = new THREE.Mesh(handleGeo, gripMat);
  handleMesh.position.y = -(LENS_RADIUS + 0.44);
  ferruleGroup.add(handleMesh);

  // Machined metallic grip rings along the handle shaft
  const GRIP_RINGS = 6;
  const gripRingGeo = new THREE.TorusGeometry(0.232, 0.011, 8, 40);
  gripRingGeo.rotateX(Math.PI / 2);
  const gripRings = new THREE.InstancedMesh(gripRingGeo, collarMat, GRIP_RINGS);
  gripRings.position.y = -(LENS_RADIUS + 0.44);
  ferruleGroup.add(gripRings);

  // Pommel end-cap crimson ring
  const pommelRingGeo = new THREE.TorusGeometry(0.244, 0.021, 12, 40);
  pommelRingGeo.rotateX(Math.PI / 2);
  const pommelRing = new THREE.Mesh(pommelRingGeo, accentMat);
  pommelRing.position.y = -(LENS_RADIUS + 1.72);
  ferruleGroup.add(pommelRing);

  // Pre-allocated math helpers
  const dummy = new THREE.Object3D();
  const tmpColor = new THREE.Color();
  const accentColor = new THREE.Color(initialPalette.accent);
  const hiColor = new THREE.Color(initialPalette.hi);
  const midColor = new THREE.Color(initialPalette.mid);
  const baseColor = new THREE.Color(initialPalette.base);
  const lensWorldCenter = new THREE.Vector3();
  const cellWorldPos = new THREE.Vector3();

  // Populate static bezel degree ticks & handle grip rings
  const populateHardware = () => {
    for (let i = 0; i < TICK_COUNT; i += 1) {
      const a = (i / TICK_COUNT) * Math.PI * 2;
      const isMajor = i % 15 === 0;
      const isMid = i % 5 === 0;
      const rad = LENS_RADIUS - 0.01;
      dummy.position.set(Math.cos(a) * rad, Math.sin(a) * rad, 0);
      dummy.rotation.set(0, 0, a - Math.PI / 2);
      dummy.scale.set(isMajor ? 1.5 : 1, isMajor ? 1.45 : isMid ? 1.15 : 0.72, 1);
      dummy.updateMatrix();
      tickMesh.setMatrixAt(i, dummy.matrix);
      tmpColor.copy(isMajor ? accentColor : hiColor);
      tickMesh.setColorAt(i, tmpColor);
    }
    tickMesh.instanceMatrix.needsUpdate = true;
    if (tickMesh.instanceColor) tickMesh.instanceColor.needsUpdate = true;

    for (let i = 0; i < GRIP_RINGS; i += 1) {
      const y = -0.28 - i * 0.16;
      const t = i / (GRIP_RINGS - 1);
      const scaleR = 0.92 + t * 0.14;
      dummy.position.set(0, y, 0);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(scaleR, 1, scaleR);
      dummy.updateMatrix();
      gripRings.setMatrixAt(i, dummy.matrix);
    }
    gripRings.instanceMatrix.needsUpdate = true;
  };
  populateHardware();

  // Interactive pointer tracking + click-to-zoom optical boost
  let ptrX = 0;
  let ptrY = 0;
  let curPtrX = 0;
  let curPtrY = 0;
  let isPressed = false;
  let zoomBoost = 0;

  const onPointer = (nx: number, ny: number, pressed?: boolean) => {
    ptrX = THREE.MathUtils.clamp(nx * 0.82, -0.82, 0.82);
    ptrY = THREE.MathUtils.clamp(-ny * 0.4, -0.38, 0.38);
    isPressed = Boolean(pressed);
  };

  const onPointerAction = () => {
    zoomBoost = 1;
  };

  const update = (t: number) => {
    curPtrX += (ptrX - curPtrX) * 0.085;
    curPtrY += (ptrY - curPtrY) * 0.085;
    zoomBoost *= 0.93;

    // Gentle orbital hover smoothly blended with cursor inspection (bounded to prevent edge crop)
    const sweepX = Math.sin(t * 0.52) * 0.24 + curPtrX;
    const sweepY = Math.cos(t * 0.41) * 0.14 + curPtrY;
    const focusZ = 0.42 + (isPressed ? 0.18 : 0) + zoomBoost * 0.14;
    glassPivot.position.set(-0.1 + sweepX, 0.26 + sweepY, focusZ);
    glassPivot.rotation.z = 0.64 + Math.sin(t * 0.35) * 0.03 - curPtrX * 0.05;
    const lensScale = 1 + (isPressed ? 0.05 : 0) + zoomBoost * 0.04;
    glassPivot.scale.setScalar(lensScale);

    // World/root-space center of the magnifying glass lens
    lensWorldCenter.set(
      glassPivot.position.x - matrixGroup.position.x,
      glassPivot.position.y - matrixGroup.position.y,
      0
    );

    // Optical horizontal scan line strictly fitted inside circular lens aperture
    const scanY = Math.sin(t * 1.15) * (LENS_RADIUS - 0.3);
    const halfChord = Math.sqrt(Math.max(0.01, (LENS_RADIUS - 0.16) ** 2 - scanY * scanY));
    const tilt = glassPivot.rotation.z;
    scanBar.position.x = scanY * Math.sin(tilt);
    scanBar.position.y = scanY * Math.cos(tilt);
    scanBar.scale.x = halfChord * 1.94;
    // Counter-rotate scan bar so it always sweeps horizontally parallel to diagnostic rows
    scanBar.rotation.z = -tilt;

    // Subtle focus dot breathing
    const dotPulse = 0.88 + Math.sin(t * 3.0) * 0.22;
    focusDot.scale.setScalar(dotPulse);

    // Real-time 3D magnification effect on matrix nodes inside the lens radius
    const magR = LENS_RADIUS - 0.1;
    const lensLocalScanY = lensWorldCenter.y + scanY;

    for (let i = 0; i < cells.length; i += 1) {
      const c = cells[i];
      const dx = c.bx - lensWorldCenter.x;
      const dy = c.by - lensWorldCenter.y;
      const dist = Math.hypot(dx, dy);

      let mag = 0;
      if (dist < magR) {
        const edge = 1 - dist / magR;
        mag = edge * edge * (3 - 2 * edge); // smoothstep lens optics
      }

      // Authentic slight radial pincushion displacement inside the convex glass
      const push = mag * 0.16;
      const px = c.bx + (dist > 0.001 ? (dx / dist) * push : 0);
      const py = c.by + (dist > 0.001 ? (dy / dist) * push : 0);
      const pz = mag * 0.26 + Math.sin(t * 1.5 + c.rowSeed) * 0.025;

      const scanHit = mag > 0.1 ? Math.exp(-Math.pow((c.by - lensLocalScanY) * 4.2, 2)) : 0;
      const magPower = 1 + (isPressed ? 0.36 : 0) + zoomBoost * 0.42;
      const sx = c.baseWidth * (1 + mag * 0.58 * magPower + scanHit * 0.24);
      const sy = 1 + mag * 0.9 * magPower + scanHit * 0.38;
      const sz = 1 + mag * 1.15 * magPower;

      cellWorldPos.set(px, py, pz);
      dummy.position.copy(cellWorldPos);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(sx, sy, sz);
      dummy.updateMatrix();
      cellMesh.setMatrixAt(i, dummy.matrix);

      if (scanHit > 0.42 || (c.isAccentSeed && mag > 0.22)) {
        tmpColor.copy(accentColor);
      } else if (mag > 0.18) {
        tmpColor.lerpColors(midColor, hiColor, Math.min(1, mag * 1.25));
      } else {
        tmpColor.lerpColors(baseColor, midColor, 0.55);
      }
      cellMesh.setColorAt(i, tmpColor);
    }

    cellMesh.instanceMatrix.needsUpdate = true;
    if (cellMesh.instanceColor) cellMesh.instanceColor.needsUpdate = true;
  };

  const applyPalette = (palette: ShowcasePalette, theme: ResolvedTheme) => {
    const isDark = theme === 'dark';
    accentColor.set(palette.accent);
    hiColor.set(isDark ? '#e4e4e7' : '#09090b');
    midColor.set(palette.mid);
    baseColor.set(isDark ? '#27272d' : '#a1a1aa');

    bezelMat.color.set(isDark ? '#363640' : '#1f1f24');
    collarMat.color.set(isDark ? '#71717a' : '#3f3f46');
    gripMat.color.set(isDark ? '#1c1c22' : '#27272e');
    accentMat.color.set(palette.accent);
    accentMat.emissive.set(palette.accent);
    accentMat.emissiveIntensity = isDark ? 0.28 : 0.14;
    lensMat.color.set(isDark ? '#e4e4e7' : '#ffffff');
    lensMat.opacity = isDark ? 0.14 : 0.2;
    edgeRingMat.color.set(isDark ? '#e4e4e7' : '#52525b');
    specMat.opacity = isDark ? 0.56 : 0.78;
    reticleMat.color.set(isDark ? '#e4e4e7' : '#27272a');
    dotMat.color.set(palette.accent);
    scanMat.color.set(palette.accent);
    guideMat.color.set(palette.line);
    guideMat.opacity = isDark ? 0.32 : 0.36;

    populateHardware();
  };

  const dispose = () => {
    cellGeo.dispose();
    cellMat.dispose();
    guideGeo.dispose();
    guideMat.dispose();
    outerRimGeo.dispose();
    innerRimGeo.dispose();
    crimsonRingGeo.dispose();
    bezelMat.dispose();
    collarMat.dispose();
    gripMat.dispose();
    accentMat.dispose();
    tickGeo.dispose();
    tickMat.dispose();
    lensCapGeo.dispose();
    lensMat.dispose();
    edgeRingGeo.dispose();
    edgeRingMat.dispose();
    specGeo.dispose();
    specSubGeo.dispose();
    specMat.dispose();
    reticleGeo.dispose();
    reticleMat.dispose();
    dotGeo.dispose();
    dotMat.dispose();
    scanGeo.dispose();
    scanMat.dispose();
    neckGeo.dispose();
    neckBandGeo.dispose();
    lowerBandGeo.dispose();
    handleGeo.dispose();
    gripRingGeo.dispose();
    pommelRingGeo.dispose();
  };

  // Initialize high-contrast palette cleanly for Light theme on first frame
  applyPalette(initialPalette, initialTheme);

  return {
    root,
    defaultYaw: -0.22,
    defaultPitch: 0.1,
    cameraZ: 9.8,
    update,
    onPointer,
    onPointerAction,
    applyPalette,
    dispose,
  };
}

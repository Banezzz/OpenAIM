import * as THREE from 'three';
import type { SceneSettings, TargetShape } from '../core/types';

export type HitZone = 'body' | 'head';
export type GridTileState = 'idle' | 'cleared' | 'error';

export interface TargetUserData {
  targetId: string;
  zone: HitZone;
}

export interface CreateTargetOptions {
  targetId: string;
  shape: TargetShape;
  radius: number; // sphere radius, bot scale factor, or tile scale factor
  maxHp: number;
  sceneSettings: SceneSettings;
  gridNumber?: number; // 0..15 for grid_number
}

export interface TargetHandle {
  readonly group: THREE.Group;
  readonly shape: TargetShape;
  readonly hitMeshes: THREE.Object3D[];
  setHitFlash(amount: number, hitHex: string, baseHex: string): void;
  setHpRatio(ratio: number): void;
  setStride(phase: number, speedNorm: number): void;
  setGridState(state: GridTileState): void;
  updateSceneStyle(sceneSettings: SceneSettings): void;
  getAimPointWorld(out: THREE.Vector3, preferHead: boolean): THREE.Vector3;
  dispose(): void;
}

/**
 * Builds procedural 3D targets (sphere, articulated armored tactical bot, and Schulte grid tile).
 */
export function createTarget(opts: CreateTargetOptions): TargetHandle {
  switch (opts.shape) {
    case 'sphere':
      return createSphereTarget(opts);
    case 'bot':
      return createBotTarget(opts);
    case 'grid_number':
      return createGridNumberTarget(opts);
  }
}

function createSphereTarget(opts: CreateTargetOptions): TargetHandle {
  const group = new THREE.Group();
  const radius = Math.max(0.08, opts.radius);
  const ownedGeos: THREE.BufferGeometry[] = [];
  const ownedMats: THREE.Material[] = [];

  const baseColor = new THREE.Color(opts.sceneSettings.targetColor);
  const bodyGeo = new THREE.SphereGeometry(radius, 28, 20);
  ownedGeos.push(bodyGeo);

  const bodyMat = new THREE.MeshStandardMaterial({
    color: baseColor.clone(),
    roughness: 0.36,
    metalness: 0.08,
    emissive: baseColor.clone(),
    emissiveIntensity: 0.24,
  });
  ownedMats.push(bodyMat);

  const bodyMesh = new THREE.Mesh(bodyGeo, bodyMat);
  bodyMesh.userData = { targetId: opts.targetId, zone: 'body' } satisfies TargetUserData;
  group.add(bodyMesh);

  // Subtle rim halo outline so spheres separate crisply against both dark and bright walls
  const rimGeo = new THREE.SphereGeometry(radius * 1.075, 22, 16);
  ownedGeos.push(rimGeo);
  const rimMat = new THREE.MeshBasicMaterial({
    color: baseColor.clone().lerp(new THREE.Color('#FFFFFF'), 0.35),
    side: THREE.BackSide,
    transparent: true,
    opacity: 0.34,
    depthWrite: false,
  });
  ownedMats.push(rimMat);
  const rimMesh = new THREE.Mesh(rimGeo, rimMat);
  group.add(rimMesh);

  const tmpBase = new THREE.Color();
  const tmpHit = new THREE.Color();
  const tmpWhite = new THREE.Color('#FFFFFF');

  return {
    group,
    shape: 'sphere',
    hitMeshes: [bodyMesh],
    setHitFlash(amount, hitHex, baseHex) {
      const t = clamp01(amount);
      tmpBase.set(baseHex);
      tmpHit.set(hitHex);
      bodyMat.color.copy(tmpBase).lerp(tmpHit, t);
      bodyMat.emissive.copy(bodyMat.color);
      bodyMat.emissiveIntensity = 0.24 + t * 0.45;
      rimMat.color.copy(bodyMat.color).lerp(tmpWhite, 0.38);
      rimMat.opacity = 0.34 + t * 0.3;
    },
    setHpRatio() {
      // Spheres in standard drills are single-hit or infinite-HP tracking orbs
    },
    setStride() {
      // Not applicable to spheres
    },
    setGridState() {
      // Not applicable to spheres
    },
    updateSceneStyle(sceneSettings) {
      tmpBase.set(sceneSettings.targetColor);
      bodyMat.color.copy(tmpBase);
      bodyMat.emissive.copy(tmpBase);
      rimMat.color.copy(tmpBase).lerp(tmpWhite, 0.35);
    },
    getAimPointWorld(out) {
      return group.getWorldPosition(out);
    },
    dispose() {
      for (const g of ownedGeos) g.dispose();
      for (const m of ownedMats) m.dispose();
    },
  };
}

function createBotTarget(opts: CreateTargetOptions): TargetHandle {
  const group = new THREE.Group();
  const scale = Math.max(0.45, Math.min(2.2, opts.radius));
  group.scale.setScalar(scale);

  const ownedGeos: THREE.BufferGeometry[] = [];
  const ownedMats: THREE.Material[] = [];
  const hitMeshes: THREE.Object3D[] = [];
  const outlineEntries: Array<{ mesh: THREE.Mesh; baseScale: THREE.Vector3; inflate: number }> = [];

  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    ownedGeos.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    ownedMats.push(m);
    return m;
  };

  // High-readability white/light-gray armored tactical humanoid robot (~1.75m tall at scale = 1)
  const armorBaseHex = '#E8EDF2';
  const armorMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: armorBaseHex,
      roughness: 0.42,
      metalness: 0.16,
      emissive: '#FFFFFF',
      emissiveIntensity: 0.08,
    }),
  );
  const subArmorMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#465361',
      roughness: 0.58,
      metalness: 0.34,
    }),
  );
  const visorMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#111820',
      roughness: 0.18,
      metalness: 0.72,
      emissive: '#22D3EE',
      emissiveIntensity: 0.28,
    }),
  );
  const accentMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: opts.sceneSettings.targetColor,
      roughness: 0.35,
      metalness: 0.2,
      emissive: opts.sceneSettings.targetColor,
      emissiveIntensity: 0.32,
    }),
  );
  const gunMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#1C222A',
      roughness: 0.52,
      metalness: 0.45,
    }),
  );
  const outlineMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: opts.sceneSettings.botOutlineColor,
      side: THREE.BackSide,
      depthWrite: false,
    }),
  );

  const addPart = (
    parent: THREE.Object3D,
    geo: THREE.BufferGeometry,
    mat: THREE.Material,
    pos: [number, number, number],
    options?: {
      zone?: HitZone;
      outlineInflate?: number;
      rot?: [number, number, number];
      partScale?: [number, number, number];
    },
  ): THREE.Mesh => {
    const mesh = new THREE.Mesh(trackGeo(geo), mat);
    mesh.position.set(pos[0], pos[1], pos[2]);
    if (options?.rot) mesh.rotation.set(options.rot[0], options.rot[1], options.rot[2]);
    if (options?.partScale) mesh.scale.set(options.partScale[0], options.partScale[1], options.partScale[2]);
    parent.add(mesh);

    if (options?.zone) {
      mesh.userData = { targetId: opts.targetId, zone: options.zone } satisfies TargetUserData;
      hitMeshes.push(mesh);
    }

    if (options?.outlineInflate) {
      const outMesh = new THREE.Mesh(geo, outlineMat);
      outMesh.position.copy(mesh.position);
      outMesh.rotation.copy(mesh.rotation);
      const baseScale = mesh.scale.clone();
      const factor = 1 + options.outlineInflate * opts.sceneSettings.botOutlineThickness;
      outMesh.scale.copy(baseScale).multiplyScalar(factor);
      outMesh.visible = opts.sceneSettings.botOutline;
      parent.add(outMesh);
      outlineEntries.push({ mesh: outMesh, baseScale, inflate: options.outlineInflate });
    }
    return mesh;
  };

  // Articulated upper body pivot for subtle stride bob/lean
  const upperPivot = new THREE.Group();
  group.add(upperPivot);

  // Head center anchored strictly at y = 1.56m (matching player eye height 1.58m for authentic headshot line)
  const headCenterLocal = new THREE.Vector3(0, 1.56, 0);
  const chestCenterLocal = new THREE.Vector3(0, 1.18, 0);

  // Head dome + dark visor + subtle crest (total height ~1.75m)
  addPart(upperPivot, new THREE.SphereGeometry(0.145, 22, 16), armorMat, [0, 1.56, 0], {
    zone: 'head',
    outlineInflate: 0.085,
    partScale: [0.96, 1.06, 0.98],
  });
  // Dark curved visor front facing +Z (toward player at origin)
  addPart(upperPivot, new THREE.BoxGeometry(0.21, 0.082, 0.09), visorMat, [0, 1.565, 0.105], {
    zone: 'head',
  });
  // Tactical ear pods & subtle top crest fin reaching y = 1.75m
  addPart(upperPivot, new THREE.BoxGeometry(0.036, 0.09, 0.11), subArmorMat, [-0.14, 1.56, 0], { zone: 'head' });
  addPart(upperPivot, new THREE.BoxGeometry(0.036, 0.09, 0.11), subArmorMat, [0.14, 1.56, 0], { zone: 'head' });
  addPart(upperPivot, new THREE.BoxGeometry(0.045, 0.055, 0.19), accentMat, [0, 1.72, -0.01], { zone: 'head' });

  // Neck collar
  addPart(upperPivot, new THREE.CylinderGeometry(0.068, 0.078, 0.1, 12), subArmorMat, [0, 1.4, 0], {
    zone: 'body',
  });

  // Torso / chest armor plate (y: 0.94 -> 1.38)
  addPart(upperPivot, new THREE.BoxGeometry(0.42, 0.44, 0.24), armorMat, [0, 1.16, 0], {
    zone: 'body',
    outlineInflate: 0.052,
  });
  // Chest bevel plate & team accent collar stripe
  addPart(upperPivot, new THREE.BoxGeometry(0.35, 0.23, 0.06), armorMat, [0, 1.22, 0.13], {
    zone: 'body',
  });
  addPart(upperPivot, new THREE.BoxGeometry(0.32, 0.048, 0.07), accentMat, [0, 1.31, 0.135], {
    zone: 'body',
  });
  addPart(upperPivot, new THREE.BoxGeometry(0.3, 0.13, 0.255), subArmorMat, [0, 1.0, 0], {
    zone: 'body',
  });

  // Pelvis / tactical belt (y: 0.78 -> 0.94)
  addPart(upperPivot, new THREE.BoxGeometry(0.38, 0.17, 0.23), subArmorMat, [0, 0.86, 0], {
    zone: 'body',
    outlineInflate: 0.058,
  });

  // Shoulder pauldrons
  addPart(upperPivot, new THREE.BoxGeometry(0.14, 0.15, 0.2), armorMat, [-0.275, 1.29, 0], {
    zone: 'body',
    outlineInflate: 0.072,
  });
  addPart(upperPivot, new THREE.BoxGeometry(0.14, 0.15, 0.2), armorMat, [0.275, 1.29, 0], {
    zone: 'body',
    outlineInflate: 0.072,
  });
  addPart(upperPivot, new THREE.BoxGeometry(0.148, 0.036, 0.208), accentMat, [-0.275, 1.33, 0]);
  addPart(upperPivot, new THREE.BoxGeometry(0.148, 0.036, 0.208), accentMat, [0.275, 1.33, 0]);

  // Arms bent forward holding compact tactical rifle silhouette across chest
  const armGroup = new THREE.Group();
  upperPivot.add(armGroup);

  addPart(armGroup, new THREE.BoxGeometry(0.105, 0.26, 0.11), armorMat, [-0.28, 1.12, 0.06], {
    zone: 'body',
    rot: [-0.42, 0, -0.14],
    outlineInflate: 0.075,
  });
  addPart(armGroup, new THREE.BoxGeometry(0.105, 0.26, 0.11), armorMat, [0.28, 1.12, 0.06], {
    zone: 'body',
    rot: [-0.42, 0, 0.14],
    outlineInflate: 0.075,
  });
  // Forearms reaching inward to rifle
  addPart(armGroup, new THREE.BoxGeometry(0.09, 0.22, 0.09), subArmorMat, [-0.17, 1.07, 0.2], {
    zone: 'body',
    rot: [-1.25, 0.45, 0.2],
  });
  addPart(armGroup, new THREE.BoxGeometry(0.09, 0.22, 0.09), subArmorMat, [0.16, 1.07, 0.2], {
    zone: 'body',
    rot: [-1.25, -0.35, -0.2],
  });
  // Compact dark rifle silhouette pointing toward player (+Z slightly canted)
  addPart(armGroup, new THREE.BoxGeometry(0.065, 0.09, 0.44), gunMat, [0.02, 1.09, 0.26], {
    rot: [0, -0.18, 0],
  });
  addPart(armGroup, new THREE.CylinderGeometry(0.015, 0.015, 0.28, 8), gunMat, [-0.04, 1.105, 0.56], {
    rot: [Math.PI / 2, 0, 0.18],
  });
  addPart(armGroup, new THREE.BoxGeometry(0.042, 0.12, 0.055), gunMat, [0.01, 1.01, 0.31], {
    rot: [0.2, -0.18, 0],
  });

  // Two articulated legs pivoted cleanly at hips (y = 0.82 -> feet grounded at y = 0.0)
  const buildLeg = (hipX: number): THREE.Group => {
    const legPivot = new THREE.Group();
    legPivot.position.set(hipX, 0.82, 0);
    group.add(legPivot);

    // Thigh
    addPart(legPivot, new THREE.BoxGeometry(0.145, 0.38, 0.165), armorMat, [0, -0.2, 0], {
      zone: 'body',
      outlineInflate: 0.065,
    });
    // Knee joint
    addPart(legPivot, new THREE.BoxGeometry(0.13, 0.1, 0.15), subArmorMat, [0, -0.41, 0.015], {
      zone: 'body',
    });
    // Shin
    addPart(legPivot, new THREE.BoxGeometry(0.125, 0.34, 0.145), armorMat, [0, -0.61, 0], {
      zone: 'body',
      outlineInflate: 0.068,
    });
    // Tactical boot resting flush at y = -0.82 (world y = 0)
    addPart(legPivot, new THREE.BoxGeometry(0.14, 0.11, 0.24), subArmorMat, [0, -0.765, 0.045], {
      zone: 'body',
    });

    return legPivot;
  };

  const leftLeg = buildLeg(-0.125);
  const rightLeg = buildLeg(0.125);

  // Optional floating overhead crisp HP bar (shown when maxHp > 1 && maxHp < 9000)
  const showHpBar = opts.maxHp > 1 && opts.maxHp < 9000;
  let hpFillMesh: THREE.Mesh | null = null;
  let hpFillMat: THREE.MeshBasicMaterial | null = null;
  const hpBarW = 0.68;
  const hpBarH = 0.072;

  if (showHpBar) {
    const hpGroup = new THREE.Group();
    hpGroup.position.set(0, 1.96, 0);
    group.add(hpGroup);

    const bgMat = trackMat(
      new THREE.MeshBasicMaterial({
        color: '#0D141C',
        transparent: true,
        opacity: 0.82,
        side: THREE.DoubleSide,
        depthWrite: false,
      }),
    );
    const bgMesh = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(hpBarW + 0.04, hpBarH + 0.036)), bgMat);
    hpGroup.add(bgMesh);

    hpFillMat = trackMat(
      new THREE.MeshBasicMaterial({
        color: '#00D9B5',
        side: THREE.DoubleSide,
        depthWrite: false,
      }),
    );
    const fillGeo = trackGeo(new THREE.PlaneGeometry(hpBarW, hpBarH));
    // Shift origin to left edge so scaling X shrinks cleanly from right to left
    fillGeo.translate(hpBarW * 0.5, 0, 0);
    hpFillMesh = new THREE.Mesh(fillGeo, hpFillMat);
    hpFillMesh.position.set(-hpBarW * 0.5, 0, 0.004);
    hpFillMesh.renderOrder = 3;
    hpGroup.add(hpFillMesh);
  }

  const tmpArmorBase = new THREE.Color(armorBaseHex);
  const tmpHit = new THREE.Color();
  const tmpWhite = new THREE.Color('#FFFFFF');
  const tmpTargetAccent = new THREE.Color(opts.sceneSettings.targetColor);

  return {
    group,
    shape: 'bot',
    hitMeshes,
    setHitFlash(amount, hitHex, baseHex) {
      const t = clamp01(amount);
      tmpHit.set(hitHex);
      tmpTargetAccent.set(baseHex);
      armorMat.color.copy(tmpArmorBase).lerp(tmpHit, t * 0.72);
      armorMat.emissive.copy(tmpWhite).lerp(tmpHit, t);
      armorMat.emissiveIntensity = 0.08 + t * 0.48;
      accentMat.color.copy(tmpTargetAccent).lerp(tmpHit, t);
      accentMat.emissive.copy(accentMat.color);
    },
    setHpRatio(ratio) {
      if (!hpFillMesh || !hpFillMat) return;
      const r = clamp01(ratio);
      hpFillMesh.scale.set(Math.max(0.001, r), 1, 1);
      hpFillMesh.visible = r > 0.001;
      if (r > 0.55) {
        hpFillMat.color.set('#00D9B5');
      } else if (r > 0.28) {
        hpFillMat.color.set('#F59E0B');
      } else {
        hpFillMat.color.set('#FF4655');
      }
    },
    setStride(phase, speedNorm) {
      const amp = clamp01(speedNorm);
      const swing = Math.sin(phase) * 0.52 * amp;
      leftLeg.rotation.x = swing;
      rightLeg.rotation.x = -swing;
      // Subtle vertical stride bob keeping head nearly level for crisp tactical readability
      upperPivot.position.y = Math.abs(Math.cos(phase)) * 0.022 * amp;
      armGroup.rotation.y = Math.sin(phase) * 0.04 * amp;
    },
    setGridState() {
      // Not applicable to bots
    },
    updateSceneStyle(sceneSettings) {
      accentMat.color.set(sceneSettings.targetColor);
      accentMat.emissive.set(sceneSettings.targetColor);
      outlineMat.color.set(sceneSettings.botOutlineColor);
      const thickness = Math.max(0.25, sceneSettings.botOutlineThickness);
      for (const entry of outlineEntries) {
        entry.mesh.visible = sceneSettings.botOutline;
        const factor = 1 + entry.inflate * thickness;
        entry.mesh.scale.copy(entry.baseScale).multiplyScalar(factor);
      }
    },
    getAimPointWorld(out, preferHead) {
      group.updateMatrixWorld(true);
      out.copy(preferHead ? headCenterLocal : chestCenterLocal);
      return out.applyMatrix4(group.matrixWorld);
    },
    dispose() {
      for (const g of ownedGeos) g.dispose();
      for (const m of ownedMats) m.dispose();
    },
  };
}

function createGridNumberTarget(opts: CreateTargetOptions): TargetHandle {
  const group = new THREE.Group();
  const scale = Math.max(0.4, Math.min(1.6, opts.radius));
  const num = opts.gridNumber ?? 0;
  const label = num.toString().padStart(2, '0');

  const ownedGeos: THREE.BufferGeometry[] = [];
  const ownedMats: THREE.Material[] = [];
  const ownedTex: THREE.Texture[] = [];

  const tileW = 1.25 * scale;
  const tileH = 1.15 * scale;
  const tileD = 0.14 * scale;

  // Beveled-look layered dark tactical backing housing
  const frameGeo = new THREE.BoxGeometry(tileW + 0.05 * scale, tileH + 0.05 * scale, tileD * 0.72);
  ownedGeos.push(frameGeo);
  const frameMat = new THREE.MeshStandardMaterial({
    color: '#0E151D',
    roughness: 0.45,
    metalness: 0.35,
  });
  ownedMats.push(frameMat);
  const frameMesh = new THREE.Mesh(frameGeo, frameMat);
  frameMesh.position.z = -tileD * 0.16;
  group.add(frameMesh);

  // Main face canvas (updated on state transitions)
  const canvas = typeof document !== 'undefined' ? document.createElement('canvas') : null;
  let faceTex: THREE.CanvasTexture | null = null;
  if (canvas) {
    canvas.width = 256;
    canvas.height = 256;
    drawGridTileCanvas(canvas, label, 'idle', opts.sceneSettings.targetColor);
    faceTex = new THREE.CanvasTexture(canvas);
    faceTex.colorSpace = THREE.SRGBColorSpace;
    faceTex.anisotropy = 4;
    faceTex.needsUpdate = true;
    ownedTex.push(faceTex);
  }

  const sideMat = new THREE.MeshStandardMaterial({
    color: '#1E2A36',
    roughness: 0.5,
    metalness: 0.25,
  });
  const frontMat = new THREE.MeshBasicMaterial({
    map: faceTex ?? undefined,
    color: '#FFFFFF',
    transparent: true,
    opacity: 1,
  });
  ownedMats.push(sideMat, frontMat);

  const bodyGeo = new THREE.BoxGeometry(tileW, tileH, tileD);
  ownedGeos.push(bodyGeo);
  const materials = [sideMat, sideMat, sideMat, sideMat, frontMat, sideMat];
  const tileMesh = new THREE.Mesh(bodyGeo, materials);
  tileMesh.userData = { targetId: opts.targetId, zone: 'body' } satisfies TargetUserData;
  group.add(tileMesh);

  let currentState: GridTileState = 'idle';
  let accentHex = opts.sceneSettings.targetColor;

  const redraw = (): void => {
    if (!canvas || !faceTex) return;
    drawGridTileCanvas(canvas, label, currentState, accentHex);
    faceTex.needsUpdate = true;
    frontMat.opacity = currentState === 'cleared' ? 0.52 : 1.0;
    frameMat.color.set(
      currentState === 'cleared' ? '#0B2D2A' : currentState === 'error' ? '#4A2B06' : '#0E151D',
    );
  };

  return {
    group,
    shape: 'grid_number',
    hitMeshes: [tileMesh],
    setHitFlash() {
      // Grid tiles express feedback through explicit cleared/error states
    },
    setHpRatio() {
      // Single-hit tiles
    },
    setStride() {
      // Static tiles
    },
    setGridState(state) {
      if (state === currentState) return;
      currentState = state;
      redraw();
    },
    updateSceneStyle(sceneSettings) {
      accentHex = sceneSettings.targetColor;
      redraw();
    },
    getAimPointWorld(out) {
      return group.getWorldPosition(out);
    },
    dispose() {
      for (const g of ownedGeos) g.dispose();
      for (const m of ownedMats) m.dispose();
      for (const t of ownedTex) t.dispose();
    },
  };
}

function drawGridTileCanvas(
  canvas: HTMLCanvasElement,
  label: string,
  state: GridTileState,
  accentHex: string,
): void {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const w = canvas.width;
  const h = canvas.height;

  ctx.clearRect(0, 0, w, h);

  // Background gradient
  const grad = ctx.createLinearGradient(0, 0, 0, h);
  if (state === 'cleared') {
    grad.addColorStop(0, '#0E3330');
    grad.addColorStop(1, '#092220');
  } else if (state === 'error') {
    grad.addColorStop(0, '#593307');
    grad.addColorStop(1, '#3B1F03');
  } else {
    grad.addColorStop(0, '#222F3D');
    grad.addColorStop(1, '#161F29');
  }
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  // Subtle recessed inner bevel panel
  ctx.fillStyle =
    state === 'cleared'
      ? 'rgba(0, 185, 170, 0.12)'
      : state === 'error'
        ? 'rgba(255, 157, 46, 0.22)'
        : 'rgba(255, 255, 255, 0.035)';
  ctx.fillRect(16, 16, w - 32, h - 32);

  // Outer glowing tactical border
  const borderColor =
    state === 'cleared' ? '#00D4C0' : state === 'error' ? '#FF9D2E' : '#4E6275';
  ctx.strokeStyle = borderColor;
  ctx.lineWidth = state === 'error' ? 12 : 8;
  ctx.strokeRect(8, 8, w - 16, h - 16);

  // Subtle corner L-brackets
  const cornerColor =
    state === 'cleared' ? '#2EEAD8' : state === 'error' ? '#FFC266' : accentHex;
  ctx.strokeStyle = cornerColor;
  ctx.lineWidth = 6;
  const c = 26;
  const pad = 18;
  const corners: Array<[number, number, number, number]> = [
    [pad, pad, 1, 1],
    [w - pad, pad, -1, 1],
    [pad, h - pad, 1, -1],
    [w - pad, h - pad, -1, -1],
  ];
  for (const [cx, cy, sx, sy] of corners) {
    ctx.beginPath();
    ctx.moveTo(cx, cy + sy * c);
    ctx.lineTo(cx, cy);
    ctx.lineTo(cx + sx * c, cy);
    ctx.stroke();
  }

  // Bold geometric digits (00–15)
  ctx.font = '800 112px ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle =
    state === 'cleared' ? '#5EEAD4' : state === 'error' ? '#FFE0A3' : '#F4F7FA';
  ctx.fillText(label, w * 0.5, h * 0.53);
}

function clamp01(v: number): number {
  return Math.max(0, Math.min(1, v));
}

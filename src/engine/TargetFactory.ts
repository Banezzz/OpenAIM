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
  tacticalArmor?: boolean;
  gridNumber?: number; // 0..15 for grid_number
  crouched?: boolean; // lowers bot head center from 1.56m to 1.08m with grounded boots
}

export interface TargetHandle {
  readonly group: THREE.Group;
  readonly shape: TargetShape;
  readonly hitMeshes: THREE.Object3D[];
  setHitFlash(amount: number, hitHex: string, baseHex: string): void;
  setHpRatio(ratio: number): void;
  setStride(phase: number, speedNorm: number, leanRad?: number): void;
  setGridState(state: GridTileState): void;
  updateSceneStyle(sceneSettings: SceneSettings): void;
  updateOutlineDistance?(distanceMeters: number): void;
  setColorOverride?(hex: string | null): void;
  getAimPointWorld(out: THREE.Vector3, preferHead: boolean): THREE.Vector3;
  dispose(): void;
}

/**
 * Module-level shared static BufferGeometry cache.
 * Reusable geometries stay resident across target spawns/kills to avoid per-spawn GPU uploads
 * and are NEVER disposed by per-target handle.dispose() calls.
 */
const sharedGeometryCache = new Map<string, THREE.BufferGeometry>();

function getSharedGeo<T extends THREE.BufferGeometry>(key: string, factory: () => T): T {
  const existing = sharedGeometryCache.get(key);
  if (existing) return existing as T;
  const created = factory();
  sharedGeometryCache.set(key, created);
  return created;
}

function getSharedBox(w: number, h: number, d: number): THREE.BoxGeometry {
  return getSharedGeo(`box:${w}:${h}:${d}`, () => new THREE.BoxGeometry(w, h, d));
}

function getSharedSphere(r: number, widthSeg: number, heightSeg: number): THREE.SphereGeometry {
  return getSharedGeo(
    `sphere:${r}:${widthSeg}:${heightSeg}`,
    () => new THREE.SphereGeometry(r, widthSeg, heightSeg),
  );
}

function getSharedCylinder(
  radiusTop: number,
  radiusBottom: number,
  height: number,
  radialSeg: number,
): THREE.CylinderGeometry {
  return getSharedGeo(
    `cyl:${radiusTop}:${radiusBottom}:${height}:${radialSeg}`,
    () => new THREE.CylinderGeometry(radiusTop, radiusBottom, height, radialSeg),
  );
}

function getSharedPlane(w: number, h: number): THREE.PlaneGeometry {
  return getSharedGeo(`plane:${w}:${h}`, () => new THREE.PlaneGeometry(w, h));
}

const tmpLumaColor = new THREE.Color();
const tmpLumaRgb = { r: 0, g: 0, b: 0 };

function isBrightWall(wallHex: string): boolean {
  tmpLumaColor.set(wallHex);
  tmpLumaColor.getRGB(tmpLumaRgb, THREE.SRGBColorSpace);
  return tmpLumaRgb.r * 0.299 + tmpLumaRgb.g * 0.587 + tmpLumaRgb.b * 0.114 > 0.52;
}

function computeOutlineDistanceScale(distanceMeters: number): number {
  if (!Number.isFinite(distanceMeters)) return 1;
  if (distanceMeters < 8) {
    return 0.85 + 0.15 * clamp01(distanceMeters / 8);
  }
  if (distanceMeters <= 14) return 1;
  // 14m -> 1.0x, 24m -> 1.45x, gently capped at 1.7x
  return Math.min(1.7, 1 + ((distanceMeters - 14) / 10) * 0.45);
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
  const radius = Math.max(0.05, opts.radius);
  const ownedMats: THREE.Material[] = [];

  const baseColor = new THREE.Color(opts.sceneSettings.targetColor);
  // Scale unit sphere meshes rather than group so external group.scale multipliers remain relative to 1
  const bodyGeo = getSharedSphere(1, 28, 20);

  const bodyMat = new THREE.MeshStandardMaterial({
    color: baseColor.clone(),
    roughness: 0.36,
    metalness: 0.08,
    emissive: baseColor.clone(),
    emissiveIntensity: 0.24,
  });
  ownedMats.push(bodyMat);

  const bodyMesh = new THREE.Mesh(bodyGeo, bodyMat);
  bodyMesh.scale.setScalar(radius);
  bodyMesh.userData = { targetId: opts.targetId, zone: 'body' } satisfies TargetUserData;
  group.add(bodyMesh);

  // Subtle rim halo outline so spheres separate crisply against both dark and bright walls
  const rimGeo = getSharedSphere(1.075, 22, 16);
  const rimMat = new THREE.MeshBasicMaterial({
    color: baseColor.clone().lerp(new THREE.Color('#FFFFFF'), 0.35),
    side: THREE.BackSide,
    transparent: true,
    opacity: 0.34,
    depthWrite: false,
  });
  ownedMats.push(rimMat);
  const rimMesh = new THREE.Mesh(rimGeo, rimMat);
  rimMesh.scale.setScalar(radius);
  group.add(rimMesh);

  // Optional floating mini HP bar for multi-HP switching/tracking orbs (e.g. Switchtrack)
  const showHpBar = opts.maxHp > 1 && opts.maxHp < 9000;
  let hpFillMesh: THREE.Mesh | null = null;
  let hpFillMat: THREE.MeshBasicMaterial | null = null;
  const hpBarW = Math.max(0.36, Math.min(0.72, radius * 2.2));
  const hpBarH = 0.058;

  if (showHpBar) {
    const hpGroup = new THREE.Group();
    hpGroup.position.set(0, radius + 0.14, 0);
    group.add(hpGroup);

    const bgMat = new THREE.MeshBasicMaterial({
      color: '#0D141C',
      transparent: true,
      opacity: 0.82,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    ownedMats.push(bgMat);
    const bgMesh = new THREE.Mesh(getSharedPlane(1, 1), bgMat);
    bgMesh.scale.set(hpBarW + 0.036, hpBarH + 0.032, 1);
    bgMesh.renderOrder = 2;
    hpGroup.add(bgMesh);

    hpFillMat = new THREE.MeshBasicMaterial({
      color: '#00D9B5',
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    ownedMats.push(hpFillMat);
    // Unit-width left-anchored fill plane reused across all sphere radii
    const fillGeo = getSharedGeo('sphere:hp-fill-unit', () => {
      const geo = new THREE.PlaneGeometry(1, 1);
      geo.translate(0.5, 0, 0);
      return geo;
    });
    hpFillMesh = new THREE.Mesh(fillGeo, hpFillMat);
    hpFillMesh.position.set(-hpBarW * 0.5, 0, 0.004);
    hpFillMesh.scale.set(hpBarW, hpBarH, 1);
    hpFillMesh.renderOrder = 3;
    hpGroup.add(hpFillMesh);
  }

  const tmpBase = new THREE.Color();
  const tmpHit = new THREE.Color();
  const tmpWhite = new THREE.Color('#FFFFFF');
  let colorOverrideHex: string | null = null;
  let lastBaseHex = opts.sceneSettings.targetColor;
  let lastHitHex = opts.sceneSettings.targetHitColor;
  let lastFlashAmount = 0;

  const applyColor = (amount: number, hitHex: string, baseHex: string): void => {
    const t = clamp01(amount);
    tmpBase.set(colorOverrideHex ?? baseHex);
    tmpHit.set(hitHex);
    bodyMat.color.copy(tmpBase).lerp(tmpHit, t);
    bodyMat.emissive.copy(bodyMat.color);
    bodyMat.emissiveIntensity = 0.24 + t * 0.45;
    rimMat.color.copy(bodyMat.color).lerp(tmpWhite, t > 0 ? 0.38 : 0.35);
    rimMat.opacity = 0.34 + t * 0.3;
  };

  return {
    group,
    shape: 'sphere',
    hitMeshes: [bodyMesh],
    setHitFlash(amount, hitHex, baseHex) {
      lastFlashAmount = clamp01(amount);
      lastHitHex = hitHex;
      lastBaseHex = baseHex;
      applyColor(lastFlashAmount, lastHitHex, lastBaseHex);
    },
    setColorOverride(hex) {
      colorOverrideHex = hex;
      applyColor(lastFlashAmount, lastHitHex, lastBaseHex);
    },
    setHpRatio(ratio) {
      if (!hpFillMesh || !hpFillMat) return;
      const r = clamp01(ratio);
      hpFillMesh.scale.set(hpBarW * Math.max(0.001, r), hpBarH, 1);
      hpFillMesh.visible = r > 0.001;
      if (r > 0.55) {
        hpFillMat.color.set('#00D9B5');
      } else if (r > 0.28) {
        hpFillMat.color.set('#F59E0B');
      } else {
        hpFillMat.color.set('#FF4655');
      }
    },
    setStride() {
      // Not applicable to spheres
    },
    setGridState() {
      // Not applicable to spheres
    },
    updateSceneStyle(sceneSettings) {
      lastBaseHex = sceneSettings.targetColor;
      applyColor(lastFlashAmount, lastHitHex, lastBaseHex);
    },
    getAimPointWorld(out) {
      return group.getWorldPosition(out);
    },
    dispose() {
      for (const m of ownedMats) m.dispose();
    },
  };
}

interface BotOutlineEntry {
  mesh: THREE.Mesh;
  baseScale: THREE.Vector3;
  dims: [number, number, number];
  basePad: number;
  yPadFactor: number;
}

const DARK_ARMOR_HEX = '#CFD8E3';
const DARK_SUB_ARMOR_HEX = '#465361';
const DARK_GUN_HEX = '#1C222A';
const DARK_ARMOR_EMISSIVE = '#FFFFFF';
const DARK_ARMOR_EMISSIVE_INTENSITY = 0.02;

const BRIGHT_ARMOR_HEX = '#38414C';
const BRIGHT_SUB_ARMOR_HEX = '#222933';
const BRIGHT_GUN_HEX = '#14191F';
const BRIGHT_ARMOR_EMISSIVE = '#1E242C';
const BRIGHT_ARMOR_EMISSIVE_INTENSITY = 0.015;

const WAIST_PIVOT_Y = 0.84;
const MAX_LEAN_RAD = 0.14;

function createBotTarget(opts: CreateTargetOptions): TargetHandle {
  const group = new THREE.Group();
  const scale = Math.max(0.45, Math.min(2.2, opts.radius));
  group.scale.setScalar(scale);

  const ownedMats: THREE.Material[] = [];
  const hitMeshes: THREE.Object3D[] = [];
  const outlineEntries: BotOutlineEntry[] = [];

  const trackMat = <T extends THREE.Material>(m: T): T => {
    ownedMats.push(m);
    return m;
  };

  // High-readability adaptive armored tactical humanoid robot (~1.75m tall at scale = 1)
  const armorMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: DARK_ARMOR_HEX,
      roughness: 0.46,
      metalness: 0.14,
      emissive: DARK_ARMOR_EMISSIVE,
      emissiveIntensity: DARK_ARMOR_EMISSIVE_INTENSITY,
    }),
  );
  const subArmorMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: DARK_SUB_ARMOR_HEX,
      roughness: 0.58,
      metalness: 0.3,
    }),
  );
  const visorMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: opts.tacticalArmor ? '#14B8A6' : '#111820',
      roughness: 0.18,
      metalness: 0.62,
      emissive: '#22D3EE',
      emissiveIntensity: opts.tacticalArmor ? 0.65 : 0.28,
    }),
  );
  const accentMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: opts.sceneSettings.targetColor,
      roughness: 0.35,
      metalness: 0.18,
      emissive: opts.sceneSettings.targetColor,
      emissiveIntensity: 0.32,
    }),
  );
  const gunMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: DARK_GUN_HEX,
      roughness: 0.52,
      metalness: 0.36,
    }),
  );
  const outlineMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: opts.sceneSettings.botOutlineColor,
      side: THREE.BackSide,
      depthWrite: false,
    }),
  );

  const tmpArmorBase = new THREE.Color(DARK_ARMOR_HEX);
  const tmpArmorEmissiveBase = new THREE.Color(DARK_ARMOR_EMISSIVE);
  let baseArmorEmissiveIntensity = DARK_ARMOR_EMISSIVE_INTENSITY;

  const applyArmorPalette = (wallColorHex: string): void => {
    const bright = opts.tacticalArmor || isBrightWall(wallColorHex);
    const armorHex = bright ? BRIGHT_ARMOR_HEX : DARK_ARMOR_HEX;
    const subHex = bright ? BRIGHT_SUB_ARMOR_HEX : DARK_SUB_ARMOR_HEX;
    const gunHex = bright ? BRIGHT_GUN_HEX : DARK_GUN_HEX;
    const emissiveHex = bright ? BRIGHT_ARMOR_EMISSIVE : DARK_ARMOR_EMISSIVE;
    baseArmorEmissiveIntensity = bright
      ? BRIGHT_ARMOR_EMISSIVE_INTENSITY
      : DARK_ARMOR_EMISSIVE_INTENSITY;

    tmpArmorBase.set(armorHex);
    tmpArmorEmissiveBase.set(emissiveHex);
    armorMat.color.copy(tmpArmorBase);
    armorMat.emissive.copy(tmpArmorEmissiveBase);
    armorMat.emissiveIntensity = baseArmorEmissiveIntensity;
    armorMat.roughness = bright ? 0.54 : 0.46;
    armorMat.metalness = bright ? 0.18 : 0.14;
    subArmorMat.color.set(subHex);
    gunMat.color.set(gunHex);
  };

  applyArmorPalette(opts.sceneSettings.wallColor);

  let outlineEnabled = opts.sceneSettings.botOutline;
  let outlineThickness = Math.max(0.25, opts.sceneSettings.botOutlineThickness);
  let outlineDistanceScale = 1;

  const applyOutlineEntryScale = (entry: BotOutlineEntry): void => {
    const pad = entry.basePad * outlineThickness * outlineDistanceScale;
    const padY = pad * entry.yPadFactor;
    const [w, h, d] = entry.dims;
    const effW = w * entry.baseScale.x;
    const effH = h * entry.baseScale.y;
    const effD = d * entry.baseScale.z;
    // Exact per-axis world-space padding prevents elongated limbs from bulging vertically
    entry.mesh.scale.set(
      (effW + 2 * pad) / w,
      (effH + 2 * padY) / h,
      (effD + 2 * pad) / d,
    );
  };

  const applyAllOutlines = (): void => {
    for (let i = 0; i < outlineEntries.length; i++) {
      const entry = outlineEntries[i];
      entry.mesh.visible = outlineEnabled;
      if (outlineEnabled) {
        applyOutlineEntryScale(entry);
      }
    }
  };

  const addPart = (
    parent: THREE.Object3D,
    geo: THREE.BufferGeometry,
    dims: [number, number, number],
    mat: THREE.Material,
    pos: [number, number, number],
    options?: {
      zone?: HitZone;
      outlinePad?: number;
      outlineYFactor?: number;
      rot?: [number, number, number];
      partScale?: [number, number, number];
    },
  ): THREE.Mesh => {
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(pos[0], pos[1], pos[2]);
    if (options?.rot) mesh.rotation.set(options.rot[0], options.rot[1], options.rot[2]);
    if (options?.partScale) {
      mesh.scale.set(options.partScale[0], options.partScale[1], options.partScale[2]);
    }
    parent.add(mesh);

    if (options?.zone) {
      mesh.userData = { targetId: opts.targetId, zone: options.zone } satisfies TargetUserData;
      hitMeshes.push(mesh);
    }

    if (options?.outlinePad) {
      const outMesh = new THREE.Mesh(geo, outlineMat);
      outMesh.position.copy(mesh.position);
      outMesh.rotation.copy(mesh.rotation);
      const entry: BotOutlineEntry = {
        mesh: outMesh,
        baseScale: mesh.scale.clone(),
        dims,
        basePad: options.outlinePad,
        yPadFactor: options.outlineYFactor ?? 1,
      };
      outMesh.visible = outlineEnabled;
      applyOutlineEntryScale(entry);
      parent.add(outMesh);
      outlineEntries.push(entry);
    }
    return mesh;
  };

  const crouched = Boolean(opts.crouched);
  const crouchDropY = crouched ? 0.48 : 0;
  const basePivotY = WAIST_PIVOT_Y - crouchDropY;

  // Articulated upper body pivoted at the waist so lateral ADAD lean stays anchored on the hips
  const upperPivot = new THREE.Group();
  upperPivot.position.set(0, basePivotY, 0);
  group.add(upperPivot);

  const upperBody = new THREE.Group();
  upperBody.position.set(0, -WAIST_PIVOT_Y, 0);
  upperPivot.add(upperBody);

  // Head center anchored strictly at y = 1.56m (matching player eye height 1.58m for authentic headshot line)
  const headCenterLocal = new THREE.Vector3(0, 1.56, 0);
  const chestCenterLocal = new THREE.Vector3(0, 1.18, 0);

  // Head dome + dark visor + subtle crest (total height ~1.75m)
  // Keep head outline crisp and decoupled from torso/shoulder halos
  addPart(upperBody, getSharedSphere(0.145, 22, 16), [0.29, 0.29, 0.29], armorMat, [0, 1.56, 0], {
    zone: 'head',
    outlinePad: 0.0105,
    outlineYFactor: 0.92,
    partScale: [0.96, 1.06, 0.98],
  });
  // Dark curved visor front facing +Z (toward player at origin)
  addPart(upperBody, getSharedBox(0.21, 0.082, 0.09), [0.21, 0.082, 0.09], visorMat, [0, 1.565, 0.105], {
    zone: 'head',
  });
  // Tactical ear pods & subtle top crest fin reaching y = 1.75m
  addPart(upperBody, getSharedBox(0.036, 0.09, 0.11), [0.036, 0.09, 0.11], subArmorMat, [-0.14, 1.56, 0], {
    zone: 'head',
  });
  addPart(upperBody, getSharedBox(0.036, 0.09, 0.11), [0.036, 0.09, 0.11], subArmorMat, [0.14, 1.56, 0], {
    zone: 'head',
  });
  addPart(upperBody, getSharedBox(0.045, 0.055, 0.19), [0.045, 0.055, 0.19], accentMat, [0, 1.72, -0.01], {
    zone: 'head',
  });

  // Neck collar (unoutlined so head-to-shoulder silhouette stays cleanly separated)
  addPart(
    upperBody,
    getSharedCylinder(0.068, 0.078, 0.1, 12),
    [0.156, 0.1, 0.156],
    subArmorMat,
    [0, 1.4, 0],
    { zone: 'body' },
  );

  // Torso / chest armor plate (y: 0.94 -> 1.38)
  addPart(upperBody, getSharedBox(0.42, 0.44, 0.24), [0.42, 0.44, 0.24], armorMat, [0, 1.16, 0], {
    zone: 'body',
    outlinePad: 0.009,
    outlineYFactor: 0.72,
  });
  // Chest bevel plate & team accent collar stripe
  addPart(upperBody, getSharedBox(0.35, 0.23, 0.06), [0.35, 0.23, 0.06], armorMat, [0, 1.22, 0.13], {
    zone: 'body',
  });
  addPart(upperBody, getSharedBox(0.32, 0.048, 0.07), [0.32, 0.048, 0.07], accentMat, [0, 1.31, 0.135], {
    zone: 'body',
  });
  addPart(upperBody, getSharedBox(0.3, 0.13, 0.255), [0.3, 0.13, 0.255], subArmorMat, [0, 1.0, 0], {
    zone: 'body',
  });

  // Pelvis / tactical belt (y: 0.78 -> 0.94)
  addPart(upperBody, getSharedBox(0.38, 0.17, 0.23), [0.38, 0.17, 0.23], subArmorMat, [0, 0.86, 0], {
    zone: 'body',
    outlinePad: 0.0085,
  });

  // Shoulder pauldrons
  addPart(upperBody, getSharedBox(0.14, 0.15, 0.2), [0.14, 0.15, 0.2], armorMat, [-0.275, 1.29, 0], {
    zone: 'body',
    outlinePad: 0.0085,
    outlineYFactor: 0.78,
  });
  addPart(upperBody, getSharedBox(0.14, 0.15, 0.2), [0.14, 0.15, 0.2], armorMat, [0.275, 1.29, 0], {
    zone: 'body',
    outlinePad: 0.0085,
    outlineYFactor: 0.78,
  });
  addPart(upperBody, getSharedBox(0.148, 0.036, 0.208), [0.148, 0.036, 0.208], accentMat, [-0.275, 1.33, 0]);
  addPart(upperBody, getSharedBox(0.148, 0.036, 0.208), [0.148, 0.036, 0.208], accentMat, [0.275, 1.33, 0]);

  // Arms bent forward holding compact tactical rifle silhouette across chest
  const armGroup = new THREE.Group();
  upperBody.add(armGroup);

  addPart(armGroup, getSharedBox(0.105, 0.26, 0.11), [0.105, 0.26, 0.11], armorMat, [-0.28, 1.12, 0.06], {
    zone: 'body',
    rot: [-0.42, 0, -0.14],
    outlinePad: 0.008,
  });
  addPart(armGroup, getSharedBox(0.105, 0.26, 0.11), [0.105, 0.26, 0.11], armorMat, [0.28, 1.12, 0.06], {
    zone: 'body',
    rot: [-0.42, 0, 0.14],
    outlinePad: 0.008,
  });
  // Forearms reaching inward to rifle
  addPart(armGroup, getSharedBox(0.09, 0.22, 0.09), [0.09, 0.22, 0.09], subArmorMat, [-0.17, 1.07, 0.2], {
    zone: 'body',
    rot: [-1.25, 0.45, 0.2],
  });
  addPart(armGroup, getSharedBox(0.09, 0.22, 0.09), [0.09, 0.22, 0.09], subArmorMat, [0.16, 1.07, 0.2], {
    zone: 'body',
    rot: [-1.25, -0.35, -0.2],
  });
  // Compact dark rifle silhouette pointing toward player (+Z slightly canted)
  addPart(armGroup, getSharedBox(0.065, 0.09, 0.44), [0.065, 0.09, 0.44], gunMat, [0.02, 1.09, 0.26], {
    rot: [0, -0.18, 0],
  });
  addPart(
    armGroup,
    getSharedCylinder(0.015, 0.015, 0.28, 8),
    [0.03, 0.28, 0.03],
    gunMat,
    [-0.04, 1.105, 0.56],
    { rot: [Math.PI / 2, 0, 0.18] },
  );
  addPart(armGroup, getSharedBox(0.042, 0.12, 0.055), [0.042, 0.12, 0.055], gunMat, [0.01, 1.01, 0.31], {
    rot: [0.2, -0.18, 0],
  });

  // Two articulated legs pivoted cleanly at hips (y = 0.82 -> feet grounded at y = 0.0)
  const buildLeg = (hipX: number): THREE.Group => {
    const legPivot = new THREE.Group();
    legPivot.position.set(hipX, 0.82, 0);
    group.add(legPivot);

    // Thigh
    addPart(legPivot, getSharedBox(0.145, 0.38, 0.165), [0.145, 0.38, 0.165], armorMat, [0, -0.2, 0], {
      zone: 'body',
      outlinePad: 0.0085,
    });
    // Knee joint
    addPart(legPivot, getSharedBox(0.13, 0.1, 0.15), [0.13, 0.1, 0.15], subArmorMat, [0, -0.41, 0.015], {
      zone: 'body',
    });
    // Shin
    addPart(legPivot, getSharedBox(0.125, 0.34, 0.145), [0.125, 0.34, 0.145], armorMat, [0, -0.61, 0], {
      zone: 'body',
      outlinePad: 0.0085,
    });
    // Tactical boot resting flush at y = -0.82 (world y = 0)
    addPart(legPivot, getSharedBox(0.14, 0.11, 0.24), [0.14, 0.11, 0.24], subArmorMat, [0, -0.765, 0.045], {
      zone: 'body',
    });

    return legPivot;
  };

  const leftLeg = buildLeg(-0.125);
  const rightLeg = buildLeg(0.125);
  if (crouched) {
    const crouchedHipY = 0.82 - crouchDropY;
    const legScaleY = crouchedHipY / 0.82;
    leftLeg.position.y = crouchedHipY;
    rightLeg.position.y = crouchedHipY;
    leftLeg.scale.set(1.04, legScaleY, 1.12);
    rightLeg.scale.set(1.04, legScaleY, 1.12);
  }

  // Optional floating overhead crisp HP bar (shown when maxHp > 1 && maxHp < 9000)
  const showHpBar = opts.maxHp > 1 && opts.maxHp < 9000;
  let hpFillMesh: THREE.Mesh | null = null;
  let hpFillMat: THREE.MeshBasicMaterial | null = null;
  const hpBarW = 0.68;
  const hpBarH = 0.072;

  if (showHpBar) {
    const hpGroup = new THREE.Group();
    hpGroup.position.set(0, 1.96 - crouchDropY, 0);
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
    const bgMesh = new THREE.Mesh(getSharedPlane(hpBarW + 0.04, hpBarH + 0.036), bgMat);
    hpGroup.add(bgMesh);

    hpFillMat = trackMat(
      new THREE.MeshBasicMaterial({
        color: '#00D9B5',
        side: THREE.DoubleSide,
        depthWrite: false,
      }),
    );
    // Shift origin to left edge once inside shared cache so scaling X shrinks right-to-left
    const fillGeo = getSharedGeo(`bot:hp-fill:${hpBarW}:${hpBarH}`, () => {
      const geo = new THREE.PlaneGeometry(hpBarW, hpBarH);
      geo.translate(hpBarW * 0.5, 0, 0);
      return geo;
    });
    hpFillMesh = new THREE.Mesh(fillGeo, hpFillMat);
    hpFillMesh.position.set(-hpBarW * 0.5, 0, 0.004);
    hpFillMesh.renderOrder = 3;
    hpGroup.add(hpFillMesh);
  }

  const tmpHit = new THREE.Color();
  const tmpTargetAccent = new THREE.Color(opts.sceneSettings.targetColor);
  let smoothLeanRad = 0;

  return {
    group,
    shape: 'bot',
    hitMeshes,
    setHitFlash(amount, hitHex, baseHex) {
      const t = clamp01(amount);
      tmpHit.set(hitHex);
      tmpTargetAccent.set(baseHex);
      armorMat.color.copy(tmpArmorBase).lerp(tmpHit, t * 0.72);
      armorMat.emissive.copy(tmpArmorEmissiveBase).lerp(tmpHit, t);
      armorMat.emissiveIntensity = baseArmorEmissiveIntensity + t * 0.48;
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
    setStride(phase, speedNorm, leanRad) {
      const amp = clamp01(speedNorm);
      const swing = Math.sin(phase) * 0.52 * amp;
      leftLeg.rotation.x = swing;
      rightLeg.rotation.x = -swing;
      // Subtle vertical stride bob keeping head nearly level for crisp tactical readability
      upperPivot.position.y = basePivotY + Math.abs(Math.cos(phase)) * 0.022 * amp;
      armGroup.rotation.y = Math.sin(phase) * 0.04 * amp;

      // Subtle smooth lateral body roll telegraphing ADAD strafe reversals
      const targetLean =
        leanRad !== undefined && Number.isFinite(leanRad)
          ? Math.max(-MAX_LEAN_RAD, Math.min(MAX_LEAN_RAD, leanRad))
          : 0;
      smoothLeanRad += (targetLean - smoothLeanRad) * 0.28;
      if (targetLean === 0 && Math.abs(smoothLeanRad) < 0.0005) {
        smoothLeanRad = 0;
      }
      upperPivot.rotation.z = smoothLeanRad;
    },
    setGridState() {
      // Not applicable to bots
    },
    updateSceneStyle(sceneSettings) {
      applyArmorPalette(sceneSettings.wallColor);
      accentMat.color.set(sceneSettings.targetColor);
      accentMat.emissive.set(sceneSettings.targetColor);
      outlineMat.color.set(sceneSettings.botOutlineColor);
      outlineEnabled = sceneSettings.botOutline;
      outlineThickness = Math.max(0.25, sceneSettings.botOutlineThickness);
      applyAllOutlines();
    },
    updateOutlineDistance(distanceMeters) {
      const nextScale = computeOutlineDistanceScale(distanceMeters);
      if (Math.abs(nextScale - outlineDistanceScale) <= 0.01) return;
      outlineDistanceScale = nextScale;
      if (outlineEnabled) {
        for (let i = 0; i < outlineEntries.length; i++) {
          applyOutlineEntryScale(outlineEntries[i]);
        }
      }
    },
    getAimPointWorld(out, preferHead) {
      group.updateMatrixWorld(true);
      out.copy(preferHead ? headCenterLocal : chestCenterLocal);
      return out.applyMatrix4(upperBody.matrixWorld);
    },
    dispose() {
      for (const m of ownedMats) m.dispose();
    },
  };
}

function createGridNumberTarget(opts: CreateTargetOptions): TargetHandle {
  const group = new THREE.Group();
  const scale = Math.max(0.4, Math.min(1.6, opts.radius));
  const num = opts.gridNumber ?? 0;
  const label = num.toString().padStart(2, '0');

  const ownedMats: THREE.Material[] = [];
  const ownedTex: THREE.Texture[] = [];

  const baseW = 1.25;
  const baseH = 1.15;
  const baseD = 0.14;

  // Beveled-look layered dark tactical backing housing (shared unit-scale geometry)
  const frameGeo = getSharedBox(baseW + 0.05, baseH + 0.05, baseD * 0.72);
  const frameMat = new THREE.MeshStandardMaterial({
    color: '#0E151D',
    roughness: 0.45,
    metalness: 0.35,
  });
  ownedMats.push(frameMat);
  const frameMesh = new THREE.Mesh(frameGeo, frameMat);
  frameMesh.scale.setScalar(scale);
  frameMesh.position.z = -baseD * scale * 0.16;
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

  const bodyGeo = getSharedBox(baseW, baseH, baseD);
  const materials = [sideMat, sideMat, sideMat, sideMat, frontMat, sideMat];
  const tileMesh = new THREE.Mesh(bodyGeo, materials);
  tileMesh.scale.setScalar(scale);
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

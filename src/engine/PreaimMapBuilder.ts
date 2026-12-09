import * as THREE from 'three';
import {
  computeRouteCoverBoxes,
  getDefenderHeadPosition,
  getFloorElevationAt,
  getPreaimMapById,
  PREAIM_PLAYER_EYE_HEIGHT,
  type PreaimBoxSpec,
  type PreaimDefenderAngle,
  type PreaimFloorZoneSpec,
  type PreaimMapRoute,
  type PreaimRampSpec,
} from '../core/preaimMaps';
import type { AppLanguage, SceneSettings } from '../core/types';

export interface PreaimTeachingStateOptions {
  teachingMode?: boolean;
  activeWaypointIdx?: number;
  nextAngleId?: string | null;
  clearedAngleIds?: ReadonlySet<string> | readonly string[];
  language?: AppLanguage;
}

export interface PreaimMapSceneHandle {
  readonly group: THREE.Group;
  readonly envMeshes: THREE.Object3D[];
  readonly coverBoxes: THREE.Box3[];
  updateTeachingState(
    optionsOrTeachingMode: PreaimTeachingStateOptions | boolean,
    activeWaypointIdx?: number,
    nextAngleId?: string | null,
  ): void;
  updateSceneColors(sceneSettings: SceneSettings): void;
  dispose(): void;
}

interface WaypointVisualRefs {
  index: number;
  ringMat: THREE.MeshBasicMaterial;
  chevronMat: THREE.MeshBasicMaterial;
  sliceBarMat: THREE.MeshBasicMaterial;
}

const UP_AXIS = new THREE.Vector3(0, 1, 0);

/**
 * Builds a complete high-contrast Valorant-inspired 3D tactical greybox arena for a `PreaimMapRoute`,
 * including doorways, elevated Heaven rafters with railings, sunken pits, sloped ramps, radianite crates
 * with 1.58m headshot horizon trim, floor progression chevrons, CanvasTexture callout nameplates, and
 * live-updatable Teaching Mode X-ray pre-aim ghost + sightline corridor guides.
 */
export function buildPreaimMapScene(
  route: PreaimMapRoute,
  sceneSettings: SceneSettings,
  options?: PreaimTeachingStateOptions,
): PreaimMapSceneHandle {
  const group = new THREE.Group();
  group.name = `preaim-map-${route.id}`;

  const archGroup = new THREE.Group();
  archGroup.name = 'preaim-architecture';
  const guideGroup = new THREE.Group();
  guideGroup.name = 'preaim-waypoints';
  const placardGroup = new THREE.Group();
  placardGroup.name = 'preaim-placards';
  const placardTexts: string[] = [];
  placardGroup.userData.placardTexts = placardTexts;
  const teachingGroup = new THREE.Group();
  teachingGroup.name = 'preaim-teaching-guides';

  group.add(archGroup, guideGroup, placardGroup, teachingGroup);

  const ownedGeos: THREE.BufferGeometry[] = [];
  const ownedMats: THREE.Material[] = [];
  const ownedTexs: THREE.Texture[] = [];
  const envMeshes: THREE.Object3D[] = [];

  const trackGeo = <T extends THREE.BufferGeometry>(geo: T): T => {
    ownedGeos.push(geo);
    return geo;
  };
  const trackMat = <T extends THREE.Material>(mat: T): T => {
    ownedMats.push(mat);
    return mat;
  };
  const trackTex = <T extends THREE.Texture>(tex: T): T => {
    ownedTexs.push(tex);
    return tex;
  };

  // Exact 1:1 physical cover AABBs shared with pure sightline math in `preaimMaps.ts`
  const coverBoxes: THREE.Box3[] = computeRouteCoverBoxes(route).map(
    (b) =>
      new THREE.Box3(
        new THREE.Vector3(b.min.x, b.min.y, b.min.z),
        new THREE.Vector3(b.max.x, b.max.y, b.max.z),
      ),
  );

  const mapMeta = getPreaimMapById(route.mapId);
  const accentHex = route.accentHex || mapMeta.accentHex;
  let activeLanguage: AppLanguage = options?.language ?? 'zh-CN';
  const formatPlacardText = (zh: string, en: string): string =>
    activeLanguage === 'en-US' ? en : `${zh} · ${en}`;

  // Live-updatable core greybox PBR materials
  const floorMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: sceneSettings.floorColor,
      roughness: 0.86,
      metalness: 0.06,
    }),
  );
  const pitFloorMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: sceneSettings.floorColor,
      roughness: 0.9,
      metalness: 0.08,
    }),
  );
  const wallMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: sceneSettings.wallColor,
      roughness: 0.88,
      metalness: 0.05,
    }),
  );
  const pillarMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: sceneSettings.wallColor,
      roughness: 0.75,
      metalness: 0.14,
    }),
  );
  const coverMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: sceneSettings.wallColor,
      roughness: 0.68,
      metalness: 0.18,
    }),
  );
  const steelTrimMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#DCE4EC',
      roughness: 0.4,
      metalness: 0.28,
    }),
  );
  const darkPlinthMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#18222D',
      roughness: 0.52,
      metalness: 0.34,
    }),
  );
  const crossLineMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: sceneSettings.crossLineColor,
      transparent: true,
      opacity: 0.5,
      depthWrite: false,
    }),
  );
  const headTickMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: '#FF4655',
      transparent: true,
      opacity: 0.86,
    }),
  );
  const accentGlowMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: accentHex,
      transparent: true,
      opacity: 0.82,
    }),
  );

  const gridMeshes: THREE.Object3D[] = [];
  const crossLineMeshes: THREE.Object3D[] = [];

  let gridMat: THREE.MeshBasicMaterial | null = null;
  const gridTex = createTacticalGridTexture(256, 2);
  if (gridTex) {
    trackTex(gridTex);
    gridTex.wrapS = THREE.RepeatWrapping;
    gridTex.wrapT = THREE.RepeatWrapping;
    gridMat = trackMat(
      new THREE.MeshBasicMaterial({
        color: sceneSettings.gridColor,
        alphaMap: gridTex,
        transparent: true,
        opacity: 0.38,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -1,
      }),
    );
  }

  const addBoxMesh = (
    parent: THREE.Object3D,
    w: number,
    h: number,
    d: number,
    mat: THREE.Material,
    x: number,
    y: number,
    z: number,
    raycast = false,
  ): THREE.Mesh => {
    const mesh = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(w, h, d)), mat);
    mesh.position.set(x, y, z);
    parent.add(mesh);
    if (raycast) envMeshes.push(mesh);
    return mesh;
  };

  // ==========================================================================
  // 1. Base Floor (with exact rectangular cutout around any sunken pit/stairs)
  // ==========================================================================
  const { xMin, xMax, zMin, zMax, ceilingY } = route.arenaBounds;
  const sunkenRect = computeSunkenCutoutRect(route);

  const addHorizontalFloorQuad = (
    qx0: number,
    qx1: number,
    qz0: number,
    qz1: number,
    y: number,
    mat: THREE.Material,
    withGrid: boolean,
  ): void => {
    const qw = qx1 - qx0;
    const qd = qz1 - qz0;
    if (qw <= 0.02 || qd <= 0.02) return;
    const cx = (qx0 + qx1) * 0.5;
    const cz = (qz0 + qz1) * 0.5;

    const plane = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(qw, qd)), mat);
    plane.rotation.x = -Math.PI / 2;
    plane.position.set(cx, y, cz);
    archGroup.add(plane);
    envMeshes.push(plane);

    if (withGrid && gridMat) {
      const gGeo = trackGeo(new THREE.PlaneGeometry(qw, qd));
      scalePlaneUv(gGeo, qw / 2, qd / 2);
      const gMesh = new THREE.Mesh(gGeo, gridMat);
      gMesh.rotation.x = -Math.PI / 2;
      gMesh.position.set(cx, y + 0.005, cz);
      archGroup.add(gMesh);
      gridMeshes.push(gMesh);
    }
  };

  if (!sunkenRect) {
    addHorizontalFloorQuad(xMin, xMax, zMin, zMax, route.baseFloorY, floorMat, true);
  } else {
    // Subdivide baseFloorY cleanly around sunken pit + stairs opening so pit is genuinely recessed
    addHorizontalFloorQuad(xMin, xMax, zMin, sunkenRect.z0, route.baseFloorY, floorMat, true);
    addHorizontalFloorQuad(xMin, xMax, sunkenRect.z1, zMax, route.baseFloorY, floorMat, true);
    addHorizontalFloorQuad(
      xMin,
      sunkenRect.x0,
      sunkenRect.z0,
      sunkenRect.z1,
      route.baseFloorY,
      floorMat,
      true,
    );
    addHorizontalFloorQuad(
      sunkenRect.x1,
      xMax,
      sunkenRect.z0,
      sunkenRect.z1,
      route.baseFloorY,
      floorMat,
      true,
    );
  }

  // ==========================================================================
  // 2. Sunken Pit & Raised Walkable Floor Zones
  // ==========================================================================
  for (const zone of route.floorZones) {
    buildFloorZoneGeometry(zone);
  }

  function buildFloorZoneGeometry(zone: PreaimFloorZoneSpec): void {
    const zw = zone.xRange[1] - zone.xRange[0];
    const zd = zone.zRange[1] - zone.zRange[0];
    const cx = (zone.xRange[0] + zone.xRange[1]) * 0.5;
    const cz = (zone.zRange[0] + zone.zRange[1]) * 0.5;
    const y = zone.elevationY;

    if (y < route.baseFloorY - 0.01) {
      // Sunken basin floor + concrete pit retaining walls
      addHorizontalFloorQuad(
        zone.xRange[0],
        zone.xRange[1],
        zone.zRange[0],
        zone.zRange[1],
        y,
        pitFloorMat,
        true,
      );
      const depthH = route.baseFloorY - y;
      const midY = y + depthH * 0.5;
      addBoxMesh(archGroup, 0.16, depthH, zd, pillarMat, zone.xRange[0] - 0.08, midY, cz, true);
      addBoxMesh(archGroup, 0.16, depthH, zd, pillarMat, zone.xRange[1] + 0.08, midY, cz, true);
      addBoxMesh(archGroup, zw + 0.32, depthH, 0.16, pillarMat, cx, midY, zone.zRange[0] - 0.08, true);
      // Warning curb tape around pit rim
      addBoxMesh(archGroup, 0.07, 0.025, zd, accentGlowMat, zone.xRange[0] - 0.04, route.baseFloorY + 0.014, cz);
      addBoxMesh(archGroup, 0.07, 0.025, zd, accentGlowMat, zone.xRange[1] + 0.04, route.baseFloorY + 0.014, cz);
    } else if (y > route.baseFloorY + 0.01) {
      // Elevated walkable site platform block
      const h = y - route.baseFloorY;
      addBoxMesh(archGroup, zw, h, zd, coverMat, cx, route.baseFloorY + h * 0.5, cz, true);
      addHorizontalFloorQuad(
        zone.xRange[0],
        zone.xRange[1],
        zone.zRange[0],
        zone.zRange[1],
        y + 0.002,
        floorMat,
        true,
      );
      // Crisp top deck edge trim
      addBoxMesh(archGroup, zw + 0.04, 0.04, 0.06, accentGlowMat, cx, y - 0.01, zone.zRange[1] + 0.01);
      addBoxMesh(archGroup, zw + 0.04, 0.04, 0.06, steelTrimMat, cx, y - 0.01, zone.zRange[0] - 0.01);
    }

    if (zone.labelZh && zone.labelEn) {
      addFloatingPlacard(
        formatPlacardText(zone.labelZh, zone.labelEn),
        cx,
        Math.max(route.baseFloorY, y) + 0.38,
        zone.zRange[1] - 0.25,
        accentHex,
        1.55,
      );
    }
  }

  // ==========================================================================
  // 3. Sloped 3D Tactical Ramps (extruded side profile + anti-slip deck)
  // ==========================================================================
  const deckTex = createRampDeckTexture(512, 256, accentHex);
  if (deckTex) {
    trackTex(deckTex);
    deckTex.wrapS = THREE.RepeatWrapping;
    deckTex.wrapT = THREE.RepeatWrapping;
  }
  const rampDeckMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: deckTex ? '#FFFFFF' : '#334155',
      ...(deckTex ? { map: deckTex } : {}),
      roughness: 0.78,
      metalness: 0.15,
      polygonOffset: true,
      polygonOffsetFactor: -1,
    }),
  );

  for (const ramp of route.ramps) {
    buildRampGeometry(ramp);
  }

  function buildRampGeometry(ramp: PreaimRampSpec): void {
    const [x0, x1] = ramp.xRange;
    const [z0, z1] = ramp.zRange;
    const w = x1 - x0;
    const d = z1 - z0;
    const cx = (x0 + x1) * 0.5;
    const cz = (z0 + z1) * 0.5;
    const baseBottomY = Math.min(route.baseFloorY, ramp.yAtMin, ramp.yAtMax) - 0.12;

    if (ramp.slopeAxis === 'z') {
      // Build 2D side profile in (Z, Y) and extrude along X, or build exact 6-face BufferGeometry
      const wedgeGeo = trackGeo(createZSlopeWedgeGeometry(x0, x1, z0, z1, ramp.yAtMin, ramp.yAtMax, baseBottomY));
      const wedgeMesh = new THREE.Mesh(wedgeGeo, coverMat);
      archGroup.add(wedgeMesh);
      envMeshes.push(wedgeMesh);

      const rise = ramp.yAtMax - ramp.yAtMin;
      const slopeLen = Math.hypot(d, rise);
      // Angle around X axis so plane normal tilts to match y(z) = yAtMin + ((z - z0)/d) * rise
      const pitchAroundX = Math.atan2(rise, d);

      const deckGeo = trackGeo(new THREE.PlaneGeometry(w - 0.12, slopeLen));
      scalePlaneUv(deckGeo, Math.max(1, w / 2.2), Math.max(1, slopeLen / 2.0));
      const deckMesh = new THREE.Mesh(deckGeo, rampDeckMat);
      // Default PlaneGeometry lies in XY facing +Z; rotating -pi/2 + pitchAroundX aligns +Y_local with +Z_world slope
      deckMesh.rotation.x = -Math.PI / 2 + pitchAroundX;
      deckMesh.position.set(cx, (ramp.yAtMin + ramp.yAtMax) * 0.5 + 0.008, cz);
      archGroup.add(deckMesh);
      envMeshes.push(deckMesh);

      // Glowing side guide rails along the ramp
      const railGeo = trackGeo(new THREE.BoxGeometry(0.07, 0.045, slopeLen));
      for (const rx of [x0 + 0.05, x1 - 0.05]) {
        const rail = new THREE.Mesh(railGeo, accentGlowMat);
        rail.rotation.x = pitchAroundX;
        rail.position.set(rx, (ramp.yAtMin + ramp.yAtMax) * 0.5 + 0.024, cz);
        archGroup.add(rail);
      }

      // If ramp descends below baseFloorY, add retaining sidewalls up to baseFloorY
      if (Math.min(ramp.yAtMin, ramp.yAtMax) < route.baseFloorY - 0.01) {
        const wallH = route.baseFloorY - Math.min(ramp.yAtMin, ramp.yAtMax);
        const wallY = route.baseFloorY - wallH * 0.5;
        addBoxMesh(archGroup, 0.16, wallH, d, pillarMat, x0 - 0.08, wallY, cz, true);
        addBoxMesh(archGroup, 0.16, wallH, d, pillarMat, x1 + 0.08, wallY, cz, true);
      }
    } else {
      const wedgeGeo = trackGeo(createXSlopeWedgeGeometry(x0, x1, z0, z1, ramp.yAtMin, ramp.yAtMax, baseBottomY));
      const wedgeMesh = new THREE.Mesh(wedgeGeo, coverMat);
      archGroup.add(wedgeMesh);
      envMeshes.push(wedgeMesh);

      const rise = ramp.yAtMax - ramp.yAtMin;
      const slopeLen = Math.hypot(w, rise);
      const rollAroundZ = Math.atan2(rise, w);

      const deckGeo = trackGeo(new THREE.PlaneGeometry(slopeLen, d - 0.12));
      const deckMesh = new THREE.Mesh(deckGeo, rampDeckMat);
      deckMesh.rotation.order = 'ZYX';
      deckMesh.rotation.x = -Math.PI / 2;
      deckMesh.rotation.z = rollAroundZ;
      deckMesh.position.set(cx, (ramp.yAtMin + ramp.yAtMax) * 0.5 + 0.008, cz);
      archGroup.add(deckMesh);
      envMeshes.push(deckMesh);
    }

    if (ramp.labelZh && ramp.labelEn) {
      addFloatingPlacard(
        formatPlacardText(ramp.labelZh, ramp.labelEn),
        cx,
        Math.max(ramp.yAtMin, ramp.yAtMax) + 0.45,
        cz,
        accentHex,
        1.5,
      );
    }
  }

  // ==========================================================================
  // 4. Overhead Ceiling Rafters & Horizon Reference Lines
  // ==========================================================================
  const arenaW = xMax - xMin;
  const arenaD = zMax - zMin;
  const arenaCx = (xMin + xMax) * 0.5;
  const arenaCz = (zMin + zMax) * 0.5;

  const lightStripMat = trackMat(
    new THREE.MeshBasicMaterial({ color: '#E8F2FC', transparent: true, opacity: 0.72 }),
  );
  for (let rz = Math.ceil(zMin / 6) * 6 + 2; rz <= zMax - 2; rz += 6) {
    addBoxMesh(archGroup, arenaW, 0.36, 0.52, pillarMat, arenaCx, ceilingY - 0.18, rz);
    addBoxMesh(archGroup, Math.min(7.5, arenaW * 0.44), 0.07, 0.2, lightStripMat, arenaCx, ceilingY - 0.38, rz);
  }

  // Subtle back/side 1.58m headshot horizon reference strip
  const backHorizon = new THREE.Mesh(
    trackGeo(new THREE.PlaneGeometry(arenaW, 0.036)),
    crossLineMat,
  );
  backHorizon.position.set(arenaCx, route.baseFloorY + PREAIM_PLAYER_EYE_HEIGHT, zMin + 0.04);
  archGroup.add(backHorizon);
  crossLineMeshes.push(backHorizon);

  const centerAxisLine = new THREE.Mesh(
    trackGeo(new THREE.PlaneGeometry(0.045, arenaD)),
    crossLineMat,
  );
  centerAxisLine.rotation.x = -Math.PI / 2;
  centerAxisLine.position.set(0, route.baseFloorY + 0.009, arenaCz);
  archGroup.add(centerAxisLine);
  crossLineMeshes.push(centerAxisLine);

  // ==========================================================================
  // 5. Architectural Walls, Radianite Crates, Head-Glitch Bunkers & Heaven Decks
  // ==========================================================================
  const customCrateMats = new Map<string, THREE.MeshStandardMaterial>();
  const getCrateAccentMat = (hex: string): THREE.MeshStandardMaterial => {
    const existing = customCrateMats.get(hex);
    if (existing) return existing;
    const created = trackMat(
      new THREE.MeshStandardMaterial({
        color: hex,
        roughness: 0.46,
        metalness: 0.24,
      }),
    );
    customCrateMats.set(hex, created);
    return created;
  };

  const railingGlassMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#38BDF8',
      roughness: 0.25,
      metalness: 0.4,
      transparent: true,
      opacity: 0.28,
    }),
  );

  for (const box of route.boxes) {
    buildArchitecturalBox(box);
  }

  function buildArchitecturalBox(spec: PreaimBoxSpec): void {
    const [cx, cy, cz] = spec.center;
    const [w, h, d] = spec.size;
    const bottomY = cy - h * 0.5;
    const topY = cy + h * 0.5;
    const isPerimeter = spec.id.includes('-bound-');

    if (spec.kind === 'head_glitch') {
      // Flush top rail strictly capped at topY so visual lip matches physical AABB 1:1
      const railH = Math.min(0.085, h * 0.12);
      const bodyH = h - railH;
      const baseMat = spec.accentHex ? getCrateAccentMat(spec.accentHex) : coverMat;
      addBoxMesh(archGroup, w, bodyH, d, baseMat, cx, bottomY + bodyH * 0.5, cz, true);
      addBoxMesh(archGroup, w + 0.04, railH, d + 0.04, darkPlinthMat, cx, topY - railH * 0.5, cz, true);
      // High-visibility headshot calibration micro-strip 4.5cm below the top lip
      addBoxMesh(archGroup, w + 0.05, 0.028, d + 0.055, accentGlowMat, cx, topY - 0.048, cz);
      addBoxMesh(archGroup, Math.min(0.55, w * 0.35), 0.034, d + 0.062, headTickMat, cx, topY - 0.048, cz);
    } else if (spec.kind === 'radianite' || spec.kind === 'crate') {
      const coreHex = spec.accentHex || mapMeta.crateHex;
      const coreMat = getCrateAccentMat(coreHex);
      addBoxMesh(archGroup, w, h, d, coreMat, cx, cy, cz, true);
      // Armored corner posts & top cap bezel
      addBoxMesh(archGroup, w + 0.05, 0.08, d + 0.05, darkPlinthMat, cx, topY - 0.04, cz);
      addBoxMesh(archGroup, w + 0.05, 0.08, d + 0.05, darkPlinthMat, cx, bottomY + 0.04, cz);
      for (const sx of [-1, 1]) {
        for (const sz of [-1, 1]) {
          addBoxMesh(
            archGroup,
            0.07,
            h,
            0.07,
            steelTrimMat,
            cx + sx * (w * 0.5 - 0.02),
            cy,
            cz + sz * (d * 0.5 - 0.02),
          );
        }
      }
      if (spec.headLineTrim) {
        const localFloorY = getFloorElevationAt(route, cx, cz);
        const trimY = localFloorY + PREAIM_PLAYER_EYE_HEIGHT;
        if (trimY > bottomY + 0.12 && trimY < topY - 0.1) {
          addBoxMesh(archGroup, w + 0.04, 0.055, d + 0.04, headTickMat, cx, trimY, cz);
        }
      }
    } else if (spec.kind === 'railing') {
      // Translucent tactical balcony rail with top steel handrail + vertical mullions
      addBoxMesh(archGroup, w, h - 0.07, d, railingGlassMat, cx, bottomY + (h - 0.07) * 0.5, cz, false);
      addBoxMesh(archGroup, w + 0.04, 0.07, d + 0.05, steelTrimMat, cx, topY - 0.035, cz, false);
      const postCount = Math.max(2, Math.round(w / 1.8) + 1);
      for (let i = 0; i < postCount; i++) {
        const frac = postCount > 1 ? i / (postCount - 1) : 0.5;
        const px = cx - w * 0.5 + frac * w;
        addBoxMesh(archGroup, 0.06, h, d + 0.04, darkPlinthMat, px, cy, cz, false);
      }
    } else if (spec.kind === 'platform') {
      addBoxMesh(archGroup, w, h, d, pillarMat, cx, cy, cz, true);
      addBoxMesh(archGroup, w + 0.06, 0.055, d + 0.06, accentGlowMat, cx, topY - 0.025, cz);
    } else if (spec.kind === 'trim') {
      addBoxMesh(archGroup, w, h, d, pillarMat, cx, cy, cz, true);
      addBoxMesh(archGroup, w + 0.02, 0.05, d + 0.04, steelTrimMat, cx, bottomY + 0.025, cz);
    } else {
      // 'wall' or 'pillar'
      const mat = spec.kind === 'pillar' ? pillarMat : wallMat;
      addBoxMesh(archGroup, w, h, d, mat, cx, cy, cz, true);

      if (!isPerimeter) {
        // Base plinth skirting & crisp vertical corner trim for high angle-holding contrast
        addBoxMesh(archGroup, w + 0.06, 0.12, d + 0.06, darkPlinthMat, cx, bottomY + 0.06, cz);
        if (w >= d) {
          addBoxMesh(archGroup, 0.055, h, d + 0.03, steelTrimMat, cx - w * 0.5 + 0.015, cy, cz);
          addBoxMesh(archGroup, 0.055, h, d + 0.03, steelTrimMat, cx + w * 0.5 - 0.015, cy, cz);
        } else {
          addBoxMesh(archGroup, w + 0.03, h, 0.055, steelTrimMat, cx, cy, cz - d * 0.5 + 0.015);
          addBoxMesh(archGroup, w + 0.03, h, 0.055, steelTrimMat, cx, cy, cz + d * 0.5 - 0.015);
        }
      }

      if (spec.headLineTrim) {
        const trimY = route.baseFloorY + PREAIM_PLAYER_EYE_HEIGHT;
        if (trimY > bottomY + 0.1 && trimY < topY - 0.1) {
          addBoxMesh(archGroup, w + 0.035, 0.038, d + 0.035, headTickMat, cx, trimY, cz);
        }
      }
    }

    if (spec.labelZh && spec.labelEn && !isPerimeter) {
      const labelY =
        spec.kind === 'wall' && h > 3.6
          ? bottomY + 2.45
          : Math.min(ceilingY - 0.65, topY + 0.36);
      const labelZ = cz + d * 0.5 + 0.06;
      addFloatingPlacard(
        formatPlacardText(spec.labelZh, spec.labelEn),
        cx,
        labelY,
        labelZ,
        accentHex,
        1.48,
      );
    }
  }

  // ==========================================================================
  // 6. 3D Floating Callout Nameplates (CanvasTexture)
  // ==========================================================================
  function addFloatingPlacard(
    text: string,
    x: number,
    y: number,
    z: number,
    borderHex: string,
    worldWidth = 1.5,
  ): THREE.Mesh | null {
    placardTexts.push(text);
    const tex = createCalloutPlacardTexture(text, borderHex);
    if (!tex) return null;
    trackTex(tex);
    const mat = trackMat(
      new THREE.MeshBasicMaterial({
        map: tex,
        transparent: true,
        opacity: 0.94,
        side: THREE.DoubleSide,
        depthWrite: false,
      }),
    );
    const worldHeight = worldWidth * (112 / 512);
    const mesh = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(worldWidth, worldHeight)), mat);
    mesh.position.set(x, y, z);
    mesh.renderOrder = 2;
    mesh.userData.placardText = text;
    placardGroup.add(mesh);
    return mesh;
  }

  // ==========================================================================
  // 7. Floor Progression Waypoint Rings, Chevrons & Path Connectors
  // ==========================================================================
  const waypointVisuals: WaypointVisualRefs[] = [];
  const chevronShape = new THREE.Shape();
  chevronShape.moveTo(0, 0.34);
  chevronShape.lineTo(0.28, -0.18);
  chevronShape.lineTo(0.14, -0.18);
  chevronShape.lineTo(0, 0.08);
  chevronShape.lineTo(-0.14, -0.18);
  chevronShape.lineTo(-0.28, -0.18);
  chevronShape.closePath();
  const sharedChevronGeo = trackGeo(new THREE.ShapeGeometry(chevronShape));

  for (let i = 0; i < route.waypoints.length; i++) {
    const wp = route.waypoints[i];
    const [wx, wy, wz] = wp.position;

    const ringMat = trackMat(
      new THREE.MeshBasicMaterial({
        color: '#00E5D0',
        transparent: true,
        opacity: 0.45,
        side: THREE.DoubleSide,
        depthWrite: false,
      }),
    );
    const ringMesh = new THREE.Mesh(
      trackGeo(new THREE.RingGeometry(Math.max(0.45, wp.radius * 0.48), Math.max(0.55, wp.radius * 0.56), 36)),
      ringMat,
    );
    ringMesh.rotation.x = -Math.PI / 2;
    ringMesh.position.set(wx, wy + 0.016, wz);
    guideGroup.add(ringMesh);

    const chevronMat = trackMat(
      new THREE.MeshBasicMaterial({
        color: '#38BDF8',
        transparent: true,
        opacity: 0.72,
        side: THREE.DoubleSide,
        depthWrite: false,
      }),
    );
    const chevronMesh = new THREE.Mesh(sharedChevronGeo, chevronMat);
    chevronMesh.rotation.order = 'YXZ';
    chevronMesh.rotation.y = wp.guideYawRad;
    chevronMesh.rotation.x = -Math.PI / 2;
    chevronMesh.position.set(wx, wy + 0.02, wz);
    guideGroup.add(chevronMesh);

    // Subtle lateral peek-slice direction strip showing which way to slice out from cover
    const sliceBarMat = trackMat(
      new THREE.MeshBasicMaterial({
        color: '#00E5D0',
        transparent: true,
        opacity: 0.38,
        side: THREE.DoubleSide,
        depthWrite: false,
      }),
    );
    const peekAngle = Math.atan2(-wp.peekVector[0], -wp.peekVector[2]);
    const sliceBar = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(0.08, 1.35)), sliceBarMat);
    sliceBar.rotation.order = 'YXZ';
    sliceBar.rotation.y = peekAngle;
    sliceBar.rotation.x = -Math.PI / 2;
    sliceBar.position.set(
      wx + wp.peekVector[0] * 0.72,
      wy + 0.015,
      wz + wp.peekVector[2] * 0.72,
    );
    guideGroup.add(sliceBar);

    waypointVisuals.push({
      index: wp.index,
      ringMat,
      chevronMat,
      sliceBarMat,
    });
  }

  // ==========================================================================
  // 8. Teaching Mode X-Ray Pre-Aim Ghost Marker & Sightline Corridor Hint
  // ==========================================================================
  // Translucent cyan ghost head sphere (depthTest: false X-ray silhouette so player sees common angle behind cover!)
  const ghostXrayMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: '#22D3EE',
      transparent: true,
      opacity: 0.34,
      depthTest: false,
      depthWrite: false,
    }),
  );
  const ghostSolidMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: '#00F5D4',
      transparent: true,
      opacity: 0.68,
      depthTest: true,
      depthWrite: false,
    }),
  );
  const ghostRingMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: '#67E8F9',
      transparent: true,
      opacity: 0.72,
      side: THREE.DoubleSide,
      depthTest: false,
      depthWrite: false,
    }),
  );
  const corridorBeamMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: '#22D3EE',
      transparent: true,
      opacity: 0.24,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    }),
  );
  const peekSpotRingMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: '#00F5D4',
      transparent: true,
      opacity: 0.78,
      side: THREE.DoubleSide,
      depthWrite: false,
    }),
  );

  const ghostHeadGeo = trackGeo(new THREE.SphereGeometry(0.145, 20, 14));
  const ghostXrayMesh = new THREE.Mesh(ghostHeadGeo, ghostXrayMat);
  ghostXrayMesh.renderOrder = 8;

  const ghostSolidMesh = new THREE.Mesh(ghostHeadGeo, ghostSolidMat);
  ghostSolidMesh.renderOrder = 7;

  const ghostReticleMesh = new THREE.Mesh(
    trackGeo(new THREE.RingGeometry(0.21, 0.255, 28)),
    ghostRingMat,
  );
  ghostReticleMesh.renderOrder = 9;

  const ghostStemMesh = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.018, 0.018, 1, 8)),
    ghostXrayMat,
  );
  ghostStemMesh.renderOrder = 7;

  const corridorBeamMesh = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.022, 0.022, 1, 8, 1, true)),
    corridorBeamMat,
  );
  corridorBeamMesh.renderOrder = 6;

  const peekSpotRingMesh = new THREE.Mesh(
    trackGeo(new THREE.RingGeometry(0.32, 0.42, 32)),
    peekSpotRingMat,
  );
  peekSpotRingMesh.rotation.x = -Math.PI / 2;
  peekSpotRingMesh.renderOrder = 6;

  // Dynamic X-ray callout nameplate above the active teaching ghost marker
  const ghostCanvas = typeof document !== 'undefined' ? document.createElement('canvas') : null;
  let ghostPlacardTex: THREE.CanvasTexture | null = null;
  if (ghostCanvas) {
    ghostCanvas.width = 512;
    ghostCanvas.height = 112;
    ghostPlacardTex = trackTex(new THREE.CanvasTexture(ghostCanvas));
    ghostPlacardTex.colorSpace = THREE.SRGBColorSpace;
    ghostPlacardTex.anisotropy = 4;
  }
  const ghostPlacardMat = trackMat(
    new THREE.MeshBasicMaterial({
      ...(ghostPlacardTex ? { map: ghostPlacardTex } : {}),
      color: '#FFFFFF',
      transparent: true,
      opacity: 0.92,
      side: THREE.DoubleSide,
      depthTest: false,
      depthWrite: false,
    }),
  );
  const ghostPlacardMesh = new THREE.Mesh(
    trackGeo(new THREE.PlaneGeometry(1.75, 0.38)),
    ghostPlacardMat,
  );
  ghostPlacardMesh.renderOrder = 10;

  teachingGroup.add(
    ghostXrayMesh,
    ghostSolidMesh,
    ghostReticleMesh,
    ghostStemMesh,
    corridorBeamMesh,
    peekSpotRingMesh,
    ghostPlacardMesh,
  );

  // Persistent state inside closure so partial `updateTeachingState` calls preserve omitted fields
  let currentTeachingMode = Boolean(options?.teachingMode);
  let currentWaypointIdx = options?.activeWaypointIdx ?? 0;
  let currentNextAngleId: string | null =
    options?.nextAngleId !== undefined
      ? options.nextAngleId
      : (route.angles[0]?.id ?? null);
  let lastRenderedAngleId: string | null = null;

  const tmpStart = new THREE.Vector3();
  const tmpEnd = new THREE.Vector3();
  const tmpDir = new THREE.Vector3();
  const tmpMid = new THREE.Vector3();
  const tmpQuat = new THREE.Quaternion();

  const syncTeachingAndWaypoints = (): void => {
    // 1. Update floor waypoint ring emphasis
    for (let i = 0; i < waypointVisuals.length; i++) {
      const wv = waypointVisuals[i];
      if (wv.index === currentWaypointIdx) {
        wv.ringMat.color.set('#00F5D4');
        wv.ringMat.opacity = 0.85;
        wv.chevronMat.color.set('#67E8F9');
        wv.chevronMat.opacity = 0.95;
        wv.sliceBarMat.opacity = 0.65;
      } else if (wv.index < currentWaypointIdx) {
        wv.ringMat.color.set('#475569');
        wv.ringMat.opacity = 0.24;
        wv.chevronMat.color.set('#64748B');
        wv.chevronMat.opacity = 0.3;
        wv.sliceBarMat.opacity = 0.14;
      } else {
        wv.ringMat.color.set(accentHex);
        wv.ringMat.opacity = 0.42;
        wv.chevronMat.color.set(accentHex);
        wv.chevronMat.opacity = 0.56;
        wv.sliceBarMat.opacity = 0.28;
      }
    }

    // 2. Update Teaching Mode X-ray ghost marker & sightline corridor
    let targetAngle: PreaimDefenderAngle | undefined;
    if (currentNextAngleId) {
      targetAngle = route.angles.find((a) => a.id === currentNextAngleId);
    } else if (currentTeachingMode) {
      targetAngle = route.angles[0];
    }

    if (!currentTeachingMode || !targetAngle) {
      teachingGroup.visible = false;
      return;
    }

    teachingGroup.visible = true;
    const head = getDefenderHeadPosition(targetAngle);
    const baseY = targetAngle.position[1];
    const headHeight = Math.max(0.4, head.y - baseY);

    ghostXrayMesh.position.set(head.x, head.y, head.z);
    ghostSolidMesh.position.set(head.x, head.y, head.z);

    ghostReticleMesh.position.set(head.x, head.y, head.z);
    ghostReticleMesh.rotation.y = targetAngle.facingYawRad;

    ghostStemMesh.scale.set(1, headHeight, 1);
    ghostStemMesh.position.set(head.x, baseY + headHeight * 0.5, head.z);

    // Sightline corridor beam from designated tight-peek eye position to defender head center
    const [px, py, pz] = targetAngle.peekPos;
    tmpStart.set(px, py + PREAIM_PLAYER_EYE_HEIGHT, pz);
    tmpEnd.set(head.x, head.y, head.z);
    tmpDir.subVectors(tmpEnd, tmpStart);
    const dist = tmpDir.length();
    if (dist > 0.1) {
      corridorBeamMesh.visible = true;
      tmpMid.addVectors(tmpStart, tmpEnd).multiplyScalar(0.5);
      corridorBeamMesh.position.copy(tmpMid);
      corridorBeamMesh.scale.set(1, dist, 1);
      tmpDir.divideScalar(dist);
      tmpQuat.setFromUnitVectors(UP_AXIS, tmpDir);
      corridorBeamMesh.quaternion.copy(tmpQuat);
    } else {
      corridorBeamMesh.visible = false;
    }

    peekSpotRingMesh.position.set(px, py + 0.024, pz);

    // Redraw dynamic ghost callout texture only when target angle or language changes
    ghostPlacardMesh.position.set(head.x, head.y + 0.42, head.z);
    ghostPlacardMesh.rotation.y = targetAngle.facingYawRad;
    const idxTag = `#${String(targetAngle.order).padStart(2, '0')}`;
    const ghostText =
      activeLanguage === 'en-US'
        ? `${idxTag} ${targetAngle.calloutEn.toUpperCase()}`
        : `${idxTag} ${targetAngle.calloutZh} · ${targetAngle.calloutEn.toUpperCase()}`;
    ghostPlacardMesh.userData.placardText = ghostText;
    const renderCacheKey = `${activeLanguage}::${targetAngle.id}`;
    if (ghostCanvas && ghostPlacardTex && lastRenderedAngleId !== renderCacheKey) {
      drawCalloutPlacardCanvas(ghostCanvas, ghostText, '#22D3EE');
      ghostPlacardTex.needsUpdate = true;
      lastRenderedAngleId = renderCacheKey;
    }
  };

  const applySceneColors = (nextScene: SceneSettings): void => {
    const floorCol = new THREE.Color(nextScene.floorColor);
    const wallCol = new THREE.Color(nextScene.wallColor);
    const isBright = getLuminance(wallCol) > 0.52 || getLuminance(floorCol) > 0.55;

    floorMat.color.copy(floorCol);
    pitFloorMat.color.copy(floorCol).lerp(new THREE.Color('#090E14'), 0.28);
    wallMat.color.copy(wallCol);
    pillarMat.color
      .copy(wallCol)
      .lerp(isBright ? new THREE.Color('#8E98A4') : new THREE.Color('#0E151B'), 0.28);
    coverMat.color
      .copy(wallCol)
      .lerp(isBright ? new THREE.Color('#707B86') : new THREE.Color('#3C4B59'), 0.36);

    if (gridMat) {
      gridMat.color.set(nextScene.gridColor);
    }
    crossLineMat.color.set(nextScene.crossLineColor);

    for (const m of gridMeshes) {
      m.visible = nextScene.showGrid;
    }
    for (const m of crossLineMeshes) {
      m.visible = nextScene.showCrossLine;
    }
  };

  applySceneColors(sceneSettings);
  syncTeachingAndWaypoints();

  return {
    group,
    envMeshes,
    coverBoxes,
    updateTeachingState(optionsOrTeachingMode, activeWaypointIdx, nextAngleId) {
      if (typeof optionsOrTeachingMode === 'boolean') {
        currentTeachingMode = optionsOrTeachingMode;
        if (typeof activeWaypointIdx === 'number') {
          currentWaypointIdx = activeWaypointIdx;
        }
        if (nextAngleId !== undefined) {
          currentNextAngleId = nextAngleId;
        }
      } else {
        if (optionsOrTeachingMode.language !== undefined) {
          activeLanguage = optionsOrTeachingMode.language;
        }
        if (optionsOrTeachingMode.teachingMode !== undefined) {
          currentTeachingMode = optionsOrTeachingMode.teachingMode;
        }
        if (optionsOrTeachingMode.activeWaypointIdx !== undefined) {
          currentWaypointIdx = optionsOrTeachingMode.activeWaypointIdx;
        }
        if (optionsOrTeachingMode.nextAngleId !== undefined) {
          currentNextAngleId = optionsOrTeachingMode.nextAngleId;
        } else if (optionsOrTeachingMode.clearedAngleIds) {
          const cleared =
            optionsOrTeachingMode.clearedAngleIds instanceof Set
              ? optionsOrTeachingMode.clearedAngleIds
              : new Set(optionsOrTeachingMode.clearedAngleIds);
          const firstUncleared = route.angles.find((a) => !cleared.has(a.id));
          currentNextAngleId = firstUncleared ? firstUncleared.id : null;
        }
      }
      syncTeachingAndWaypoints();
    },
    updateSceneColors(nextSceneSettings) {
      applySceneColors(nextSceneSettings);
    },
    dispose() {
      for (const g of ownedGeos) g.dispose();
      for (const m of ownedMats) m.dispose();
      for (const t of ownedTexs) t.dispose();
      ownedGeos.length = 0;
      ownedMats.length = 0;
      ownedTexs.length = 0;
      envMeshes.length = 0;
    },
  };
}

// ============================================================================
// Pure Geometry & CanvasTexture Generators (Headless-Safe)
// ============================================================================

function computeSunkenCutoutRect(
  route: PreaimMapRoute,
): { x0: number; x1: number; z0: number; z1: number } | null {
  let x0 = Infinity;
  let x1 = -Infinity;
  let z0 = Infinity;
  let z1 = -Infinity;
  let found = false;

  for (const zf of route.floorZones) {
    if (zf.elevationY < route.baseFloorY - 0.01) {
      found = true;
      x0 = Math.min(x0, zf.xRange[0]);
      x1 = Math.max(x1, zf.xRange[1]);
      z0 = Math.min(z0, zf.zRange[0]);
      z1 = Math.max(z1, zf.zRange[1]);
    }
  }
  for (const r of route.ramps) {
    if (Math.min(r.yAtMin, r.yAtMax) < route.baseFloorY - 0.01) {
      found = true;
      x0 = Math.min(x0, r.xRange[0]);
      x1 = Math.max(x1, r.xRange[1]);
      z0 = Math.min(z0, r.zRange[0]);
      z1 = Math.max(z1, r.zRange[1]);
    }
  }

  return found ? { x0, x1, z0, z1 } : null;
}

function createZSlopeWedgeGeometry(
  x0: number,
  x1: number,
  z0: number,
  z1: number,
  yAtZ0: number,
  yAtZ1: number,
  bottomY: number,
): THREE.BufferGeometry {
  // 8 vertices of trapezoidal prism spanning [x0..x1] x [z0..z1]
  const positions = new Float32Array([
    // Left face (x = x0)
    x0, bottomY, z0,
    x0, bottomY, z1,
    x0, yAtZ1, z1,
    x0, yAtZ0, z0,
    // Right face (x = x1)
    x1, bottomY, z1,
    x1, bottomY, z0,
    x1, yAtZ0, z0,
    x1, yAtZ1, z1,
    // Top sloped deck
    x0, yAtZ0, z0,
    x0, yAtZ1, z1,
    x1, yAtZ1, z1,
    x1, yAtZ0, z0,
    // Front face (z = z1)
    x0, bottomY, z1,
    x1, bottomY, z1,
    x1, yAtZ1, z1,
    x0, yAtZ1, z1,
    // Back face (z = z0)
    x1, bottomY, z0,
    x0, bottomY, z0,
    x0, yAtZ0, z0,
    x1, yAtZ0, z0,
  ]);
  const indices = [
    0, 1, 2, 0, 2, 3,
    4, 5, 6, 4, 6, 7,
    8, 9, 10, 8, 10, 11,
    12, 13, 14, 12, 14, 15,
    16, 17, 18, 16, 18, 19,
  ];
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

function createXSlopeWedgeGeometry(
  x0: number,
  x1: number,
  z0: number,
  z1: number,
  yAtX0: number,
  yAtX1: number,
  bottomY: number,
): THREE.BufferGeometry {
  const positions = new Float32Array([
    // Front face (z = z1)
    x0, bottomY, z1,
    x1, bottomY, z1,
    x1, yAtX1, z1,
    x0, yAtX0, z1,
    // Back face (z = z0)
    x1, bottomY, z0,
    x0, bottomY, z0,
    x0, yAtX0, z0,
    x1, yAtX1, z0,
    // Top sloped deck
    x0, yAtX0, z0,
    x0, yAtX0, z1,
    x1, yAtX1, z1,
    x1, yAtX1, z0,
    // Left face (x = x0)
    x0, bottomY, z0,
    x0, bottomY, z1,
    x0, yAtX0, z1,
    x0, yAtX0, z0,
    // Right face (x = x1)
    x1, bottomY, z1,
    x1, bottomY, z0,
    x1, yAtX1, z0,
    x1, yAtX1, z1,
  ]);
  const indices = [
    0, 1, 2, 0, 2, 3,
    4, 5, 6, 4, 6, 7,
    8, 9, 10, 8, 10, 11,
    12, 13, 14, 12, 14, 15,
    16, 17, 18, 16, 18, 19,
  ];
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

function scalePlaneUv(geo: THREE.PlaneGeometry, scaleX: number, scaleY: number): void {
  const uv = geo.attributes.uv;
  if (!uv) return;
  for (let i = 0; i < uv.count; i++) {
    uv.setXY(i, uv.getX(i) * scaleX, uv.getY(i) * scaleY);
  }
  uv.needsUpdate = true;
}

const tmpRgb = { r: 0, g: 0, b: 0 };
function getLuminance(color: THREE.Color): number {
  color.getRGB(tmpRgb, THREE.SRGBColorSpace);
  return tmpRgb.r * 0.299 + tmpRgb.g * 0.587 + tmpRgb.b * 0.114;
}

function createTacticalGridTexture(size: number, lineWidth: number): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  ctx.fillStyle = '#000000';
  ctx.fillRect(0, 0, size, size);

  ctx.strokeStyle = '#565656';
  ctx.lineWidth = Math.max(1, lineWidth * 0.5);
  ctx.beginPath();
  ctx.moveTo(size * 0.5, 0);
  ctx.lineTo(size * 0.5, size);
  ctx.moveTo(0, size * 0.5);
  ctx.lineTo(size, size * 0.5);
  ctx.stroke();

  ctx.strokeStyle = '#FFFFFF';
  ctx.lineWidth = lineWidth * 1.4;
  ctx.strokeRect(0, 0, size, size);

  const tex = new THREE.CanvasTexture(canvas);
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

function createRampDeckTexture(
  width: number,
  height: number,
  accentHex: string,
): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  ctx.fillStyle = '#283340';
  ctx.fillRect(0, 0, width, height);

  for (let y = 0; y < height; y += 32) {
    ctx.fillStyle = 'rgba(11, 17, 24, 0.45)';
    ctx.fillRect(0, y, width, 6);
    ctx.fillStyle = 'rgba(203, 213, 225, 0.16)';
    ctx.fillRect(0, y + 6, width, 3);
  }

  ctx.fillStyle = accentHex;
  ctx.globalAlpha = 0.34;
  ctx.fillRect(0, 0, width, 8);
  ctx.globalAlpha = 1;

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

function drawCalloutPlacardCanvas(
  canvas: HTMLCanvasElement,
  label: string,
  accentHex: string,
): void {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const w = canvas.width;
  const h = canvas.height;

  ctx.clearRect(0, 0, w, h);

  ctx.fillStyle = 'rgba(10, 16, 23, 0.88)';
  ctx.fillRect(4, 4, w - 8, h - 8);

  ctx.strokeStyle = 'rgba(148, 163, 184, 0.45)';
  ctx.lineWidth = 3;
  ctx.strokeRect(5, 5, w - 10, h - 10);

  ctx.fillStyle = accentHex;
  ctx.fillRect(6, 6, 12, h - 12);
  ctx.fillRect(w - 18, 6, 6, h - 12);

  ctx.font = '700 32px -apple-system, BlinkMacSystemFont, "PingFang SC", "Inter", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#F8FAFC';
  ctx.fillText(label, w * 0.5 + 4, h * 0.52, w - 52);
}

function createCalloutPlacardTexture(
  label: string,
  accentHex: string,
): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 112;
  drawCalloutPlacardCanvas(canvas, label, accentHex);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

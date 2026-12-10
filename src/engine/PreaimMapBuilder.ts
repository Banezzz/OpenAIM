import * as THREE from 'three';
import {
  computeRouteCoverBoxes,
  octagonalCut,
  type AabbLike,
  getDefenderHeadPosition,
  getFloorElevationAt,
  getPreaimFloorSurface,
  PREAIM_BIOMES,
  type PreaimSurfaceKind,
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

export type SceneCoverBox = THREE.Box3 & Pick<AabbLike, 'octagonalCut'>;

export interface PreaimMapSceneHandle {
  readonly group: THREE.Group;
  readonly envMeshes: THREE.Object3D[];
  readonly coverBoxes: SceneCoverBox[];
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
  const updatePlacards: Array<() => void> = [];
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
  const coverBoxes: SceneCoverBox[] = computeRouteCoverBoxes(route).map(
    (b) =>
      Object.assign(new THREE.Box3(
        new THREE.Vector3(b.min.x, b.min.y, b.min.z),
        new THREE.Vector3(b.max.x, b.max.y, b.max.z),
      ), { octagonalCut: b.octagonalCut }),
  );

  const biome = PREAIM_BIOMES[route.mapId];
  const environment = route.environment ?? biome.environment;
  const accentHex = route.accentHex || biome.crateHex;
  let activeLanguage: AppLanguage = options?.language ?? 'zh-CN';
  const formatPlacardText = (zh: string, en: string): string =>
    activeLanguage === 'en-US' ? en : `${zh} · ${en}`;

  const surfaceMaterials = new Map<string, THREE.MeshStandardMaterial>();
  function surfaceMaterial(surface: PreaimSurfaceKind, hex: string): THREE.MeshStandardMaterial {
    const key = surface + hex;
    const existing = surfaceMaterials.get(key);
    if (existing) return existing;
    const material = trackMat(new THREE.MeshStandardMaterial({
      color: hex, map: getSurfaceTexture(surface, hex),
      roughness: 0.84, metalness: surface === 'metal' || surface === 'container' ? 0.22 : 0.04,
    }));
    material.userData.baseHex = hex;
    surfaceMaterials.set(key, material);
    return material;
  }

  const floorMat = surfaceMaterial(biome.floorSurface, biome.floorHex);
  const pitFloorMat = surfaceMaterial(biome.floorSurface, biome.pitFloorHex);
  const pillarMat = surfaceMaterial(biome.wallSurface, biome.secondaryWallHex);
  const coverMat = surfaceMaterial(biome.wallSurface, biome.wallHex);
  const steelTrimMat = surfaceMaterial('metal', biome.trimHex);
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

  for (const mat of [darkPlinthMat, steelTrimMat, headTickMat, surfaceMaterial('metal', '#EAB308')]) {
    mat.polygonOffset = true;
    mat.polygonOffsetFactor = -1;
    mat.polygonOffsetUnits = -1;
  }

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
  ): THREE.Mesh => {
    const mesh = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(w, h, d)), mat);
    mesh.position.set(x, y, z);
    parent.add(mesh);
    return mesh;
  };

  // ==========================================================================
  // 1. Base Floor (with exact rectangular cutout around any sunken pit/stairs)
  // ==========================================================================
  const { xMin, xMax, zMin, zMax, ceilingY } = route.arenaBounds;
  const cutouts = sunkenFootprints(route);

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
    if (qw <= 0 || qd <= 0) return;
    const cx = (qx0 + qx1) * 0.5;
    const cz = (qz0 + qz1) * 0.5;

    const plane = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(qw, qd)), mat);
    scalePlaneUv(plane.geometry, qw / 3, qd / 3);
    plane.rotation.x = -Math.PI / 2;
    plane.position.set(cx, y, cz);
    archGroup.add(plane);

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

  // Each X strip has its own union of Z intervals. Separate openings retain
  // their intervening floor even when their enclosing rectangles overlap.
  const strips = splitRange([xMin, xMax], cutouts.map(rect => rect.xRange));
  for (const [left, right] of strips) {
    const mid = (left + right) / 2;
    const holes = cutouts.filter(r => mid > r.xRange[0] && mid < r.xRange[1]);
    for (const [front, back] of splitRange([zMin, zMax], holes.map(r => r.zRange))) {
      const z = (front + back) / 2;
      if (!holes.some(r => z > r.zRange[0] && z < r.zRange[1])) {
        addHorizontalFloorQuad(left, right, front, back, route.baseFloorY, floorMat, true);
      }
    }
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
        zone.surfaceHex ? surfaceMaterial(biome.floorSurface, zone.surfaceHex) : pitFloorMat,
        true,
      );
      for (const axis of ['xRange', 'zRange'] as const) {
        const along = axis === 'xRange' ? 'zRange' : 'xRange';
        for (const sign of [-1, 1]) {
          const edge = zone[axis][sign < 0 ? 0 : 1];
          const outside = edge + sign * 0.0001;
          const neighbors = [...route.floorZones, ...route.ramps].filter(r =>
            outside > r[axis][0] && outside < r[axis][1]);
          for (const [lo, hi] of splitRange(zone[along], neighbors.map(r => r[along]))) {
            const mid = (lo + hi) / 2;
            const vertical = axis === 'xRange';
            const neighbor = getPreaimFloorSurface(route, vertical ? outside : mid, vertical ? mid : outside);
            if (neighbor && 'slopeAxis' in neighbor) continue;
            const rim = Math.min(route.baseFloorY, neighbor?.elevationY ?? route.baseFloorY);
            if (rim <= y) continue;
            addBoxMesh(archGroup, vertical ? 0.08 : hi - lo, rim - y,
              vertical ? hi - lo : 0.08, pillarMat, vertical ? edge + sign * 0.04 : mid,
              (rim + y) / 2, vertical ? mid : edge + sign * 0.04);
          }
        }
      }
    } else if (y > route.baseFloorY + 0.01) {
      // Elevated walkable site platform block
      const h = y - route.baseFloorY;
      addBoxMesh(archGroup, zw, h, zd, coverMat, cx, route.baseFloorY + h * 0.5, cz).name = zone.id;
      addHorizontalFloorQuad(
        zone.xRange[0],
        zone.xRange[1],
        zone.zRange[0],
        zone.zRange[1],
        y + 0.002,
        zone.surfaceHex ? surfaceMaterial(biome.floorSurface, zone.surfaceHex) : floorMat,
        true,
      );
      // Crisp top deck edge trim
      addBoxMesh(archGroup, zw + 0.04, 0.04, 0.06, accentGlowMat, cx, y - 0.01, zone.zRange[1] + 0.01);
      addBoxMesh(archGroup, zw + 0.04, 0.04, 0.06, steelTrimMat, cx, y - 0.01, zone.zRange[0] - 0.01);
    } else if (zone.surfaceHex) {
      addHorizontalFloorQuad(...zone.xRange, ...zone.zRange, y + 0.002,
        surfaceMaterial(biome.floorSurface, zone.surfaceHex), false);
    }

    if (zone.labelZh && zone.labelEn) {
      addFloatingPlacard(
        zone.labelZh, zone.labelEn,
        cx,
        y + 0.24,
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

      const rise = ramp.yAtMax - ramp.yAtMin;
      const slopeLen = Math.hypot(d, rise);
      // Angle around X axis so plane normal tilts to match y(z) = yAtMin + ((z - z0)/d) * rise
      const pitchAroundX = Math.atan2(rise, d);

      const deckGeo = trackGeo(new THREE.PlaneGeometry(w - 0.12, slopeLen));
      scalePlaneUv(deckGeo, Math.max(1, w / 2.2), Math.max(1, slopeLen / 2.0));
      const deckMesh = new THREE.Mesh(deckGeo, rampDeckMat);
      // Local +Y points toward -Z, so its vertical component must be -rise / slopeLen.
      deckMesh.rotation.x = -Math.PI / 2 - pitchAroundX;
      deckMesh.position.set(cx, (ramp.yAtMin + ramp.yAtMax) * 0.5, cz);
      deckMesh.name = ramp.id + '-deck';
      archGroup.add(deckMesh);

      // Glowing side guide rails along the ramp
      const railGeo = trackGeo(new THREE.BoxGeometry(0.07, 0.045, slopeLen));
      for (const rx of [x0 + 0.05, x1 - 0.05]) {
        const rail = new THREE.Mesh(railGeo, accentGlowMat);
        rail.rotation.x = -pitchAroundX;
        rail.position.set(rx, (ramp.yAtMin + ramp.yAtMax) * 0.5 + 0.024, cz);
        archGroup.add(rail);
      }

    } else {
      const wedgeGeo = trackGeo(createXSlopeWedgeGeometry(x0, x1, z0, z1, ramp.yAtMin, ramp.yAtMax, baseBottomY));
      const wedgeMesh = new THREE.Mesh(wedgeGeo, coverMat);
      archGroup.add(wedgeMesh);

      const rise = ramp.yAtMax - ramp.yAtMin;
      const slopeLen = Math.hypot(w, rise);
      const rollAroundZ = Math.atan2(rise, w);

      const deckGeo = trackGeo(new THREE.PlaneGeometry(slopeLen, d - 0.12));
      const deckMesh = new THREE.Mesh(deckGeo, rampDeckMat);
      deckMesh.rotation.order = 'ZYX';
      deckMesh.rotation.x = -Math.PI / 2;
      deckMesh.rotation.z = rollAroundZ;
      deckMesh.position.set(cx, (ramp.yAtMin + ramp.yAtMax) * 0.5, cz);
      deckMesh.name = ramp.id + '-deck';
      archGroup.add(deckMesh);
    }

    if (ramp.labelZh && ramp.labelEn) {
      addFloatingPlacard(
        ramp.labelZh, ramp.labelEn,
        cx,
        getFloorElevationAt(route, cx, cz) + 0.24,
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
  if (environment !== 'open_sky') {
    const hangar = environment === 'indoor_hangar';
    const ribMaterial = hangar ? steelTrimMat : surfaceMaterial('basalt', biome.secondaryWallHex);
    addBoxMesh(archGroup, arenaW, 0.22, arenaD, ribMaterial, arenaCx, ceilingY + 0.11, arenaCz);
    for (let z = zMin + 3; z < zMax - 1; z += hangar ? 6 : 9) {
      if (hangar) {
        addBoxMesh(archGroup, arenaW, 0.12, 0.22, ribMaterial, arenaCx, ceilingY - 0.7, z).name = 'hangar-truss';
        const spans = Math.ceil(arenaW / 3);
        const span = arenaW / spans;
        for (let i = 0; i < spans; i++) {
          const brace = addBoxMesh(archGroup, Math.hypot(span, 0.7), 0.1, 0.15, ribMaterial,
            xMin + span * (i + 0.5), ceilingY - 0.35, z);
          brace.rotation.z = (i % 2 ? -1 : 1) * Math.atan2(0.7, span);
        }
        addBoxMesh(archGroup, arenaW * 0.45, 0.06, 0.18, lightStripMat, arenaCx, ceilingY - 0.8, z);
      } else {
        const archRise = Math.min(2.2, arenaW * 0.1);
        for (const side of [-1, 1]) {
          const rock = addBoxMesh(archGroup, Math.hypot(arenaW / 2, archRise), 0.8, 1.4,
            ribMaterial, arenaCx + side * arenaW / 4, ceilingY - archRise / 2, z);
          rock.name = 'cavern-rib';
          rock.rotation.z = -side * Math.atan2(archRise, arenaW / 2);
        }
      }
    }
  }
  for (const roof of route.roofRects ?? []) {
    const [x0, x1] = roof.xRange, [z0, z1] = roof.zRange;
    const t = roof.thickness ?? 0.24;
    const mat = surfaceMaterial(roof.surface ?? biome.wallSurface, roof.accentHex ?? biome.secondaryWallHex);
    addBoxMesh(archGroup, x1 - x0, t, z1 - z0, mat, (x0 + x1) / 2, roof.bottomY + t / 2, (z0 + z1) / 2).name = roof.id;
    addBoxMesh(archGroup, (x1 - x0) * 0.8, 0.025, 0.06, lightStripMat,
      (x0 + x1) / 2, roof.bottomY - 0.0125, z0 + (z1 - z0) * 0.15);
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
  const railingGlassMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#38BDF8',
      roughness: 0.25,
      metalness: 0.4,
      transparent: true,
      opacity: 0.28,
    }),
  );

  const detailTransforms = new Map<THREE.Material, THREE.Matrix4[]>();
  const detailBatches: THREE.InstancedMesh[] = [];
  for (const box of route.boxes) {
    buildArchitecturalBox(box);
  }
  // A route can have hundreds of ribs and tracks. Submit each material in one draw.
  const detailCube = trackGeo(new THREE.BoxGeometry(1, 1, 1));
  for (const [material, transforms] of detailTransforms) {
    const batch = new THREE.InstancedMesh(detailCube, material, transforms.length);
    transforms.forEach((matrix, i) => batch.setMatrixAt(i, matrix));
    batch.computeBoundingSphere();
    archGroup.add(batch);
    detailBatches.push(batch);
  }
  detailTransforms.clear();

  function buildArchitecturalBox(spec: PreaimBoxSpec): void {
    const [cx, cy, cz] = spec.center;
    const [w, h, d] = spec.size;
    const bottomY = cy - h * 0.5;
    const topY = cy + h * 0.5;
    const isPerimeter = spec.id.includes('-bound-');

    const crate = spec.kind === 'crate' || spec.kind === 'radianite';
    const hex = spec.accentHex ?? (crate ? biome.crateHex :
      spec.kind === 'pillar' || spec.kind === 'platform' ? biome.secondaryWallHex : biome.wallHex);
    const mat = spec.kind === 'railing' ? railingGlassMat :
      surfaceMaterial(spec.surface ?? (crate ? 'metal' : biome.wallSurface), hex);
    const octagonal = spec.visualArchetype === 'octagonal_column';
    let body: THREE.Mesh;
    if (octagonal) {
      // Cut equal distances from both axes so rectangular sections also have 45-degree faces.
      const cut = octagonalCut(w, d);
      const outline = new THREE.Shape();
      const x = w / 2, z = d / 2;
      outline.moveTo(-x + cut, -z);
      outline.lineTo(x - cut, -z);
      outline.lineTo(x, -z + cut);
      outline.lineTo(x, z - cut);
      outline.lineTo(x - cut, z);
      outline.lineTo(-x + cut, z);
      outline.lineTo(-x, z - cut);
      outline.lineTo(-x, -z + cut);
      outline.closePath();
      const geometry = trackGeo(new THREE.ExtrudeGeometry(outline, { depth: h, bevelEnabled: false }));
      geometry.rotateX(-Math.PI / 2).translate(0, -h / 2, 0);
      body = new THREE.Mesh(geometry, mat);
      body.position.set(cx, cy, cz);
      archGroup.add(body);
    } else {
      body = addBoxMesh(archGroup, w, h, d, mat, cx, cy, cz);
      const uv = body.geometry.getAttribute('uv');
      for (let i = 0; i < uv.count; i++) {
        const face = Math.floor(i / 8);
        uv.setXY(i, uv.getX(i) * (face === 0 ? d : w) / 3, uv.getY(i) * (face === 1 ? d : h) / 3);
      }
    }
    body.name = spec.id;

    // Flush architectural relief uses normalized parts inside the source AABB.
    // Polygon offset lets coplanar outside faces read without widening a sightline.
    function detail(x: number, y: number, z: number, width: number, height: number,
      depth: number, material: THREE.Material = darkPlinthMat): void {
      let transforms = detailTransforms.get(material);
      if (!transforms) {
        transforms = [];
        detailTransforms.set(material, transforms);
      }
      transforms.push(new THREE.Matrix4().makeScale(w * width, h * height, d * depth)
        .setPosition(cx + w * x, cy + h * y, cz + d * z));
    }
    switch (spec.visualArchetype) {
      case 'archway_frame':
        detail(0, -0.44, 0, 1, 0.12, 1, steelTrimMat);
        detail(0, 0.45, 0, 1, 0.1, 1, steelTrimMat);
        break;
      case 'blast_door':
        for (const x of [-0.45, 0.45]) detail(x, 0, 0, 0.07, 1, 1);
        detail(0.34, 0.04, 0, 0.11, 0.12, 1, surfaceMaterial('metal', '#EAB308'));
        break;
      case 'machinery_generator':
        for (let i = 0; i < 4; i++) detail(-0.09, -0.27 + i * 0.12, 0, 0.56, 0.05, 1);
        detail(0.34, 0.24, 0, 0.13, 0.52, 1, steelTrimMat);
        break;
      case 'container_wall':
        for (let i = 0; i < 6; i++) {
          const offset = (i + 0.5) / 6 - 0.5;
          if (w >= d) detail(offset, 0, 0, 0.025, 0.92, 1, steelTrimMat);
          else detail(0, 0, offset, 1, 0.92, 0.025, steelTrimMat);
        }
        break;
      case 'kiln_furnace':
        detail(0, -0.31, 0, 0.52, 0.38, 1);
        // Concentric brick courses outline the rounded furnace mouth.
        for (let i = 0; i < 7; i++) {
          const theta = Math.PI * i / 6;
          detail(0.26 * Math.cos(theta), -0.12 + 0.23 * Math.sin(theta), 0, 0.09, 0.09, 1, steelTrimMat);
        }
        detail(0.26, 0.32, 0, 0.16, 0.36, 1, steelTrimMat);
        break;
      case 'vehicle_truck':
        if (spec.kind === 'crate') {
          detail(0, 0.19, 0, 0.8, 0.26, 1);
          detail(0, -0.28, 0, 1, 0.08, 1, steelTrimMat);
        } else if (spec.kind === 'head_glitch') {
          detail(0, 0.43, 0, 1, 0.14, 1, steelTrimMat);
        }
        break;
      case 'radianite_stack':
        for (const x of [-0.36, 0.36]) detail(x, 0, 0, 0.08, 1, 1);
        detail(0, 0.4, 0, 1, 0.1, 1);
        break;
      case 'catwalk_deck':
      case 'roof_slab':
      case 'stepped_monument':
        detail(0, -0.4, 0, 1, 0.07, 1, steelTrimMat);
        break;
      case 'window_sill':
        for (const x of [-0.44, 0.44]) detail(x, 0, 0, 0.08, 1, 1, steelTrimMat);
        detail(0, -0.38, 0, 1, 0.10, 1);
        break;
      case 'octagonal_column':
        break;
      case 'pagoda_tier':
        for (const y of [-0.40, 0.40]) detail(0, y, 0, 1, 0.05, 1, steelTrimMat);
        break;
      default:
        if (crate || spec.kind === 'head_glitch' || spec.kind === 'platform') {
          detail(0, 0.46, 0, 1, 0.08, 1);
        }
    }
    if (spec.headLineTrim && !octagonal) {
      const localY = (getFloorElevationAt(route, cx, cz) + PREAIM_PLAYER_EYE_HEIGHT - cy) / h;
      if (Math.abs(localY) < 0.48) detail(0, localY, 0, 1, 0.016, 1, headTickMat);
    }

    if (spec.labelZh && spec.labelEn && !isPerimeter) {
      const lowCover = spec.kind === 'head_glitch' || h <= 1.95;
      const yaw = spec.labelFacingYawRad ?? facingObserver(cx, cz);
      const dx = Math.sin(yaw), dz = Math.cos(yaw);
      const faceX = Math.abs(dx) / Math.max(0.25, w) > Math.abs(dz) / Math.max(0.25, d);
      const nx = faceX ? Math.sign(dx) : 0, nz = faceX ? 0 : Math.sign(dz);
      const faceSpan = (faceX ? d : w) - (octagonal ? 2 * octagonalCut(w, d) : 0);
      const width = Math.min(1.48, faceSpan, h * 512 / 112);
      const labelHeight = lowCover ? Math.min(0.78, h * 0.55) : 2.45;
      const labelY = Math.min(bottomY + labelHeight, topY - width * (56 / 512));
      const placard = addFloatingPlacard(spec.labelZh, spec.labelEn,
        cx + nx * (w / 2 + 0.035), labelY, cz + nz * (d / 2 + 0.035),
        accentHex, width, Math.atan2(nx, nz));
      if (placard) placard.userData.mountId = spec.id;
    }
  }

  // ==========================================================================
  // 6. 3D Floating Callout Nameplates (CanvasTexture)
  // ==========================================================================
  function facingObserver(x: number, z: number): number {
    let [px, , pz] = route.playerSpawn;
    for (const wp of route.waypoints) {
      const [wx, , wz] = wp.position;
      if (Math.hypot(wx - x, wz - z) < Math.hypot(px - x, pz - z)) [px, pz] = [wx, wz];
    }
    return Math.atan2(px - x, pz - z);
  }

  function addFloatingPlacard(
    zh: string, en: string,
    x: number,
    y: number,
    z: number,
    borderHex: string,
    worldWidth = 1.5,
    yaw = facingObserver(x, z),
  ): THREE.Mesh | null {
    const text = formatPlacardText(zh, en);
    const index = placardTexts.push(text) - 1;
    let placard: THREE.Mesh | null = null;
    const tex = createCalloutPlacardTexture(text, borderHex);
    updatePlacards.push(() => {
      const localized = formatPlacardText(zh, en);
      placardTexts[index] = localized;
      if (placard && tex) {
        placard.userData.placardText = localized;
        drawCalloutPlacardCanvas(tex.image, localized, borderHex);
        tex.needsUpdate = true;
      }
    });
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
    placard = mesh;
    mesh.rotation.y = yaw;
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

    for (const mat of surfaceMaterials.values()) {
      mat.color.set(mat.userData.baseHex).multiplyScalar(isBright ? 1 : 0.85);
    }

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

  archGroup.updateMatrixWorld(true);
  archGroup.traverseVisible(object => {
    if (object instanceof THREE.Mesh && !object.material.transparent) envMeshes.push(object);
  });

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
        if (optionsOrTeachingMode.language && optionsOrTeachingMode.language !== activeLanguage) {
          activeLanguage = optionsOrTeachingMode.language;
          updatePlacards.forEach(update => update());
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
      for (const mesh of detailBatches) mesh.dispose();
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

type Footprint = Pick<PreaimFloorZoneSpec, 'xRange' | 'zRange'>;

function splitRange(range: readonly [number, number], cuts: readonly (readonly [number, number])[]) {
  const edges = [...new Set([range[0], ...cuts.flat().filter(v => v > range[0] && v < range[1]), range[1]])]
    .sort((a, b) => a - b);
  return edges.slice(1).map((end, i) => [edges[i], end] as const);
}

function sunkenFootprints(route: PreaimMapRoute): Footprint[] {
  const result: Footprint[] = route.floorZones.filter(zone => zone.elevationY < route.baseFloorY - 0.01);
  for (const ramp of route.ramps) {
    if (Math.min(ramp.yAtMin, ramp.yAtMax) >= route.baseFloorY - 0.01) continue;
    const axis = ramp.slopeAxis === 'x' ? 'xRange' : 'zRange';
    const [lo, hi] = ramp[axis];
    const crossing = lo + (hi - lo) * (route.baseFloorY - ramp.yAtMin) / (ramp.yAtMax - ramp.yAtMin);
    result.push({
      ...ramp, [axis]: [ramp.yAtMin > route.baseFloorY ? crossing : lo,
      ramp.yAtMax > route.baseFloorY ? crossing : hi]
    });
  }
  return result;
}

const surfaceTextureCache = new Map<string, THREE.CanvasTexture>();
function getSurfaceTexture(surface: PreaimSurfaceKind, hex: string): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const key = surface + hex;
  const cached = surfaceTextureCache.get(key);
  if (cached) return cached;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 128;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  // Neutral grain modulates the material's biome tint.
  ctx.fillStyle = '#FAFAFA';
  ctx.fillRect(0, 0, 128, 128);
  ctx.fillStyle = 'rgba(35,35,35,0.10)';
  switch (surface) {
    case 'brick': case 'sandstone': case 'stone_tile':
      for (let y = 0, row = 0; y < 128; y += surface === 'brick' ? 16 : 32, row++) {
        ctx.fillRect(0, y, 128, 1);
        for (let x = (row % 2) * 16; x < 128; x += 32) ctx.fillRect(x, y, 1, surface === 'brick' ? 16 : 32);
      }
      break;
    case 'container': case 'wood':
      for (let x = 0; x < 128; x += surface === 'wood' ? 32 : 12) {
        ctx.fillRect(x, 0, surface === 'wood' ? 1 : 3, 128);
      }
      break;
    case 'concrete': case 'metal':
      ctx.fillRect(0, 64, 128, 1);
      for (const x of [8, 120]) ctx.fillRect(x, 58, 2, 2);
      break;
  }
  ctx.fillStyle = 'rgba(60,60,60,0.055)';
  for (let i = 0; i < 250; i++) {
    ctx.fillRect((i * 67 + i * i * 7) % 128, (i * 53 + Math.floor(i / 7) * 13) % 128,
      surface === 'plaster' || surface === 'wood' ? 8 : 2, surface === 'basalt' ? 3 : 1);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  surfaceTextureCache.set(key, texture);
  return texture;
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

import * as THREE from 'three';
import {
  computeRouteCoverBoxes,
  octagonalCut,
  type AabbLike,
  getDefenderHeadPosition,
  getFloorElevationAt,
  floorSlabBottom,
  clipFloorEdge,
  floorRectContains,
  computeFloorStepWallBoxes,
  minWalkableFloorY,
  PREAIM_STANDARD_GREYBOX as studio,
  PREAIM_BIOMES,
  PREAIM_PLAYER_EYE_HEIGHT,
  PREAIM_STEP_UP_HEIGHT,
  type PreaimBoxSpec,
  type PreaimDefenderAngle,
  type PreaimFloorZoneSpec,
  type PreaimMapRoute,
  type PreaimRampSpec,
  type PreaimSurfaceKind,
} from '../core/preaimTypes';
import type { AppLanguage, SceneSettings } from '../core/types';

export interface PreaimTeachingStateOptions {
  teachingMode?: boolean;
  activeWaypointIdx?: number;
  nextAngleId?: string | null;
  activeAngleIds?: readonly string[];
  clearedAngleIds?: ReadonlySet<string> | readonly string[];
  language?: AppLanguage;
}

export type SceneCoverBox = THREE.Box3 & Pick<AabbLike, 'octagonalCut' | 'center' | 'halfSize' | 'yawRad' | 'walkableTop'>;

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
      ), {
        octagonalCut: b.octagonalCut,
        center: b.center,
        halfSize: b.halfSize,
        yawRad: b.yawRad,
        ...(b.walkableTop ? { walkableTop: true } : {}),
      }),
  );

  const biome = PREAIM_BIOMES[route.mapId];
  const accentHex = '#0284C7';
  let activeLanguage: AppLanguage = options?.language ?? 'zh-CN';
  const formatPlacardText = (zh: string, en: string): string =>
    activeLanguage === 'en-US' ? en : `${zh} · ${en}`;

  const surfaceMaterials = new Map<string, THREE.MeshStandardMaterial>();
  function surfaceMaterial(hex: string, kind: ProceduralSurfaceKind = biome.wallSurface): THREE.MeshStandardMaterial {
    const cacheKey = `${hex}::${kind}`;
    const existing = surfaceMaterials.get(cacheKey);
    if (existing) return existing;
    const pbr = getProceduralSurfaceMaps(kind);
    const material = trackMat(new THREE.MeshStandardMaterial({
      color: hex,
      map: pbr.map,
      bumpMap: pbr.bumpMap,
      bumpScale: pbr.bumpScale,
      roughness: pbr.roughness,
      metalness: pbr.metalness,
    }));
    material.userData.baseHex = hex;
    material.userData.surfaceKind = kind;
    surfaceMaterials.set(cacheKey, material);
    return material;
  }

  const floorMat = surfaceMaterial(biome.floorHex, biome.floorSurface);
  const pitFloorMat = surfaceMaterial(biome.pitFloorHex, biome.floorSurface);
  const pillarMat = surfaceMaterial(biome.secondaryWallHex, biome.wallSurface);
  // Instanced relief is smooth so its non-uniform scale cannot stretch grid lines.
  const steelTrimMat = trackMat(new THREE.MeshStandardMaterial({ color: studio.trimHex, roughness: 0.84 }));
  const darkPlinthMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: studio.trimHex,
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
  for (const mat of [darkPlinthMat, steelTrimMat, headTickMat]) {
    mat.polygonOffset = true;
    mat.polygonOffsetFactor = -1;
    mat.polygonOffsetUnits = -1;
  }

  const crossLineMeshes: THREE.Object3D[] = [];

  const addBoxMesh = (
    parent: THREE.Object3D,
    w: number,
    h: number,
    d: number,
    mat: THREE.Material | THREE.Material[],
    x: number,
    y: number,
    z: number,
    yaw = 0,
  ): THREE.Mesh => {
    const mesh = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(w, h, d)), mat);
    setBoxMetricUvs(mesh.geometry, x, y, z, yaw);
    mesh.rotation.y = yaw;
    mesh.position.set(x, y, z);
    parent.add(mesh);
    return mesh;
  };

  // ==========================================================================
  // 1. Base Floor (with exact rectangular cutout around any sunken pit/stairs)
  // ==========================================================================
  const { xMin, xMax, zMin, zMax } = route.arenaBounds;

  const addHorizontalFloorQuad = (
    qx0: number,
    qx1: number,
    qz0: number,
    qz1: number,
    y: number,
    mat: THREE.Material,
  ): THREE.Mesh => {
    const qw = qx1 - qx0;
    const qd = qz1 - qz0;
    const cx = (qx0 + qx1) * 0.5;
    const cz = (qz0 + qz1) * 0.5;

    const plane = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(qw, qd)), mat);
    scalePlaneUv(plane.geometry, qw, qd, qx0, -qz1);
    plane.rotation.x = -Math.PI / 2;
    plane.position.set(cx, y, cz);
    archGroup.add(plane);

    return plane;
  };

  if (!route.carvedFloorOnly) {
    const base = new THREE.Mesh(trackGeo(baseFloorGeometry(route)), floorMat);
    base.position.y = route.baseFloorY;
    archGroup.add(base);
  }

  // ==========================================================================
  // 2. Sunken Pit & Raised Walkable Floor Zones
  // ==========================================================================
  const plantZones = route.floorZones.filter(zone => zone.plantZone && zone.walkable !== false);
  const plantBorder = trackMat(new THREE.MeshBasicMaterial({ color: '#D5ECE8', transparent: true, depthWrite: false }));
  for (const zone of route.floorZones) {
    buildFloorZoneGeometry(zone);
  }

  function isInsideOtherPlantZone(self: PreaimFloorZoneSpec, wx: number, wz: number, y: number) {
    return plantZones.some(other => other !== self && Math.abs(other.elevationY - y) <= PREAIM_STEP_UP_HEIGHT &&
      floorRectContains(other, wx, wz, 1e-5));
  }

  function drawPlantBorder(zone: PreaimFloorZoneSpec, cx: number, cz: number, hx: number, hz: number) {
    const y = zone.elevationY, yaw = zone.yawRad ?? 0;
    const cos = Math.cos(yaw), sin = Math.sin(yaw);
    for (const alongX of [true, false]) {
      const half = alongX ? hx : hz, offset = alongX ? hz : hx;
      const tx = alongX ? cos : sin, tz = alongX ? -sin : cos;
      for (const sign of [-1, 1]) {
        const nx = sign * (alongX ? sin : cos), nz = sign * (alongX ? cos : -sin);
        const edgeX = cx + nx * offset, edgeZ = cz + nz * offset;
        const probeX = edgeX + nx * 0.04, probeZ = edgeZ + nz * 0.04;
        const cuts = new Set([-half, half]);
        for (const other of plantZones) {
          if (other === zone || Math.abs(other.elevationY - y) > PREAIM_STEP_UP_HEIGHT) continue;
          const clipped = clipFloorEdge(other, probeX, probeZ, tx, tz, half, 1e-5);
          if (clipped) { cuts.add(clipped[0]); cuts.add(clipped[1]); }
        }
        const sorted = [...cuts].sort((a, b) => a - b);
        for (let i = 1; i < sorted.length; i++) {
          const length = sorted[i] - sorted[i - 1], t = (sorted[i] + sorted[i - 1]) / 2;
          if (length <= 1e-4 || isInsideOtherPlantZone(zone, probeX + tx * t, probeZ + tz * t, y)) continue;
          addBoxMesh(archGroup, alongX ? length : 0.05, 0.001, alongX ? 0.05 : length,
            plantBorder, edgeX + tx * t - nx * 0.025, y + 0.006, edgeZ + tz * t - nz * 0.025, yaw);
        }
      }
    }
  }

  function buildFloorZoneGeometry(zone: PreaimFloorZoneSpec): void {
    const zw = zone.xRange[1] - zone.xRange[0];
    const zd = zone.zRange[1] - zone.zRange[0];
    const cx = (zone.xRange[0] + zone.xRange[1]) * 0.5;
    const cz = (zone.zRange[0] + zone.zRange[1]) * 0.5;
    const y = zone.elevationY;

    const bottom = floorSlabBottom(route, zone);
    if (route.carvedFloorOnly && zone.walkable === false && bottom === undefined) return;
    const mat = zone.plantZone ? surfaceMaterial(studio.plantZoneHex, 'plant_deck') :
      y < route.baseFloorY - 0.01 ? pitFloorMat : floorMat;
    const yaw = zone.yawRad ?? 0;
    let mesh: THREE.Mesh;
    if (bottom !== undefined) {
      mesh = addBoxMesh(archGroup, zw, y - bottom, zd,
        [pillarMat, pillarMat, mat, pillarMat, pillarMat, pillarMat], cx, (bottom + y) / 2, cz, yaw);
    } else {
      mesh = addHorizontalFloorQuad(...zone.xRange, ...zone.zRange,
        !route.carvedFloorOnly && y === route.baseFloorY ? y + 0.002 : y, mat);
      mesh.rotation.order = 'YXZ';
      mesh.rotation.y = yaw;
    }
    mesh.name = zone.id;
    if (zone.plantZone && zone.walkable !== false) drawPlantBorder(zone, cx, cz, zw / 2, zd / 2);

    if (zone.labelZh && zone.labelEn) {
      addFloatingPlacard(
        zone.labelZh, zone.labelEn,
        cx + Math.sin(yaw) * (zd / 2 - 0.25),
        y + 0.24,
        cz + Math.cos(yaw) * (zd / 2 - 0.25),
        accentHex,
        1.55,
      );
    }
  }

  // ==========================================================================
  // 3. Sloped 3D Tactical Ramps (extruded side profile + anti-slip deck)
  // ==========================================================================
  for (const wall of computeFloorStepWallBoxes(route)) {
    const { min, max, halfSize } = wall;
    addBoxMesh(archGroup, halfSize ? halfSize.x * 2 : max.x - min.x, max.y - min.y,
      halfSize ? halfSize.z * 2 : max.z - min.z, pillarMat, (max.x + min.x) / 2,
      (max.y + min.y) / 2, (max.z + min.z) / 2, wall.yawRad);
  }

  for (const ramp of route.ramps) buildRampGeometry(ramp);

  function buildRampGeometry(ramp: PreaimRampSpec): void {
    const [x0, x1] = ramp.xRange, [z0, z1] = ramp.zRange;
    const w = x1 - x0, d = z1 - z0;
    const alongX = ramp.slopeAxis === 'x';
    const rise = ramp.yAtMax - ramp.yAtMin;
    const midY = (ramp.yAtMax + ramp.yAtMin) / 2;
    const bottom = Math.min(route.baseFloorY, ramp.yAtMin, ramp.yAtMax) - 0.12;
    const frame = new THREE.Group();
    frame.position.set((x0 + x1) / 2, midY, (z0 + z1) / 2);
    frame.rotation.y = ramp.yawRad ?? 0;
    archGroup.add(frame);

    const sides = trackGeo(new THREE.BoxGeometry(w, 1, d));
    const vertices = sides.attributes.position;
    const uv = sides.attributes.uv;
    for (let i = 0; i < vertices.count; i++) {
      const x = vertices.getX(i), z = vertices.getZ(i);
      const top = (alongX ? x / w : z / d) * rise;
      const y = vertices.getY(i) > 0 ? top :
        ramp.slabThickness && ramp.slabThickness > 0 ? top - ramp.slabThickness : bottom - midY;
      vertices.setY(i, y);
      const face = Math.floor(i / 8);
      uv.setXY(i, face === 0 ? z : x, face === 1 ? z : y);
    }
    // The separate inclined deck supplies the top face.
    const indices = Array.from(sides.index!.array);
    indices.splice(12, 6);
    sides.setIndex(indices);
    sides.computeVertexNormals();
    const body = new THREE.Mesh(sides, pillarMat);
    body.name = ramp.id;
    frame.add(body);
    const length = Math.hypot(alongX ? w : d, rise);
    const deckGeo = trackGeo(new THREE.PlaneGeometry(alongX ? length : w, alongX ? d : length));
    scalePlaneUv(deckGeo, alongX ? length : w, alongX ? d : length);
    const deck = new THREE.Mesh(deckGeo, floorMat);
    deck.rotation.order = 'ZYX';
    deck.rotation.x = -Math.PI / 2 - (alongX ? 0 : Math.atan2(rise, d));
    deck.rotation.z = alongX ? Math.atan2(rise, w) : 0;
    deck.name = ramp.id + '-deck';
    frame.add(deck);
    if (ramp.labelZh && ramp.labelEn) {
      addFloatingPlacard(ramp.labelZh, ramp.labelEn, frame.position.x, midY + 0.24, frame.position.z, accentHex, 1.5);
    }
  }

  const arenaW = xMax - xMin;
  const arenaD = zMax - zMin;
  const arenaCx = (xMin + xMax) * 0.5;
  const arenaCz = (zMin + zMax) * 0.5;

  if (route.carvedFloorOnly && (route.mapId === 'abyss' || route.hasOpenChasm)) {
    const mist = addHorizontalFloorQuad(xMin - 45, xMax + 45, zMin - 45, zMax + 45,
      minWalkableFloorY(route) - 9.5, trackMat(new THREE.MeshBasicMaterial({
        color: studio.chasmMistHex, transparent: true, opacity: 0.92, depthWrite: false,
      })));
    mist.name = 'chasm-mist';
  }
  for (const roof of route.roofRects ?? []) {
    const [x0, x1] = roof.xRange, [z0, z1] = roof.zRange;
    const t = roof.thickness ?? 0.24;
    const mesh = addBoxMesh(archGroup, x1 - x0, t, z1 - z0, pillarMat,
      (x0 + x1) / 2, roof.bottomY + t / 2, (z0 + z1) / 2, roof.yawRad);
    mesh.name = roof.id;
    mesh.userData.decorative = roof.solidCover === false;
  }

  // Subtle back/side 1.58m headshot horizon reference strip
  if (!route.carvedFloorOnly) {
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
  }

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
    const jumpableCrate = spec.kind === 'head_glitch' || (crate && h <= 1.35);
    const roof = spec.minimapRole === 'roof' || spec.id.endsWith('-lintel') || spec.visualArchetype === 'roof_slab';
    const hex = roof || spec.kind === 'platform' || spec.kind === 'pillar' ? biome.secondaryWallHex :
      spec.kind === 'head_glitch' ? studio.lowCoverHex : crate ? biome.crateHex :
      spec.kind === 'trim' ? studio.trimHex : biome.wallHex;
    const surfaceKind: ProceduralSurfaceKind = spec.surface ??
      (jumpableCrate ? 'wood_crate' :
        crate ? (route.mapId === 'icebox' ? 'container' : 'radianite_crate') :
        roof || spec.kind === 'platform' ? biome.floorSurface : biome.wallSurface);
    const mat = spec.kind === 'railing' ? railingGlassMat : surfaceMaterial(hex, surfaceKind);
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
      setBoxMetricUvs(geometry, cx, cy, cz, spec.yawRad);
      body = new THREE.Mesh(geometry, mat);
      body.rotation.y = spec.yawRad ?? 0;
      body.position.set(cx, cy, cz);
      archGroup.add(body);
    } else {
      body = addBoxMesh(archGroup, w, h, d, mat, cx, cy, cz, spec.yawRad);
    }
    body.updateMatrix();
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
      transforms.push(new THREE.Matrix4().copy(body.matrix).multiply(new THREE.Matrix4().makeScale(w * width, h * height, d * depth)
        .setPosition(w * x, h * y, d * z)));
    }
    switch (spec.visualArchetype) {
      case 'archway_frame':
        detail(0, -0.44, 0, 1, 0.12, 1, steelTrimMat);
        detail(0, 0.45, 0, 1, 0.1, 1, steelTrimMat);
        break;
      case 'blast_door':
        for (const x of [-0.45, 0.45]) detail(x, 0, 0, 0.07, 1, 1);
        detail(0.34, 0.04, 0, 0.11, 0.12, 1, headTickMat);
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
        if (jumpableCrate) {
          detail(0, 0.45, 0, 1, 0.09, 1, steelTrimMat);
          detail(0, -0.45, 0, 1, 0.09, 1, darkPlinthMat);
        } else if (crate || spec.kind === 'platform') {
          detail(0, 0.46, 0, 1, 0.07, 1, darkPlinthMat);
          detail(0, -0.46, 0, 1, 0.07, 1, steelTrimMat);
        }
    }
    if (spec.headLineTrim && !octagonal) {
      const localY = (getFloorElevationAt(route, cx, cz, bottomY) + PREAIM_PLAYER_EYE_HEIGHT - cy) / h;
      if (Math.abs(localY) < 0.48) detail(0, localY, 0, 1, 0.016, 1, headTickMat);
    }

    if (spec.labelZh && spec.labelEn && !isPerimeter) {
      const lowCover = spec.kind === 'head_glitch' || h <= 1.95;
      const yaw = (spec.labelFacingYawRad ?? facingObserver(cx, cz)) - body.rotation.y;
      const dx = Math.sin(yaw), dz = Math.cos(yaw);
      const faceX = Math.abs(dx) / Math.max(0.25, w) > Math.abs(dz) / Math.max(0.25, d);
      const nx = faceX ? Math.sign(dx) : 0, nz = faceX ? 0 : Math.sign(dz);
      const faceSpan = (faceX ? d : w) - (octagonal ? 2 * octagonalCut(w, d) : 0);
      const width = Math.min(1.48, faceSpan, h * 512 / 112);
      const labelHeight = lowCover ? Math.min(0.78, h * 0.55) : 2.45;
      const labelY = Math.min(bottomY + labelHeight, topY - width * (56 / 512));
      const anchor = new THREE.Vector3(nx * (w / 2 + 0.035), labelY - cy, nz * (d / 2 + 0.035)).applyMatrix4(body.matrix);
      const placard = addFloatingPlacard(spec.labelZh, spec.labelEn,
        anchor.x, anchor.y, anchor.z,
        accentHex, width, Math.atan2(nx, nz) + body.rotation.y);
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
        color: '#0284C7',
        transparent: true,
        opacity: 0.84,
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
        opacity: 0.84,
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
        color: '#0284C7',
        transparent: true,
        opacity: 0.84,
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
      color: '#E11D48',
      transparent: true,
      opacity: 0.84,
      depthTest: false,
      depthWrite: false,
    }),
  );
  const ghostSolidMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: '#D97706',
      transparent: true,
      opacity: 0.84,
      depthTest: true,
      depthWrite: false,
    }),
  );
  const ghostRingMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: '#0EA5E9',
      transparent: true,
      opacity: 0.84,
      side: THREE.DoubleSide,
      depthTest: false,
      depthWrite: false,
    }),
  );
  const corridorBeamMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: '#E11D48',
      transparent: true,
      opacity: 0.84,
      depthWrite: false,
      blending: THREE.NormalBlending,
    }),
  );
  const peekSpotRingMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: '#D97706',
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
  let currentActiveAngleIds: readonly string[] | null = options?.activeAngleIds?.length
    ? [...options.activeAngleIds]
    : null;
  const resolveActiveAngles = (): readonly PreaimDefenderAngle[] => {
    if (currentActiveAngleIds && currentActiveAngleIds.length > 0) {
      const subset = route.angles.filter((a) => currentActiveAngleIds!.includes(a.id));
      if (subset.length > 0) return subset;
    }
    return route.angles;
  };
  let currentNextAngleId: string | null =
    options?.nextAngleId !== undefined
      ? options.nextAngleId
      : (resolveActiveAngles()[0]?.id ?? null);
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
        wv.ringMat.color.set('#D97706');
        wv.ringMat.opacity = 0.85;
        wv.chevronMat.color.set('#0EA5E9');
        wv.chevronMat.opacity = 0.80;
        wv.sliceBarMat.opacity = 0.80;
      } else if (wv.index < currentWaypointIdx) {
        wv.ringMat.color.set('#475569');
        wv.ringMat.opacity = 0.80;
        wv.chevronMat.color.set('#64748B');
        wv.chevronMat.opacity = 0.80;
        wv.sliceBarMat.opacity = 0.80;
      } else {
        wv.ringMat.color.set(accentHex);
        wv.ringMat.opacity = 0.80;
        wv.chevronMat.color.set(accentHex);
        wv.chevronMat.opacity = 0.80;
        wv.sliceBarMat.opacity = 0.80;
      }
    }

    // 2. Update Teaching Mode X-ray ghost marker & sightline corridor
    const activeAngles = resolveActiveAngles();
    let targetAngle: PreaimDefenderAngle | undefined;
    if (currentNextAngleId) {
      targetAngle =
        activeAngles.find((a) => a.id === currentNextAngleId) ??
        route.angles.find((a) => a.id === currentNextAngleId);
    } else if (currentTeachingMode) {
      targetAngle = activeAngles[0];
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

    // Redraw dynamic ghost callout texture only when target angle, display order, or language changes
    ghostPlacardMesh.position.set(head.x, head.y + 0.42, head.z);
    ghostPlacardMesh.rotation.y = targetAngle.facingYawRad;
    const activeOrderIdx = activeAngles.findIndex((a) => a.id === targetAngle.id);
    const displayOrder = activeOrderIdx >= 0 ? activeOrderIdx + 1 : targetAngle.order;
    const idxTag = `#${String(displayOrder).padStart(2, '0')}`;
    const ghostText =
      activeLanguage === 'en-US'
        ? `${idxTag} ${targetAngle.calloutEn.toUpperCase()}`
        : `${idxTag} ${targetAngle.calloutZh} · ${targetAngle.calloutEn.toUpperCase()}`;
    ghostPlacardMesh.userData.placardText = ghostText;
    const renderCacheKey = `${activeLanguage}::${targetAngle.id}::${displayOrder}`;
    if (ghostCanvas && ghostPlacardTex && lastRenderedAngleId !== renderCacheKey) {
      drawCalloutPlacardCanvas(ghostCanvas, ghostText, '#22D3EE');
      ghostPlacardTex.needsUpdate = true;
      lastRenderedAngleId = renderCacheKey;
    }
  };

  const applySceneColors = (nextScene: SceneSettings): void => {
    for (const mat of surfaceMaterials.values()) {
      mat.color.set(mat.userData.baseHex);
      const pbr = getProceduralSurfaceMaps(mat.userData.surfaceKind ?? 'concrete');
      const map = nextScene.showGrid ? pbr.map : null;
      const bumpMap = nextScene.showGrid ? pbr.bumpMap : null;
      if (map !== mat.map || bumpMap !== mat.bumpMap) {
        mat.map = map;
        mat.bumpMap = bumpMap;
        mat.needsUpdate = true;
      }
    }
    crossLineMat.color.set(nextScene.crossLineColor);
    for (const m of crossLineMeshes) {
      m.visible = nextScene.showCrossLine;
    }
  };

  applySceneColors(sceneSettings);
  syncTeachingAndWaypoints();

  archGroup.updateMatrixWorld(true);
  archGroup.traverseVisible(object => {
    if (object instanceof THREE.Mesh && !object.material.transparent && !object.userData.decorative) envMeshes.push(object);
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
        if (optionsOrTeachingMode.activeAngleIds !== undefined) {
          currentActiveAngleIds =
            optionsOrTeachingMode.activeAngleIds.length > 0
              ? [...optionsOrTeachingMode.activeAngleIds]
              : null;
        }
        if (optionsOrTeachingMode.nextAngleId !== undefined) {
          currentNextAngleId = optionsOrTeachingMode.nextAngleId;
        } else if (optionsOrTeachingMode.clearedAngleIds) {
          const cleared =
            optionsOrTeachingMode.clearedAngleIds instanceof Set
              ? optionsOrTeachingMode.clearedAngleIds
              : new Set(optionsOrTeachingMode.clearedAngleIds);
          const firstUncleared = resolveActiveAngles().find((a) => !cleared.has(a.id));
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

type FloorPoint = { x: number; z: number };
type FloorRect = Pick<PreaimFloorZoneSpec, 'xRange' | 'zRange' | 'yawRad'>;

// Successively subtract convex cutouts. Pieces remain convex, even for overlapping rotated pits.
function baseFloorGeometry(route: PreaimMapRoute): THREE.BufferGeometry {
  const { xMin, xMax, zMin, zMax } = route.arenaBounds;
  let pieces: FloorPoint[][] = [[{ x: xMin, z: zMin }, { x: xMin, z: zMax },
    { x: xMax, z: zMax }, { x: xMax, z: zMin }]];
  function subtract(rect: FloorRect, xRange = rect.xRange, zRange = rect.zRange) {
    const c = Math.cos(rect.yawRad ?? 0), s = Math.sin(rect.yawRad ?? 0);
    const cx = (rect.xRange[0] + rect.xRange[1]) / 2, cz = (rect.zRange[0] + rect.zRange[1]) / 2;
    const outside: FloorPoint[][] = [];
    for (let inside of pieces) {
      for (const axis of ['x', 'z'] as const) {
        const range = axis === 'x' ? xRange : zRange;
        for (const sign of [-1, 1]) {
          const bound = range[sign < 0 ? 0 : 1];
          const inner: FloorPoint[] = [], outer: FloorPoint[] = [];
          const distance = (p: FloorPoint) => sign * ((axis === 'x'
            ? cx + (p.x - cx) * c - (p.z - cz) * s : cz + (p.x - cx) * s + (p.z - cz) * c) - bound);
          if (inside.every(p => distance(p) <= 0)) continue;
          if (inside.every(p => distance(p) >= 0)) {
            outside.push(inside);
            inside = [];
            break;
          }
          for (let i = 0; i < inside.length; i++) {
            const a = inside[i], b = inside[(i + 1) % inside.length];
            const da = distance(a), db = distance(b);
            if (da <= 0) inner.push(a);
            if (da >= 0) outer.push(a);
            if (da * db < 0) {
              const t = da / (da - db);
              const cross = { x: a.x + t * (b.x - a.x), z: a.z + t * (b.z - a.z) };
              inner.push(cross);
              outer.push(cross);
            }
          }
          if (outer.length >= 3) outside.push(outer);
          inside = inner;
        }
      }
    }
    pieces = outside;
  }
  for (const zone of route.floorZones) {
    if (zone.elevationY < route.baseFloorY - 0.01) subtract(zone);
  }
  for (const ramp of route.ramps) {
    if (Math.min(ramp.yAtMin, ramp.yAtMax) >= route.baseFloorY - 0.01) continue;
    const [lo, hi] = ramp.slopeAxis === 'x' ? ramp.xRange : ramp.zRange;
    if (Math.max(ramp.yAtMin, ramp.yAtMax) <= route.baseFloorY) {
      subtract(ramp);
      continue;
    }
    const t = (route.baseFloorY - ramp.yAtMin) / (ramp.yAtMax - ramp.yAtMin);
    const crossing = lo + (hi - lo) * t;
    const span = [ramp.yAtMin > route.baseFloorY ? crossing : lo, ramp.yAtMax > route.baseFloorY ? crossing : hi] as const;
    subtract(ramp, ramp.slopeAxis === 'x' ? span : ramp.xRange, ramp.slopeAxis === 'z' ? span : ramp.zRange);
  }
  const positions: number[] = [], uv: number[] = [], indices: number[] = [];
  for (const piece of pieces) {
    const start = positions.length / 3;
    for (const p of piece) { positions.push(p.x, 0, p.z); uv.push(p.x, -p.z); }
    for (let i = 2; i < piece.length; i++) indices.push(start, start + i - 1, start + i);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

type ProceduralSurfaceKind = PreaimSurfaceKind | 'wood_crate' | 'radianite_crate' | 'plant_deck';

interface ProceduralPbrEntry {
  map: THREE.CanvasTexture | null;
  bumpMap: THREE.CanvasTexture | null;
  roughness: number;
  metalness: number;
  bumpScale: number;
}

const proceduralPbrCache = new Map<ProceduralSurfaceKind, ProceduralPbrEntry>();

function hashNoise(x: number, y: number, seed: number): number {
  const n = Math.imul(x * 374761393 + y * 668265263 + seed * 1442695041, 1274126177);
  return ((n ^ (n >>> 15)) >>> 0) / 4294967295;
}

function getProceduralSurfaceMaps(kind: ProceduralSurfaceKind): ProceduralPbrEntry {
  const specByKind: Record<ProceduralSurfaceKind, { roughness: number; metalness: number; bumpScale: number }> = {
    plaster: { roughness: 0.85, metalness: 0.03, bumpScale: 0.018 },
    brick: { roughness: 0.84, metalness: 0.04, bumpScale: 0.028 },
    sandstone: { roughness: 0.87, metalness: 0.02, bumpScale: 0.024 },
    concrete: { roughness: 0.80, metalness: 0.06, bumpScale: 0.022 },
    wood: { roughness: 0.78, metalness: 0.05, bumpScale: 0.026 },
    metal: { roughness: 0.56, metalness: 0.26, bumpScale: 0.020 },
    container: { roughness: 0.54, metalness: 0.30, bumpScale: 0.032 },
    stone_tile: { roughness: 0.82, metalness: 0.04, bumpScale: 0.022 },
    salt_crust: { roughness: 0.86, metalness: 0.03, bumpScale: 0.030 },
    basalt: { roughness: 0.83, metalness: 0.05, bumpScale: 0.026 },
    wood_crate: { roughness: 0.76, metalness: 0.08, bumpScale: 0.034 },
    radianite_crate: { roughness: 0.58, metalness: 0.24, bumpScale: 0.030 },
    plant_deck: { roughness: 0.74, metalness: 0.12, bumpScale: 0.020 },
  };
  const meta = specByKind[kind] ?? specByKind.concrete;
  if (typeof document === 'undefined') {
    return { map: null, bumpMap: null, ...meta };
  }
  const cached = proceduralPbrCache.get(kind);
  if (cached) return cached;

  const S = 256;
  const albedoCanvas = document.createElement('canvas');
  const bumpCanvas = document.createElement('canvas');
  albedoCanvas.width = albedoCanvas.height = S;
  bumpCanvas.width = bumpCanvas.height = S;
  const actx = albedoCanvas.getContext('2d');
  const bctx = bumpCanvas.getContext('2d');
  if (!actx || !bctx) {
    return { map: null, bumpMap: null, ...meta };
  }

  // Base bright neutral canvas so material.color drives map-authentic daylight hue cleanly
  actx.fillStyle = '#F6F8FA';
  actx.fillRect(0, 0, S, S);
  bctx.fillStyle = '#888888';
  bctx.fillRect(0, 0, S, S);

  // Micro-grain speckle (8x8 blocks = crisp tactile detail without shimmer)
  const seed = kind.length * 97 + kind.charCodeAt(0) * 31;
  for (let gy = 0; gy < S; gy += 8) {
    for (let gx = 0; gx < S; gx += 8) {
      const n = hashNoise(gx, gy, seed);
      const lum = Math.round(238 + (n - 0.5) * 20);
      actx.fillStyle = `rgb(${lum},${lum},${lum})`;
      actx.fillRect(gx, gy, 8, 8);
      const blum = Math.round(132 + (n - 0.5) * 26);
      bctx.fillStyle = `rgb(${blum},${blum},${blum})`;
      bctx.fillRect(gx, gy, 8, 8);
    }
  }

  const seam = (ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, hex: string) => {
    ctx.fillStyle = hex;
    ctx.fillRect(x, y, w, h);
  };

  if (kind === 'wood_crate') {
    // Authentic single jumpable wooden tactical crate: 4 horizontal planks + mitered outer frame + iron corner brackets
    for (let row = 0; row < 4; row++) {
      const y0 = row * 64;
      const shade = 236 + ((row % 2) * 10 - 5);
      actx.fillStyle = `rgb(${shade},${shade - 4},${shade - 10})`;
      actx.fillRect(16, y0 + 3, S - 32, 58);
      for (let g = 0; g < 10; g++) {
        const gy = y0 + 7 + g * 5;
        actx.fillStyle = g % 3 === 0 ? 'rgba(110,72,38,0.16)' : 'rgba(255,248,236,0.14)';
        actx.fillRect(16, gy, S - 32, 2);
      }
      seam(actx, 16, y0, S - 32, 3, '#A8947E');
      seam(bctx, 16, y0, S - 32, 4, '#3A3A3A');
      seam(bctx, 16, y0 + 4, S - 32, 2, '#C8C8C8');
    }
    // Diagonal crate brace
    actx.strokeStyle = 'rgba(145,112,78,0.34)';
    actx.lineWidth = 20;
    actx.beginPath();
    actx.moveTo(22, S - 22);
    actx.lineTo(S - 22, 22);
    actx.stroke();
    bctx.strokeStyle = '#A8A8A8';
    bctx.lineWidth = 18;
    bctx.beginPath();
    bctx.moveTo(22, S - 22);
    bctx.lineTo(S - 22, 22);
    bctx.stroke();
    // Outer timber frame
    actx.strokeStyle = '#D5C6B3';
    actx.lineWidth = 24;
    actx.strokeRect(12, 12, S - 24, S - 24);
    actx.strokeStyle = '#8C745C';
    actx.lineWidth = 3;
    actx.strokeRect(24, 24, S - 48, S - 48);
    bctx.strokeStyle = '#DCDCDC';
    bctx.lineWidth = 22;
    bctx.strokeRect(12, 12, S - 24, S - 24);
    // Dark steel corner brackets + rivets
    actx.fillStyle = '#6B7280';
    for (const [cx, cy] of [[0, 0], [S - 30, 0], [0, S - 30], [S - 30, S - 30]]) {
      actx.fillRect(cx, cy, 30, 30);
      bctx.fillStyle = '#F0F0F0';
      bctx.fillRect(cx, cy, 30, 30);
      actx.fillStyle = '#CBD5E1';
      actx.fillRect(cx + 9, cy + 9, 5, 5);
      actx.fillStyle = '#6B7280';
    }
  } else if (kind === 'radianite_crate') {
    // Tactical industrial / Radianite tall crate: armored recessed panel + structural X-ribs + subtle cyan energy conduit
    actx.fillStyle = '#DDE5EC';
    actx.fillRect(0, 0, S, S);
    actx.fillStyle = '#C4D0DA';
    actx.fillRect(22, 22, S - 44, S - 44);
    bctx.fillStyle = '#646464';
    bctx.fillRect(22, 22, S - 44, S - 44);
    // Structural X-ribbing inside recessed panel
    actx.strokeStyle = '#E4ECF2';
    actx.lineWidth = 14;
    actx.beginPath();
    actx.moveTo(28, 28); actx.lineTo(S - 28, S - 28);
    actx.moveTo(S - 28, 28); actx.lineTo(28, S - 28);
    actx.stroke();
    bctx.strokeStyle = '#BDBDBD';
    bctx.lineWidth = 14;
    bctx.beginPath();
    bctx.moveTo(28, 28); bctx.lineTo(S - 28, S - 28);
    bctx.moveTo(S - 28, 28); bctx.lineTo(28, S - 28);
    bctx.stroke();
    // Subtle glowing cyan-teal Radianite seam lines
    actx.strokeStyle = '#99F6E4';
    actx.lineWidth = 3;
    actx.strokeRect(20, 20, S - 40, S - 40);
    // Heavy outer steel frame & corner latches
    actx.strokeStyle = '#94A3B8';
    actx.lineWidth = 4;
    actx.strokeRect(2, 2, S - 4, S - 4);
    for (const [cx, cy] of [[0, 0], [S - 34, 0], [0, S - 34], [S - 34, S - 34]]) {
      seam(actx, cx, cy, 34, 34, '#8A99A8');
      seam(bctx, cx, cy, 34, 34, '#E8E8E8');
      seam(actx, cx + 10, cy + 10, 14, 14, '#CBD5E1');
    }
  } else if (kind === 'container' || kind === 'metal') {
    // Corrugated steel container / brushed industrial metal panels
    const step = kind === 'container' ? 32 : 64;
    for (let x = 0; x < S; x += step) {
      seam(actx, x, 0, step / 2, S, 'rgba(255,255,255,0.16)');
      seam(actx, x + step / 2, 0, step / 2, S, 'rgba(71,85,105,0.14)');
      seam(bctx, x, 0, step / 2, S, '#B6B6B6');
      seam(bctx, x + step / 2, 0, step / 2, S, '#686868');
    }
    seam(actx, 0, 0, S, 3, '#AEB8C4');
    seam(actx, 0, 128, S, 2, '#C2CCD6');
    seam(bctx, 0, 0, S, 3, '#444444');
  } else if (kind === 'brick' || kind === 'salt_crust') {
    // Staggered ashlar cut-stone / masonry courses (4 courses per meter)
    const rows = 4;
    const rh = S / rows;
    for (let r = 0; r < rows; r++) {
      const y = r * rh;
      const offset = (r % 2) * 64;
      for (let c = -1; c < 3; c++) {
        const bx = c * 128 + offset;
        const v = Math.round(236 + (hashNoise(c + 3, r + 7, seed) - 0.5) * 22);
        actx.fillStyle = `rgb(${v},${v},${v - (kind === 'salt_crust' ? 4 : 0)})`;
        actx.fillRect(bx + 2, y + 2, 124, rh - 4);
      }
      seam(actx, 0, y, S, 3, '#B6BEC7');
      seam(bctx, 0, y, S, 4, '#3E3E3E');
      for (let c = 0; c < 3; c++) {
        const jx = (c * 128 + offset) % S;
        seam(actx, jx, y, 3, rh, '#B6BEC7');
        seam(bctx, jx, y, 4, rh, '#3E3E3E');
      }
    }
  } else if (kind === 'sandstone' || kind === 'plaster') {
    // Warm architectural stucco / layered sandstone courses with fine reveal lines
    if (kind === 'sandstone') {
      for (let y = 0; y < S; y += 16) {
        const alpha = 0.04 + hashNoise(0, y, seed) * 0.06;
        seam(actx, 0, y, S, 8, `rgba(140,115,85,${alpha.toFixed(3)})`);
      }
    }
    for (const y of [0, 128]) {
      seam(actx, 0, y, S, 2, '#C5CCD4');
      seam(bctx, 0, y, S, 3, '#545454');
    }
    seam(actx, 0, 0, 2, S, '#CDD4DC');
    seam(bctx, 0, 0, 2, S, '#5E5E5E');
  } else if (kind === 'stone_tile' || kind === 'plant_deck') {
    // 0.5m x 0.5m cut stone pavers / tactical plant deck plates
    for (let ty = 0; ty < 2; ty++) {
      for (let tx = 0; tx < 2; tx++) {
        const v = Math.round(238 + (hashNoise(tx, ty, seed) - 0.5) * 16);
        actx.fillStyle = `rgb(${v},${v},${v})`;
        actx.fillRect(tx * 128 + 3, ty * 128 + 3, 122, 122);
        if (kind === 'plant_deck') {
          actx.strokeStyle = 'rgba(213,236,232,0.28)';
          actx.lineWidth = 2;
          actx.strokeRect(tx * 128 + 10, ty * 128 + 10, 108, 108);
        }
      }
    }
    for (const p of [0, 128]) {
      seam(actx, p, 0, 3, S, '#AEB7C0');
      seam(actx, 0, p, S, 3, '#AEB7C0');
      seam(bctx, p, 0, 4, S, '#424242');
      seam(bctx, 0, p, S, 4, '#424242');
    }
  } else {
    // Board-formed / architectural poured concrete panels with tie-rod holes
    seam(actx, 0, 0, 3, S, '#B6C0CA');
    seam(actx, 0, 0, S, 3, '#B6C0CA');
    seam(actx, 128, 0, 1, S, '#D6DEE6');
    seam(actx, 0, 128, S, 1, '#D6DEE6');
    seam(bctx, 0, 0, 4, S, '#444444');
    seam(bctx, 0, 0, S, 4, '#444444');
    for (const [hx, hy] of [[24, 24], [S - 28, 24], [24, S - 28], [S - 28, S - 28]]) {
      seam(actx, hx, hy, 5, 5, '#9AA5B1');
      seam(bctx, hx, hy, 6, 6, '#303030');
    }
  }

  const map = new THREE.CanvasTexture(albedoCanvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.anisotropy = 4;

  const bumpMap = new THREE.CanvasTexture(bumpCanvas);
  bumpMap.wrapS = bumpMap.wrapT = THREE.RepeatWrapping;
  bumpMap.anisotropy = 4;

  const entry: ProceduralPbrEntry = { map, bumpMap, ...meta };
  proceduralPbrCache.set(kind, entry);
  return entry;
}

function setBoxMetricUvs(geometry: THREE.BufferGeometry, cx: number, cy: number, cz: number, yaw = 0) {
  const { uv, position, normal } = geometry.attributes;
  const c = Math.cos(yaw), s = Math.sin(yaw);
  for (let i = 0; i < uv.count; i++) {
    const lx = position.getX(i), lz = position.getZ(i);
    const wx = cx + lx * c + lz * s, wz = cz - lx * s + lz * c;
    const nx = normal.getX(i), nz = normal.getZ(i);
    const wy = cy + position.getY(i);
    if (Math.abs(normal.getY(i)) > 0.5) {
      uv.setXY(i, wx, -wz);
    } else if (Math.abs(yaw) <= 1e-6 && (Math.abs(nx) > 0.999999 || Math.abs(nz) > 0.999999)) {
      uv.setXY(i, Math.abs(nx) > 0.5 ? wz : wx, wy);
    } else {
      const wnx = nx * c + nz * s, wnz = -nx * s + nz * c;
      uv.setXY(i, wx * wnz - wz * wnx, wy);
    }
  }
  uv.needsUpdate = true;
}

function scalePlaneUv(geo: THREE.PlaneGeometry, scaleX: number, scaleY: number, offsetX = 0, offsetY = 0): void {
  const uv = geo.attributes.uv;
  if (!uv) return;
  for (let i = 0; i < uv.count; i++) {
    uv.setXY(i, uv.getX(i) * scaleX + offsetX, uv.getY(i) * scaleY + offsetY);
  }
  uv.needsUpdate = true;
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

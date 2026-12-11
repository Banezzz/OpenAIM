import * as THREE from 'three';
import {
  PREAIM_BIOMES,
  PREAIM_STANDARD_GREYBOX,
  type PreaimBiomeProfile,
  type PreaimMapRoute,
} from '../core/preaimTypes';
import type { ArenaLayout, CombatScenarioMechanic, SceneSettings } from '../core/types';
import {
  buildPreaimMapScene,
  type SceneCoverBox,
  type PreaimMapSceneHandle,
  type PreaimTeachingStateOptions,
} from './PreaimMapBuilder';

type PreaimPalette = Pick<
  PreaimBiomeProfile,
  'skyHex' | 'sunHex' | 'sunIntensity' | 'hemiSkyHex' | 'hemiGroundHex'
>;

export const FIVE_WINDOW_XS = [-6.4, -3.2, 0, 3.2, 6.4] as const;
export const HEAD_GLITCH_WALL_Y = 1.40;
export const AUDIO_HOLD_CORNER_EDGE_X = 2.2;
export const SMOKE_GROUNDED_SPEC = {
  x: -3.15,
  y: 1.1,
  z: -15.2,
  radius: 2.05,
} as const;
export const SMOKE_ONEWAY_SPEC = {
  x: 3.15,
  y: 2.15,
  z: -15.6,
  radius: 2.05,
  scaleY: 0.585, // bottom rim sits at 2.15 - 2.05 * 0.585 ≈ 0.95m above floor
} as const;

/**
 * Computes exact surface elevation Y (meters) on the slope_ramp deck for world X.
 * Spans x = -7.5m (y = 0.0m) linearly up to x = +7.5m (y = 2.6m), clamped flat beyond.
 */
export function getSlopeRampHeightAt(x: number): number {
  const t = Math.max(0, Math.min(1, (x + 7.5) / 15));
  return t * 2.6;
}

/**
 * Builds and updates the 3D tactical shooting range arena inside a single THREE.Group.
 * Supports seven layouts: range, peek_corner, iso_duel, preaim_corridor,
 * five_windows, head_glitch, and slope_ramp.
 */
export class SceneBuilder {
  public readonly group = new THREE.Group();

  private readonly arenaGroup = new THREE.Group();
  private readonly lightsGroup = new THREE.Group();

  private currentLayout: ArenaLayout | null = null;
  private currentCombatMechanic: CombatScenarioMechanic | undefined = undefined;
  private ownedGeometries: THREE.BufferGeometry[] = [];
  private ownedMaterials: THREE.Material[] = [];
  private ownedTextures: THREE.Texture[] = [];
  private smokeAnimMeshes: Array<{ mesh: THREE.Mesh; speed: number; baseY: number }> = [];

  // Shared live-updatable materials
  private floorMat: THREE.MeshStandardMaterial | null = null;
  private wallMat: THREE.MeshStandardMaterial | null = null;
  private pillarMat: THREE.MeshStandardMaterial | null = null;
  private coverMat: THREE.MeshStandardMaterial | null = null;
  private gridMat: THREE.MeshBasicMaterial | null = null;
  private gridMeshes: THREE.Object3D[] = [];
  private crossLineMat: THREE.MeshBasicMaterial | null = null;
  private crossLineMeshes: THREE.Object3D[] = [];

  // Raycast surfaces for miss decals & solid cover occlusion boxes
  private envMeshes: THREE.Object3D[] = [];
  private staticCoverBoxes: SceneCoverBox[] = [];

  // Multi-map tactical pre-aim greybox route handle
  private preaimMapHandle: PreaimMapSceneHandle | null = null;
  /** Single owner of the Pre-Aim geometry in play; null until the selected route's pack is loaded. */
  private activePreaimRoute: PreaimMapRoute | null = null;
  private preaimTeachingOptions: PreaimTeachingStateOptions = {
    teachingMode: true,
    activeWaypointIdx: 0,
    nextAngleId: null,
    clearedAngleIds: [],
  };

  // Iso duel dynamic shield references
  private isoHexMaterials: THREE.MeshBasicMaterial[] = [];
  private isoTrimMaterials: THREE.MeshBasicMaterial[] = [];
  private isoPlayerShieldMesh: THREE.Mesh | null = null;
  private isoPlayerShieldFrame: THREE.Mesh | null = null;
  private isoPlayerShieldTarget = 1; // 1 = raised, 0 = lowered
  private isoPlayerShieldHeightFactor = 1;
  private isoPlayerShieldBox = new THREE.Box3();
  private isoDynamicBoxes: THREE.Box3[] = [];

  // Lighting refs for per-arena atmosphere tuning
  private hemiLight: THREE.HemisphereLight;
  private ambientLight: THREE.AmbientLight;
  private keyLight: THREE.DirectionalLight;
  private rimLight: THREE.DirectionalLight;

  constructor() {
    this.group.name = 'scene-builder-root';
    this.arenaGroup.name = 'arena-geometry';
    this.lightsGroup.name = 'arena-lights';

    this.hemiLight = new THREE.HemisphereLight('#CFE2F7', '#1D2630', 0.92);
    this.hemiLight.position.set(0, 14, 0);

    this.ambientLight = new THREE.AmbientLight('#E8F0F8', 0.12);

    // Soft warm front-overhead directional key light so bot armor, visors, and spheres hold 3D shading
    this.keyLight = new THREE.DirectionalLight('#FFF6E8', 1.18);
    this.keyLight.position.set(6, 15, 10);

    // Subtle cool back-rim light separating targets cleanly from back wall
    this.rimLight = new THREE.DirectionalLight('#7FB8FF', 0.48);
    this.rimLight.position.set(-8, 9, -24);

    this.lightsGroup.add(this.hemiLight, this.ambientLight, this.keyLight, this.rimLight);
    this.group.add(this.lightsGroup, this.arenaGroup);
  }

  public getLayout(): ArenaLayout | null {
    return this.currentLayout;
  }

  public getCombatMechanic(): CombatScenarioMechanic | undefined {
    return this.currentCombatMechanic;
  }

  public getActivePreaimRoute(): PreaimMapRoute | null {
    return this.activePreaimRoute;
  }

  public configurePreaimRoute(
    route: PreaimMapRoute | null,
    teachingOptions?: PreaimTeachingStateOptions,
  ): void {
    this.activePreaimRoute = route;
    if (teachingOptions) {
      this.preaimTeachingOptions = { ...teachingOptions };
    }
  }

  /** Rebuilds the corridor for `route`; null swaps in the neutral waiting shell. */
  public setPreaimRoute(
    route: PreaimMapRoute | null,
    sceneSettings: SceneSettings,
    teachingOptions?: PreaimTeachingStateOptions,
  ): void {
    this.configurePreaimRoute(route, teachingOptions);
    if (this.currentLayout === 'preaim_corridor') {
      this.setArena('preaim_corridor', sceneSettings);
    }
  }

  public updatePreaimTeachingState(options: PreaimTeachingStateOptions): void {
    this.preaimTeachingOptions = { ...this.preaimTeachingOptions, ...options };
    this.preaimMapHandle?.updateTeachingState(this.preaimTeachingOptions);
  }

  public setArena(
    layout: ArenaLayout,
    sceneSettings: SceneSettings,
    combatMechanic?: CombatScenarioMechanic,
  ): void {
    this.clearArena();
    this.currentLayout = layout;
    this.currentCombatMechanic = combatMechanic;

    switch (layout) {
      case 'range':
        this.buildRangeArena(sceneSettings, false, false);
        if (combatMechanic === 'smoke_edge') {
          this.buildSmokeEdgeProps();
        }
        break;
      case 'peek_corner':
        this.buildRangeArena(sceneSettings, true, combatMechanic === 'audio_hold');
        break;
      case 'iso_duel':
        this.buildIsoDuelArena();
        break;
      case 'preaim_corridor':
        this.buildPreaimMapRouteArena(sceneSettings);
        break;
      case 'five_windows':
        this.buildFiveWindowsArena(sceneSettings);
        break;
      case 'head_glitch':
        this.buildHeadGlitchArena(sceneSettings);
        break;
      case 'slope_ramp':
        this.buildSlopeRampArena(sceneSettings);
        break;
    }

    this.updateColors(sceneSettings);
  }

  public updateColors(sceneSettings: SceneSettings): void {
    if (!this.currentLayout) return;

    if (this.currentLayout === 'iso_duel') {
      // Preserve signature Iso Kill Contract deep violet vibe while honoring toggles & gentle tint
      this.hemiLight.color.set('#D8C4FF');
      this.hemiLight.groundColor.set('#180D2B');
      this.hemiLight.intensity = 0.8;
      this.ambientLight.color.set('#E9D5FF');
      this.ambientLight.intensity = 0.12;
      this.keyLight.color.set('#F6EEFF');
      this.keyLight.intensity = 1.02;
      this.rimLight.color.set('#B46BFF');
      this.rimLight.intensity = 0.62;

      if (this.floorMat) this.floorMat.color.set('#140D24');
      if (this.wallMat) this.wallMat.color.set('#1D1334');
      if (this.pillarMat) this.pillarMat.color.set('#281B47');
      if (this.gridMat) this.gridMat.color.set('#6E49B8');
      if (this.crossLineMat) this.crossLineMat.color.set('#B77BFF');
    } else if (this.currentLayout === 'preaim_corridor') {
      const biome = this.getPreaimPalette();
      this.hemiLight.color.set(biome.hemiSkyHex);
      this.hemiLight.groundColor.set(biome.hemiGroundHex);
      this.hemiLight.intensity = 1;
      this.keyLight.color.set(biome.sunHex);
      this.keyLight.intensity = biome.sunIntensity;
      this.ambientLight.color.set(biome.hemiSkyHex);
      this.ambientLight.intensity = 0.24;
      this.rimLight.color.set(biome.skyHex);
      this.rimLight.intensity = 0.4;
      this.preaimMapHandle?.updateSceneColors(sceneSettings);
    } else {
      const floorCol = new THREE.Color(sceneSettings.floorColor);
      const wallCol = new THREE.Color(sceneSettings.wallColor);
      const isBright = getSrgbLuminance(wallCol) > 0.52 || getSrgbLuminance(floorCol) > 0.55;

      // Balanced 3-point rig with cool/warm separation so bots keep crisp 3D volume without washing out
      this.hemiLight.color.set(isBright ? '#F4F8FC' : '#CFE2F7');
      this.hemiLight.groundColor.set(isBright ? '#A6B1BC' : '#1D2630');
      this.hemiLight.intensity = isBright ? 0.88 : 0.92;
      this.ambientLight.color.set(isBright ? '#FFFFFF' : '#E8F0F8');
      this.ambientLight.intensity = isBright ? 0.14 : 0.12;
      this.keyLight.color.set(isBright ? '#FFF9F0' : '#FFF6E8');
      this.keyLight.intensity = isBright ? 1.06 : 1.18;
      this.rimLight.color.set(isBright ? '#C8DCF2' : '#7FB8FF');
      this.rimLight.intensity = isBright ? 0.38 : 0.48;

      if (this.floorMat) this.floorMat.color.copy(floorCol);
      if (this.wallMat) this.wallMat.color.copy(wallCol);
      if (this.pillarMat) {
        const shift = isBright ? new THREE.Color('#8E98A4') : new THREE.Color('#0E151B');
        this.pillarMat.color.copy(wallCol).lerp(shift, 0.28);
      }
      if (this.coverMat) {
        const shift = isBright ? new THREE.Color('#707B86') : new THREE.Color('#3C4B59');
        this.coverMat.color.copy(wallCol).lerp(shift, 0.36);
      }
      if (this.gridMat) this.gridMat.color.set(sceneSettings.gridColor);
      if (this.crossLineMat) this.crossLineMat.color.set(sceneSettings.crossLineColor);

    }

    for (const m of this.gridMeshes) {
      m.visible = sceneSettings.showGrid;
    }
    for (const m of this.crossLineMeshes) {
      m.visible = sceneSettings.showCrossLine;
    }
  }

  public getSkyColorHex(sceneSettings: SceneSettings): string {
    if (this.currentLayout === 'iso_duel') return '#0F091C';
    if (this.currentLayout === 'preaim_corridor') {
      return this.getPreaimPalette().skyHex;
    }
    return sceneSettings.skyColor;
  }

  public getCoverBoxes(forShooting = false): SceneCoverBox[] {
    if (this.currentLayout === 'iso_duel') {
      // Immediately clear shot occlusion once ordered to lower so opening shots are never eaten
      const shieldActive = forShooting
        ? this.isoPlayerShieldTarget !== 0 && this.isoPlayerShieldHeightFactor > 0.25
        : this.isoPlayerShieldHeightFactor > 0.25;
      if (shieldActive) {
        this.isoDynamicBoxes.length = 0;
        for (const box of this.staticCoverBoxes) {
          this.isoDynamicBoxes.push(box);
        }
        const topY = 0.08 + 2.62 * this.isoPlayerShieldHeightFactor;
        this.isoPlayerShieldBox.min.set(-1.25, 0, -3.62);
        this.isoPlayerShieldBox.max.set(1.25, topY, -3.38);
        this.isoDynamicBoxes.push(this.isoPlayerShieldBox);
        return this.isoDynamicBoxes;
      }
    }
    return this.staticCoverBoxes;
  }

  public getEnvironmentMeshes(): THREE.Object3D[] {
    return this.envMeshes;
  }

  public setIsoPlayerShieldLowered(lowered: boolean): void {
    this.isoPlayerShieldTarget = lowered ? 0 : 1;
  }

  public update(dt: number, elapsedSec: number): void {
    if (this.smokeAnimMeshes.length > 0) {
      for (let i = 0; i < this.smokeAnimMeshes.length; i++) {
        const entry = this.smokeAnimMeshes[i];
        entry.mesh.rotation.y += dt * entry.speed;
        entry.mesh.position.y = entry.baseY + Math.sin(elapsedSec * 1.35 + i * 1.1) * 0.018;
      }
    }
    if (this.currentLayout !== 'iso_duel') return;

    const pulse = 0.72 + Math.sin(elapsedSec * 2.8) * 0.08;
    for (const mat of this.isoHexMaterials) {
      mat.opacity = pulse;
    }
    const trimPulse = 0.84 + Math.sin(elapsedSec * 4.1) * 0.12;
    for (const mat of this.isoTrimMaterials) {
      mat.opacity = trimPulse;
    }

    // Smoothly slide the 3rd player-side peek shield vertically
    const clampedDt = Math.min(0.05, Math.max(0, dt));
    const rate = 1 - Math.exp(-8.5 * clampedDt);
    this.isoPlayerShieldHeightFactor +=
      (this.isoPlayerShieldTarget - this.isoPlayerShieldHeightFactor) * rate;

    if (Math.abs(this.isoPlayerShieldTarget - this.isoPlayerShieldHeightFactor) < 0.002) {
      this.isoPlayerShieldHeightFactor = this.isoPlayerShieldTarget;
    }

    const f = Math.max(0.015, this.isoPlayerShieldHeightFactor);
    const fullH = 2.62;
    const h = fullH * f;
    if (this.isoPlayerShieldMesh) {
      this.isoPlayerShieldMesh.scale.set(1, f, 1);
      this.isoPlayerShieldMesh.position.y = 0.08 + h * 0.5;
      this.isoPlayerShieldMesh.visible = this.isoPlayerShieldHeightFactor > 0.03;
    }
    if (this.isoPlayerShieldFrame) {
      this.isoPlayerShieldFrame.position.y = 0.08 + h;
      this.isoPlayerShieldFrame.visible = this.isoPlayerShieldHeightFactor > 0.03;
    }
  }

  public dispose(): void {
    this.clearArena();
  }

  private clearArena(): void {
    if (this.preaimMapHandle) {
      this.preaimMapHandle.dispose();
      this.preaimMapHandle = null;
    }
    while (this.arenaGroup.children.length > 0) {
      this.arenaGroup.remove(this.arenaGroup.children[0]);
    }
    for (const g of this.ownedGeometries) g.dispose();
    for (const m of this.ownedMaterials) m.dispose();
    for (const t of this.ownedTextures) t.dispose();

    this.ownedGeometries = [];
    this.ownedMaterials = [];
    this.ownedTextures = [];

    this.floorMat = null;
    this.wallMat = null;
    this.pillarMat = null;
    this.coverMat = null;
    this.gridMat = null;
    this.gridMeshes = [];
    this.crossLineMat = null;
    this.crossLineMeshes = [];
    this.envMeshes = [];
    this.staticCoverBoxes = [];
    this.isoHexMaterials = [];
    this.isoTrimMaterials = [];
    this.isoPlayerShieldMesh = null;
    this.isoPlayerShieldFrame = null;
    this.isoDynamicBoxes = [];
    this.smokeAnimMeshes = [];
  }

  private trackGeo<T extends THREE.BufferGeometry>(geo: T): T {
    this.ownedGeometries.push(geo);
    return geo;
  }

  private trackMat<T extends THREE.Material>(mat: T): T {
    this.ownedMaterials.push(mat);
    return mat;
  }

  private trackTex<T extends THREE.Texture>(tex: T): T {
    this.ownedTextures.push(tex);
    return tex;
  }

  private addBox(
    w: number,
    h: number,
    d: number,
    mat: THREE.Material,
    x: number,
    y: number,
    z: number,
    opts?: { raycastEnv?: boolean; coverBox?: boolean },
  ): THREE.Mesh {
    const mesh = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(w, h, d)), mat);
    mesh.position.set(x, y, z);
    this.arenaGroup.add(mesh);
    if (opts?.raycastEnv) this.envMeshes.push(mesh);
    if (opts?.coverBox) {
      this.staticCoverBoxes.push(
        new THREE.Box3(
          new THREE.Vector3(x - w * 0.5, y - h * 0.5, z - d * 0.5),
          new THREE.Vector3(x + w * 0.5, y + h * 0.5, z + d * 0.5),
        ),
      );
    }
    return mesh;
  }

  private buildRangeArena(
    sceneSettings: SceneSettings,
    withPeekCorner: boolean,
    dualAudioCorners = false,
  ): void {
    this.floorMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: sceneSettings.floorColor,
        roughness: 0.88,
        metalness: 0.06,
      }),
    );
    this.wallMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: sceneSettings.wallColor,
        roughness: 0.9,
        metalness: 0.04,
      }),
    );
    this.pillarMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: sceneSettings.wallColor,
        roughness: 0.78,
        metalness: 0.12,
      }),
    );
    this.coverMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: sceneSettings.wallColor,
        roughness: 0.72,
        metalness: 0.15,
      }),
    );

    const floorW = 48;
    const floorD = 42;
    const floorCenterZ = -10;

    // Main floor
    const floor = new THREE.Mesh(this.trackGeo(new THREE.PlaneGeometry(floorW, floorD)), this.floorMat);
    floor.rotation.x = -Math.PI / 2;
    floor.position.set(0, 0, floorCenterZ);
    this.arenaGroup.add(floor);
    this.envMeshes.push(floor);

    // Back wall (z = -29 leaves clear depth behind 24m sniper targets)
    const wallH = 12.5;
    const backWall = new THREE.Mesh(this.trackGeo(new THREE.PlaneGeometry(floorW, wallH)), this.wallMat);
    backWall.position.set(0, wallH * 0.5, -29);
    this.arenaGroup.add(backWall);
    this.envMeshes.push(backWall);

    // Side walls & rear wall (so 180-degree flash dodge turns stay enclosed and clean)
    const leftWall = new THREE.Mesh(this.trackGeo(new THREE.PlaneGeometry(floorD, wallH)), this.wallMat);
    leftWall.rotation.y = Math.PI / 2;
    leftWall.position.set(-floorW * 0.5, wallH * 0.5, floorCenterZ);
    this.arenaGroup.add(leftWall);
    this.envMeshes.push(leftWall);

    const rightWall = new THREE.Mesh(this.trackGeo(new THREE.PlaneGeometry(floorD, wallH)), this.wallMat);
    rightWall.rotation.y = -Math.PI / 2;
    rightWall.position.set(floorW * 0.5, wallH * 0.5, floorCenterZ);
    this.arenaGroup.add(rightWall);
    this.envMeshes.push(rightWall);

    const rearWall = new THREE.Mesh(this.trackGeo(new THREE.PlaneGeometry(floorW, wallH)), this.wallMat);
    rearWall.rotation.y = Math.PI;
    rearWall.position.set(0, wallH * 0.5, 11);
    this.arenaGroup.add(rearWall);
    this.envMeshes.push(rearWall);

    // Subtle upper soffit overhang frame & architectural depth pillars
    this.addBox(floorW, 0.7, 1.4, this.pillarMat, 0, wallH - 0.35, -28.4);
    this.addBox(floorW, 0.32, 0.45, this.pillarMat, 0, 0.16, -28.8);

    const backPillarXs = [-20, -13, 13, 20];
    for (const px of backPillarXs) {
      this.addBox(0.85, wallH, 0.75, this.pillarMat, px, wallH * 0.5, -28.65, { raycastEnv: true });
    }

    const sidePillarZs = [-24, -17, -10, -3, 4];
    for (const pz of sidePillarZs) {
      this.addBox(0.65, wallH, 0.85, this.pillarMat, -floorW * 0.5 + 0.32, wallH * 0.5, pz);
      this.addBox(0.65, wallH, 0.85, this.pillarMat, floorW * 0.5 - 0.32, wallH * 0.5, pz);
    }

    // Crisp recessed grid textures on floor and back wall
    const gridTex = createGridTexture(256, 2);
    if (gridTex) {
      this.trackTex(gridTex);
      gridTex.wrapS = THREE.RepeatWrapping;
      gridTex.wrapT = THREE.RepeatWrapping;
      gridTex.repeat.set(floorW / 2, floorD / 2);

      this.gridMat = this.trackMat(
        new THREE.MeshBasicMaterial({
          color: sceneSettings.gridColor,
          alphaMap: gridTex,
          transparent: true,
          opacity: 0.42,
          depthWrite: false,
          polygonOffset: true,
          polygonOffsetFactor: -1,
        }),
      );

      const floorGrid = new THREE.Mesh(this.trackGeo(new THREE.PlaneGeometry(floorW, floorD)), this.gridMat);
      floorGrid.rotation.x = -Math.PI / 2;
      floorGrid.position.set(0, 0.005, floorCenterZ);
      this.arenaGroup.add(floorGrid);
      this.gridMeshes.push(floorGrid);

      const backGridGeo = this.trackGeo(new THREE.PlaneGeometry(floorW, wallH));
      scalePlaneUV(backGridGeo, 1, wallH / floorD);
      const backGrid = new THREE.Mesh(backGridGeo, this.gridMat);
      backGrid.position.set(0, wallH * 0.5, -28.98);
      this.arenaGroup.add(backGrid);
      this.gridMeshes.push(backGrid);
    }

    // Signature mslab.gg center cross reference lines + eye-level headshot horizon line (y = 1.58m)
    this.crossLineMat = this.trackMat(
      new THREE.MeshBasicMaterial({
        color: sceneSettings.crossLineColor,
        transparent: true,
        opacity: 0.52,
        depthWrite: false,
      }),
    );

    // Floor center longitudinal line (z = -28.9 to +4)
    const floorCenterZLine = new THREE.Mesh(this.trackGeo(new THREE.PlaneGeometry(0.055, 32.9)), this.crossLineMat);
    floorCenterZLine.rotation.x = -Math.PI / 2;
    floorCenterZLine.position.set(0, 0.01, -12.45);
    this.arenaGroup.add(floorCenterZLine);
    this.crossLineMeshes.push(floorCenterZLine);

    // Floor lateral distance bars (10m, 16m, 22m)
    for (const [zPos, width] of [
      [-10, 12],
      [-16, 22],
      [-22, 16],
    ] as const) {
      const bar = new THREE.Mesh(this.trackGeo(new THREE.PlaneGeometry(width, 0.045)), this.crossLineMat);
      bar.rotation.x = -Math.PI / 2;
      bar.position.set(0, 0.01, zPos);
      this.arenaGroup.add(bar);
      this.crossLineMeshes.push(bar);
    }

    // Back wall vertical center axis & subtle eye-level horizon tick (y = 1.58m, Valorant headshot line)
    const wallVert = new THREE.Mesh(this.trackGeo(new THREE.PlaneGeometry(0.045, wallH)), this.crossLineMat);
    wallVert.position.set(0, wallH * 0.5, -28.96);
    this.arenaGroup.add(wallVert);
    this.crossLineMeshes.push(wallVert);

    const wallHorizon = new THREE.Mesh(this.trackGeo(new THREE.PlaneGeometry(floorW, 0.036)), this.crossLineMat);
    wallHorizon.position.set(0, 1.58, -28.96);
    this.arenaGroup.add(wallHorizon);
    this.crossLineMeshes.push(wallHorizon);

    // Side player shooting box outline near origin
    const boxFront = new THREE.Mesh(this.trackGeo(new THREE.PlaneGeometry(8, 0.035)), this.crossLineMat);
    boxFront.rotation.x = -Math.PI / 2;
    boxFront.position.set(0, 0.01, -2.5);
    this.arenaGroup.add(boxFront);
    this.crossLineMeshes.push(boxFront);

    // Optional tactical peek corner wall for `angle-hold` / `val-double-swing` / `val-audio-hold`
    if (withPeekCorner) {
      const w = 11.0;
      const h = 3.8;
      const d = 0.65;
      const centerZ = -14.5;

      const edgeTrimMat = this.trackMat(
        new THREE.MeshStandardMaterial({
          color: '#E4ECF2',
          roughness: 0.45,
          metalness: 0.2,
          emissive: '#9FB4C7',
          emissiveIntensity: 0.16,
        }),
      );
      const headTickMat = this.trackMat(
        new THREE.MeshBasicMaterial({ color: '#FF4655', transparent: true, opacity: 0.85 }),
      );
      const tapeMat = this.trackMat(
        new THREE.MeshBasicMaterial({ color: '#00E5D0', transparent: true, opacity: 0.34, depthWrite: false }),
      );

      if (dualAudioCorners) {
        // Symmetric left & right cover corners leaving a 4.4m tactical choke [-2.2, +2.2] for stereo audio-hold reads
        for (const side of [-1, 1] as const) {
          const innerEdgeX = side * AUDIO_HOLD_CORNER_EDGE_X;
          const centerX = innerEdgeX + side * (w * 0.5);
          this.addBox(w, h, d, this.coverMat, centerX, h * 0.5, centerZ, {
            raycastEnv: true,
            coverBox: true,
          });
          this.addBox(0.06, h, d + 0.02, edgeTrimMat, innerEdgeX - side * 0.02, h * 0.5, centerZ, {
            raycastEnv: true,
          });
          this.addBox(w + 0.08, 0.12, d + 0.1, this.pillarMat, centerX, h + 0.06, centerZ);
          this.addBox(0.18, 0.04, d + 0.04, headTickMat, innerEdgeX + side * 0.08, 1.58, centerZ);

          // Floor peek-width notches at tight slice (0.42m) & wide sprint swing (1.55m) past corner sightline
          const sightEdgeAt16 = innerEdgeX * (16.0 / 14.5);
          for (const offset of [0.42, 1.55]) {
            const nx = sightEdgeAt16 - side * offset;
            const notch = new THREE.Mesh(this.trackGeo(new THREE.PlaneGeometry(0.07, 0.62)), tapeMat);
            notch.rotation.x = -Math.PI / 2;
            notch.position.set(nx, 0.016, -16.0);
            this.arenaGroup.add(notch);
          }
        }
        const chokeTape = new THREE.Mesh(this.trackGeo(new THREE.PlaneGeometry(4.8, 0.1)), tapeMat);
        chokeTape.rotation.x = -Math.PI / 2;
        chokeTape.position.set(0, 0.015, -16.0);
        this.arenaGroup.add(chokeTape);
      } else {
        // Blocks x in [-11.6, -0.6] at z = -14.5 so bots at z = -16 emerge cleanly past x = -0.6
        const centerX = -6.1;
        this.addBox(w, h, d, this.coverMat, centerX, h * 0.5, centerZ, {
          raycastEnv: true,
          coverBox: true,
        });

        // Top parapet trim + crisp vertical edge strip for high-readability angle holding
        this.addBox(0.06, h, d + 0.02, edgeTrimMat, -0.62, h * 0.5, centerZ, { raycastEnv: true });
        this.addBox(w + 0.08, 0.12, d + 0.1, this.pillarMat, centerX, h + 0.06, centerZ);

        // Subtle eye-level headshot reference tick on the corner edge (y = 1.58m)
        this.addBox(0.18, 0.04, d + 0.04, headTickMat, -0.7, 1.58, centerZ);

        // Subtle floor distance & swing lane tape at z = -16.0
        const tape = new THREE.Mesh(this.trackGeo(new THREE.PlaneGeometry(5.2, 0.12)), tapeMat);
        tape.rotation.x = -Math.PI / 2;
        tape.position.set(1.9, 0.015, -16.0);
        this.arenaGroup.add(tape);

        // Tick notches at tight hold (+0.8m), medium (+1.8m), wide swing (+3.2m)
        for (const tx of [0.8, 1.8, 3.2]) {
          const notch = new THREE.Mesh(this.trackGeo(new THREE.PlaneGeometry(0.07, 0.65)), tapeMat);
          notch.rotation.x = -Math.PI / 2;
          notch.position.set(tx, 0.016, -16.0);
          this.arenaGroup.add(notch);
        }
      }
    }
  }

  private buildSmokeEdgeProps(): void {
    const smokeTex = createVolumetricSmokeTexture(256);
    if (smokeTex) {
      this.trackTex(smokeTex);
      smokeTex.wrapS = THREE.RepeatWrapping;
      smokeTex.wrapT = THREE.RepeatWrapping;
      smokeTex.repeat.set(2, 1.5);
    }

    const coreMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: '#253C46',
        ...(smokeTex ? { map: smokeTex } : {}),
        roughness: 0.95,
        metalness: 0.03,
        emissive: '#102129',
        emissiveIntensity: 0.22,
        transparent: true,
        opacity: 0.96,
        depthWrite: true,
      }),
    );

    const midShellMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: '#345462',
        ...(smokeTex ? { map: smokeTex } : {}),
        roughness: 0.9,
        metalness: 0.02,
        emissive: '#16303B',
        emissiveIntensity: 0.18,
        transparent: true,
        opacity: 0.54,
        depthWrite: false,
      }),
    );

    const rimShellMat = this.trackMat(
      new THREE.MeshBasicMaterial({
        color: '#6799A8',
        transparent: true,
        opacity: 0.22,
        side: THREE.DoubleSide,
        depthWrite: false,
      }),
    );

    const ringMat = this.trackMat(
      new THREE.MeshBasicMaterial({
        color: '#2DD4BF',
        transparent: true,
        opacity: 0.34,
        side: THREE.DoubleSide,
        depthWrite: false,
      }),
    );

    const headRefMat = this.trackMat(
      new THREE.MeshBasicMaterial({
        color: '#FF4655',
        transparent: true,
        opacity: 0.78,
      }),
    );

    const spawnSmokeDome = (
      name: string,
      x: number,
      y: number,
      z: number,
      radius: number,
      scaleY: number,
      spinDir: number,
    ): void => {
      const domeGroup = new THREE.Group();
      domeGroup.name = name;

      const coreMesh = new THREE.Mesh(
        this.trackGeo(new THREE.SphereGeometry(radius * 0.88, 32, 24)),
        coreMat,
      );
      coreMesh.position.set(x, y, z);
      coreMesh.scale.set(1, scaleY, 1);
      coreMesh.renderOrder = 3;
      domeGroup.add(coreMesh);
      this.smokeAnimMeshes.push({ mesh: coreMesh, speed: 0.11 * spinDir, baseY: y });

      const midMesh = new THREE.Mesh(
        this.trackGeo(new THREE.SphereGeometry(radius * 0.955, 32, 24)),
        midShellMat,
      );
      midMesh.position.set(x, y, z);
      midMesh.scale.set(1, scaleY, 1);
      midMesh.renderOrder = 4;
      domeGroup.add(midMesh);
      this.smokeAnimMeshes.push({ mesh: midMesh, speed: -0.16 * spinDir, baseY: y });

      const rimMesh = new THREE.Mesh(
        this.trackGeo(new THREE.SphereGeometry(radius, 32, 24)),
        rimShellMat,
      );
      rimMesh.position.set(x, y, z);
      rimMesh.scale.set(1, scaleY, 1);
      rimMesh.renderOrder = 5;
      domeGroup.add(rimMesh);

      this.arenaGroup.add(domeGroup);
    };

    // 1. Grounded corner smoke (left lane, center y = 1.1m, radius = 2.05m)
    spawnSmokeDome(
      'tactical-smoke-grounded',
      SMOKE_GROUNDED_SPEC.x,
      SMOKE_GROUNDED_SPEC.y,
      SMOKE_GROUNDED_SPEC.z,
      SMOKE_GROUNDED_SPEC.radius,
      1.0,
      1,
    );
    const groundFootprintR = Math.sqrt(
      Math.max(0.5, SMOKE_GROUNDED_SPEC.radius ** 2 - SMOKE_GROUNDED_SPEC.y ** 2),
    );
    const groundRing = new THREE.Mesh(
      this.trackGeo(new THREE.RingGeometry(groundFootprintR - 0.06, groundFootprintR + 0.05, 48)),
      ringMat,
    );
    groundRing.rotation.x = -Math.PI / 2;
    groundRing.position.set(SMOKE_GROUNDED_SPEC.x, 0.016, SMOKE_GROUNDED_SPEC.z);
    this.arenaGroup.add(groundRing);

    // 2. Elevated One-Way Smoke (right lane, center y = 2.15m, bottom rim ~0.95m above floor)
    spawnSmokeDome(
      'tactical-smoke-oneway',
      SMOKE_ONEWAY_SPEC.x,
      SMOKE_ONEWAY_SPEC.y,
      SMOKE_ONEWAY_SPEC.z,
      SMOKE_ONEWAY_SPEC.radius,
      SMOKE_ONEWAY_SPEC.scaleY,
      -1,
    );

    // Architectural doorway lintel & side frame posts anchoring the One-Way Smoke (strictly outside/above shot lines)
    if (this.pillarMat) {
      const owX = SMOKE_ONEWAY_SPEC.x;
      const owZ = SMOKE_ONEWAY_SPEC.z;
      const frameSpan = 4.5;
      // Overhead transom beam at y = 2.38m where the one-way orb rests
      this.addBox(frameSpan, 0.18, 0.34, this.pillarMat, owX, 2.38, owZ);
      // Outer doorway posts at x = owX ± 2.25m with 1.56m true head-level reference ticks
      for (const side of [-1, 1] as const) {
        const postX = owX + side * (frameSpan * 0.5);
        this.addBox(0.18, 2.48, 0.32, this.pillarMat, postX, 1.24, owZ);
        this.addBox(0.22, 0.036, 0.36, headRefMat, postX, 1.56, owZ);
      }
    }

    const oneWayFloorRing = new THREE.Mesh(
      this.trackGeo(
        new THREE.RingGeometry(SMOKE_ONEWAY_SPEC.radius - 0.1, SMOKE_ONEWAY_SPEC.radius, 48),
      ),
      ringMat,
    );
    oneWayFloorRing.rotation.x = -Math.PI / 2;
    oneWayFloorRing.position.set(SMOKE_ONEWAY_SPEC.x, 0.016, SMOKE_ONEWAY_SPEC.z - 0.45);
    this.arenaGroup.add(oneWayFloorRing);
  }

  private buildIsoDuelArena(): void {
    this.floorMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: '#140D24',
        roughness: 0.68,
        metalness: 0.25,
      }),
    );
    this.wallMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: '#1D1334',
        roughness: 0.82,
        metalness: 0.18,
      }),
    );
    this.pillarMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: '#2A1D4B',
        roughness: 0.55,
        metalness: 0.35,
      }),
    );

    // Large circular/octagonal void floor
    const floor = new THREE.Mesh(this.trackGeo(new THREE.CircleGeometry(34, 48)), this.floorMat);
    floor.rotation.x = -Math.PI / 2;
    floor.position.set(0, 0, -9);
    this.arenaGroup.add(floor);
    this.envMeshes.push(floor);

    // Circular radial duel floor grid texture
    const radialTex = createIsoRadialFloorTexture(1024);
    if (radialTex) {
      this.trackTex(radialTex);
      this.gridMat = this.trackMat(
        new THREE.MeshBasicMaterial({
          color: '#7F56DA',
          alphaMap: radialTex,
          transparent: true,
          opacity: 0.65,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
        }),
      );
      const radialPlane = new THREE.Mesh(this.trackGeo(new THREE.PlaneGeometry(46, 46)), this.gridMat);
      radialPlane.rotation.x = -Math.PI / 2;
      radialPlane.position.set(0, 0.01, -9);
      this.arenaGroup.add(radialPlane);
      this.gridMeshes.push(radialPlane);
    }

    // Center duel lane guide line
    this.crossLineMat = this.trackMat(
      new THREE.MeshBasicMaterial({
        color: '#C792FF',
        transparent: true,
        opacity: 0.5,
        depthWrite: false,
      }),
    );
    const centerStrip = new THREE.Mesh(this.trackGeo(new THREE.PlaneGeometry(0.06, 28)), this.crossLineMat);
    centerStrip.rotation.x = -Math.PI / 2;
    centerStrip.position.set(0, 0.015, -10);
    this.arenaGroup.add(centerStrip);
    this.crossLineMeshes.push(centerStrip);

    // Cylindrical faceted dark-violet horizon wall & floating geometric monolith pillars
    const arenaCyl = new THREE.Mesh(
      this.trackGeo(new THREE.CylinderGeometry(32, 32, 22, 24, 1, true)),
      this.trackMat(
        new THREE.MeshStandardMaterial({
          color: '#170E2B',
          roughness: 0.9,
          metalness: 0.1,
          side: THREE.BackSide,
        }),
      ),
    );
    arenaCyl.position.set(0, 11, -9);
    this.arenaGroup.add(arenaCyl);
    this.envMeshes.push(arenaCyl);

    const glowAccentMat = this.trackMat(
      new THREE.MeshBasicMaterial({
        color: '#A855F7',
        transparent: true,
        opacity: 0.82,
      }),
    );
    this.isoTrimMaterials.push(glowAccentMat);

    // Tall violet horizon monoliths ringing the arena
    const pillarCount = 12;
    for (let i = 0; i < pillarCount; i++) {
      const angle = (i / pillarCount) * Math.PI * 2 + 0.18;
      const dist = 25.5;
      const px = Math.sin(angle) * dist;
      const pz = -9 - Math.cos(angle) * dist;
      const ph = 11 + (i % 3) * 3.2;
      const mesh = this.addBox(1.5, ph, 1.5, this.pillarMat, px, ph * 0.5, pz);
      mesh.rotation.y = angle;

      const strip = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.14, ph * 0.78, 1.56)), glowAccentMat);
      strip.position.set(px, ph * 0.5, pz);
      strip.rotation.y = angle;
      this.arenaGroup.add(strip);
    }

    // Subtle overhead floating violet ring halo
    const skyRing = new THREE.Mesh(
      this.trackGeo(new THREE.RingGeometry(15.2, 15.65, 64)),
      this.trackMat(
        new THREE.MeshBasicMaterial({
          color: '#8B5CF6',
          transparent: true,
          opacity: 0.36,
          side: THREE.DoubleSide,
          depthWrite: false,
        }),
      ),
    );
    skyRing.rotation.x = Math.PI / 2;
    skyRing.position.set(0, 11.5, -10);
    this.arenaGroup.add(skyRing);

    // Eye-level faint violet horizon line behind targets
    const horizonArc = new THREE.Mesh(this.trackGeo(new THREE.PlaneGeometry(24, 0.032)), this.crossLineMat);
    horizonArc.position.set(0, 1.58, -22.5);
    this.arenaGroup.add(horizonArc);
    this.crossLineMeshes.push(horizonArc);

    // Build procedural hexagonal glowing energy shield texture
    const hexTex = createIsoHexShieldTexture(512);
    if (hexTex) this.trackTex(hexTex);

    const makeShieldBarrier = (
      x: number,
      z: number,
      width: number,
      height: number,
      depth: number,
      isStaticCover: boolean,
    ): { pane: THREE.Mesh; topBar: THREE.Mesh } => {
      // Base floor emitter projector
      const baseMat = this.trackMat(
        new THREE.MeshStandardMaterial({
          color: '#251742',
          roughness: 0.4,
          metalness: 0.55,
        }),
      );
      this.addBox(width + 0.16, 0.1, depth + 0.18, baseMat, x, 0.05, z);

      const emitterGlow = this.trackMat(
        new THREE.MeshBasicMaterial({
          color: '#D8B4FE',
          transparent: true,
          opacity: 0.9,
        }),
      );
      this.isoTrimMaterials.push(emitterGlow);
      this.addBox(width, 0.035, depth + 0.06, emitterGlow, x, 0.105, z);

      // Glowing translucent purple hex-pattern shield pane
      const hexMat = this.trackMat(
        new THREE.MeshBasicMaterial({
          color: '#C084FC',
          map: hexTex ?? undefined,
          transparent: true,
          opacity: 0.78,
          side: THREE.DoubleSide,
          depthWrite: false,
        }),
      );
      this.isoHexMaterials.push(hexMat);

      const pane = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(width, height, depth)), hexMat);
      pane.position.set(x, 0.08 + height * 0.5, z);
      pane.renderOrder = 2;
      this.arenaGroup.add(pane);
      this.envMeshes.push(pane);

      // Dark subtle inner tint so enemies hiding behind the hex shield are truly obscured
      const coreMat = this.trackMat(
        new THREE.MeshBasicMaterial({
          color: '#2E1065',
          transparent: true,
          opacity: 0.62,
          depthWrite: false,
          side: THREE.DoubleSide,
        }),
      );
      const core = new THREE.Mesh(this.trackGeo(new THREE.PlaneGeometry(width - 0.06, height - 0.06)), coreMat);
      core.position.set(0, 0, 0);
      pane.add(core);

      // Bright top energy rail
      const topBar = new THREE.Mesh(
        this.trackGeo(new THREE.BoxGeometry(width + 0.06, 0.06, depth + 0.04)),
        emitterGlow,
      );
      topBar.position.set(x, 0.08 + height, z);
      this.arenaGroup.add(topBar);

      if (isStaticCover) {
        // Vertical glowing side pylons for the 2 enemy hex shields
        this.addBox(0.065, height + 0.08, depth + 0.05, emitterGlow, x - width * 0.5, 0.08 + height * 0.5, z);
        this.addBox(0.065, height + 0.08, depth + 0.05, emitterGlow, x + width * 0.5, 0.08 + height * 0.5, z);
        this.staticCoverBoxes.push(
          new THREE.Box3(
            new THREE.Vector3(x - width * 0.5, 0, z - depth * 0.5),
            new THREE.Vector3(x + width * 0.5, 0.1 + height, z + depth * 0.5),
          ),
        );
      }

      return { pane, topBar };
    };

    // 2 enemy-side glowing purple hexagonal shields
    makeShieldBarrier(-2.8, -14.6, 3.4, 3.1, 0.24, true);
    makeShieldBarrier(2.8, -14.6, 3.4, 3.1, 0.24, true);

    // 3rd player-side peek shield (lowers cleanly for stationary defense mode or duel drop)
    const playerShield = makeShieldBarrier(0, -3.5, 2.5, 2.62, 0.22, false);
    this.isoPlayerShieldMesh = playerShield.pane;
    this.isoPlayerShieldFrame = playerShield.topBar;
    this.isoPlayerShieldHeightFactor = this.isoPlayerShieldTarget;
  }

  private getPreaimPalette(): PreaimPalette {
    const biome = this.activePreaimRoute ? PREAIM_BIOMES[this.activePreaimRoute.mapId] : null;
    return biome ?? PREAIM_STANDARD_GREYBOX;
  }

  /** Neutral floor shown while the selected route's map pack is still loading. */
  private buildPreaimWaitingArena(): void {
    const size = 240;
    const floorMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: PREAIM_STANDARD_GREYBOX.floorHex,
        roughness: 0.9,
        metalness: 0.04,
      }),
    );
    const floor = new THREE.Mesh(this.trackGeo(new THREE.PlaneGeometry(size, size)), floorMat);
    floor.name = 'preaim-waiting-floor';
    floor.rotation.x = -Math.PI / 2;
    this.arenaGroup.add(floor);
    this.envMeshes.push(floor);
  }

  private buildPreaimMapRouteArena(sceneSettings: SceneSettings): void {
    if (!this.activePreaimRoute) {
      this.buildPreaimWaitingArena();
      return;
    }
    const handle = buildPreaimMapScene(
      this.activePreaimRoute,
      sceneSettings,
      this.preaimTeachingOptions,
    );
    this.preaimMapHandle = handle;
    this.arenaGroup.add(handle.group);
    for (let i = 0; i < handle.envMeshes.length; i++) {
      this.envMeshes.push(handle.envMeshes[i]);
    }
    for (let i = 0; i < handle.coverBoxes.length; i++) {
      this.staticCoverBoxes.push(handle.coverBoxes[i]);
    }
  }

  private buildFiveWindowsArena(sceneSettings: SceneSettings): void {
    this.buildRangeArena(sceneSettings, false);
    const coverMat = this.coverMat;
    const pillarMat = this.pillarMat;
    if (!coverMat || !pillarMat) return;

    const wallZ = -18.2;
    const wallDepth = 0.5;
    const wallLeft = -24;
    const wallRight = 24;
    const totalW = wallRight - wallLeft;
    const wallTopY = 4.65;
    const sillY = 0.85;
    const lintelY = 2.22;
    const winW = 1.65;
    const halfWin = winW * 0.5;
    const winH = lintelY - sillY;
    const winMidY = sillY + winH * 0.5;

    // Solid full-width bottom sill wall (y = 0 .. 0.85m)
    this.addBox(totalW, sillY, wallDepth, coverMat, 0, sillY * 0.5, wallZ, {
      raycastEnv: true,
      coverBox: true,
    });

    // Solid full-width upper lintel wall (y = 2.22 .. 4.65m)
    const upperH = wallTopY - lintelY;
    this.addBox(totalW, upperH, wallDepth, coverMat, 0, lintelY + upperH * 0.5, wallZ, {
      raycastEnv: true,
      coverBox: true,
    });

    // Top fortified parapet overhang cap & base skirting
    this.addBox(totalW, 0.16, wallDepth + 0.16, pillarMat, 0, wallTopY + 0.08, wallZ, {
      raycastEnv: true,
    });
    this.addBox(totalW, 0.14, wallDepth + 0.12, pillarMat, 0, 0.07, wallZ);

    // 6 solid vertical pillars spanning between the 5 framed window openings
    const pillarRanges: Array<[number, number]> = [
      [wallLeft, FIVE_WINDOW_XS[0] - halfWin],
      [FIVE_WINDOW_XS[0] + halfWin, FIVE_WINDOW_XS[1] - halfWin],
      [FIVE_WINDOW_XS[1] + halfWin, FIVE_WINDOW_XS[2] - halfWin],
      [FIVE_WINDOW_XS[2] + halfWin, FIVE_WINDOW_XS[3] - halfWin],
      [FIVE_WINDOW_XS[3] + halfWin, FIVE_WINDOW_XS[4] - halfWin],
      [FIVE_WINDOW_XS[4] + halfWin, wallRight],
    ];
    for (const [x0, x1] of pillarRanges) {
      const pw = x1 - x0;
      const px = (x0 + x1) * 0.5;
      this.addBox(pw, winH, wallDepth, coverMat, px, winMidY, wallZ, {
        raycastEnv: true,
        coverBox: true,
      });
    }

    // Subtle outer architectural buttress columns framing the 5-window bay
    for (const bx of [-10.4, -8.4, 8.4, 10.4]) {
      this.addBox(0.38, wallTopY, wallDepth + 0.22, pillarMat, bx, wallTopY * 0.5, wallZ, {
        raycastEnv: true,
      });
    }

    // Horizontal tactical accent band below the window sills
    const frameMetalMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: '#DCE4EC',
        roughness: 0.42,
        metalness: 0.28,
      }),
    );
    const tealGlowMat = this.trackMat(
      new THREE.MeshBasicMaterial({
        color: '#00E5D0',
        transparent: true,
        opacity: 0.78,
      }),
    );
    const coralGlowMat = this.trackMat(
      new THREE.MeshBasicMaterial({
        color: '#FF4655',
        transparent: true,
        opacity: 0.84,
      }),
    );
    const floorTapeMat = this.trackMat(
      new THREE.MeshBasicMaterial({
        color: '#00E5D0',
        transparent: true,
        opacity: 0.24,
        depthWrite: false,
      }),
    );

    const frameT = 0.07;
    const frameDepth = wallDepth + 0.08;
    const glowDepth = wallDepth + 0.1;

    FIVE_WINDOW_XS.forEach((wx, idx) => {
      // Alternate subtle accent highlights (center & outer teal, alternating crisp coral accents)
      const trimGlow = idx % 2 === 0 ? tealGlowMat : coralGlowMat;
      const numLabel = String(idx + 1).padStart(2, '0');

      // Frame trims sit strictly OUTSIDE the clear 1.65m x 1.37m opening
      // Bottom sill ledge
      this.addBox(winW + frameT * 2, frameT, frameDepth + 0.06, frameMetalMat, wx, sillY - frameT * 0.5, wallZ);
      // Top lintel frame bar
      this.addBox(winW + frameT * 2, frameT, frameDepth, frameMetalMat, wx, lintelY + frameT * 0.5, wallZ);
      // Left & right jambs
      this.addBox(frameT, winH, frameDepth, frameMetalMat, wx - halfWin - frameT * 0.5, winMidY, wallZ);
      this.addBox(frameT, winH, frameDepth, frameMetalMat, wx + halfWin + frameT * 0.5, winMidY, wallZ);

      // Subtle glowing trim strips recessed along the outer perimeter of each frame
      this.addBox(winW + 0.04, 0.024, glowDepth, trimGlow, wx, sillY - 0.014, wallZ);
      this.addBox(winW + 0.04, 0.024, glowDepth, trimGlow, wx, lintelY + 0.014, wallZ);
      this.addBox(0.022, winH, glowDepth, trimGlow, wx - halfWin - 0.013, winMidY, wallZ);
      this.addBox(0.022, winH, glowDepth, trimGlow, wx + halfWin + 0.013, winMidY, wallZ);

      // Eye-level headshot horizon reference ticks (y = 1.58m) on each jamb
      this.addBox(0.11, 0.032, glowDepth + 0.02, coralGlowMat, wx - halfWin - 0.08, 1.58, wallZ);
      this.addBox(0.11, 0.032, glowDepth + 0.02, coralGlowMat, wx + halfWin + 0.08, 1.58, wallZ);

      // Crisp CanvasTexture numbered header placard ("01" - "05") mounted above each window
      const plateTex = createWindowNumberTexture(numLabel, idx % 2 === 0 ? '#00E5D0' : '#FF4655');
      if (plateTex) {
        this.trackTex(plateTex);
        const plateMat = this.trackMat(
          new THREE.MeshBasicMaterial({
            map: plateTex,
            transparent: false,
          }),
        );
        const plateMesh = new THREE.Mesh(this.trackGeo(new THREE.PlaneGeometry(0.92, 0.36)), plateMat);
        plateMesh.position.set(wx, lintelY + 0.36, wallZ + wallDepth * 0.5 + 0.022);
        this.arenaGroup.add(plateMesh);
        // Thin backing bezel behind the placard
        this.addBox(0.98, 0.42, 0.035, pillarMat, wx, lintelY + 0.36, wallZ + wallDepth * 0.5 + 0.002);
      }

      // Subtle floor alignment tick leading toward each window
      const guide = new THREE.Mesh(this.trackGeo(new THREE.PlaneGeometry(0.12, 2.2)), floorTapeMat);
      guide.rotation.x = -Math.PI / 2;
      guide.position.set(wx, 0.014, wallZ + 1.55);
      this.arenaGroup.add(guide);
    });
  }

  private buildHeadGlitchArena(sceneSettings: SceneSettings): void {
    this.buildRangeArena(sceneSettings, false);
    const coverMat = this.coverMat;
    const pillarMat = this.pillarMat;
    if (!coverMat || !pillarMat) return;

    const wallZ = -15.6;
    const wallW = 17.0; // x = -8.5 .. +8.5
    const wallH = HEAD_GLITCH_WALL_Y; // 1.40m exact top lip
    const wallD = 0.55;
    const railH = 0.085;
    const baseH = wallH - railH;

    // Register exact solid Box3 [x: -8.5..8.5, y: 0..1.40, z: -15.875..-15.325]
    this.staticCoverBoxes.push(
      new THREE.Box3(
        new THREE.Vector3(-wallW * 0.5, 0, wallZ - wallD * 0.5),
        new THREE.Vector3(wallW * 0.5, wallH, wallZ + wallD * 0.5),
      ),
    );

    // Main concrete bunker body (strictly below top rail so visual height equals 1.40m exactly)
    this.addBox(wallW, baseH, wallD, coverMat, 0, baseH * 0.5, wallZ, {
      raycastEnv: true,
    });

    // Armored plinth footing at floor contact
    this.addBox(wallW + 0.16, 0.12, wallD + 0.14, pillarMat, 0, 0.06, wallZ, {
      raycastEnv: true,
    });

    // Sleek beveled steel top rail flush at y = 1.40m (does NOT protrude above HEAD_GLITCH_WALL_Y)
    const railMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: '#2B3540',
        roughness: 0.34,
        metalness: 0.52,
      }),
    );
    const chamferMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: '#A9B8C8',
        roughness: 0.3,
        metalness: 0.44,
      }),
    );
    this.addBox(wallW + 0.06, railH * 0.65, wallD + 0.06, railMat, 0, baseH + railH * 0.325, wallZ, {
      raycastEnv: true,
    });
    // Slightly narrower top beveled cap ending flush at y = wallH (1.40m)
    this.addBox(wallW + 0.02, railH * 0.35, wallD - 0.02, chamferMat, 0, wallH - railH * 0.175, wallZ, {
      raycastEnv: true,
    });

    // Vertical reinforced steel bunker ribs & side end-caps (all capped below 1.38m)
    const ribXs = [-8.45, -5.6, -2.8, 0, 2.8, 5.6, 8.45];
    for (const rx of ribXs) {
      const isEnd = Math.abs(rx) > 8;
      this.addBox(
        isEnd ? 0.22 : 0.14,
        baseH,
        wallD + (isEnd ? 0.12 : 0.06),
        pillarMat,
        rx,
        baseH * 0.5,
        wallZ,
        { raycastEnv: true },
      );
    }

    // Crisp teal/coral height-reference tape along the front lip facing the player
    const tealTapeMat = this.trackMat(
      new THREE.MeshBasicMaterial({
        color: '#00E5D0',
        transparent: true,
        opacity: 0.85,
      }),
    );
    const coralTapeMat = this.trackMat(
      new THREE.MeshBasicMaterial({
        color: '#FF4655',
        transparent: true,
        opacity: 0.9,
      }),
    );
    const frontZ = wallZ + wallD * 0.5 + 0.036;
    this.addBox(wallW, 0.028, 0.012, tealTapeMat, 0, wallH - 0.048, frontZ);

    // Alternating coral reference ticks every 2m along the bunker lip for micro-adjustment cues
    for (let tx = -8; tx <= 8; tx += 2) {
      const tickW = tx === 0 ? 0.55 : 0.26;
      this.addBox(tickW, 0.036, 0.016, coralTapeMat, tx, wallH - 0.048, frontZ + 0.004);
    }

    // Subtle floor target-lane indicator tape behind the bunker at z = -17.0
    const laneTapeMat = this.trackMat(
      new THREE.MeshBasicMaterial({
        color: '#FF4655',
        transparent: true,
        opacity: 0.28,
        depthWrite: false,
      }),
    );
    const rearTape = new THREE.Mesh(this.trackGeo(new THREE.PlaneGeometry(wallW, 0.1)), laneTapeMat);
    rearTape.rotation.x = -Math.PI / 2;
    rearTape.position.set(0, 0.014, -17.0);
    this.arenaGroup.add(rearTape);
  }

  private buildSlopeRampArena(sceneSettings: SceneSettings): void {
    this.buildRangeArena(sceneSettings, false);
    const coverMat = this.coverMat;
    const pillarMat = this.pillarMat;
    if (!coverMat || !pillarMat) return;

    const xMin = -8.2;
    const xSlopeStart = -7.5;
    const xSlopeEnd = 7.5;
    const xMax = 8.2;
    const zBack = -19.5;
    const zFront = -13.5;
    const rampDepth = zFront - zBack; // 6.0m
    const rampCenterZ = (zBack + zFront) * 0.5; // -16.5m
    const riseY = 2.6;
    const runX = xSlopeEnd - xSlopeStart; // 15.0m
    const slopeAngle = Math.atan2(riseY, runX);
    const slopeLen = Math.hypot(runX, riseY);

    // Solid extruded wedge block matching getSlopeRampHeightAt(x) exactly across x = -8.2..+8.2
    const wedgeShape = new THREE.Shape();
    wedgeShape.moveTo(xMin, 0);
    wedgeShape.lineTo(xSlopeStart, 0);
    wedgeShape.lineTo(xSlopeEnd, riseY);
    wedgeShape.lineTo(xMax, riseY);
    wedgeShape.lineTo(xMax, 0);
    wedgeShape.closePath();

    const wedgeGeo = this.trackGeo(
      new THREE.ExtrudeGeometry(wedgeShape, {
        depth: rampDepth,
        bevelEnabled: false,
      }),
    );
    wedgeGeo.translate(0, 0, zBack);
    const wedgeMesh = new THREE.Mesh(wedgeGeo, coverMat);
    this.arenaGroup.add(wedgeMesh);
    this.envMeshes.push(wedgeMesh);

    // Textured angled deck mesh with crisp anti-slip crosslines for vertical depth readability
    const deckTex = createSlopeDeckTexture(512, 256);
    if (deckTex) {
      this.trackTex(deckTex);
      deckTex.wrapS = THREE.RepeatWrapping;
      deckTex.wrapT = THREE.RepeatWrapping;
      deckTex.repeat.set(7.5, 3);
    }
    const deckMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: deckTex ? '#FFFFFF' : '#3A4652',
        ...(deckTex ? { map: deckTex } : {}),
        roughness: 0.78,
        metalness: 0.14,
        polygonOffset: true,
        polygonOffsetFactor: -1,
      }),
    );
    const deckMesh = new THREE.Mesh(this.trackGeo(new THREE.PlaneGeometry(slopeLen, rampDepth - 0.16)), deckMat);
    // Align plane normal (+Z) upward (+Y), then pitch around Z to follow the +X upward slope
    deckMesh.rotation.order = 'ZYX';
    deckMesh.rotation.x = -Math.PI / 2;
    deckMesh.rotation.z = slopeAngle;
    deckMesh.position.set(
      (xSlopeStart + xSlopeEnd) * 0.5 - Math.sin(slopeAngle) * 0.006,
      riseY * 0.5 + Math.cos(slopeAngle) * 0.006,
      rampCenterZ,
    );
    this.arenaGroup.add(deckMesh);
    this.envMeshes.push(deckMesh);

    // Flat top landing deck cap (x = +7.5..+8.2, y = 2.6m) & entry apron plate (x = -8.2..-7.5, y = 0m)
    const landingW = xMax - xSlopeEnd;
    const landingMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: '#2F3A46',
        roughness: 0.62,
        metalness: 0.25,
      }),
    );
    const topCap = new THREE.Mesh(this.trackGeo(new THREE.PlaneGeometry(landingW, rampDepth)), landingMat);
    topCap.rotation.x = -Math.PI / 2;
    topCap.position.set((xSlopeEnd + xMax) * 0.5, riseY + 0.006, rampCenterZ);
    this.arenaGroup.add(topCap);

    const entryApron = new THREE.Mesh(this.trackGeo(new THREE.PlaneGeometry(xSlopeStart - xMin, rampDepth)), landingMat);
    entryApron.rotation.x = -Math.PI / 2;
    entryApron.position.set((xMin + xSlopeStart) * 0.5, 0.012, rampCenterZ);
    this.arenaGroup.add(entryApron);

    // Stepped structural support buttresses along the player-facing front wall (z = -13.5)
    const stepXs = [-5.0, -2.5, 0, 2.5, 5.0, 7.5, 8.08];
    for (const sx of stepXs) {
      const sh = getSlopeRampHeightAt(sx - 0.12);
      if (sh <= 0.08) continue;
      this.addBox(0.24, sh, 0.18, pillarMat, sx, sh * 0.5, zFront + 0.06, {
        raycastEnv: true,
      });
    }

    // Subtle stepped concrete footing tiers beneath the slope front for clear elevation readout
    const tierHeights = [0.52, 1.04, 1.56, 2.08];
    const stepLineMat = this.trackMat(
      new THREE.MeshBasicMaterial({
        color: '#94A3B8',
        transparent: true,
        opacity: 0.42,
      }),
    );
    for (const ty of tierHeights) {
      const startX = xSlopeStart + (ty / riseY) * runX;
      const spanW = xMax - startX;
      if (spanW <= 0.2) continue;
      this.addBox(spanW, 0.032, 0.025, stepLineMat, startX + spanW * 0.5, ty, zFront + 0.018);
    }

    // Subtle glowing edge rails following both front (z = -13.5) and back (z = -19.5) ramp edges
    const frontRailMat = this.trackMat(
      new THREE.MeshBasicMaterial({
        color: '#00E5D0',
        transparent: true,
        opacity: 0.86,
      }),
    );
    const backRailMat = this.trackMat(
      new THREE.MeshBasicMaterial({
        color: '#38BDF8',
        transparent: true,
        opacity: 0.55,
      }),
    );
    const apexMat = this.trackMat(
      new THREE.MeshBasicMaterial({
        color: '#FF4655',
        transparent: true,
        opacity: 0.85,
      }),
    );

    const railGeo = this.trackGeo(new THREE.BoxGeometry(slopeLen, 0.055, 0.08));
    const frontRail = new THREE.Mesh(railGeo, frontRailMat);
    frontRail.rotation.z = slopeAngle;
    frontRail.position.set(0, riseY * 0.5 + 0.015, zFront + 0.01);
    this.arenaGroup.add(frontRail);

    const backRail = new THREE.Mesh(railGeo, backRailMat);
    backRail.rotation.z = slopeAngle;
    backRail.position.set(0, riseY * 0.5 + 0.015, zBack - 0.01);
    this.arenaGroup.add(backRail);

    // Steel side curb trim under the glowing rails
    const curbGeo = this.trackGeo(new THREE.BoxGeometry(slopeLen, 0.12, 0.07));
    const frontCurb = new THREE.Mesh(curbGeo, pillarMat);
    frontCurb.rotation.z = slopeAngle;
    frontCurb.position.set(0, riseY * 0.5 - 0.065, zFront + 0.02);
    this.arenaGroup.add(frontCurb);

    // High-ground apex strip at top landing edge (x = +7.5..+8.2) & start strip at x = -7.5
    this.addBox(landingW, 0.055, 0.09, apexMat, (xSlopeEnd + xMax) * 0.5, riseY + 0.015, zFront + 0.01);
    this.addBox(0.08, 0.03, rampDepth, apexMat, xSlopeEnd, riseY + 0.01, rampCenterZ);
    this.addBox(0.08, 0.02, rampDepth, frontRailMat, xSlopeStart, 0.015, rampCenterZ);
  }
}

const tmpSrgb = { r: 0, g: 0, b: 0 };

function getSrgbLuminance(color: THREE.Color): number {
  color.getRGB(tmpSrgb, THREE.SRGBColorSpace);
  return tmpSrgb.r * 0.299 + tmpSrgb.g * 0.587 + tmpSrgb.b * 0.114;
}

function scalePlaneUV(geo: THREE.PlaneGeometry, scaleX: number, scaleY: number): void {
  const uv = geo.attributes.uv;
  if (!uv) return;
  for (let i = 0; i < uv.count; i++) {
    uv.setXY(i, uv.getX(i) * scaleX, uv.getY(i) * scaleY);
  }
  uv.needsUpdate = true;
}

function createGridTexture(size: number, lineWidth: number): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  ctx.fillStyle = '#000000';
  ctx.fillRect(0, 0, size, size);

  // Subtle inner sub-grid
  ctx.strokeStyle = '#585858';
  ctx.lineWidth = Math.max(1, lineWidth * 0.5);
  ctx.beginPath();
  ctx.moveTo(size * 0.5, 0);
  ctx.lineTo(size * 0.5, size);
  ctx.moveTo(0, size * 0.5);
  ctx.lineTo(size, size * 0.5);
  ctx.stroke();

  // Primary recessed tile border
  ctx.strokeStyle = '#FFFFFF';
  ctx.lineWidth = lineWidth * 1.4;
  ctx.strokeRect(0, 0, size, size);

  const tex = new THREE.CanvasTexture(canvas);
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

function createIsoRadialFloorTexture(size: number): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  const half = size * 0.5;
  ctx.fillStyle = '#000000';
  ctx.fillRect(0, 0, size, size);

  // Radial spokes
  const spokes = 24;
  ctx.strokeStyle = '#7A7A7A';
  ctx.lineWidth = 2;
  for (let i = 0; i < spokes; i++) {
    const a = (i / spokes) * Math.PI * 2;
    ctx.beginPath();
    ctx.moveTo(half + Math.cos(a) * 32, half + Math.sin(a) * 32);
    ctx.lineTo(half + Math.cos(a) * (half - 6), half + Math.sin(a) * (half - 6));
    ctx.stroke();
  }

  // Concentric duel rings
  const ringRadii = [0.09, 0.18, 0.28, 0.39, 0.5, 0.62, 0.74, 0.86, 0.96];
  ringRadii.forEach((ratio, idx) => {
    ctx.strokeStyle = idx % 2 === 0 ? '#FFFFFF' : '#9E9E9E';
    ctx.lineWidth = idx === 4 || idx === 7 ? 4 : 2;
    ctx.beginPath();
    ctx.arc(half, half, half * ratio, 0, Math.PI * 2);
    ctx.stroke();
  });

  // Soft radial fade out at extreme outer rim
  const mask = ctx.createRadialGradient(half, half, half * 0.58, half, half, half);
  mask.addColorStop(0, 'rgba(0,0,0,0)');
  mask.addColorStop(1, 'rgba(0,0,0,1)');
  ctx.fillStyle = mask;
  ctx.fillRect(0, 0, size, size);

  const tex = new THREE.CanvasTexture(canvas);
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

function createIsoHexShieldTexture(size: number): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  // Translucent deep violet vertical gradient backing
  const bg = ctx.createLinearGradient(0, 0, 0, size);
  bg.addColorStop(0, 'rgba(139, 92, 246, 0.68)');
  bg.addColorStop(0.5, 'rgba(88, 28, 135, 0.45)');
  bg.addColorStop(1, 'rgba(168, 85, 247, 0.76)');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, size, size);

  // Subtle horizontal energy scanlines
  ctx.fillStyle = 'rgba(233, 213, 255, 0.08)';
  for (let y = 0; y < size; y += 8) {
    ctx.fillRect(0, y, size, 2);
  }

  // Honeycomb hexagonal lattice
  const r = 30;
  const dx = r * 1.5;
  const dy = r * Math.sqrt(3);

  ctx.lineWidth = 2.6;
  for (let col = -1; col <= Math.ceil(size / dx) + 1; col++) {
    for (let row = -1; row <= Math.ceil(size / dy) + 1; row++) {
      const cx = col * dx;
      const cy = row * dy + (col % 2 === 0 ? 0 : dy * 0.5);

      ctx.beginPath();
      for (let k = 0; k < 6; k++) {
        const angle = (Math.PI / 3) * k;
        const hx = cx + Math.cos(angle) * (r - 1.5);
        const hy = cy + Math.sin(angle) * (r - 1.5);
        if (k === 0) ctx.moveTo(hx, hy);
        else ctx.lineTo(hx, hy);
      }
      ctx.closePath();

      // Occasional highlighted hex cell for rich Valorant Iso energy aesthetic
      const hash = Math.abs(Math.sin(col * 12.9898 + row * 78.233) * 43758.5453) % 1;
      if (hash > 0.74) {
        ctx.fillStyle = 'rgba(216, 180, 254, 0.22)';
        ctx.fill();
      } else if (hash > 0.48) {
        ctx.fillStyle = 'rgba(147, 51, 234, 0.14)';
        ctx.fill();
      }

      ctx.strokeStyle = hash > 0.8 ? 'rgba(245, 208, 254, 0.92)' : 'rgba(192, 132, 252, 0.72)';
      ctx.stroke();
    }
  }

  // Crisp glowing perimeter frame
  ctx.strokeStyle = 'rgba(243, 232, 255, 0.95)';
  ctx.lineWidth = 10;
  ctx.strokeRect(5, 5, size - 10, size - 10);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

function createWindowNumberTexture(label: string, accentHex: string): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const w = 256;
  const h = 100;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  ctx.fillStyle = '#0F1720';
  ctx.fillRect(0, 0, w, h);

  // Subtle metallic bevel panel
  ctx.fillStyle = '#182330';
  ctx.fillRect(6, 6, w - 12, h - 12);

  // Outer border & bright accent side stripes
  ctx.strokeStyle = '#334155';
  ctx.lineWidth = 4;
  ctx.strokeRect(4, 4, w - 8, h - 8);

  ctx.fillStyle = accentHex;
  ctx.fillRect(6, 6, 12, h - 12);
  ctx.fillRect(w - 18, 6, 12, h - 12);

  // Crisp bold stencil-like monospace index ("01".."05")
  ctx.font = '800 58px ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#F1F5F9';
  ctx.fillText(label, w * 0.5, h * 0.54);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

function createSlopeDeckTexture(width: number, height: number): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  // Slate-industrial anti-slip rubberized deck base
  ctx.fillStyle = '#2B3642';
  ctx.fillRect(0, 0, width, height);

  // Fine anti-slip cross-tread ribs along X (perpendicular to walk direction)
  const ribSpacing = 32;
  for (let x = 0; x < width; x += ribSpacing) {
    ctx.fillStyle = 'rgba(12, 18, 25, 0.42)';
    ctx.fillRect(x, 0, 6, height);
    ctx.fillStyle = 'rgba(203, 213, 225, 0.18)';
    ctx.fillRect(x + 6, 0, 3, height);
  }

  // Prominent primary meter-marker crossline
  ctx.fillStyle = 'rgba(0, 229, 208, 0.32)';
  ctx.fillRect(0, 0, 10, height);

  // Subtle longitudinal center guide & grip chevron hints pointing uphill (+X)
  ctx.fillStyle = 'rgba(226, 232, 240, 0.1)';
  ctx.fillRect(0, height * 0.5 - 3, width, 6);

  ctx.strokeStyle = 'rgba(226, 232, 240, 0.12)';
  ctx.lineWidth = 4;
  for (let x = 64; x < width; x += 128) {
    ctx.beginPath();
    ctx.moveTo(x - 16, height * 0.5 - 24);
    ctx.lineTo(x + 8, height * 0.5);
    ctx.lineTo(x - 16, height * 0.5 + 24);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

function createVolumetricSmokeTexture(size: number): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  ctx.fillStyle = '#3A5864';
  ctx.fillRect(0, 0, size, size);

  // Deterministic layered cloud puffs for matte Valorant slate-teal tactical smoke
  for (let i = 0; i < 42; i++) {
    const u = Math.abs(Math.sin(i * 19.37 + 1.4)) % 1;
    const v = Math.abs(Math.cos(i * 27.91 + 0.7)) % 1;
    const r = size * (0.14 + (i % 5) * 0.055);
    const cx = u * size;
    const cy = v * size;
    const light = i % 2 === 0;
    const grad = ctx.createRadialGradient(cx, cy, r * 0.1, cx, cy, r);
    grad.addColorStop(
      0,
      light ? 'rgba(128, 178, 192, 0.24)' : 'rgba(22, 38, 46, 0.30)',
    );
    grad.addColorStop(1, 'rgba(58, 88, 100, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

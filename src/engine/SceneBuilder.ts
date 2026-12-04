import * as THREE from 'three';
import type { ArenaLayout, SceneSettings } from '../core/types';

/**
 * Builds and updates the 3D tactical shooting range arena inside a single THREE.Group.
 * Supports four layouts: range, peek_corner, iso_duel, and preaim_corridor.
 */
export class SceneBuilder {
  public readonly group = new THREE.Group();

  private readonly arenaGroup = new THREE.Group();
  private readonly lightsGroup = new THREE.Group();

  private currentLayout: ArenaLayout | null = null;
  private ownedGeometries: THREE.BufferGeometry[] = [];
  private ownedMaterials: THREE.Material[] = [];
  private ownedTextures: THREE.Texture[] = [];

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
  private staticCoverBoxes: THREE.Box3[] = [];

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

  public setArena(layout: ArenaLayout, sceneSettings: SceneSettings): void {
    this.clearArena();
    this.currentLayout = layout;

    switch (layout) {
      case 'range':
        this.buildRangeArena(sceneSettings, false);
        break;
      case 'peek_corner':
        this.buildRangeArena(sceneSettings, true);
        break;
      case 'iso_duel':
        this.buildIsoDuelArena();
        break;
      case 'preaim_corridor':
        this.buildPreaimCorridorArena(sceneSettings);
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
    return sceneSettings.skyColor;
  }

  public getCoverBoxes(forShooting = false): THREE.Box3[] {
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

  private buildRangeArena(sceneSettings: SceneSettings, withPeekCorner: boolean): void {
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

    // Optional tactical peek corner wall for `angle-hold`
    if (withPeekCorner) {
      // Blocks x in [-11.6, -0.6] at z = -14.5 so bots at z = -16 emerge cleanly past x = -0.6
      const w = 11.0;
      const h = 3.8;
      const d = 0.65;
      const centerX = -6.1;
      const centerZ = -14.5;
      this.addBox(w, h, d, this.coverMat, centerX, h * 0.5, centerZ, {
        raycastEnv: true,
        coverBox: true,
      });

      // Top parapet trim + crisp vertical edge strip for high-readability angle holding
      const edgeTrimMat = this.trackMat(
        new THREE.MeshStandardMaterial({
          color: '#E4ECF2',
          roughness: 0.45,
          metalness: 0.2,
          emissive: '#9FB4C7',
          emissiveIntensity: 0.16,
        }),
      );
      this.addBox(0.06, h, d + 0.02, edgeTrimMat, -0.62, h * 0.5, centerZ, { raycastEnv: true });
      this.addBox(w + 0.08, 0.12, d + 0.1, this.pillarMat, centerX, h + 0.06, centerZ);

      // Subtle eye-level headshot reference tick on the corner edge (y = 1.58m)
      const headTickMat = this.trackMat(
        new THREE.MeshBasicMaterial({ color: '#FF4655', transparent: true, opacity: 0.85 }),
      );
      this.addBox(0.18, 0.04, d + 0.04, headTickMat, -0.7, 1.58, centerZ);

      // Subtle floor distance & swing lane tape at z = -16.0
      const tapeMat = this.trackMat(
        new THREE.MeshBasicMaterial({ color: '#00E5D0', transparent: true, opacity: 0.34, depthWrite: false }),
      );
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

  private buildPreaimCorridorArena(sceneSettings: SceneSettings): void {
    this.floorMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: sceneSettings.floorColor,
        roughness: 0.86,
        metalness: 0.06,
      }),
    );
    this.wallMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: sceneSettings.wallColor,
        roughness: 0.88,
        metalness: 0.05,
      }),
    );
    const pillarMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: sceneSettings.wallColor,
        roughness: 0.76,
        metalness: 0.14,
      }),
    );
    const coverMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: sceneSettings.wallColor,
        roughness: 0.68,
        metalness: 0.18,
      }),
    );
    this.pillarMat = pillarMat;
    this.coverMat = coverMat;

    const laneW = 16.4;
    const laneD = 33;
    const laneH = 7.4;
    const centerZ = -10.0;

    // Corridor floor
    const floor = new THREE.Mesh(this.trackGeo(new THREE.PlaneGeometry(laneW, laneD)), this.floorMat);
    floor.rotation.x = -Math.PI / 2;
    floor.position.set(0, 0, centerZ);
    this.arenaGroup.add(floor);
    this.envMeshes.push(floor);

    // Side, back, and rear walls
    const backWall = new THREE.Mesh(this.trackGeo(new THREE.PlaneGeometry(laneW, laneH)), this.wallMat);
    backWall.position.set(0, laneH * 0.5, -26.5);
    this.arenaGroup.add(backWall);
    this.envMeshes.push(backWall);

    const rearWall = new THREE.Mesh(this.trackGeo(new THREE.PlaneGeometry(laneW, laneH)), this.wallMat);
    rearWall.rotation.y = Math.PI;
    rearWall.position.set(0, laneH * 0.5, 6.5);
    this.arenaGroup.add(rearWall);
    this.envMeshes.push(rearWall);

    this.addBox(0.5, laneH, laneD, this.wallMat, -laneW * 0.5 - 0.25, laneH * 0.5, centerZ, {
      raycastEnv: true,
      coverBox: true,
    });
    this.addBox(0.5, laneH, laneD, this.wallMat, laneW * 0.5 + 0.25, laneH * 0.5, centerZ, {
      raycastEnv: true,
      coverBox: true,
    });

    // Overhead tactical rafters & glowing ceiling light strips for corridor depth
    const lightStripMat = this.trackMat(
      new THREE.MeshBasicMaterial({ color: '#E8F2FC', transparent: true, opacity: 0.72 }),
    );
    for (const rz of [-22, -16, -10, -4, 2]) {
      this.addBox(laneW, 0.45, 0.6, this.pillarMat, 0, laneH - 0.22, rz);
      this.addBox(0.55, laneH, 0.55, this.pillarMat, -laneW * 0.5 + 0.26, laneH * 0.5, rz);
      this.addBox(0.55, laneH, 0.55, this.pillarMat, laneW * 0.5 - 0.26, laneH * 0.5, rz);
      this.addBox(6.8, 0.08, 0.22, lightStripMat, 0, laneH - 0.46, rz);
    }

    // Floor & back wall crisp grid
    const gridTex = createGridTexture(256, 2);
    if (gridTex) {
      this.trackTex(gridTex);
      gridTex.wrapS = THREE.RepeatWrapping;
      gridTex.wrapT = THREE.RepeatWrapping;
      gridTex.repeat.set(laneW / 2, laneD / 2);

      this.gridMat = this.trackMat(
        new THREE.MeshBasicMaterial({
          color: sceneSettings.gridColor,
          alphaMap: gridTex,
          transparent: true,
          opacity: 0.42,
          depthWrite: false,
        }),
      );
      const floorGrid = new THREE.Mesh(this.trackGeo(new THREE.PlaneGeometry(laneW, laneD)), this.gridMat);
      floorGrid.rotation.x = -Math.PI / 2;
      floorGrid.position.set(0, 0.005, centerZ);
      this.arenaGroup.add(floorGrid);
      this.gridMeshes.push(floorGrid);
    }

    // Center corridor cross line + headshot horizon reference line along side & back walls
    this.crossLineMat = this.trackMat(
      new THREE.MeshBasicMaterial({
        color: sceneSettings.crossLineColor,
        transparent: true,
        opacity: 0.48,
        depthWrite: false,
      }),
    );
    const centerLine = new THREE.Mesh(this.trackGeo(new THREE.PlaneGeometry(0.05, laneD)), this.crossLineMat);
    centerLine.rotation.x = -Math.PI / 2;
    centerLine.position.set(0, 0.01, centerZ);
    this.arenaGroup.add(centerLine);
    this.crossLineMeshes.push(centerLine);

    const backHorizon = new THREE.Mesh(this.trackGeo(new THREE.PlaneGeometry(laneW, 0.036)), this.crossLineMat);
    backHorizon.position.set(0, 1.58, -26.46);
    this.arenaGroup.add(backHorizon);
    this.crossLineMeshes.push(backHorizon);

    // Subtle yellow/amber tactical stripe material for radianite-style crates
    const crateTrimMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: '#2B9C8F',
        roughness: 0.5,
        metalness: 0.25,
      }),
    );
    const edgeMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: '#DCE4EC',
        roughness: 0.42,
        metalness: 0.22,
      }),
    );

    const addCrate = (x: number, z: number, w: number, h: number, d: number): void => {
      this.addBox(w, h, d, coverMat, x, h * 0.5, z, { raycastEnv: true, coverBox: true });
      this.addBox(w + 0.06, 0.1, d + 0.06, pillarMat, x, h + 0.05, z);
      this.addBox(w + 0.03, 0.14, d + 0.03, crateTrimMat, x, 1.58, z);
      this.addBox(0.05, h, d + 0.03, edgeMat, x - w * 0.5 + 0.01, h * 0.5, z);
      this.addBox(0.05, h, d + 0.03, edgeMat, x + w * 0.5 - 0.01, h * 0.5, z);
    };

    // Player-side cover box at z = -2.6 (step left/right with A/D to peek cleanly around it)
    addCrate(0, -2.6, 3.0, 2.6, 0.85);

    // 2 staggered tactical back crates forming clear Valorant site-clearing angles
    addCrate(-3.8, -11.8, 2.1, 2.35, 1.5);
    addCrate(3.6, -15.8, 2.1, 2.35, 1.5);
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

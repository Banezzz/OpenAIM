import * as THREE from 'three';
import type { MeleeWeaponStyle, WeaponId, WeaponSpec, WeaponVisualStyle } from '../core/types';

export type WeaponSlot = 'primary' | 'secondary' | 'melee';

export interface ViewmodelUpdateState {
  speedNorm: number; // 0..1 horizontal speed relative to run
  strafeSign: number; // -1 (left) .. +1 (right)
  grounded: boolean;
  isAds: boolean;
  isScopedSniper: boolean;
  showViewmodel: boolean;
  leftHanded: boolean;
}

/**
 * Stylized first-person weapon viewmodel attached to the Three.js camera.
 * Supports 4 primary visual styles (tactical, compact, cyber, classic_wood) and
 * 4 animated procedural melee knives (karambit, butterfly, katana, kunai).
 */
export class WeaponViewmodel {
  public readonly root = new THREE.Group();

  private readonly animPivot = new THREE.Group();
  private readonly modelHolder = new THREE.Group();
  private readonly muzzleAnchor = new THREE.Object3D();
  private readonly muzzleFlashGroup = new THREE.Group();
  private readonly muzzleFlashGeo: THREE.PlaneGeometry;
  private readonly muzzleFlashMat: THREE.MeshBasicMaterial;

  private currentKey = '';
  private currentSlot: WeaponSlot = 'primary';
  private currentWeaponId: WeaponId = 'vandal';
  private hasBuiltModel = false;
  private weaponStyle: WeaponVisualStyle = 'tactical';
  private meleeStyle: MeleeWeaponStyle = 'karambit';

  private ownedGeometries: THREE.BufferGeometry[] = [];
  private ownedMaterials: THREE.Material[] = [];

  // Articulated melee sub-pivots for unique F-inspect animations
  private meleeSpinPivot: THREE.Group | null = null;
  private meleeBaseRot: [number, number, number] = [0, 0, 0];
  private butterflyHandleA: THREE.Group | null = null;
  private butterflyHandleB: THREE.Group | null = null;
  private butterflyBladeGroup: THREE.Group | null = null;

  // Muzzle flash state
  private muzzleFlashTimer = 0;
  private muzzleFlashDuration = 0.036;
  private muzzleFlashBaseScale = 0.165;
  private muzzleFlashPeakOpacity = 0.85;

  // Critically damped recoil springs
  private recoilZ = 0;
  private recoilZVel = 0;
  private recoilPitch = 0;
  private recoilPitchVel = 0;
  private recoilRoll = 0;
  private recoilRollVel = 0;

  // Melee slash state
  private slashTimer = 0;

  // One-shot animation timers
  private equipProgress = 1;
  private inspectTimer = 0;
  private inspectDuration = 1.65;
  private reloadTimer = 0;
  private reloadDuration = 0.95;

  // Motion bob & sway
  private bobPhase = 0;
  private smoothStrafe = 0;
  private smoothAds = 0;
  private leftHanded = false;

  private readonly tmpLocal = new THREE.Vector3();

  constructor() {
    this.root.name = 'weapon-viewmodel-root';
    this.root.add(this.animPivot);
    this.animPivot.add(this.modelHolder);
    this.modelHolder.add(this.muzzleAnchor);

    // Lightweight additive-blended starburst muzzle flash (2 crossed glowing diamond/star planes)
    this.muzzleFlashGeo = new THREE.PlaneGeometry(1, 1);
    this.muzzleFlashMat = new THREE.MeshBasicMaterial({
      color: '#FFE08E',
      map: getCachedMuzzleFlashTexture(),
      transparent: true,
      opacity: 0,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
    });

    const flashPlaneA = new THREE.Mesh(this.muzzleFlashGeo, this.muzzleFlashMat);
    flashPlaneA.renderOrder = 6;
    const flashPlaneB = new THREE.Mesh(this.muzzleFlashGeo, this.muzzleFlashMat);
    flashPlaneB.rotation.set(0, 0.55, Math.PI * 0.25);
    flashPlaneB.position.set(0, 0, -0.018);
    flashPlaneB.scale.setScalar(0.84);
    flashPlaneB.renderOrder = 6;

    this.muzzleFlashGroup.position.set(0, 0, -0.025);
    this.muzzleFlashGroup.visible = false;
    this.muzzleFlashGroup.add(flashPlaneA, flashPlaneB);
    this.muzzleAnchor.add(this.muzzleFlashGroup);
  }

  public setWeapon(slot: WeaponSlot, weapon: WeaponSpec): void {
    const key = slot === 'melee' ? 'melee' : slot === 'secondary' ? 'sheriff' : weapon.id;
    this.currentSlot = slot;
    this.currentWeaponId = weapon.id;
    if (key === this.currentKey && this.hasBuiltModel) return;
    this.currentKey = key;
    this.hasBuiltModel = true;
    this.rebuildModel(slot, weapon.id);
    this.triggerEquip();
  }

  public setVisualStyles(weaponStyle: WeaponVisualStyle, meleeStyle: MeleeWeaponStyle): void {
    const weaponChanged = weaponStyle !== this.weaponStyle;
    const meleeChanged = meleeStyle !== this.meleeStyle;
    if (!weaponChanged && !meleeChanged) return;
    this.weaponStyle = weaponStyle;
    this.meleeStyle = meleeStyle;
    if (!this.hasBuiltModel) return;
    const needsRebuild =
      (this.currentSlot === 'melee' && meleeChanged) ||
      (this.currentSlot !== 'melee' && weaponChanged);
    if (needsRebuild) {
      this.inspectTimer = 0;
      this.rebuildModel(this.currentSlot, this.currentWeaponId);
    }
  }

  public triggerRecoil(kick: number, isMelee = false): void {
    this.inspectTimer = 0;
    this.reloadTimer = 0;
    if (isMelee) {
      this.slashTimer = 0.24;
      return;
    }
    const clamped = Math.min(1.2, Math.max(0.1, kick));
    this.recoilZ = Math.min(0.085, this.recoilZ + 0.028 * clamped);
    this.recoilZVel += 0.36 * clamped;
    this.recoilPitch = Math.min(0.24, this.recoilPitch + 0.065 * clamped);
    this.recoilPitchVel += 0.85 * clamped;
    this.recoilRollVel += (Math.random() - 0.5) * 1.1 * clamped;

    this.triggerMuzzleFlash();
  }

  public triggerEquip(): void {
    this.equipProgress = 0;
    this.inspectTimer = 0;
    this.reloadTimer = 0;
    this.slashTimer = 0;
    this.recoilZ = 0;
    this.recoilZVel = 0;
    this.recoilPitch = 0;
    this.recoilPitchVel = 0;
    this.hideMuzzleFlash();
  }

  public triggerInspect(): void {
    if (this.reloadTimer > 0) return;
    if (this.currentKey === 'melee') {
      switch (this.meleeStyle) {
        case 'butterfly':
          this.inspectDuration = 1.95;
          break;
        case 'katana':
          this.inspectDuration = 1.85;
          break;
        case 'kunai':
          this.inspectDuration = 1.55;
          break;
        case 'karambit':
        default:
          this.inspectDuration = 1.65;
          break;
      }
    } else {
      this.inspectDuration = 1.65;
    }
    this.inspectTimer = this.inspectDuration;
    this.hideMuzzleFlash();
  }

  public triggerReload(): void {
    if (this.currentKey === 'melee') return;
    this.inspectTimer = 0;
    this.reloadTimer = this.reloadDuration;
    this.hideMuzzleFlash();
  }

  public update(dt: number, state: ViewmodelUpdateState): void {
    const clampedDt = Math.min(0.05, Math.max(0, dt));
    this.leftHanded = state.leftHanded;

    const shouldShow = state.showViewmodel && !state.isScopedSniper;
    this.root.visible = shouldShow;

    // Mirror cleanly along X for left-handed viewmodel preference
    const sideSign = state.leftHanded ? -1 : 1;
    this.modelHolder.scale.set(sideSign, 1, 1);

    // Critically damped spring recovery (omega ~ 24 rad/s)
    const omega = 24;
    const damp = 2 * omega;

    const accZ = -omega * omega * this.recoilZ - damp * this.recoilZVel;
    this.recoilZVel += accZ * clampedDt;
    this.recoilZ += this.recoilZVel * clampedDt;

    const accP = -omega * omega * this.recoilPitch - damp * this.recoilPitchVel;
    this.recoilPitchVel += accP * clampedDt;
    this.recoilPitch += this.recoilPitchVel * clampedDt;

    const accR = -omega * omega * this.recoilRoll - damp * this.recoilRollVel;
    this.recoilRollVel += accR * clampedDt;
    this.recoilRoll += this.recoilRollVel * clampedDt;

    // Equip raise easing
    if (this.equipProgress < 1) {
      this.equipProgress = Math.min(1, this.equipProgress + clampedDt / 0.22);
    }
    const equipEase = 1 - Math.pow(1 - this.equipProgress, 3);
    const equipDropY = (1 - equipEase) * -0.17;
    const equipPitch = (1 - equipEase) * -0.45;

    // Inspect rotation & per-knife articulated animation
    let inspectPitch = 0;
    let inspectYaw = 0;
    let inspectRoll = 0;
    let inspectX = 0;
    let inspectY = 0;
    let inspectZ = 0;
    this.resetMeleeSubPivots();
    if (this.inspectTimer > 0) {
      this.inspectTimer = Math.max(0, this.inspectTimer - clampedDt);
      const u = 1 - this.inspectTimer / this.inspectDuration;
      const env = Math.sin(u * Math.PI);
      if (this.currentKey === 'melee') {
        const easeInOut = u < 0.5 ? 2 * u * u : 1 - Math.pow(-2 * u + 2, 2) * 0.5;
        switch (this.meleeStyle) {
          case 'karambit': {
            // Smooth continuous finger-ring revolutions around local ring X axis
            const spinAngle = easeInOut * Math.PI * 6;
            if (this.meleeSpinPivot) {
              this.meleeSpinPivot.rotation.set(
                this.meleeBaseRot[0] + spinAngle,
                this.meleeBaseRot[1],
                this.meleeBaseRot[2] + Math.sin(u * Math.PI * 2) * 0.16,
              );
            }
            inspectX = -sideSign * env * 0.085;
            inspectY = env * 0.048;
            inspectZ = -env * 0.03;
            inspectYaw = sideSign * env * 0.42;
            inspectRoll = sideSign * env * 0.22;
            break;
          }
          case 'butterfly': {
            // Flashy multi-beat balisong handle flip combo + wrist roll
            const envFast = Math.min(1, u / 0.1) * Math.min(1, (1 - u) / 0.14);
            const flipA =
              Math.sin(u * Math.PI * 5) * 1.48 -
              Math.sin(Math.min(1, Math.max(0, (u - 0.55) / 0.3)) * Math.PI) * 1.45;
            const flipB =
              Math.sin(u * Math.PI * 5 + 1.15) * 1.52 +
              Math.sin(Math.min(1, Math.max(0, (u - 0.55) / 0.3)) * Math.PI) * 1.45;
            if (this.butterflyHandleA) {
              this.butterflyHandleA.rotation.y = -Math.abs(flipA) * envFast;
            }
            if (this.butterflyHandleB) {
              this.butterflyHandleB.rotation.y = Math.abs(flipB) * envFast;
            }
            if (this.butterflyBladeGroup) {
              this.butterflyBladeGroup.rotation.z = Math.sin(u * Math.PI * 4) * 0.24 * envFast;
            }
            if (this.meleeSpinPivot) {
              this.meleeSpinPivot.rotation.set(
                this.meleeBaseRot[0] + Math.sin(u * Math.PI * 3) * 0.48 * env,
                this.meleeBaseRot[1] + Math.sin(u * Math.PI * 2) * 0.35 * env,
                this.meleeBaseRot[2] + easeInOut * Math.PI * 2,
              );
            }
            inspectX = -sideSign * env * 0.1;
            inspectY = env * 0.055 + Math.abs(Math.sin(u * Math.PI * 4)) * 0.016 * env;
            inspectZ = -env * 0.045;
            inspectYaw = sideSign * env * 0.28;
            break;
          }
          case 'katana': {
            // Smooth ceremonial edge showcase sweep across the viewport
            const holdEnv = Math.sin(Math.pow(u, 0.92) * Math.PI);
            const glide = Math.sin(u * Math.PI * 2);
            if (this.meleeSpinPivot) {
              this.meleeSpinPivot.rotation.set(
                this.meleeBaseRot[0] - holdEnv * 0.52,
                this.meleeBaseRot[1] + holdEnv * 1.12 + glide * 0.18 * holdEnv,
                this.meleeBaseRot[2] + holdEnv * 0.72 + Math.sin(u * Math.PI * 3) * 0.12 * holdEnv,
              );
            }
            inspectX = -sideSign * (holdEnv * 0.135 - glide * 0.04 * holdEnv);
            inspectY = holdEnv * 0.042;
            inspectZ = -holdEnv * 0.055;
            inspectPitch = holdEnv * 0.16;
            inspectYaw = sideSign * holdEnv * 0.36;
            inspectRoll = -sideSign * glide * 0.14 * holdEnv;
            break;
          }
          case 'kunai': {
            // Rapid high-RPM kunai whirl around forward & vertical axes with toss arc
            const whirlZ = easeInOut * Math.PI * 8;
            const whirlY = easeInOut * Math.PI * 4;
            if (this.meleeSpinPivot) {
              this.meleeSpinPivot.rotation.set(
                this.meleeBaseRot[0] + env * 0.32,
                this.meleeBaseRot[1] + whirlY,
                this.meleeBaseRot[2] + whirlZ,
              );
            }
            inspectX = -sideSign * env * 0.095;
            inspectY = env * 0.072 + Math.sin(u * Math.PI * 2) * 0.012;
            inspectZ = -env * 0.04;
            inspectPitch = -env * 0.12;
            break;
          }
        }
      } else {
        inspectYaw = sideSign * env * 0.78;
        inspectRoll = sideSign * Math.sin(u * Math.PI * 2) * 0.28;
        inspectX = -sideSign * env * 0.08;
        inspectY = env * 0.035;
      }
    }

    // Reload dip
    let reloadY = 0;
    let reloadPitch = 0;
    let reloadRoll = 0;
    if (this.reloadTimer > 0) {
      this.reloadTimer = Math.max(0, this.reloadTimer - clampedDt);
      const u = 1 - this.reloadTimer / this.reloadDuration;
      const dip = Math.sin(u * Math.PI);
      reloadY = -dip * 0.14;
      reloadPitch = -dip * 0.32 + Math.sin(u * Math.PI * 3) * 0.04;
      reloadRoll = sideSign * dip * 0.42;
    }

    // Melee slash arc
    let slashX = 0;
    let slashZ = 0;
    let slashYaw = 0;
    let slashRoll = 0;
    if (this.slashTimer > 0) {
      this.slashTimer = Math.max(0, this.slashTimer - clampedDt);
      const u = 1 - this.slashTimer / 0.24;
      const swing = Math.sin(u * Math.PI);
      slashX = -sideSign * swing * 0.19;
      slashZ = -swing * 0.14;
      slashYaw = sideSign * swing * 0.85;
      slashRoll = sideSign * swing * 0.55;
    }

    // Smooth strafe tilt & walk bob
    const lerpRate = 1 - Math.exp(-12 * clampedDt);
    this.smoothStrafe += (state.strafeSign - this.smoothStrafe) * lerpRate;
    this.smoothAds += ((state.isAds && !state.isScopedSniper ? 1 : 0) - this.smoothAds) * lerpRate;

    if (state.grounded && state.speedNorm > 0.05) {
      this.bobPhase += clampedDt * (7.5 + state.speedNorm * 4.5);
    } else {
      this.bobPhase += clampedDt * 1.4;
    }

    const bobScale = state.grounded ? state.speedNorm * (1 - this.smoothAds * 0.65) : 0.08;
    const bobX = Math.cos(this.bobPhase) * 0.008 * bobScale;
    const bobY = Math.abs(Math.sin(this.bobPhase)) * -0.009 * bobScale + Math.sin(this.bobPhase * 0.5) * 0.0012;

    // Base anchor offsets (compact style sits slimmer & lower for maximum esports visibility)
    const isMelee = this.currentKey === 'melee';
    const isCompact = !isMelee && this.weaponStyle === 'compact';
    const hipWeight = 1 - this.smoothAds;
    const baseX =
      (isMelee ? 0.24 : 0.255 + (isCompact ? 0.018 * hipWeight : 0)) *
      sideSign *
      (1 - this.smoothAds * 0.55);
    const baseY =
      (isMelee ? -0.22 : -0.205 - (isCompact ? 0.034 * hipWeight : 0)) + this.smoothAds * 0.055;
    const baseZ =
      (isMelee ? -0.44 : -0.46 + (isCompact ? -0.02 * hipWeight : 0)) + this.smoothAds * 0.06;

    this.animPivot.position.set(
      baseX + bobX + inspectX + slashX,
      baseY + bobY + equipDropY + inspectY + reloadY,
      baseZ + this.recoilZ + slashZ + inspectZ,
    );

    this.animPivot.rotation.set(
      this.recoilPitch + equipPitch + reloadPitch + inspectPitch,
      inspectYaw + slashYaw,
      -this.smoothStrafe * 0.045 + this.recoilRoll + inspectRoll + reloadRoll + slashRoll,
    );

    // Update brief starburst muzzle flash (sample peak frame before decrement so 60Hz stays crisp)
    if (this.muzzleFlashTimer > 0 && shouldShow && this.currentKey !== 'melee') {
      const t = Math.max(0, Math.min(1, this.muzzleFlashTimer / this.muzzleFlashDuration));
      this.muzzleFlashGroup.visible = true;
      this.muzzleFlashGroup.scale.setScalar(this.muzzleFlashBaseScale * (0.72 + 0.42 * t));
      this.muzzleFlashMat.opacity = this.muzzleFlashPeakOpacity * Math.pow(t, 0.75);
      this.muzzleFlashTimer = Math.max(0, this.muzzleFlashTimer - clampedDt);
    } else if (this.muzzleFlashGroup.visible || this.muzzleFlashTimer > 0) {
      this.hideMuzzleFlash();
    }
  }

  public getMuzzleWorldPosition(camera: THREE.Camera, out: THREE.Vector3): THREE.Vector3 {
    if (this.root.visible) {
      this.root.updateMatrixWorld(true);
      this.muzzleAnchor.getWorldPosition(out);
      return out;
    }
    // Fallback offset slightly below center when scoped or viewmodel hidden
    const side = this.leftHanded ? -1 : 1;
    this.tmpLocal.set(side * 0.14, -0.14, -0.55);
    return out.copy(this.tmpLocal).applyMatrix4(camera.matrixWorld);
  }

  public dispose(): void {
    this.clearModel();
    this.muzzleAnchor.remove(this.muzzleFlashGroup);
    this.muzzleFlashGeo.dispose();
    this.muzzleFlashMat.dispose();
  }

  private triggerMuzzleFlash(): void {
    if (this.currentKey === 'melee') return;
    const profile = getMuzzleFlashProfile(this.currentKey);
    const sizeJitter = 0.9 + Math.random() * 0.22;
    this.muzzleFlashDuration = profile.duration;
    this.muzzleFlashTimer = profile.duration;
    this.muzzleFlashBaseScale = profile.scale * sizeJitter;
    this.muzzleFlashPeakOpacity = profile.opacity;
    this.muzzleFlashMat.color.set(this.weaponStyle === 'cyber' ? '#7DD3FC' : profile.color);
    this.muzzleFlashGroup.rotation.z = Math.random() * Math.PI * 2;
    this.muzzleFlashGroup.scale.setScalar(this.muzzleFlashBaseScale);
    this.muzzleFlashMat.opacity = this.muzzleFlashPeakOpacity;
    this.muzzleFlashGroup.visible = this.root.visible;
  }

  private hideMuzzleFlash(): void {
    this.muzzleFlashTimer = 0;
    this.muzzleFlashMat.opacity = 0;
    this.muzzleFlashGroup.visible = false;
  }

  private clearModel(): void {
    while (this.modelHolder.children.length > 0) {
      const child = this.modelHolder.children[0];
      this.modelHolder.remove(child);
    }
    for (const g of this.ownedGeometries) g.dispose();
    for (const m of this.ownedMaterials) m.dispose();
    this.ownedGeometries = [];
    this.ownedMaterials = [];
    this.meleeSpinPivot = null;
    this.meleeBaseRot = [0, 0, 0];
    this.butterflyHandleA = null;
    this.butterflyHandleB = null;
    this.butterflyBladeGroup = null;
    this.modelHolder.add(this.muzzleAnchor);
  }

  private resetMeleeSubPivots(): void {
    if (this.meleeSpinPivot) {
      this.meleeSpinPivot.rotation.set(this.meleeBaseRot[0], this.meleeBaseRot[1], this.meleeBaseRot[2]);
    }
    if (this.butterflyHandleA) this.butterflyHandleA.rotation.set(0, 0, 0);
    if (this.butterflyHandleB) this.butterflyHandleB.rotation.set(0, 0, 0);
    if (this.butterflyBladeGroup) this.butterflyBladeGroup.rotation.set(0, 0, 0);
  }

  private addPartTo(
    parent: THREE.Object3D,
    geo: THREE.BufferGeometry,
    mat: THREE.Material,
    pos: [number, number, number],
    rot?: [number, number, number],
    scale?: [number, number, number],
  ): THREE.Mesh {
    this.ownedGeometries.push(geo);
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(pos[0], pos[1], pos[2]);
    if (rot) mesh.rotation.set(rot[0], rot[1], rot[2]);
    if (scale) mesh.scale.set(scale[0], scale[1], scale[2]);
    parent.add(mesh);
    return mesh;
  }

  private addPart(
    geo: THREE.BufferGeometry,
    mat: THREE.Material,
    pos: [number, number, number],
    rot?: [number, number, number],
  ): THREE.Mesh {
    return this.addPartTo(this.modelHolder, geo, mat, pos, rot);
  }

  private createMat(
    color: string,
    roughness: number,
    metalness: number,
    emissive?: string,
    emissiveIntensity = 0.85,
  ): THREE.MeshStandardMaterial {
    const mat = new THREE.MeshStandardMaterial({
      color: new THREE.Color(color),
      roughness,
      metalness,
      emissive: emissive ? new THREE.Color(emissive) : new THREE.Color('#000000'),
      emissiveIntensity: emissive ? emissiveIntensity : 0,
    });
    this.ownedMaterials.push(mat);
    return mat;
  }

  private buildMeleeModel(): void {
    const steelLight = this.createMat('#C6D3E0', 0.22, 0.52);
    const steelDark = this.createMat('#36414E', 0.36, 0.42);
    const gripMat = this.createMat('#171E26', 0.8, 0.08);
    const coralGlow = this.createMat('#FF4655', 0.24, 0.2, '#FF4655', 0.9);
    const cyanGlow = this.createMat('#00E5D0', 0.2, 0.14, '#00C8B8', 0.9);

    switch (this.meleeStyle) {
      case 'karambit': {
        // Pivoted directly at the circular finger ring so F-inspect spins around the ring axis
        const pivot = new THREE.Group();
        pivot.position.set(0.02, -0.026, 0.082);
        this.meleeBaseRot = [0, 0, 0];
        this.meleeSpinPivot = pivot;
        this.modelHolder.add(pivot);

        // Signature finger ring centered at pivot origin
        this.addPartTo(
          pivot,
          new THREE.TorusGeometry(0.024, 0.0062, 10, 22),
          steelDark,
          [0, 0, 0],
          [0, Math.PI / 2 - 0.3, 0],
        );
        this.addPartTo(
          pivot,
          new THREE.TorusGeometry(0.024, 0.0022, 8, 22),
          cyanGlow,
          [0, 0, 0],
          [0, Math.PI / 2 - 0.3, 0],
        );
        // Contoured curved ergonomic grip + bolster
        this.addPartTo(pivot, new THREE.BoxGeometry(0.022, 0.032, 0.122), gripMat, [-0.018, 0.016, -0.062], [0.22, -0.3, 0.16]);
        this.addPartTo(pivot, new THREE.BoxGeometry(0.025, 0.012, 0.03), coralGlow, [-0.026, 0.028, -0.095], [0.22, -0.3, 0.16]);
        // Sweeping 3-segment curved talon blade + glowing beveled edge
        this.addPartTo(pivot, new THREE.BoxGeometry(0.008, 0.032, 0.095), steelLight, [-0.042, 0.042, -0.142], [0.44, -0.34, 0.14]);
        this.addPartTo(pivot, new THREE.BoxGeometry(0.007, 0.025, 0.082), steelLight, [-0.064, 0.082, -0.206], [0.88, -0.38, 0.1]);
        this.addPartTo(pivot, new THREE.ConeGeometry(0.012, 0.055, 4), steelLight, [-0.082, 0.128, -0.244], [-0.45, -0.36, 0.18], [0.42, 1, 1]);
        this.addPartTo(pivot, new THREE.BoxGeometry(0.009, 0.0055, 0.092), cyanGlow, [-0.04, 0.057, -0.142], [0.44, -0.34, 0.14]);
        this.addPartTo(pivot, new THREE.BoxGeometry(0.008, 0.005, 0.076), cyanGlow, [-0.062, 0.095, -0.204], [0.88, -0.38, 0.1]);
        this.muzzleAnchor.position.set(-0.05, 0.06, -0.18);
        return;
      }

      case 'butterfly': {
        // Articulated balisong with spear-point blade and twin pivoting skeletonized handles
        const pivot = new THREE.Group();
        pivot.position.set(0.0, -0.012, -0.01);
        this.meleeBaseRot = [0.22, -0.28, 0.18];
        pivot.rotation.set(this.meleeBaseRot[0], this.meleeBaseRot[1], this.meleeBaseRot[2]);
        this.meleeSpinPivot = pivot;
        this.modelHolder.add(pivot);

        const skyGlow = this.createMat('#38BDF8', 0.2, 0.18, '#38BDF8', 0.9);
        const bladeGroup = new THREE.Group();
        this.butterflyBladeGroup = bladeGroup;
        pivot.add(bladeGroup);

        // Tang collar & pivot pins
        this.addPartTo(bladeGroup, new THREE.BoxGeometry(0.028, 0.016, 0.024), steelDark, [0, 0, 0]);
        this.addPartTo(bladeGroup, new THREE.CylinderGeometry(0.0045, 0.0045, 0.022, 8), steelLight, [-0.011, 0, 0.003]);
        this.addPartTo(bladeGroup, new THREE.CylinderGeometry(0.0045, 0.0045, 0.022, 8), steelLight, [0.011, 0, 0.003]);

        // Spear-point double-edged blade + fuller groove + glowing edge wire
        this.addPartTo(bladeGroup, new THREE.BoxGeometry(0.007, 0.028, 0.125), steelLight, [0, 0, -0.072]);
        this.addPartTo(bladeGroup, new THREE.BoxGeometry(0.0085, 0.009, 0.092), steelDark, [0, 0, -0.066]);
        this.addPartTo(bladeGroup, new THREE.ConeGeometry(0.016, 0.058, 4), steelLight, [0, 0, -0.162], [-Math.PI / 2, 0, 0], [0.35, 1, 1.05]);
        this.addPartTo(bladeGroup, new THREE.BoxGeometry(0.008, 0.004, 0.122), skyGlow, [0, 0.0145, -0.072]);
        this.addPartTo(bladeGroup, new THREE.BoxGeometry(0.008, 0.004, 0.112), coralGlow, [0, -0.0145, -0.068]);

        // Safe handle (left side) pivoted cleanly on its tang pin
        const handleA = new THREE.Group();
        handleA.position.set(-0.011, 0, 0.003);
        this.butterflyHandleA = handleA;
        pivot.add(handleA);
        this.addPartTo(handleA, new THREE.BoxGeometry(0.011, 0.024, 0.138), gripMat, [-0.002, 0, 0.072]);
        this.addPartTo(handleA, new THREE.BoxGeometry(0.0125, 0.007, 0.105), steelDark, [-0.002, 0, 0.074]);
        this.addPartTo(handleA, new THREE.BoxGeometry(0.013, 0.004, 0.088), skyGlow, [-0.002, 0.009, 0.074]);
        this.addPartTo(handleA, new THREE.BoxGeometry(0.012, 0.02, 0.014), steelLight, [-0.002, 0, 0.142]);

        // Bite handle (right side) with coral indicator + tail latch
        const handleB = new THREE.Group();
        handleB.position.set(0.011, 0, 0.003);
        this.butterflyHandleB = handleB;
        pivot.add(handleB);
        this.addPartTo(handleB, new THREE.BoxGeometry(0.011, 0.024, 0.138), gripMat, [0.002, 0, 0.072]);
        this.addPartTo(handleB, new THREE.BoxGeometry(0.0125, 0.007, 0.105), steelDark, [0.002, 0, 0.074]);
        this.addPartTo(handleB, new THREE.BoxGeometry(0.013, 0.004, 0.088), coralGlow, [0.002, -0.009, 0.074]);
        this.addPartTo(handleB, new THREE.BoxGeometry(0.016, 0.008, 0.022), steelLight, [-0.003, 0, 0.149]);

        this.muzzleAnchor.position.set(-0.02, 0.02, -0.18);
        return;
      }

      case 'katana': {
        // Sleek elongated glowing tactical tanto / short-katana + rectangular tsuba guard
        const pivot = new THREE.Group();
        pivot.position.set(0.015, -0.032, 0.02);
        this.meleeBaseRot = [0.34, -0.34, 0.24];
        pivot.rotation.set(this.meleeBaseRot[0], this.meleeBaseRot[1], this.meleeBaseRot[2]);
        this.meleeSpinPivot = pivot;
        this.modelHolder.add(pivot);

        const goldTrim = this.createMat('#D4A64A', 0.28, 0.65);
        const wrapDark = this.createMat('#141A22', 0.86, 0.05);
        const spineMat = this.createMat('#1F2937', 0.34, 0.56);

        // Braided tsuka handle + diamond accent wrap ribs + kashira pommel cap
        this.addPartTo(pivot, new THREE.BoxGeometry(0.024, 0.034, 0.145), wrapDark, [0, 0, 0.072]);
        for (let i = 0; i < 5; i++) {
          const wz = 0.02 + i * 0.025;
          this.addPartTo(pivot, new THREE.BoxGeometry(0.0265, 0.018, 0.009), coralGlow, [0, 0, wz], [0.45, 0, 0]);
        }
        this.addPartTo(pivot, new THREE.BoxGeometry(0.027, 0.037, 0.018), goldTrim, [0, 0, 0.148]);

        // Classic rectangular chamfered tsuba guard + habaki blade collar
        this.addPartTo(pivot, new THREE.BoxGeometry(0.056, 0.078, 0.011), spineMat, [0, 0.002, -0.004]);
        this.addPartTo(pivot, new THREE.BoxGeometry(0.046, 0.068, 0.013), goldTrim, [0, 0.002, -0.004]);
        this.addPartTo(pivot, new THREE.BoxGeometry(0.018, 0.032, 0.022), goldTrim, [0, 0.002, -0.019]);

        // Elongated slightly curved katana blade (two subtly angled segments + kissaki tanto point)
        this.addPartTo(pivot, new THREE.BoxGeometry(0.007, 0.015, 0.185), spineMat, [0, -0.005, -0.12]);
        this.addPartTo(pivot, new THREE.BoxGeometry(0.0058, 0.016, 0.185), steelLight, [0, 0.009, -0.12]);
        this.addPartTo(pivot, new THREE.BoxGeometry(0.0068, 0.0042, 0.184), cyanGlow, [0, 0.018, -0.12]);

        this.addPartTo(pivot, new THREE.BoxGeometry(0.0065, 0.013, 0.155), spineMat, [0, -0.001, -0.285], [0.055, 0, 0]);
        this.addPartTo(pivot, new THREE.BoxGeometry(0.0052, 0.014, 0.155), steelLight, [0, 0.012, -0.285], [0.055, 0, 0]);
        this.addPartTo(pivot, new THREE.BoxGeometry(0.0062, 0.004, 0.154), cyanGlow, [0, 0.02, -0.285], [0.055, 0, 0]);

        // Crisp angled kissaki tip
        this.addPartTo(
          pivot,
          new THREE.ConeGeometry(0.016, 0.072, 4),
          steelLight,
          [0, 0.011, -0.394],
          [-Math.PI / 2 + 0.08, 0, 0],
          [0.24, 1, 1.05],
        );
        this.addPartTo(pivot, new THREE.BoxGeometry(0.006, 0.0038, 0.058), cyanGlow, [0, 0.02, -0.382], [-0.14, 0, 0]);

        this.muzzleAnchor.position.set(-0.08, 0.11, -0.34);
        return;
      }

      case 'kunai': {
        // Faceted diamond fluted throwing dagger + crimson cord wrap + pommel ring
        const pivot = new THREE.Group();
        pivot.position.set(-0.005, -0.008, -0.01);
        this.meleeBaseRot = [0.24, -0.3, 0.14];
        pivot.rotation.set(this.meleeBaseRot[0], this.meleeBaseRot[1], this.meleeBaseRot[2]);
        this.meleeSpinPivot = pivot;
        this.modelHolder.add(pivot);

        const obsidianBlade = this.createMat('#222A35', 0.28, 0.58);
        const crimsonWrap = this.createMat('#C81E3A', 0.72, 0.08, '#7F1D1D', 0.25);

        // Diamond faceted fluted leaf blade (front long cone + rear tapered bevel)
        this.addPartTo(
          pivot,
          new THREE.ConeGeometry(0.032, 0.145, 4),
          obsidianBlade,
          [0, 0, -0.142],
          [-Math.PI / 2, Math.PI / 4, 0],
          [1.0, 1.0, 0.34],
        );
        this.addPartTo(
          pivot,
          new THREE.ConeGeometry(0.032, 0.048, 4),
          obsidianBlade,
          [0, 0, -0.046],
          [Math.PI / 2, Math.PI / 4, 0],
          [1.0, 1.0, 0.34],
        );
        // Bright silver center ridge spine & subtle crimson edge core
        this.addPartTo(pivot, new THREE.BoxGeometry(0.006, 0.014, 0.155), steelLight, [0, 0, -0.116]);
        this.addPartTo(pivot, new THREE.BoxGeometry(0.034, 0.004, 0.045), coralGlow, [0, 0, -0.072], [0, Math.PI / 4, 0]);
        this.addPartTo(pivot, new THREE.BoxGeometry(0.016, 0.005, 0.095), coralGlow, [0, 0, -0.132]);

        // Metal guard collar & slim shaft with alternating crimson paracord wrap
        this.addPartTo(pivot, new THREE.CylinderGeometry(0.012, 0.012, 0.014, 8), steelLight, [0, 0, -0.018], [Math.PI / 2, 0, 0]);
        this.addPartTo(pivot, new THREE.CylinderGeometry(0.0085, 0.0085, 0.11, 10), gripMat, [0, 0, 0.042], [Math.PI / 2, 0, 0]);
        for (let i = 0; i < 6; i++) {
          const rz = 0.0 + i * 0.017;
          this.addPartTo(
            pivot,
            new THREE.TorusGeometry(0.0095, 0.0036, 6, 12),
            i % 2 === 0 ? crimsonWrap : coralGlow,
            [0, 0, rz],
            [0.25, 0, 0],
          );
        }

        // Large signature circular pommel finger ring
        this.addPartTo(
          pivot,
          new THREE.TorusGeometry(0.025, 0.0058, 10, 22),
          steelLight,
          [0, 0, 0.118],
          [Math.PI / 2, 0, 0],
        );
        this.addPartTo(
          pivot,
          new THREE.TorusGeometry(0.025, 0.0022, 8, 22),
          coralGlow,
          [0, 0, 0.118],
          [Math.PI / 2, 0, 0],
        );

        this.muzzleAnchor.position.set(-0.04, 0.04, -0.2);
        return;
      }
    }
  }

  private rebuildModel(slot: WeaponSlot, weaponId: WeaponId): void {
    this.clearModel();

    if (slot === 'melee') {
      this.buildMeleeModel();
      return;
    }

    const style = this.weaponStyle;
    const isCompact = style === 'compact';
    const isCyber = style === 'cyber';
    const isWood = style === 'classic_wood';

    // Per-style PBR palettes tuned for crisp no-envmap readability across dark & bright arenas
    const bodyDark = isCyber
      ? this.createMat('#E2E8F0', 0.3, 0.18)
      : isWood
        ? this.createMat('#2B3038', 0.42, 0.42)
        : isCompact
          ? this.createMat('#222A33', 0.48, 0.24)
          : this.createMat('#2A3440', 0.44, 0.24);

    const alloyMid = isCyber
      ? this.createMat('#111827', 0.34, 0.46)
      : isWood
        ? this.createMat('#49515C', 0.36, 0.48)
        : isCompact
          ? this.createMat('#414F5E', 0.38, 0.32)
          : this.createMat('#4D5C6E', 0.34, 0.34);

    const trimLight = isCyber
      ? this.createMat('#94A3B8', 0.24, 0.55)
      : isWood
        ? this.createMat('#8D96A1', 0.3, 0.52)
        : this.createMat('#A9B8C8', 0.26, 0.42);

    const gripMat = isCyber
      ? this.createMat('#0F172A', 0.65, 0.18)
      : isWood
        ? this.createMat('#6B442A', 0.62, 0.05)
        : this.createMat('#1A2129', 0.78, 0.06);

    const woodDark = isWood ? this.createMat('#4E301C', 0.68, 0.04) : gripMat;
    const accentGlow = isCyber
      ? this.createMat('#38BDF8', 0.18, 0.2, '#38BDF8', 0.95)
      : isWood
        ? this.createMat('#D4A44A', 0.32, 0.52, '#B6852D', 0.35)
        : this.createMat('#FF4655', 0.25, 0.2, '#FF4655', 0.85);

    const secondaryGlow = isCyber
      ? this.createMat('#A855F7', 0.18, 0.2, '#A855F7', 0.95)
      : accentGlow;

    const opticGlow = isCyber
      ? this.createMat('#38BDF8', 0.16, 0.12, '#38BDF8', 1.0)
      : isWood
        ? this.createMat('#F5C451', 0.25, 0.18, '#D99B26', 0.72)
        : this.createMat('#00E5D0', 0.2, 0.1, '#00B9AA', 0.85);

    const wScale = isCompact ? 0.78 : 1;
    const hScale = isCompact ? 0.75 : 1;
    const lScale = isCompact ? 0.92 : 1;

    if (slot === 'secondary' || weaponId === 'sheriff') {
      // Compact heavy revolver (Sheriff)
      this.addPart(new THREE.BoxGeometry(0.044 * wScale, 0.062 * hScale, 0.24 * lScale), bodyDark, [0, 0.015, -0.08]);
      this.addPart(new THREE.BoxGeometry(0.038 * wScale, 0.022 * hScale, 0.26 * lScale), alloyMid, [0, 0.048 * hScale, -0.1]);
      this.addPart(
        new THREE.CylinderGeometry(0.029 * wScale, 0.029 * wScale, 0.072 * lScale, 12),
        trimLight,
        [0, 0.018, -0.03],
        [Math.PI / 2, 0, 0],
      );
      this.addPart(
        new THREE.CylinderGeometry(0.012 * wScale, 0.012 * wScale, 0.17 * lScale, 10),
        isCyber ? alloyMid : bodyDark,
        [0, 0.036 * hScale, -0.22 * lScale],
        [Math.PI / 2, 0, 0],
      );
      // Grip (walnut scales on classic_wood)
      this.addPart(new THREE.BoxGeometry(0.036 * wScale, 0.11 * hScale, 0.048), gripMat, [0, -0.055 * hScale, 0.03], [0.28, 0, 0]);
      if (isWood) {
        this.addPart(new THREE.BoxGeometry(0.041, 0.072, 0.036), woodDark, [0, -0.055, 0.03], [0.28, 0, 0]);
      } else if (isCyber) {
        this.addPart(new THREE.BoxGeometry(0.048, 0.007, 0.19), accentGlow, [0, 0.036, -0.11]);
        this.addPart(new THREE.BoxGeometry(0.048, 0.006, 0.15), secondaryGlow, [0, 0.012, -0.12]);
      }
      this.addPart(new THREE.BoxGeometry(0.008, 0.012, 0.012), accentGlow, [0, 0.062 * hScale, -0.21 * lScale]);
      this.muzzleAnchor.position.set(0, 0.036 * hScale, -0.32 * lScale);
      return;
    }

    if (weaponId === 'marshal' || weaponId === 'operator') {
      const isOp = weaponId === 'operator';
      const receiverW = (isOp ? 0.064 : 0.048) * wScale;
      const receiverH = (isOp ? 0.078 : 0.06) * hScale;
      const barrelLen = (isOp ? 0.56 : 0.48) * lScale;

      this.addPart(new THREE.BoxGeometry(receiverW, receiverH, 0.34 * lScale), bodyDark, [0, 0.005, -0.06]);
      this.addPart(new THREE.BoxGeometry(receiverW * 0.85, 0.032 * hScale, 0.24 * lScale), alloyMid, [0, 0.032 * hScale, -0.12]);

      if (isWood) {
        // Warm walnut forend handguard & rear stock butt
        this.addPart(new THREE.BoxGeometry(receiverW + 0.008, receiverH * 0.62, 0.24), gripMat, [0, -0.008, -0.16]);
        this.addPart(new THREE.BoxGeometry(receiverW * 0.88, receiverH * 0.86, 0.18), gripMat, [0, -0.012, 0.15]);
        this.addPart(new THREE.BoxGeometry(receiverW * 0.9, 0.012, 0.16), woodDark, [0, 0.022, 0.14]);
      }

      // Precision barrel
      this.addPart(
        new THREE.CylinderGeometry((isOp ? 0.015 : 0.011) * wScale, (isOp ? 0.018 : 0.013) * wScale, barrelLen, 10),
        alloyMid,
        [0, 0.025 * hScale, -0.36 * lScale],
        [Math.PI / 2, 0, 0],
      );
      if (isOp) {
        this.addPart(new THREE.BoxGeometry(0.042 * wScale, 0.036 * hScale, 0.075), bodyDark, [0, 0.025 * hScale, -0.64 * lScale]);
        this.addPart(new THREE.BoxGeometry(receiverW + 0.006, 0.01, 0.22 * lScale), accentGlow, [0, 0.02 * hScale, -0.14]);
      } else {
        this.addPart(new THREE.BoxGeometry(receiverW + 0.006, 0.008, 0.2 * lScale), isCyber ? accentGlow : opticGlow, [0, 0.018 * hScale, -0.14]);
      }

      if (isCyber) {
        // Chamfered dual-rail cyber shroud & glowing cyan/violet energy strips
        this.addPart(new THREE.BoxGeometry(receiverW + 0.01, 0.007, 0.34), accentGlow, [0, 0.034, -0.22]);
        this.addPart(new THREE.BoxGeometry(receiverW + 0.01, 0.006, 0.28), secondaryGlow, [0, -0.006, -0.19]);
        this.addPart(new THREE.BoxGeometry(receiverW * 0.72, 0.018, 0.22), bodyDark, [0, 0.042, -0.34], [0, 0, 0]);
      }

      // Elevated scope tube + mount rings (slimmer when compact)
      const scopeBaseY = (isCompact ? 0.068 : 0.088) * (isCompact ? 0.96 : 1);
      this.addPart(new THREE.BoxGeometry(0.016, 0.032 * hScale, 0.02), gripMat, [0, scopeBaseY - 0.024, -0.02]);
      this.addPart(new THREE.BoxGeometry(0.016, 0.032 * hScale, 0.02), gripMat, [0, scopeBaseY - 0.024, -0.14]);
      this.addPart(
        new THREE.CylinderGeometry(0.024 * wScale, 0.021 * wScale, 0.24 * lScale, 14),
        isCyber ? alloyMid : bodyDark,
        [0, scopeBaseY, -0.08],
        [Math.PI / 2, 0, 0],
      );
      this.addPart(
        new THREE.CylinderGeometry(0.028 * wScale, 0.024 * wScale, 0.05, 14),
        trimLight,
        [0, scopeBaseY, -0.21 * lScale],
        [Math.PI / 2, 0, 0],
      );
      this.addPart(new THREE.BoxGeometry(0.038 * wScale, 0.1 * hScale, 0.048), gripMat, [0, -0.065 * hScale, 0.06], [0.22, 0, 0]);
      this.muzzleAnchor.position.set(0, 0.025 * hScale, -0.68 * lScale);
      return;
    }

    // Rifles, SMG, LMG
    const isPhantom = weaponId === 'phantom';
    const isSmg = weaponId === 'stinger';
    const isOdin = weaponId === 'odin';
    const isGuardian = weaponId === 'guardian';

    const width = (isOdin ? 0.082 : isSmg ? 0.048 : 0.056) * wScale;
    const height = (isOdin ? 0.086 : isSmg ? 0.058 : 0.068) * hScale;
    const len = (isSmg ? 0.28 : isGuardian ? 0.38 : isOdin ? 0.42 : 0.34) * lScale;

    // Main receiver & upper shroud
    this.addPart(new THREE.BoxGeometry(width, height, len), bodyDark, [0, 0.01, -0.06]);
    this.addPart(new THREE.BoxGeometry(width * 0.82, 0.024 * hScale, len * 0.88), alloyMid, [0, height * 0.52, -0.09]);

    if (isCyber) {
      // Sharp chamfered upper white-ceramic cheek plates & obsidian inner chassis + dual cyan/violet rails
      this.addPart(new THREE.BoxGeometry(width * 0.34, height * 0.42, len * 0.84), bodyDark, [-width * 0.44, 0.024, -0.09], [0, 0, 0.42]);
      this.addPart(new THREE.BoxGeometry(width * 0.34, height * 0.42, len * 0.84), bodyDark, [width * 0.44, 0.024, -0.09], [0, 0, -0.42]);
      this.addPart(new THREE.BoxGeometry(width * 0.92, height * 0.32, len * 0.96), alloyMid, [0, -height * 0.32, -0.09]);
      // Dual glowing cyan (#38BDF8) + violet (#A855F7) energy rails
      this.addPart(new THREE.BoxGeometry(width + 0.01, 0.0075, len * 0.82), accentGlow, [0, 0.029, -0.11]);
      this.addPart(new THREE.BoxGeometry(width + 0.01, 0.0065, len * 0.68), secondaryGlow, [0, 0.008, -0.13]);
      // Glowing top spine core pulse strip
      this.addPart(new THREE.BoxGeometry(0.01, 0.006, len * 0.46), accentGlow, [0, height * 0.52 + 0.013, -0.16]);
    } else if (isWood) {
      // Classic walnut handguard (AK/CS2 aesthetic) + gas tube shroud + warm walnut rear stock
      const hgLen = len * 0.52;
      const hgZ = -len * 0.5 - hgLen * 0.25 + 0.02;
      this.addPart(new THREE.BoxGeometry(width + 0.008, height * 0.56, hgLen), gripMat, [0, 0.002, hgZ]);
      this.addPart(new THREE.BoxGeometry(width * 0.78, height * 0.36, hgLen * 0.88), woodDark, [0, 0.032, hgZ]);
      // Rear walnut stock stub extending toward camera shoulder
      this.addPart(new THREE.BoxGeometry(width * 0.82, height * 0.82, 0.16), gripMat, [0, -0.004, 0.14], [-0.05, 0, 0]);
      this.addPart(new THREE.BoxGeometry(width * 0.85, 0.011, 0.14), woodDark, [0, 0.022, 0.14], [-0.05, 0, 0]);
      // Subtle brass/steel retaining barrel bands
      this.addPart(new THREE.BoxGeometry(width + 0.012, height * 0.62, 0.014), alloyMid, [0, 0.012, hgZ - hgLen * 0.44]);
      this.addPart(new THREE.BoxGeometry(width + 0.012, height * 0.62, 0.014), alloyMid, [0, 0.012, hgZ + hgLen * 0.44]);
      // Subtle gunmetal dust-cover rib + charging handle knob
      this.addPart(new THREE.BoxGeometry(0.018, 0.01, 0.014), trimLight, [width * 0.56, 0.022, -0.03]);
    } else {
      // Signature subtle side accent strip (tactical / compact)
      this.addPart(
        new THREE.BoxGeometry(width + 0.005, isCompact ? 0.006 : 0.009, len * 0.56),
        isPhantom ? opticGlow : accentGlow,
        [0, 0.026 * hScale, -0.08],
      );
    }

    // Barrel / suppressor
    if (isPhantom) {
      this.addPart(
        new THREE.CylinderGeometry(0.017 * wScale, 0.017 * wScale, 0.24 * lScale, 12),
        alloyMid,
        [0, 0.02 * hScale, -0.34 * lScale],
        [Math.PI / 2, 0, 0],
      );
      if (isCyber) {
        this.addPart(new THREE.BoxGeometry(0.024, 0.006, 0.18), accentGlow, [0, 0.034, -0.33]);
      }
      this.muzzleAnchor.position.set(0, 0.02 * hScale, -0.47 * lScale);
    } else if (isOdin) {
      this.addPart(new THREE.BoxGeometry(0.064 * wScale, 0.05 * hScale, 0.24 * lScale), alloyMid, [0, 0.018, -0.35 * lScale]);
      this.addPart(
        new THREE.CylinderGeometry(0.014 * wScale, 0.014 * wScale, 0.28 * lScale, 10),
        trimLight,
        [-0.014 * wScale, 0.018, -0.42 * lScale],
        [Math.PI / 2, 0, 0],
      );
      this.addPart(
        new THREE.CylinderGeometry(0.014 * wScale, 0.014 * wScale, 0.28 * lScale, 10),
        trimLight,
        [0.014 * wScale, 0.018, -0.42 * lScale],
        [Math.PI / 2, 0, 0],
      );
      // Heavy box magazine
      this.addPart(new THREE.BoxGeometry(0.11 * wScale, 0.095 * hScale, 0.11 * lScale), isWood ? woodDark : gripMat, [0, -0.07 * hScale, -0.14]);
      this.muzzleAnchor.position.set(0, 0.018, -0.57 * lScale);
    } else {
      const bLen = (isSmg ? 0.16 : isGuardian ? 0.34 : 0.24) * lScale;
      const bZ = -len * 0.5 - bLen * 0.45 - 0.04;
      this.addPart(
        new THREE.CylinderGeometry(0.011 * wScale, 0.013 * wScale, bLen, 10),
        trimLight,
        [0, 0.022 * hScale, bZ],
        [Math.PI / 2, 0, 0],
      );
      if (isWood) {
        // Classic AK front sight hood post
        this.addPart(new THREE.BoxGeometry(0.014, 0.028, 0.016), alloyMid, [0, 0.036, bZ - bLen * 0.36]);
        this.addPart(new THREE.BoxGeometry(0.006, 0.008, 0.008), accentGlow, [0, 0.048, bZ - bLen * 0.36]);
      }
      // Muzzle flash hider
      this.addPart(
        new THREE.BoxGeometry(0.026 * wScale, 0.024 * hScale, 0.042),
        isCyber ? alloyMid : bodyDark,
        [0, 0.022 * hScale, -len * 0.5 - bLen * 0.9 - 0.04],
      );
      this.muzzleAnchor.position.set(0, 0.022 * hScale, -len * 0.5 - bLen - 0.06);
    }

    // Magazine for non-Odin
    if (!isOdin) {
      const magMat = isWood ? this.createMat('#3C2719', 0.6, 0.15) : gripMat;
      this.addPart(
        new THREE.BoxGeometry(width * 0.55, (isSmg ? 0.11 : 0.13) * hScale, isGuardian ? 0.046 : 0.056),
        magMat,
        [0, -0.075 * hScale, -0.11],
        [isWood ? -0.26 : -0.18, 0, 0],
      );
    }

    // Rear grip
    this.addPart(new THREE.BoxGeometry(0.034 * wScale, 0.098 * hScale, 0.046), gripMat, [0, -0.06 * hScale, 0.065], [0.25, 0, 0]);

    // Optic / sights adapted per visual style
    if (isCompact) {
      // Ultra-low-profile micro reflex dot for unobstructed screen real estate
      this.addPart(new THREE.BoxGeometry(0.024, 0.014, 0.044), alloyMid, [0, height * 0.52 + 0.013, -0.01]);
      this.addPart(new THREE.BoxGeometry(0.01, 0.005, 0.005), opticGlow, [0, height * 0.52 + 0.02, -0.02]);
    } else if (isCyber) {
      // Frameless twin-strut cyber holographic projection optic
      const baseY = height * 0.52 + 0.018;
      this.addPart(new THREE.BoxGeometry(0.036, 0.01, 0.068), alloyMid, [0, baseY - 0.002, -0.01]);
      this.addPart(new THREE.BoxGeometry(0.005, 0.024, 0.046), bodyDark, [-0.016, baseY + 0.012, -0.012], [0, 0, -0.18]);
      this.addPart(new THREE.BoxGeometry(0.005, 0.024, 0.046), bodyDark, [0.016, baseY + 0.012, -0.012], [0, 0, 0.18]);
      this.addPart(new THREE.BoxGeometry(0.018, 0.006, 0.004), opticGlow, [0, baseY + 0.016, -0.022]);
      this.addPart(new THREE.BoxGeometry(0.028, 0.004, 0.004), secondaryGlow, [0, baseY + 0.007, -0.022]);
    } else if (isWood) {
      // Low iron-sight rear leaf block + subtle warm amber bead
      this.addPart(new THREE.BoxGeometry(0.026, 0.015, 0.042), alloyMid, [0, height * 0.52 + 0.014, -0.015]);
      this.addPart(new THREE.BoxGeometry(0.012, 0.006, 0.005), opticGlow, [0, height * 0.52 + 0.022, -0.025]);
    } else {
      // Classic compact holographic reflex optic
      this.addPart(new THREE.BoxGeometry(0.034, 0.026, 0.062), bodyDark, [0, height * 0.52 + 0.022, -0.01]);
      this.addPart(new THREE.BoxGeometry(0.016, 0.008, 0.006), opticGlow, [0, height * 0.52 + 0.032, -0.025]);
    }
  }
}

interface MuzzleFlashProfile {
  scale: number;
  opacity: number;
  duration: number;
  color: string;
}

function getMuzzleFlashProfile(weaponKey: string): MuzzleFlashProfile {
  switch (weaponKey) {
    case 'phantom':
      // Compact, muted suppressed puff
      return { scale: 0.085, opacity: 0.42, duration: 0.028, color: '#E2F1FF' };
    case 'operator':
      return { scale: 0.28, opacity: 0.98, duration: 0.044, color: '#FFD97D' };
    case 'marshal':
      return { scale: 0.22, opacity: 0.92, duration: 0.04, color: '#FFE08A' };
    case 'sheriff':
      return { scale: 0.2, opacity: 0.92, duration: 0.038, color: '#FFCF70' };
    case 'odin':
      return { scale: 0.19, opacity: 0.88, duration: 0.036, color: '#FFD57A' };
    case 'guardian':
      return { scale: 0.175, opacity: 0.86, duration: 0.036, color: '#FFE294' };
    case 'stinger':
      return { scale: 0.125, opacity: 0.72, duration: 0.032, color: '#FFE8A8' };
    default:
      return { scale: 0.165, opacity: 0.85, duration: 0.036, color: '#FFE08E' };
  }
}

let cachedMuzzleFlashTexture: THREE.CanvasTexture | null | undefined;

function getCachedMuzzleFlashTexture(): THREE.CanvasTexture | null {
  if (cachedMuzzleFlashTexture !== undefined) return cachedMuzzleFlashTexture;
  if (typeof document === 'undefined') {
    cachedMuzzleFlashTexture = null;
    return null;
  }

  const size = 128;
  const half = size * 0.5;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    cachedMuzzleFlashTexture = null;
    return null;
  }

  ctx.clearRect(0, 0, size, size);

  // Soft outer radial bloom
  const halo = ctx.createRadialGradient(half, half, 2, half, half, half * 0.92);
  halo.addColorStop(0, 'rgba(255, 255, 255, 1)');
  halo.addColorStop(0.2, 'rgba(255, 240, 195, 0.85)');
  halo.addColorStop(0.5, 'rgba(255, 196, 92, 0.24)');
  halo.addColorStop(1, 'rgba(255, 160, 40, 0)');
  ctx.fillStyle = halo;
  ctx.fillRect(0, 0, size, size);

  // Draw 4 primary + 4 secondary glowing diamond spikes
  const drawSpike = (angle: number, length: number, width: number, alpha: number): void => {
    ctx.save();
    ctx.translate(half, half);
    ctx.rotate(angle);
    const grad = ctx.createLinearGradient(-length, 0, length, 0);
    grad.addColorStop(0, 'rgba(255, 210, 120, 0)');
    grad.addColorStop(0.32, `rgba(255, 236, 180, ${alpha * 0.65})`);
    grad.addColorStop(0.5, `rgba(255, 255, 255, ${alpha})`);
    grad.addColorStop(0.68, `rgba(255, 236, 180, ${alpha * 0.65})`);
    grad.addColorStop(1, 'rgba(255, 210, 120, 0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(-length, 0);
    ctx.quadraticCurveTo(0, -width, length, 0);
    ctx.quadraticCurveTo(0, width, -length, 0);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  };

  drawSpike(0, half * 0.96, half * 0.16, 0.96);
  drawSpike(Math.PI * 0.5, half * 0.96, half * 0.16, 0.96);
  drawSpike(Math.PI * 0.25, half * 0.68, half * 0.11, 0.72);
  drawSpike(Math.PI * 0.75, half * 0.68, half * 0.11, 0.72);

  // White-hot core diamond
  const core = ctx.createRadialGradient(half, half, 0, half, half, half * 0.28);
  core.addColorStop(0, 'rgba(255, 255, 255, 1)');
  core.addColorStop(0.65, 'rgba(255, 250, 230, 0.8)');
  core.addColorStop(1, 'rgba(255, 230, 160, 0)');
  ctx.fillStyle = core;
  ctx.beginPath();
  ctx.arc(half, half, half * 0.28, 0, Math.PI * 2);
  ctx.fill();

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.needsUpdate = true;
  cachedMuzzleFlashTexture = texture;
  return texture;
}

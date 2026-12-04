import * as THREE from 'three';
import type { WeaponId, WeaponSpec } from '../core/types';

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
 * Supports rifle/smg/lmg, sniper, sheriff pistol, and tactical karambit silhouettes.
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
  private ownedGeometries: THREE.BufferGeometry[] = [];
  private ownedMaterials: THREE.Material[] = [];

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
    if (key === this.currentKey) return;
    this.currentKey = key;
    this.rebuildModel(slot, weapon.id);
    this.triggerEquip();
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

    // Inspect rotation
    let inspectYaw = 0;
    let inspectRoll = 0;
    let inspectX = 0;
    let inspectY = 0;
    if (this.inspectTimer > 0) {
      this.inspectTimer = Math.max(0, this.inspectTimer - clampedDt);
      const u = 1 - this.inspectTimer / this.inspectDuration;
      const env = Math.sin(u * Math.PI);
      inspectYaw = sideSign * env * (this.currentKey === 'melee' ? 2.4 : 0.78);
      inspectRoll = sideSign * Math.sin(u * Math.PI * 2) * 0.28;
      inspectX = -sideSign * env * 0.08;
      inspectY = env * 0.035;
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

    // Base anchor offsets
    const baseX = (this.currentKey === 'melee' ? 0.24 : 0.255) * sideSign * (1 - this.smoothAds * 0.55);
    const baseY = (this.currentKey === 'melee' ? -0.22 : -0.205) + this.smoothAds * 0.055;
    const baseZ = (this.currentKey === 'melee' ? -0.44 : -0.46) + this.smoothAds * 0.06;

    this.animPivot.position.set(
      baseX + bobX + inspectX + slashX,
      baseY + bobY + equipDropY + inspectY + reloadY,
      baseZ + this.recoilZ + slashZ,
    );

    this.animPivot.rotation.set(
      this.recoilPitch + equipPitch + reloadPitch,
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
    this.muzzleFlashMat.color.set(profile.color);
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
      if (child === this.muzzleAnchor) {
        this.modelHolder.remove(child);
        continue;
      }
      this.modelHolder.remove(child);
    }
    for (const g of this.ownedGeometries) g.dispose();
    for (const m of this.ownedMaterials) m.dispose();
    this.ownedGeometries = [];
    this.ownedMaterials = [];
    this.modelHolder.add(this.muzzleAnchor);
  }

  private addPart(
    geo: THREE.BufferGeometry,
    mat: THREE.Material,
    pos: [number, number, number],
    rot?: [number, number, number],
  ): THREE.Mesh {
    this.ownedGeometries.push(geo);
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(pos[0], pos[1], pos[2]);
    if (rot) mesh.rotation.set(rot[0], rot[1], rot[2]);
    this.modelHolder.add(mesh);
    return mesh;
  }

  private createMat(color: string, roughness: number, metalness: number, emissive?: string): THREE.MeshStandardMaterial {
    const mat = new THREE.MeshStandardMaterial({
      color: new THREE.Color(color),
      roughness,
      metalness,
      emissive: emissive ? new THREE.Color(emissive) : new THREE.Color('#000000'),
      emissiveIntensity: emissive ? 0.85 : 0,
    });
    this.ownedMaterials.push(mat);
    return mat;
  }

  private rebuildModel(slot: WeaponSlot, weaponId: WeaponId): void {
    this.clearModel();

    // Balanced gunmetal values tuned for no-envmap PBR so silhouettes stay crisp against dark walls
    const bodyDark = this.createMat('#2A3440', 0.44, 0.24);
    const alloyMid = this.createMat('#4D5C6E', 0.34, 0.34);
    const trimLight = this.createMat('#A9B8C8', 0.26, 0.42);
    const gripMat = this.createMat('#1A2129', 0.78, 0.06);
    const accentGlow = this.createMat('#FF4655', 0.25, 0.2, '#FF4655');
    const opticGlow = this.createMat('#00E5D0', 0.2, 0.1, '#00B9AA');

    if (slot === 'melee') {
      // Tactical curved karambit silhouette
      this.addPart(new THREE.BoxGeometry(0.022, 0.032, 0.13), gripMat, [0, -0.01, 0.02], [0.22, -0.32, 0.18]);
      this.addPart(
        new THREE.TorusGeometry(0.022, 0.006, 8, 18),
        alloyMid,
        [0.02, -0.028, 0.088],
        [0, Math.PI / 2 - 0.32, 0],
      );
      // Curved blade segments
      this.addPart(new THREE.BoxGeometry(0.007, 0.03, 0.11), trimLight, [-0.024, 0.014, -0.065], [0.42, -0.35, 0.14]);
      this.addPart(new THREE.BoxGeometry(0.006, 0.022, 0.09), trimLight, [-0.048, 0.055, -0.14], [0.92, -0.4, 0.1]);
      this.addPart(new THREE.BoxGeometry(0.008, 0.005, 0.095), opticGlow, [-0.023, 0.029, -0.065], [0.42, -0.35, 0.14]);
      this.muzzleAnchor.position.set(-0.04, 0.04, -0.18);
      return;
    }

    if (slot === 'secondary' || weaponId === 'sheriff') {
      // Compact heavy revolver (Sheriff)
      this.addPart(new THREE.BoxGeometry(0.044, 0.062, 0.24), bodyDark, [0, 0.015, -0.08]);
      this.addPart(new THREE.BoxGeometry(0.038, 0.022, 0.26), alloyMid, [0, 0.048, -0.1]);
      this.addPart(
        new THREE.CylinderGeometry(0.029, 0.029, 0.072, 12),
        trimLight,
        [0, 0.018, -0.03],
        [Math.PI / 2, 0, 0],
      );
      this.addPart(
        new THREE.CylinderGeometry(0.012, 0.012, 0.17, 10),
        bodyDark,
        [0, 0.036, -0.22],
        [Math.PI / 2, 0, 0],
      );
      this.addPart(new THREE.BoxGeometry(0.036, 0.11, 0.048), gripMat, [0, -0.055, 0.03], [0.28, 0, 0]);
      this.addPart(new THREE.BoxGeometry(0.008, 0.012, 0.012), accentGlow, [0, 0.062, -0.21]);
      this.muzzleAnchor.position.set(0, 0.036, -0.32);
      return;
    }

    if (weaponId === 'marshal' || weaponId === 'operator') {
      const isOp = weaponId === 'operator';
      const receiverW = isOp ? 0.064 : 0.048;
      const receiverH = isOp ? 0.078 : 0.06;
      const barrelLen = isOp ? 0.56 : 0.48;

      this.addPart(new THREE.BoxGeometry(receiverW, receiverH, 0.34), bodyDark, [0, 0.005, -0.06]);
      this.addPart(new THREE.BoxGeometry(receiverW * 0.85, 0.032, 0.24), alloyMid, [0, 0.032, -0.12]);
      // Precision barrel
      this.addPart(
        new THREE.CylinderGeometry(isOp ? 0.015 : 0.011, isOp ? 0.018 : 0.013, barrelLen, 10),
        alloyMid,
        [0, 0.025, -0.36],
        [Math.PI / 2, 0, 0],
      );
      if (isOp) {
        // Heavy muzzle brake + side accent rails
        this.addPart(new THREE.BoxGeometry(0.042, 0.036, 0.075), bodyDark, [0, 0.025, -0.64]);
        this.addPart(new THREE.BoxGeometry(0.07, 0.01, 0.22), accentGlow, [0, 0.02, -0.14]);
      } else {
        this.addPart(new THREE.BoxGeometry(0.054, 0.008, 0.2), opticGlow, [0, 0.018, -0.14]);
      }
      // Elevated scope tube + mount rings
      this.addPart(new THREE.BoxGeometry(0.018, 0.036, 0.02), gripMat, [0, 0.06, -0.02]);
      this.addPart(new THREE.BoxGeometry(0.018, 0.036, 0.02), gripMat, [0, 0.06, -0.14]);
      this.addPart(
        new THREE.CylinderGeometry(0.024, 0.021, 0.24, 14),
        bodyDark,
        [0, 0.088, -0.08],
        [Math.PI / 2, 0, 0],
      );
      this.addPart(
        new THREE.CylinderGeometry(0.028, 0.024, 0.05, 14),
        trimLight,
        [0, 0.088, -0.21],
        [Math.PI / 2, 0, 0],
      );
      this.addPart(new THREE.BoxGeometry(0.038, 0.1, 0.048), gripMat, [0, -0.065, 0.06], [0.22, 0, 0]);
      this.muzzleAnchor.position.set(0, 0.025, -0.68);
      return;
    }

    // Rifles, SMG, LMG
    const isPhantom = weaponId === 'phantom';
    const isSmg = weaponId === 'stinger';
    const isOdin = weaponId === 'odin';
    const isGuardian = weaponId === 'guardian';

    const width = isOdin ? 0.082 : isSmg ? 0.048 : 0.056;
    const height = isOdin ? 0.086 : isSmg ? 0.058 : 0.068;
    const len = isSmg ? 0.28 : isGuardian ? 0.38 : isOdin ? 0.42 : 0.34;

    // Main receiver & upper shroud
    this.addPart(new THREE.BoxGeometry(width, height, len), bodyDark, [0, 0.01, -0.06]);
    this.addPart(new THREE.BoxGeometry(width * 0.82, 0.024, len * 0.88), alloyMid, [0, height * 0.52, -0.09]);
    // Signature subtle side accent strip
    this.addPart(
      new THREE.BoxGeometry(width + 0.005, 0.009, len * 0.56),
      isPhantom ? opticGlow : accentGlow,
      [0, 0.026, -0.08],
    );

    // Barrel / suppressor
    if (isPhantom) {
      this.addPart(
        new THREE.CylinderGeometry(0.017, 0.017, 0.24, 12),
        alloyMid,
        [0, 0.02, -0.34],
        [Math.PI / 2, 0, 0],
      );
      this.muzzleAnchor.position.set(0, 0.02, -0.47);
    } else if (isOdin) {
      this.addPart(new THREE.BoxGeometry(0.064, 0.05, 0.24), alloyMid, [0, 0.018, -0.35]);
      this.addPart(
        new THREE.CylinderGeometry(0.014, 0.014, 0.28, 10),
        trimLight,
        [-0.014, 0.018, -0.42],
        [Math.PI / 2, 0, 0],
      );
      this.addPart(
        new THREE.CylinderGeometry(0.014, 0.014, 0.28, 10),
        trimLight,
        [0.014, 0.018, -0.42],
        [Math.PI / 2, 0, 0],
      );
      // Heavy box magazine
      this.addPart(new THREE.BoxGeometry(0.11, 0.095, 0.11), gripMat, [0, -0.07, -0.14]);
      this.muzzleAnchor.position.set(0, 0.018, -0.57);
    } else {
      const bLen = isSmg ? 0.16 : isGuardian ? 0.34 : 0.24;
      this.addPart(
        new THREE.CylinderGeometry(0.011, 0.013, bLen, 10),
        trimLight,
        [0, 0.022, -len * 0.5 - bLen * 0.45 - 0.04],
        [Math.PI / 2, 0, 0],
      );
      // Muzzle flash hider
      this.addPart(
        new THREE.BoxGeometry(0.026, 0.024, 0.042),
        bodyDark,
        [0, 0.022, -len * 0.5 - bLen * 0.9 - 0.04],
      );
      this.muzzleAnchor.position.set(0, 0.022, -len * 0.5 - bLen - 0.06);
    }

    // Magazine for non-Odin
    if (!isOdin) {
      this.addPart(
        new THREE.BoxGeometry(width * 0.55, isSmg ? 0.11 : 0.13, isGuardian ? 0.046 : 0.056),
        gripMat,
        [0, -0.075, -0.11],
        [-0.18, 0, 0],
      );
    }

    // Rear grip
    this.addPart(new THREE.BoxGeometry(0.034, 0.098, 0.046), gripMat, [0, -0.06, 0.065], [0.25, 0, 0]);

    // Compact holographic reflex optic
    this.addPart(new THREE.BoxGeometry(0.034, 0.026, 0.062), bodyDark, [0, height * 0.52 + 0.022, -0.01]);
    this.addPart(new THREE.BoxGeometry(0.016, 0.008, 0.006), opticGlow, [0, height * 0.52 + 0.032, -0.025]);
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

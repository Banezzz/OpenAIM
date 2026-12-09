import * as THREE from 'three';
import type { DecalConfig } from '../core/types';

interface PooledTracer {
  mesh: THREE.Mesh;
  material: THREE.MeshBasicMaterial;
  active: boolean;
  seq: number;
  age: number;
  life: number;
  length: number;
}

interface PooledParticle {
  mesh: THREE.Mesh;
  material: THREE.MeshBasicMaterial;
  velocity: THREE.Vector3;
  spin: THREE.Vector3;
  baseScale: number;
  gravity: number;
  drag: number;
  peakOpacity: number;
  isSpark: boolean;
  active: boolean;
  seq: number;
  age: number;
  life: number;
}

interface PooledRing {
  mesh: THREE.Mesh;
  material: THREE.MeshBasicMaterial;
  startScale: number;
  endScale: number;
  peakOpacity: number;
  active: boolean;
  seq: number;
  age: number;
  life: number;
}

interface PooledDecal {
  mesh: THREE.Mesh;
  material: THREE.MeshBasicMaterial;
  active: boolean;
  seq: number;
  age: number;
  life: number;
}

interface PooledScatterMarker {
  mesh: THREE.Mesh;
  halo: THREE.Mesh;
  coreMat: THREE.MeshBasicMaterial;
  haloMat: THREE.MeshBasicMaterial;
  active: boolean;
  isHit: boolean;
  isHeadshot: boolean;
}

export interface ScatterCloudStats {
  total: number;
  hits: number;
  misses: number;
  visible: boolean;
}

const MAX_TRACERS = 24;
const MAX_PARTICLES = 96;
const MAX_RINGS = 12;
const MAX_DECALS = 64;
export const MAX_SCATTER_POINTS = 180;

const UP_AXIS = new THREE.Vector3(0, 1, 0);
const Z_AXIS = new THREE.Vector3(0, 0, 1);
const PLAYER_EYE_REF = new THREE.Vector3(0, 1.58, 0);

/**
 * Pooled auto-expiring visual effects: bullet tracers, kill burst particles,
 * headshot pop rings, and 3D impact decals. Zero per-shot allocations or disposals.
 */
export class EffectsManager {
  public readonly group = new THREE.Group();

  private readonly tracerGeo: THREE.CylinderGeometry;
  private readonly particleTetraGeo: THREE.TetrahedronGeometry;
  private readonly particleBoxGeo: THREE.BoxGeometry;
  private readonly particleSparkGeo: THREE.BoxGeometry;
  private readonly ringGeo: THREE.RingGeometry;
  private readonly decalGeo: THREE.PlaneGeometry;
  private readonly decalTexture: THREE.CanvasTexture | null;
  private readonly scatterGroup = new THREE.Group();
  private readonly scatterCoreGeo: THREE.SphereGeometry;
  private readonly scatterHaloGeo: THREE.SphereGeometry;

  private readonly tracerPool: PooledTracer[] = [];
  private readonly particlePool: PooledParticle[] = [];
  private readonly ringPool: PooledRing[] = [];
  private readonly decalPool: PooledDecal[] = [];
  private readonly scatterPool: PooledScatterMarker[] = [];
  private scatterCount = 0;
  private scatterWriteIdx = 0;
  private scatterHits = 0;
  private scatterMisses = 0;
  private scatterVisible = false;
  private nextSeq = 1;
  private disposed = false;

  private readonly tmpDir = new THREE.Vector3();
  private readonly tmpMid = new THREE.Vector3();
  private readonly tmpNormal = new THREE.Vector3();
  private readonly tmpQuat = new THREE.Quaternion();
  private readonly tmpBaseColor = new THREE.Color();
  private readonly tmpBrightColor = new THREE.Color();
  private readonly tmpWhite = new THREE.Color('#FFFFFF');
  private readonly tmpGoldWarm = new THREE.Color('#FFE066');
  private readonly tmpGoldHot = new THREE.Color('#FFF3B0');
  private readonly tmpCyanSpark = new THREE.Color('#67E8F9');

  constructor() {
    this.group.name = 'effects-group';
    this.tracerGeo = new THREE.CylinderGeometry(0.0085, 0.0045, 1, 6, 1, true);
    this.particleTetraGeo = new THREE.TetrahedronGeometry(0.055, 0);
    this.particleBoxGeo = new THREE.BoxGeometry(0.06, 0.06, 0.06);
    this.particleSparkGeo = new THREE.BoxGeometry(0.02, 0.14, 0.02);
    this.ringGeo = new THREE.RingGeometry(0.72, 1.0, 28);
    this.decalGeo = new THREE.PlaneGeometry(1, 1);
    this.decalTexture = createDecalTexture();
    this.scatterCoreGeo = new THREE.SphereGeometry(1, 12, 10);
    this.scatterHaloGeo = new THREE.SphereGeometry(1.48, 12, 10);
    this.scatterGroup.name = 'scatter-cloud-group';
    this.scatterGroup.visible = false;
    this.group.add(this.scatterGroup);

    // Pre-allocate tracer pool
    for (let i = 0; i < MAX_TRACERS; i++) {
      const material = new THREE.MeshBasicMaterial({
        color: '#FFE6A3',
        transparent: true,
        opacity: 0,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      });
      const mesh = new THREE.Mesh(this.tracerGeo, material);
      mesh.visible = false;
      mesh.renderOrder = 4;
      this.group.add(mesh);
      this.tracerPool.push({
        mesh,
        material,
        active: false,
        seq: 0,
        age: 0,
        life: 0.085,
        length: 1,
      });
    }

    // Pre-allocate particle pool
    for (let i = 0; i < MAX_PARTICLES; i++) {
      const material = new THREE.MeshBasicMaterial({
        color: '#FFFFFF',
        transparent: true,
        opacity: 0,
        depthWrite: false,
      });
      const mesh = new THREE.Mesh(i % 2 === 0 ? this.particleTetraGeo : this.particleBoxGeo, material);
      mesh.visible = false;
      this.group.add(mesh);
      this.particlePool.push({
        mesh,
        material,
        velocity: new THREE.Vector3(),
        spin: new THREE.Vector3(),
        baseScale: 1,
        gravity: 9.5,
        drag: 3.6,
        peakOpacity: 0.96,
        isSpark: false,
        active: false,
        seq: 0,
        age: 0,
        life: 0.3,
      });
    }

    // Pre-allocate headshot expanding ring pool
    for (let i = 0; i < MAX_RINGS; i++) {
      const material = new THREE.MeshBasicMaterial({
        color: '#FFF2B2',
        transparent: true,
        opacity: 0,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
      });
      const mesh = new THREE.Mesh(this.ringGeo, material);
      mesh.visible = false;
      mesh.renderOrder = 5;
      this.group.add(mesh);
      this.ringPool.push({
        mesh,
        material,
        startScale: 0.08,
        endScale: 0.48,
        peakOpacity: 0.92,
        active: false,
        seq: 0,
        age: 0,
        life: 0.18,
      });
    }

    // Pre-allocate impact decal pool
    for (let i = 0; i < MAX_DECALS; i++) {
      const material = new THREE.MeshBasicMaterial({
        color: '#FFFFFF',
        map: this.decalTexture,
        transparent: true,
        opacity: 0,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -2,
        side: THREE.DoubleSide,
      });
      const mesh = new THREE.Mesh(this.decalGeo, material);
      mesh.visible = false;
      mesh.renderOrder = 3;
      this.group.add(mesh);
      this.decalPool.push({
        mesh,
        material,
        active: false,
        seq: 0,
        age: 0,
        life: 1,
      });
    }

    // Pre-allocate post-run 3D world-space hit/miss scatter cloud pool
    for (let i = 0; i < MAX_SCATTER_POINTS; i++) {
      const coreMat = new THREE.MeshBasicMaterial({
        color: '#2DD4BF',
        transparent: true,
        opacity: 0.94,
        depthWrite: true,
        polygonOffset: true,
        polygonOffsetFactor: -3,
      });
      const haloMat = new THREE.MeshBasicMaterial({
        color: '#5EEAD4',
        transparent: true,
        opacity: 0.34,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      });
      const mesh = new THREE.Mesh(this.scatterCoreGeo, coreMat);
      const halo = new THREE.Mesh(this.scatterHaloGeo, haloMat);
      mesh.visible = false;
      halo.visible = false;
      mesh.renderOrder = 6;
      halo.renderOrder = 5;
      this.scatterGroup.add(mesh, halo);
      this.scatterPool.push({
        mesh,
        halo,
        coreMat,
        haloMat,
        active: false,
        isHit: false,
        isHeadshot: false,
      });
    }
  }

  public spawnTracer(start: THREE.Vector3, end: THREE.Vector3, colorHex = '#FFE6A3'): void {
    if (this.disposed || this.tracerPool.length === 0) return;
    this.tmpDir.subVectors(end, start);
    const dist = this.tmpDir.length();
    if (dist < 0.25) return;

    const slot = acquireSlot(this.tracerPool);

    // Offset slightly ahead of muzzle so tracer never clips near plane awkwardly
    const startTrim = Math.min(0.35, dist * 0.12);
    const effectiveLen = Math.max(0.15, dist - startTrim);
    this.tmpDir.normalize();
    this.tmpMid.copy(start).addScaledVector(this.tmpDir, startTrim + effectiveLen * 0.5);

    slot.material.color.set(colorHex);
    slot.material.opacity = 0.88;
    slot.mesh.position.copy(this.tmpMid);
    this.tmpQuat.setFromUnitVectors(UP_AXIS, this.tmpDir);
    slot.mesh.quaternion.copy(this.tmpQuat);
    slot.mesh.scale.set(1, effectiveLen, 1);
    slot.mesh.visible = true;
    slot.active = true;
    slot.seq = this.nextSeq++;
    slot.age = 0;
    slot.life = 0.085;
    slot.length = effectiveLen;
  }

  public spawnKillBurst(
    position: THREE.Vector3,
    colorHex: string,
    count = 12,
    isHeadshot = false,
  ): void {
    if (this.disposed || this.particlePool.length === 0) return;
    this.tmpBaseColor.set(colorHex);
    this.tmpBrightColor.copy(this.tmpBaseColor).lerp(this.tmpWhite, 0.45);

    for (let i = 0; i < count; i++) {
      const slot = acquireSlot(this.particlePool);

      const theta = Math.random() * Math.PI * 2;
      const phi = Math.acos(2 * Math.random() - 1);
      const speed = (isHeadshot ? 3.0 : 2.4) + Math.random() * (isHeadshot ? 4.8 : 4.2);
      slot.velocity.set(
        Math.sin(phi) * Math.cos(theta) * speed,
        Math.cos(phi) * speed * 0.85 + 1.1,
        Math.sin(phi) * Math.sin(theta) * speed,
      );
      slot.spin.set(
        (Math.random() - 0.5) * 14,
        (Math.random() - 0.5) * 14,
        (Math.random() - 0.5) * 14,
      );

      if (isHeadshot && i % 4 === 0) {
        slot.material.color.copy(this.tmpGoldWarm);
      } else if (isHeadshot && i % 5 === 0) {
        slot.material.color.copy(this.tmpCyanSpark);
      } else {
        slot.material.color.copy(i % 3 === 0 ? this.tmpBrightColor : this.tmpBaseColor);
      }
      slot.material.blending = THREE.NormalBlending;
      slot.material.opacity = 0.96;

      slot.mesh.geometry = i % 2 === 0 ? this.particleTetraGeo : this.particleBoxGeo;
      slot.mesh.position.copy(position);
      const baseScale = 0.7 + Math.random() * 0.85;
      slot.mesh.scale.setScalar(baseScale);
      slot.mesh.rotation.set(Math.random() * 3, Math.random() * 3, Math.random() * 3);
      slot.mesh.renderOrder = 0;
      slot.mesh.visible = true;

      slot.baseScale = baseScale;
      slot.gravity = 9.5;
      slot.drag = 3.6;
      slot.peakOpacity = 0.96;
      slot.isSpark = false;
      slot.active = true;
      slot.seq = this.nextSeq++;
      slot.age = 0;
      slot.life = 0.28 + Math.random() * 0.09;
    }

    if (isHeadshot) {
      // High-velocity warm gold & cyan micro-sparks
      const sparkCount = Math.min(8, Math.max(5, Math.round(count * 0.55)));
      for (let i = 0; i < sparkCount; i++) {
        const slot = acquireSlot(this.particlePool);
        const theta = Math.random() * Math.PI * 2;
        const phi = Math.acos(2 * Math.random() - 1);
        const speed = 5.4 + Math.random() * 4.6;
        slot.velocity.set(
          Math.sin(phi) * Math.cos(theta) * speed,
          Math.cos(phi) * speed * 0.85 + 1.4,
          Math.sin(phi) * Math.sin(theta) * speed,
        );
        slot.spin.set(0, 0, 0);

        slot.material.color.copy(
          i % 3 === 0 ? this.tmpCyanSpark : i % 2 === 0 ? this.tmpGoldHot : this.tmpGoldWarm,
        );
        slot.material.blending = THREE.AdditiveBlending;
        slot.material.opacity = 1;

        slot.mesh.geometry = this.particleSparkGeo;
        slot.mesh.position.copy(position);
        this.tmpDir.copy(slot.velocity).normalize();
        if (this.tmpDir.y < -0.9999) {
          slot.mesh.quaternion.set(1, 0, 0, 0);
        } else {
          this.tmpQuat.setFromUnitVectors(UP_AXIS, this.tmpDir);
          slot.mesh.quaternion.copy(this.tmpQuat);
        }
        const baseScale = 0.85 + Math.random() * 0.7;
        slot.mesh.scale.set(baseScale * 0.75, baseScale * 1.4, baseScale * 0.75);
        slot.mesh.renderOrder = 5;
        slot.mesh.visible = true;

        slot.baseScale = baseScale;
        slot.gravity = 5.5;
        slot.drag = 5.2;
        slot.peakOpacity = 1;
        slot.isSpark = true;
        slot.active = true;
        slot.seq = this.nextSeq++;
        slot.age = 0;
        slot.life = 0.16 + Math.random() * 0.09;
      }

      // Brief expanding crisp pop ring oriented toward the shooting position
      const ring = acquireSlot(this.ringPool);
      ring.material.color.copy(this.tmpGoldHot);
      ring.material.opacity = 0.94;
      ring.mesh.position.copy(position);
      this.tmpDir.subVectors(PLAYER_EYE_REF, position);
      if (this.tmpDir.lengthSq() < 1e-4) {
        ring.mesh.quaternion.identity();
      } else {
        this.tmpDir.normalize();
        if (this.tmpDir.z < -0.9999) {
          ring.mesh.quaternion.set(0, 1, 0, 0);
        } else {
          this.tmpQuat.setFromUnitVectors(Z_AXIS, this.tmpDir);
          ring.mesh.quaternion.copy(this.tmpQuat);
        }
      }
      ring.startScale = 0.08;
      ring.endScale = 0.48;
      ring.peakOpacity = 0.94;
      ring.mesh.scale.setScalar(ring.startScale);
      ring.mesh.visible = true;
      ring.active = true;
      ring.seq = this.nextSeq++;
      ring.age = 0;
      ring.life = 0.18;
    }
  }

  public spawnDecal(position: THREE.Vector3, normal: THREE.Vector3, config: DecalConfig): void {
    if (this.disposed || this.decalPool.length === 0 || !config.enabled || config.durationSec <= 0.02) return;

    const slot = acquireSlot(this.decalPool);

    this.tmpNormal.copy(normal);
    if (this.tmpNormal.lengthSq() < 1e-5) {
      this.tmpNormal.set(0, 0, 1);
    } else {
      this.tmpNormal.normalize();
    }

    slot.material.color.set(config.color);
    slot.material.opacity = 0.92;
    slot.mesh.position.copy(position).addScaledVector(this.tmpNormal, 0.018);

    // Handle antiparallel normal (0, 0, -1) cleanly
    if (this.tmpNormal.z < -0.9999) {
      slot.mesh.quaternion.set(0, 1, 0, 0);
    } else {
      this.tmpQuat.setFromUnitVectors(Z_AXIS, this.tmpNormal);
      slot.mesh.quaternion.copy(this.tmpQuat);
    }

    const diameter = Math.max(0.06, 0.22 * config.size);
    slot.mesh.scale.set(diameter, diameter, 1);
    slot.mesh.visible = true;
    slot.active = true;
    slot.seq = this.nextSeq++;
    slot.age = 0;
    slot.life = Math.max(0.1, config.durationSec);
  }

  /**
   * Records a 3D world-space shot impact point (up to 180 points per run) for post-run 3D scatter inspection.
   */
  public recordScatterPoint(
    position: THREE.Vector3,
    isHit: boolean,
    normal?: THREE.Vector3 | null,
    isHeadshot = false,
  ): void {
    if (this.disposed || this.scatterPool.length === 0) return;

    const slot = this.scatterPool[this.scatterWriteIdx];
    this.scatterWriteIdx = (this.scatterWriteIdx + 1) % this.scatterPool.length;

    if (slot.active) {
      if (slot.isHit) {
        this.scatterHits = Math.max(0, this.scatterHits - 1);
      } else {
        this.scatterMisses = Math.max(0, this.scatterMisses - 1);
      }
    } else {
      this.scatterCount += 1;
    }

    slot.mesh.position.copy(position);
    if (normal && normal.lengthSq() > 1e-5) {
      this.tmpNormal.copy(normal).normalize();
      slot.mesh.position.addScaledVector(this.tmpNormal, 0.026);
    }
    slot.halo.position.copy(slot.mesh.position);

    const dist = Math.max(4, PLAYER_EYE_REF.distanceTo(slot.mesh.position));
    const radius = Math.max(0.052, Math.min(0.135, dist * 0.0046)) * (isHeadshot ? 1.18 : 1.0);
    slot.mesh.scale.setScalar(radius);
    slot.halo.scale.setScalar(radius);

    if (isHit) {
      slot.coreMat.color.set(isHeadshot ? '#34D399' : '#2DD4BF');
      slot.haloMat.color.set(isHeadshot ? '#A7F3D0' : '#5EEAD4');
      slot.haloMat.opacity = isHeadshot ? 0.44 : 0.34;
      this.scatterHits += 1;
    } else {
      slot.coreMat.color.set('#FF4655');
      slot.haloMat.color.set('#FB7185');
      slot.haloMat.opacity = 0.36;
      this.scatterMisses += 1;
    }

    slot.active = true;
    slot.isHit = isHit;
    slot.isHeadshot = isHeadshot;
    slot.mesh.visible = true;
    slot.halo.visible = true;
  }

  public setScatterVisible(visible: boolean): void {
    if (this.disposed) return;
    this.scatterVisible = Boolean(visible) && this.scatterCount > 0;
    this.scatterGroup.visible = this.scatterVisible;
  }

  public isScatterVisible(): boolean {
    return this.scatterVisible;
  }

  public getScatterStats(): ScatterCloudStats {
    return {
      total: this.scatterCount,
      hits: this.scatterHits,
      misses: this.scatterMisses,
      visible: this.scatterVisible,
    };
  }

  public clearScatter(): void {
    this.scatterCount = 0;
    this.scatterWriteIdx = 0;
    this.scatterHits = 0;
    this.scatterMisses = 0;
    this.scatterVisible = false;
    this.scatterGroup.visible = false;
    for (const s of this.scatterPool) {
      s.active = false;
      s.mesh.visible = false;
      s.halo.visible = false;
    }
  }

  public update(dt: number): void {
    if (dt <= 0) return;

    // Update tracers
    for (let i = 0; i < this.tracerPool.length; i++) {
      const tr = this.tracerPool[i];
      if (!tr.active) continue;
      tr.age += dt;
      if (tr.age >= tr.life) {
        tr.active = false;
        tr.mesh.visible = false;
        continue;
      }
      const t = 1 - tr.age / tr.life;
      tr.material.opacity = t * t * 0.88;
      const width = 0.45 + 0.55 * t;
      tr.mesh.scale.set(width, tr.length, width);
    }

    // Update kill burst particles & headshot sparks
    for (let i = 0; i < this.particlePool.length; i++) {
      const p = this.particlePool[i];
      if (!p.active) continue;
      p.age += dt;
      if (p.age >= p.life) {
        p.active = false;
        p.mesh.visible = false;
        continue;
      }
      const t = 1 - p.age / p.life;
      p.velocity.y -= p.gravity * dt;
      p.velocity.multiplyScalar(Math.max(0, 1 - p.drag * dt));
      p.mesh.position.addScaledVector(p.velocity, dt);
      if (p.isSpark) {
        const s = p.baseScale * (0.25 + 0.75 * t);
        p.mesh.scale.set(s * 0.65, s * (0.6 + 1.15 * t), s * 0.65);
        p.material.opacity = t * t * p.peakOpacity;
      } else {
        p.mesh.rotation.x += p.spin.x * dt;
        p.mesh.rotation.y += p.spin.y * dt;
        p.mesh.rotation.z += p.spin.z * dt;
        p.mesh.scale.setScalar(p.baseScale * (0.2 + 0.8 * t));
        p.material.opacity = t * p.peakOpacity;
      }
    }

    // Update headshot pop rings
    for (let i = 0; i < this.ringPool.length; i++) {
      const r = this.ringPool[i];
      if (!r.active) continue;
      r.age += dt;
      if (r.age >= r.life) {
        r.active = false;
        r.mesh.visible = false;
        continue;
      }
      const u = r.age / r.life;
      const easeOut = 1 - Math.pow(1 - u, 3);
      const scale = r.startScale + (r.endScale - r.startScale) * easeOut;
      r.mesh.scale.setScalar(scale);
      r.material.opacity = Math.pow(1 - u, 1.8) * r.peakOpacity;
    }

    // Update decals
    for (let i = 0; i < this.decalPool.length; i++) {
      const d = this.decalPool[i];
      if (!d.active) continue;
      d.age += dt;
      if (d.age >= d.life) {
        d.active = false;
        d.mesh.visible = false;
        continue;
      }
      const progress = d.age / d.life;
      if (progress > 0.68) {
        const fade = 1 - (progress - 0.68) / 0.32;
        d.material.opacity = Math.max(0, fade * 0.92);
      }
    }
  }

  public clear(): void {
    for (const tr of this.tracerPool) {
      tr.active = false;
      tr.mesh.visible = false;
    }
    for (const p of this.particlePool) {
      p.active = false;
      p.mesh.visible = false;
    }
    for (const r of this.ringPool) {
      r.active = false;
      r.mesh.visible = false;
    }
    for (const d of this.decalPool) {
      d.active = false;
      d.mesh.visible = false;
    }
  }

  public dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.clear();
    this.clearScatter();
    for (const tr of this.tracerPool) {
      this.group.remove(tr.mesh);
      tr.material.dispose();
    }
    for (const p of this.particlePool) {
      this.group.remove(p.mesh);
      p.material.dispose();
    }
    for (const r of this.ringPool) {
      this.group.remove(r.mesh);
      r.material.dispose();
    }
    for (const d of this.decalPool) {
      this.group.remove(d.mesh);
      d.material.dispose();
    }
    for (const s of this.scatterPool) {
      this.scatterGroup.remove(s.mesh, s.halo);
      s.coreMat.dispose();
      s.haloMat.dispose();
    }
    this.group.remove(this.scatterGroup);
    this.tracerPool.length = 0;
    this.particlePool.length = 0;
    this.ringPool.length = 0;
    this.decalPool.length = 0;
    this.scatterPool.length = 0;

    this.tracerGeo.dispose();
    this.particleTetraGeo.dispose();
    this.particleBoxGeo.dispose();
    this.particleSparkGeo.dispose();
    this.ringGeo.dispose();
    this.decalGeo.dispose();
    this.scatterCoreGeo.dispose();
    this.scatterHaloGeo.dispose();
    this.decalTexture?.dispose();
  }
}

function acquireSlot<T extends { active: boolean; seq: number }>(pool: T[]): T {
  let oldest = pool[0];
  for (let i = 0; i < pool.length; i++) {
    const entry = pool[i];
    if (!entry.active) return entry;
    if (entry.seq < oldest.seq) oldest = entry;
  }
  return oldest;
}

function createDecalTexture(): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  const half = size / 2;
  ctx.clearRect(0, 0, size, size);

  // Soft outer glow
  const grad = ctx.createRadialGradient(half, half, 4, half, half, half * 0.9);
  grad.addColorStop(0, 'rgba(255,255,255,0.95)');
  grad.addColorStop(0.22, 'rgba(255,255,255,0.55)');
  grad.addColorStop(0.55, 'rgba(255,255,255,0.12)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(half, half, half * 0.9, 0, Math.PI * 2);
  ctx.fill();

  // Crisp glowing tactical ring
  ctx.strokeStyle = 'rgba(255,255,255,0.95)';
  ctx.lineWidth = 7;
  ctx.beginPath();
  ctx.arc(half, half, half * 0.56, 0, Math.PI * 2);
  ctx.stroke();

  // Sharp core impact dot
  ctx.fillStyle = 'rgba(255,255,255,1)';
  ctx.beginPath();
  ctx.arc(half, half, half * 0.16, 0, Math.PI * 2);
  ctx.fill();

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.needsUpdate = true;
  return texture;
}

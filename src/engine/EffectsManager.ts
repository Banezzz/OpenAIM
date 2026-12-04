import * as THREE from 'three';
import type { DecalConfig } from '../core/types';

interface ActiveTracer {
  mesh: THREE.Mesh;
  material: THREE.MeshBasicMaterial;
  age: number;
  life: number;
  length: number;
}

interface ActiveParticle {
  mesh: THREE.Mesh;
  material: THREE.MeshBasicMaterial;
  velocity: THREE.Vector3;
  spin: THREE.Vector3;
  baseScale: number;
  age: number;
  life: number;
}

interface ActiveDecal {
  mesh: THREE.Mesh;
  material: THREE.MeshBasicMaterial;
  age: number;
  life: number;
}

const MAX_TRACERS = 24;
const MAX_PARTICLES = 96;
const MAX_DECALS = 64;

const UP_AXIS = new THREE.Vector3(0, 1, 0);
const Z_AXIS = new THREE.Vector3(0, 0, 1);

/**
 * Lightweight auto-expiring visual effects: bullet tracers, kill burst particles, and 3D impact decals.
 */
export class EffectsManager {
  public readonly group = new THREE.Group();

  private readonly tracerGeo: THREE.CylinderGeometry;
  private readonly particleTetraGeo: THREE.TetrahedronGeometry;
  private readonly particleBoxGeo: THREE.BoxGeometry;
  private readonly decalGeo: THREE.PlaneGeometry;
  private readonly decalTexture: THREE.CanvasTexture | null;

  private tracers: ActiveTracer[] = [];
  private particles: ActiveParticle[] = [];
  private decals: ActiveDecal[] = [];

  private readonly tmpDir = new THREE.Vector3();
  private readonly tmpMid = new THREE.Vector3();
  private readonly tmpNormal = new THREE.Vector3();
  private readonly tmpQuat = new THREE.Quaternion();

  constructor() {
    this.group.name = 'effects-group';
    this.tracerGeo = new THREE.CylinderGeometry(0.0085, 0.0045, 1, 6, 1, true);
    this.particleTetraGeo = new THREE.TetrahedronGeometry(0.055, 0);
    this.particleBoxGeo = new THREE.BoxGeometry(0.06, 0.06, 0.06);
    this.decalGeo = new THREE.PlaneGeometry(1, 1);
    this.decalTexture = createDecalTexture();
  }

  public spawnTracer(start: THREE.Vector3, end: THREE.Vector3, colorHex = '#FFE6A3'): void {
    this.tmpDir.subVectors(end, start);
    const dist = this.tmpDir.length();
    if (dist < 0.25) return;

    if (this.tracers.length >= MAX_TRACERS) {
      const oldest = this.tracers.shift();
      if (oldest) this.removeTracer(oldest);
    }

    // Offset slightly ahead of muzzle so tracer never clips near plane awkwardly
    const startTrim = Math.min(0.35, dist * 0.12);
    const effectiveLen = Math.max(0.15, dist - startTrim);
    this.tmpDir.normalize();
    this.tmpMid.copy(start).addScaledVector(this.tmpDir, startTrim + effectiveLen * 0.5);

    const material = new THREE.MeshBasicMaterial({
      color: new THREE.Color(colorHex),
      transparent: true,
      opacity: 0.88,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });

    const mesh = new THREE.Mesh(this.tracerGeo, material);
    mesh.position.copy(this.tmpMid);
    this.tmpQuat.setFromUnitVectors(UP_AXIS, this.tmpDir);
    mesh.quaternion.copy(this.tmpQuat);
    mesh.scale.set(1, effectiveLen, 1);
    mesh.renderOrder = 4;

    this.group.add(mesh);
    this.tracers.push({
      mesh,
      material,
      age: 0,
      life: 0.085,
      length: effectiveLen,
    });
  }

  public spawnKillBurst(position: THREE.Vector3, colorHex: string, count = 12): void {
    const baseColor = new THREE.Color(colorHex);
    const brightColor = baseColor.clone().lerp(new THREE.Color('#FFFFFF'), 0.45);

    for (let i = 0; i < count; i++) {
      if (this.particles.length >= MAX_PARTICLES) {
        const oldest = this.particles.shift();
        if (oldest) this.removeParticle(oldest);
      }

      const theta = Math.random() * Math.PI * 2;
      const phi = Math.acos(2 * Math.random() - 1);
      const speed = 2.4 + Math.random() * 4.2;
      const velocity = new THREE.Vector3(
        Math.sin(phi) * Math.cos(theta) * speed,
        Math.cos(phi) * speed * 0.85 + 1.1,
        Math.sin(phi) * Math.sin(theta) * speed,
      );

      const spin = new THREE.Vector3(
        (Math.random() - 0.5) * 14,
        (Math.random() - 0.5) * 14,
        (Math.random() - 0.5) * 14,
      );

      const material = new THREE.MeshBasicMaterial({
        color: i % 3 === 0 ? brightColor : baseColor,
        transparent: true,
        opacity: 0.96,
        depthWrite: false,
      });

      const geo = i % 2 === 0 ? this.particleTetraGeo : this.particleBoxGeo;
      const mesh = new THREE.Mesh(geo, material);
      mesh.position.copy(position);
      const baseScale = 0.7 + Math.random() * 0.85;
      mesh.scale.setScalar(baseScale);
      mesh.rotation.set(Math.random() * 3, Math.random() * 3, Math.random() * 3);

      this.group.add(mesh);
      this.particles.push({
        mesh,
        material,
        velocity,
        spin,
        baseScale,
        age: 0,
        life: 0.28 + Math.random() * 0.09,
      });
    }
  }

  public spawnDecal(position: THREE.Vector3, normal: THREE.Vector3, config: DecalConfig): void {
    if (!config.enabled || config.durationSec <= 0.02) return;

    if (this.decals.length >= MAX_DECALS) {
      const oldest = this.decals.shift();
      if (oldest) this.removeDecal(oldest);
    }

    this.tmpNormal.copy(normal);
    if (this.tmpNormal.lengthSq() < 1e-5) {
      this.tmpNormal.set(0, 0, 1);
    } else {
      this.tmpNormal.normalize();
    }

    const material = new THREE.MeshBasicMaterial({
      color: new THREE.Color(config.color),
      map: this.decalTexture,
      transparent: true,
      opacity: 0.92,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      side: THREE.DoubleSide,
    });

    const mesh = new THREE.Mesh(this.decalGeo, material);
    mesh.position.copy(position).addScaledVector(this.tmpNormal, 0.018);

    // Handle antiparallel normal (0, 0, -1) cleanly
    if (this.tmpNormal.z < -0.9999) {
      mesh.quaternion.set(0, 1, 0, 0);
    } else {
      this.tmpQuat.setFromUnitVectors(Z_AXIS, this.tmpNormal);
      mesh.quaternion.copy(this.tmpQuat);
    }

    const diameter = Math.max(0.06, 0.22 * config.size);
    mesh.scale.set(diameter, diameter, 1);
    mesh.renderOrder = 3;

    this.group.add(mesh);
    this.decals.push({
      mesh,
      material,
      age: 0,
      life: Math.max(0.1, config.durationSec),
    });
  }

  public update(dt: number): void {
    if (dt <= 0) return;

    // Update tracers
    for (let i = this.tracers.length - 1; i >= 0; i--) {
      const tr = this.tracers[i];
      tr.age += dt;
      if (tr.age >= tr.life) {
        this.removeTracer(tr);
        this.tracers.splice(i, 1);
        continue;
      }
      const t = 1 - tr.age / tr.life;
      tr.material.opacity = t * t * 0.88;
      const width = 0.45 + 0.55 * t;
      tr.mesh.scale.set(width, tr.length, width);
    }

    // Update kill burst particles
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.age += dt;
      if (p.age >= p.life) {
        this.removeParticle(p);
        this.particles.splice(i, 1);
        continue;
      }
      const t = 1 - p.age / p.life;
      p.velocity.y -= 9.5 * dt;
      p.velocity.multiplyScalar(Math.max(0, 1 - 3.6 * dt));
      p.mesh.position.addScaledVector(p.velocity, dt);
      p.mesh.rotation.x += p.spin.x * dt;
      p.mesh.rotation.y += p.spin.y * dt;
      p.mesh.rotation.z += p.spin.z * dt;
      p.mesh.scale.setScalar(p.baseScale * (0.2 + 0.8 * t));
      p.material.opacity = t * 0.96;
    }

    // Update decals
    for (let i = this.decals.length - 1; i >= 0; i--) {
      const d = this.decals[i];
      d.age += dt;
      if (d.age >= d.life) {
        this.removeDecal(d);
        this.decals.splice(i, 1);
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
    for (const tr of this.tracers) this.removeTracer(tr);
    for (const p of this.particles) this.removeParticle(p);
    for (const d of this.decals) this.removeDecal(d);
    this.tracers = [];
    this.particles = [];
    this.decals = [];
  }

  public dispose(): void {
    this.clear();
    this.tracerGeo.dispose();
    this.particleTetraGeo.dispose();
    this.particleBoxGeo.dispose();
    this.decalGeo.dispose();
    this.decalTexture?.dispose();
  }

  private removeTracer(tr: ActiveTracer): void {
    this.group.remove(tr.mesh);
    tr.material.dispose();
  }

  private removeParticle(p: ActiveParticle): void {
    this.group.remove(p.mesh);
    p.material.dispose();
  }

  private removeDecal(d: ActiveDecal): void {
    this.group.remove(d.mesh);
    d.material.dispose();
  }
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

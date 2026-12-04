import React, { useEffect, useRef } from 'react';
import { DEFAULT_SETTINGS } from '../../core/defaults';
import type { ScenarioConfig, SceneSettings } from '../../core/types';

export interface ScenarioPreviewCanvasProps {
  scenario: ScenarioConfig;
  sceneSettings?: SceneSettings;
  animate?: boolean; // true on hover or inside editor
  className?: string;
  height?: number;
}

interface PreviewSeed {
  xNorm: number; // -1..1
  yNorm: number; // -1..1
  phase: number;
  dir: number;
  depth: number; // 0..1
}

function hashString(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i += 1) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function createSeeds(scenario: ScenarioConfig): PreviewSeed[] {
  const count = Math.max(1, Math.min(8, scenario.targetCount || 1));
  const seedBase = hashString(`${scenario.id}:${count}:${scenario.movement}`);

  if (count === 1) {
    const startX =
      scenario.movement === 'peek' || scenario.movement === 'iso_peek'
        ? 0.22
        : 0;
    return [{ xNorm: startX, yNorm: 0.02, phase: 0.4, dir: 1, depth: 0.5 }];
  }

  if (count === 2) {
    return [
      { xNorm: -0.42, yNorm: -0.04, phase: 0.2, dir: 1, depth: 0.45 },
      { xNorm: 0.42, yNorm: 0.08, phase: 1.9, dir: -1, depth: 0.55 },
    ];
  }

  if (count === 3) {
    return [
      { xNorm: -0.45, yNorm: 0.14, phase: 0.3, dir: 1, depth: 0.45 },
      { xNorm: 0, yNorm: -0.26, phase: 2.1, dir: -1, depth: 0.6 },
      { xNorm: 0.45, yNorm: 0.12, phase: 4.0, dir: 1, depth: 0.5 },
    ];
  }

  if (count === 4) {
    return [
      { xNorm: -0.42, yNorm: -0.24, phase: 0.4, dir: 1, depth: 0.45 },
      { xNorm: 0.36, yNorm: -0.28, phase: 1.8, dir: -1, depth: 0.55 },
      { xNorm: -0.28, yNorm: 0.26, phase: 3.1, dir: -1, depth: 0.5 },
      { xNorm: 0.44, yNorm: 0.2, phase: 4.7, dir: 1, depth: 0.42 },
    ];
  }

  const seeds: PreviewSeed[] = [];
  let state = seedBase || 1337;
  const nextRand = (): number => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  };

  const cols = Math.ceil(count / 2);
  for (let i = 0; i < count; i += 1) {
    const row = i < cols ? 0 : 1;
    const col = i < cols ? i : i - cols;
    const rowLen = row === 0 ? cols : count - cols;
    const baseX = rowLen <= 1 ? 0 : ((col / (rowLen - 1)) * 2 - 1) * 0.62;
    const baseY = row === 0 ? -0.24 : 0.24;
    seeds.push({
      xNorm: baseX + (nextRand() - 0.5) * 0.2,
      yNorm: baseY + (nextRand() - 0.5) * 0.18,
      phase: nextRand() * Math.PI * 2,
      dir: i % 2 === 0 ? 1 : -1,
      depth: 0.35 + nextRand() * 0.4,
    });
  }
  return seeds;
}

function drawHexGrid(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  size: number,
  color: string,
): void {
  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = 0.8;
  const dx = size * 1.5;
  const dy = size * Math.sqrt(3);
  for (let x = -size; x < w + size; x += dx) {
    const colIdx = Math.round(x / dx);
    const yOffset = colIdx % 2 === 0 ? 0 : dy / 2;
    for (let y = -dy; y < h + dy; y += dy) {
      const cy = y + yOffset;
      ctx.beginPath();
      for (let i = 0; i < 6; i += 1) {
        const angle = (Math.PI / 3) * i;
        const px = x + size * Math.cos(angle);
        const py = cy + size * Math.sin(angle);
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.stroke();
    }
  }
  ctx.restore();
}

function drawArena(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  scenario: ScenarioConfig,
  scene: SceneSettings,
): { wallX: number; wallY: number; wallW: number; wallH: number; floorY: number } {
  const isIso = scenario.arena === 'iso_duel';
  const skyColor = isIso ? '#100B1C' : scene.skyColor;
  const wallColor = isIso ? '#22183A' : scene.wallColor;
  const floorColor = isIso ? '#171128' : scene.floorColor;
  const gridColor = isIso ? 'rgba(155, 93, 229, 0.24)' : scene.gridColor;

  // Sky / ceiling backdrop
  ctx.fillStyle = skyColor;
  ctx.fillRect(0, 0, w, h);

  // Back wall frame in clean 1-point perspective
  const wallX = w * 0.14;
  const wallY = h * 0.14;
  const wallW = w * 0.72;
  const wallH = h * 0.56;
  const floorY = wallY + wallH;

  // Side walls (slightly darker than back wall)
  ctx.fillStyle = skyColor;
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(wallX, wallY);
  ctx.lineTo(wallX, floorY);
  ctx.lineTo(0, h);
  ctx.closePath();
  ctx.fill();

  ctx.beginPath();
  ctx.moveTo(w, 0);
  ctx.lineTo(wallX + wallW, wallY);
  ctx.lineTo(wallX + wallW, floorY);
  ctx.lineTo(w, h);
  ctx.closePath();
  ctx.fill();

  // Back wall gradient
  const wallGrad = ctx.createLinearGradient(0, wallY, 0, floorY);
  wallGrad.addColorStop(0, wallColor);
  wallGrad.addColorStop(1, floorColor);
  ctx.fillStyle = wallGrad;
  ctx.fillRect(wallX, wallY, wallW, wallH);

  // Optional purple hex grid for Iso duel arena
  if (isIso) {
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, w, floorY);
    ctx.clip();
    drawHexGrid(ctx, w, floorY, Math.max(9, w * 0.042), 'rgba(155, 93, 229, 0.17)');
    ctx.restore();

    // Soft violet back glow
    const glow = ctx.createRadialGradient(w * 0.5, wallY + wallH * 0.45, 4, w * 0.5, wallY + wallH * 0.45, w * 0.42);
    glow.addColorStop(0, 'rgba(155, 93, 229, 0.25)');
    glow.addColorStop(1, 'rgba(155, 93, 229, 0)');
    ctx.fillStyle = glow;
    ctx.fillRect(wallX, wallY, wallW, wallH);
  }

  // Floor polygon
  const floorGrad = ctx.createLinearGradient(0, floorY, 0, h);
  floorGrad.addColorStop(0, floorColor);
  floorGrad.addColorStop(1, skyColor);
  ctx.fillStyle = floorGrad;
  ctx.beginPath();
  ctx.moveTo(wallX, floorY);
  ctx.lineTo(wallX + wallW, floorY);
  ctx.lineTo(w, h);
  ctx.lineTo(0, h);
  ctx.closePath();
  ctx.fill();

  // Perspective grid lines
  if (scene.showGrid || isIso) {
    ctx.save();
    ctx.strokeStyle = gridColor;
    ctx.globalAlpha = isIso ? 0.55 : 0.36;
    ctx.lineWidth = 1;

    // Wall horizontal grid
    for (let i = 1; i <= 3; i += 1) {
      const y = wallY + (wallH * i) / 4;
      ctx.beginPath();
      ctx.moveTo(wallX, y);
      ctx.lineTo(wallX + wallW, y);
      ctx.stroke();
    }
    // Wall vertical grid + converging floor lines
    const cols = 6;
    for (let i = 0; i <= cols; i += 1) {
      const t = i / cols;
      const wx = wallX + wallW * t;
      ctx.beginPath();
      ctx.moveTo(wx, wallY);
      ctx.lineTo(wx, floorY);
      ctx.stroke();

      const fx = (t - 0.5) * w * 1.45 + w * 0.5;
      ctx.beginPath();
      ctx.moveTo(wx, floorY);
      ctx.lineTo(fx, h);
      ctx.stroke();
    }
    // Floor horizontal depth lines
    for (const d of [0.22, 0.5, 0.8]) {
      const y = floorY + (h - floorY) * d;
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(w, y);
      ctx.stroke();
    }
    ctx.restore();
  }

  // Room corner seams
  ctx.save();
  ctx.strokeStyle = isIso ? 'rgba(179, 136, 255, 0.35)' : 'rgba(255, 255, 255, 0.08)';
  ctx.lineWidth = 1;
  ctx.strokeRect(wallX, wallY, wallW, wallH);
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(wallX, wallY);
  ctx.moveTo(w, 0);
  ctx.lineTo(wallX + wallW, wallY);
  ctx.moveTo(0, h);
  ctx.lineTo(wallX, floorY);
  ctx.moveTo(w, h);
  ctx.lineTo(wallX + wallW, floorY);
  ctx.stroke();
  ctx.restore();

  // Head-level accent crossline
  if (scene.showCrossLine) {
    const crossY = wallY + wallH * 0.52;
    ctx.save();
    ctx.strokeStyle = isIso ? '#9B5DE5' : scene.crossLineColor;
    ctx.globalAlpha = 0.52;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(wallX, crossY);
    ctx.lineTo(wallX + wallW, crossY);
    ctx.stroke();
    ctx.restore();
  }

  // Arena-specific architectural props behind targets
  if (scenario.arena === 'preaim_corridor') {
    // Left and right recessed corridor pillars
    ctx.save();
    ctx.fillStyle = 'rgba(10, 14, 20, 0.72)';
    ctx.fillRect(wallX, wallY, wallW * 0.16, wallH);
    ctx.fillRect(wallX + wallW * 0.84, wallY, wallW * 0.16, wallH);
    // Low mid tactical crate
    const crateW = wallW * 0.22;
    const crateH = wallH * 0.28;
    ctx.fillStyle = '#2B3744';
    ctx.fillRect(w * 0.5 - crateW / 2, floorY - crateH, crateW, crateH);
    ctx.strokeStyle = 'rgba(0, 185, 170, 0.45)';
    ctx.lineWidth = 1;
    ctx.strokeRect(w * 0.5 - crateW / 2, floorY - crateH, crateW, crateH);
    ctx.restore();
  }

  return { wallX, wallY, wallW, wallH, floorY };
}

function drawArenaForeground(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  scenario: ScenarioConfig,
  bounds: { wallX: number; wallY: number; wallW: number; wallH: number; floorY: number },
): void {
  if (scenario.arena === 'peek_corner') {
    const edgeX = w * 0.44;
    ctx.save();
    const grad = ctx.createLinearGradient(0, 0, edgeX, 0);
    grad.addColorStop(0, '#0D131A');
    grad.addColorStop(0.88, '#1E2934');
    grad.addColorStop(1, '#2D3C4B');
    ctx.fillStyle = grad;
    ctx.fillRect(0, bounds.wallY * 0.55, edgeX, h - bounds.wallY * 0.55);

    // Crisp vertical corner edge highlight
    ctx.strokeStyle = 'rgba(255, 70, 85, 0.65)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(edgeX, bounds.wallY * 0.55);
    ctx.lineTo(edgeX, h);
    ctx.stroke();

    // Subtle height marker tick on wall edge
    const tickY = bounds.wallY + bounds.wallH * 0.52;
    ctx.strokeStyle = '#00B9AA';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(edgeX - 10, tickY);
    ctx.lineTo(edgeX, tickY);
    ctx.stroke();
    ctx.restore();
  } else if (scenario.arena === 'iso_duel') {
    // Two translucent violet energy barriers
    const shieldW = bounds.wallW * 0.14;
    const shieldH = bounds.wallH * 0.66;
    const shieldY = bounds.floorY - shieldH + 4;
    ctx.save();
    for (const sx of [w * 0.29 - shieldW / 2, w * 0.71 - shieldW / 2]) {
      ctx.fillStyle = 'rgba(139, 92, 246, 0.22)';
      ctx.fillRect(sx, shieldY, shieldW, shieldH);
      ctx.strokeStyle = 'rgba(196, 181, 253, 0.65)';
      ctx.lineWidth = 1.1;
      ctx.strokeRect(sx, shieldY, shieldW, shieldH);
    }
    ctx.restore();
  }
}

function drawSphereTarget(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  radius: number,
  color: string,
  floorY: number,
): void {
  // Subtle shadow on floor
  ctx.save();
  ctx.fillStyle = 'rgba(0, 0, 0, 0.35)';
  ctx.beginPath();
  ctx.ellipse(x, floorY + 3, radius * 0.9, Math.max(1.5, radius * 0.22), 0, 0, Math.PI * 2);
  ctx.fill();

  // Radial lit orb
  const grad = ctx.createRadialGradient(
    x - radius * 0.32,
    y - radius * 0.34,
    Math.max(0.8, radius * 0.12),
    x,
    y,
    radius,
  );
  grad.addColorStop(0, '#FFFFFF');
  grad.addColorStop(0.28, color);
  grad.addColorStop(1, 'rgba(15, 18, 24, 0.85)');

  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(x, y, radius, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = 'rgba(255, 255, 255, 0.22)';
  ctx.lineWidth = 0.7;
  ctx.stroke();
  ctx.restore();
}

function drawBotTarget(
  ctx: CanvasRenderingContext2D,
  x: number,
  feetY: number,
  heightPx: number,
  scene: SceneSettings,
  headshotOnly: boolean,
): void {
  const s = heightPx / 54;
  ctx.save();

  // Floor contact shadow
  ctx.fillStyle = 'rgba(0, 0, 0, 0.42)';
  ctx.beginPath();
  ctx.ellipse(x, feetY + 1.5, 9 * s, 2.6 * s, 0, 0, Math.PI * 2);
  ctx.fill();

  const outlineColor = scene.botOutline ? scene.botOutlineColor : 'transparent';
  const outlineWidth = scene.botOutline ? Math.max(1.1, scene.botOutlineThickness * 1.35) : 0;

  const drawBodyPath = (): void => {
    // Legs
    ctx.beginPath();
    ctx.roundRect(x - 6.2 * s, feetY - 21 * s, 5.1 * s, 21 * s, 2 * s);
    ctx.roundRect(x + 1.1 * s, feetY - 21 * s, 5.1 * s, 21 * s, 2 * s);
    // Torso
    ctx.roundRect(x - 8.2 * s, feetY - 40 * s, 16.4 * s, 20.5 * s, 3.2 * s);
    // Arms
    ctx.roundRect(x - 11.4 * s, feetY - 38.5 * s, 3.2 * s, 16 * s, 1.5 * s);
    ctx.roundRect(x + 8.2 * s, feetY - 38.5 * s, 3.2 * s, 16 * s, 1.5 * s);
  };

  if (scene.botOutline) {
    ctx.strokeStyle = outlineColor;
    ctx.lineWidth = outlineWidth * 1.8;
    drawBodyPath();
    ctx.stroke();
  }

  ctx.fillStyle = '#334150';
  drawBodyPath();
  ctx.fill();

  // Tactical chest vest highlight
  ctx.fillStyle = '#475569';
  ctx.beginPath();
  ctx.roundRect(x - 5.8 * s, feetY - 37.5 * s, 11.6 * s, 12 * s, 2 * s);
  ctx.fill();

  // Head
  const headY = feetY - 46.5 * s;
  const headR = 5.2 * s;
  if (scene.botOutline) {
    ctx.beginPath();
    ctx.arc(x, headY, headR + outlineWidth * 0.75, 0, Math.PI * 2);
    ctx.fillStyle = outlineColor;
    ctx.fill();
  }
  ctx.beginPath();
  ctx.arc(x, headY, headR, 0, Math.PI * 2);
  ctx.fillStyle = headshotOnly ? scene.targetColor : '#5A6B7C';
  ctx.fill();

  // Crisp visor bar
  ctx.fillStyle = headshotOnly ? '#FFFFFF' : scene.botOutlineColor;
  ctx.fillRect(x - 3 * s, headY - 1 * s, 6 * s, 1.8 * s);
  ctx.restore();
}

function drawSchulteGrid(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  scene: SceneSettings,
  tSec: number,
): void {
  const gridSize = Math.min(w * 0.56, h * 0.68);
  const startX = (w - gridSize) / 2;
  const startY = (h - gridSize) / 2 - h * 0.03;
  const gap = 3;
  const cell = (gridSize - gap * 3) / 4;
  const order = [7, 2, 14, 0, 11, 5, 1, 9, 15, 3, 12, 6, 4, 10, 8, 13];
  const activeNum = Math.floor(tSec * 1.4) % 16;

  ctx.save();
  // Backing plate
  ctx.fillStyle = 'rgba(12, 18, 26, 0.85)';
  ctx.beginPath();
  ctx.roundRect(startX - 5, startY - 5, gridSize + 10, gridSize + 10, 6);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
  ctx.lineWidth = 1;
  ctx.stroke();

  const fontSize = Math.max(7, Math.floor(cell * 0.44));
  ctx.font = `700 ${fontSize}px ui-monospace, SFMono-Regular, Menlo, monospace`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  for (let i = 0; i < 16; i += 1) {
    const r = Math.floor(i / 4);
    const c = i % 4;
    const x = startX + c * (cell + gap);
    const y = startY + r * (cell + gap);
    const num = order[i];
    const isNext = num === activeNum;
    const isDone = num < activeNum;

    ctx.fillStyle = isNext
      ? scene.targetColor
      : isDone
        ? 'rgba(0, 185, 170, 0.22)'
        : '#1E2A36';
    ctx.beginPath();
    ctx.roundRect(x, y, cell, cell, 3);
    ctx.fill();

    ctx.strokeStyle = isNext
      ? '#FFFFFF'
      : isDone
        ? 'rgba(0, 185, 170, 0.5)'
        : 'rgba(255, 255, 255, 0.12)';
    ctx.lineWidth = isNext ? 1.1 : 0.7;
    ctx.stroke();

    ctx.fillStyle = isNext ? '#FFFFFF' : isDone ? '#6FFFE9' : '#CBD5E1';
    ctx.fillText(String(num).padStart(2, '0'), x + cell / 2, y + cell / 2 + 0.5);
  }
  ctx.restore();
}

function drawMiniCrosshair(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  isScope: boolean,
): void {
  const cx = Math.round(w / 2);
  const cy = Math.round(h / 2);
  ctx.save();
  if (isScope) {
    // Subtle dark scope vignette for sniper scenarios
    const grad = ctx.createRadialGradient(cx, cy, Math.min(w, h) * 0.34, cx, cy, Math.max(w, h) * 0.62);
    grad.addColorStop(0, 'rgba(0, 0, 0, 0)');
    grad.addColorStop(0.75, 'rgba(0, 0, 0, 0.32)');
    grad.addColorStop(1, 'rgba(0, 0, 0, 0.78)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    ctx.strokeStyle = 'rgba(0, 0, 0, 0.65)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(0, cy + 0.5);
    ctx.lineTo(w, cy + 0.5);
    ctx.moveTo(cx + 0.5, 0);
    ctx.lineTo(cx + 0.5, h);
    ctx.stroke();

    ctx.fillStyle = '#FF4655';
    ctx.beginPath();
    ctx.arc(cx, cy, 2, 0, Math.PI * 2);
    ctx.fill();
  } else {
    const gap = 2.5;
    const len = 4.5;
    ctx.strokeStyle = 'rgba(0, 0, 0, 0.65)';
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.moveTo(cx - gap - len, cy);
    ctx.lineTo(cx - gap, cy);
    ctx.moveTo(cx + gap, cy);
    ctx.lineTo(cx + gap + len, cy);
    ctx.moveTo(cx, cy - gap - len);
    ctx.lineTo(cx, cy - gap);
    ctx.moveTo(cx, cy + gap);
    ctx.lineTo(cx, cy + gap + len);
    ctx.stroke();

    ctx.strokeStyle = '#6FFFE9';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(cx - gap - len, cy);
    ctx.lineTo(cx - gap, cy);
    ctx.moveTo(cx + gap, cy);
    ctx.lineTo(cx + gap + len, cy);
    ctx.moveTo(cx, cy - gap - len);
    ctx.lineTo(cx, cy - gap);
    ctx.moveTo(cx, cy + gap);
    ctx.lineTo(cx, cy + gap + len);
    ctx.stroke();
  }
  ctx.restore();
}

export function ScenarioPreviewCanvas({
  scenario,
  sceneSettings,
  animate = false,
  className = '',
  height = 124,
}: ScenarioPreviewCanvasProps): React.ReactElement {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const scene: SceneSettings = sceneSettings ?? DEFAULT_SETTINGS.scene;
    const seeds = createSeeds(scenario);
    let rafId = 0;
    let startTime = 0;

    const renderFrame = (tSec: number): void => {
      const rect = canvas.getBoundingClientRect();
      const width = Math.max(120, Math.round(rect.width || 240));
      const drawHeight = Math.max(72, Math.round(rect.height || height));
      const dpr = Math.min(window.devicePixelRatio || 1, 2);

      if (canvas.width !== Math.round(width * dpr) || canvas.height !== Math.round(drawHeight * dpr)) {
        canvas.width = Math.round(width * dpr);
        canvas.height = Math.round(drawHeight * dpr);
      }

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const bounds = drawArena(ctx, width, drawHeight, scenario, scene);

      if (scenario.targetShape === 'grid_number') {
        drawSchulteGrid(ctx, width, drawHeight, scene, tSec);
      } else {
        const spanX = bounds.wallW * 0.42;
        const spanY = bounds.wallH * 0.3;
        const midX = bounds.wallX + bounds.wallW * 0.5;
        const midY = bounds.wallY + bounds.wallH * 0.48;
        const speedFactor = Math.max(0.7, Math.min(2.6, (scenario.speedMin + scenario.speedMax) * 0.18 || 1));

        for (let i = 0; i < seeds.length; i += 1) {
          const s = seeds[i];
          let ox = s.xNorm * spanX;
          let oy = s.yNorm * spanY;
          let depthScale = 0.88 + s.depth * 0.24;

          switch (scenario.movement) {
            case 'strafe':
              ox += Math.sin(tSec * 2.1 * speedFactor + s.phase) * spanX * 0.48 * s.dir;
              break;
            case 'erratic':
              ox +=
                (Math.sin(tSec * 3.2 * speedFactor + s.phase) * 0.34 +
                  Math.sin(tSec * 7.1 * speedFactor + s.phase * 1.7) * 0.16) *
                spanX;
              break;
            case 'kinetic':
              ox += Math.sin(tSec * 2.0 * speedFactor + s.phase) * spanX * 0.45;
              oy += Math.cos(tSec * 1.6 * speedFactor + s.phase * 1.3) * spanY * 0.42;
              break;
            case 'orbit': {
              const ang = tSec * 1.8 * speedFactor + s.phase;
              ox = Math.cos(ang) * spanX * 0.62;
              oy = Math.sin(ang) * spanY * 0.48;
              depthScale = 0.82 + (Math.sin(ang) + 1) * 0.18;
              break;
            }
            case 'floating':
              ox += Math.sin(tSec * 1.1 + s.phase) * spanX * 0.2;
              oy += Math.sin(tSec * 1.9 * speedFactor + s.phase) * spanY * 0.46;
              break;
            case 'peek': {
              const cycle = (Math.sin(tSec * 2.2 * speedFactor + s.phase) + 1) * 0.5;
              const smooth = cycle * cycle * (3 - 2 * cycle);
              ox = -spanX * 0.48 + smooth * spanX * 0.96;
              break;
            }
            case 'iso_peek': {
              const side = i % 2 === 0 ? -1 : 1;
              const wave = Math.sin(tSec * 2.1 * speedFactor + s.phase);
              ox = side * spanX * 0.45 + wave * spanX * 0.32;
              break;
            }
            case 'center_return': {
              if (i === 0) {
                ox = 0;
                oy = 0;
              } else {
                const step = Math.floor(tSec * 1.4) % 4;
                const angles = [0.3, 2.7, -0.4, -2.5];
                const a = angles[(step + i) % angles.length];
                ox = Math.cos(a) * spanX * 0.68;
                oy = Math.sin(a) * spanY * 0.52;
              }
              break;
            }
            case 'bounce':
              ox += Math.sin(tSec * 1.9 * speedFactor + s.phase) * spanX * 0.48;
              oy -= Math.abs(Math.sin(tSec * 3.1 * speedFactor + s.phase)) * spanY * 0.55;
              break;
            case 'static':
            default:
              if (animate) {
                depthScale *= 1 + Math.sin(tSec * 2.4 + s.phase) * 0.03;
              }
              break;
          }

          const tx = midX + ox;
          const ty = midY + oy;

          if (scenario.targetShape === 'bot') {
            const baseH = drawHeight * 0.44 * Math.max(0.65, Math.min(1.25, scenario.targetRadius || 1));
            const botFeetY =
              scenario.movement === 'floating'
                ? bounds.floorY - bounds.wallH * 0.14 + oy * 0.5
                : bounds.floorY + 3;
            drawBotTarget(ctx, tx, botFeetY, baseH * depthScale, scene, scenario.headshotOnly);
          } else {
            const normR = Math.max(0.22, Math.min(1.15, scenario.targetRadius || 0.45));
            const rPx = Math.max(4.5, Math.min(drawHeight * 0.135, (normR * 18 + 3) * (drawHeight / 124) * depthScale));
            const highlightCenter = scenario.movement === 'center_return' && i === 0;
            drawSphereTarget(
              ctx,
              tx,
              ty,
              rPx,
              highlightCenter ? scene.targetHitColor : scene.targetColor,
              bounds.floorY,
            );
          }
        }
      }

      drawArenaForeground(ctx, width, drawHeight, scenario, bounds);
      drawMiniCrosshair(ctx, width, drawHeight, Boolean(scenario.requireScope));
    };

    // Draw crisp initial static frame
    renderFrame(animate ? 0 : 0.75);

    if (animate) {
      const tick = (now: number): void => {
        if (startTime === 0) startTime = now;
        renderFrame((now - startTime) / 1000);
        rafId = window.requestAnimationFrame(tick);
      };
      rafId = window.requestAnimationFrame(tick);
    }

    const observer = new ResizeObserver(() => {
      if (!animate) renderFrame(0.75);
    });
    observer.observe(canvas);

    return () => {
      observer.disconnect();
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, [scenario, sceneSettings, animate, height]);

  return (
    <canvas
      ref={canvasRef}
      className={`block w-full rounded-lg ${className}`}
      style={{ height: `${height}px` }}
      aria-label={`${scenario.name} 场景预览`}
    />
  );
}

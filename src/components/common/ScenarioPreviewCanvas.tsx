import React, { useEffect, useRef } from 'react';
import { DEFAULT_SETTINGS } from '../../core/defaults';
import type { AppLanguage, ScenarioConfig, SceneSettings } from '../../core/types';

export interface ScenarioPreviewCanvasProps {
  scenario: ScenarioConfig;
  sceneSettings?: SceneSettings;
  animate?: boolean; // true on hover or inside editor
  className?: string;
  height?: number;
  /** Language of the accessible name; defaults to the language of the document. */
  lang?: AppLanguage;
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

interface ArenaBounds {
  wallX: number;
  wallY: number;
  wallW: number;
  wallH: number;
  floorY: number;
}

/**
 * Maps real-world angular sphere size (targetRadius / avgDistance) to crisp preview pixels:
 * 0.12@20m -> ~3.8px, 0.17@18m -> ~5.2px, 0.24@17m -> ~7.1px, 0.34@15m -> ~10.5px.
 */
function calcSpherePreviewRadius(
  scenario: ScenarioConfig,
  drawHeight: number,
  depthScale = 1,
): number {
  const dMin = scenario.distanceMin > 0 ? scenario.distanceMin : 18;
  const dMax = scenario.distanceMax > 0 ? scenario.distanceMax : dMin;
  const avgDist = Math.max(1, (dMin + dMax) / 2);
  const targetR = scenario.targetRadius > 0 ? scenario.targetRadius : 0.18;
  const angRatio = Math.max(0.002, targetR / avgDist);
  const hScale = drawHeight / 116;
  const rawPx = (405 * angRatio + 1.35) * hScale * depthScale;
  return Math.max(2.3 * hScale, Math.min(drawHeight * 0.145, rawPx));
}

function getSlopeRampY(tx: number, bounds: ArenaBounds): number {
  const x0 = bounds.wallX - bounds.wallW * 0.04;
  const x1 = bounds.wallX + bounds.wallW * 1.04;
  const y0 = bounds.floorY + 5;
  const y1 = bounds.floorY - bounds.wallH * 0.42;
  const t = Math.max(0, Math.min(1, (tx - x0) / Math.max(1, x1 - x0)));
  return y0 + (y1 - y0) * t;
}

function drawArena(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  scenario: ScenarioConfig,
  scene: SceneSettings,
): ArenaBounds {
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
  } else if (scenario.arena === 'slope_ramp') {
    const x0 = wallX - wallW * 0.04;
    const x1 = wallX + wallW * 1.04;
    const y0 = floorY + 5;
    const y1 = floorY - wallH * 0.42;
    const baseBottom = Math.min(h - 2, floorY + (h - floorY) * 0.55);

    ctx.save();
    // Main concrete/steel diagonal ramp body
    const rampGrad = ctx.createLinearGradient(x0, y1, x1, baseBottom);
    rampGrad.addColorStop(0, '#1D2733');
    rampGrad.addColorStop(0.55, '#2A3646');
    rampGrad.addColorStop(1, '#141B24');
    ctx.fillStyle = rampGrad;
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.lineTo(x1, y1);
    ctx.lineTo(x1, baseBottom);
    ctx.lineTo(x0, baseBottom);
    ctx.closePath();
    ctx.fill();

    // Subtle rising tread surface strip
    ctx.fillStyle = 'rgba(255, 255, 255, 0.07)';
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.lineTo(x1, y1);
    ctx.lineTo(x1, y1 + 6);
    ctx.lineTo(x0, y0 + 6);
    ctx.closePath();
    ctx.fill();

    // Vertical structural ribs along the slope face
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.08)';
    ctx.lineWidth = 0.8;
    for (let i = 1; i < 6; i += 1) {
      const t = i / 6;
      const rx = x0 + (x1 - x0) * t;
      const ry = y0 + (y1 - y0) * t;
      ctx.beginPath();
      ctx.moveTo(rx, ry + 5);
      ctx.lineTo(rx, baseBottom);
      ctx.stroke();
    }

    // Crisp glowing inclined top edge
    ctx.strokeStyle = 'rgba(0, 212, 192, 0.72)';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.lineTo(x1, y1);
    ctx.stroke();
    ctx.restore();
  }

  // 360° surround circular compass hint on the floor plane
  if (scenario.spawnStyle === 'ring_360') {
    const cx = w * 0.5;
    const cy = floorY + (h - floorY) * 0.44;
    const rx = Math.min(w * 0.34, wallW * 0.46);
    const ry = Math.max(7, (h - floorY) * 0.34);

    ctx.save();
    ctx.strokeStyle = 'rgba(0, 212, 192, 0.42)';
    ctx.lineWidth = 1.1;
    ctx.setLineDash([4, 3]);
    ctx.beginPath();
    ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);

    // Inner compass ticks around full 360° ring
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.32)';
    ctx.lineWidth = 1;
    for (let i = 0; i < 8; i += 1) {
      const a = (Math.PI / 4) * i;
      const ox = Math.cos(a);
      const oy = Math.sin(a);
      const inner = i % 2 === 0 ? 0.76 : 0.86;
      ctx.beginPath();
      ctx.moveTo(cx + ox * rx * inner, cy + oy * ry * inner);
      ctx.lineTo(cx + ox * rx * 1.06, cy + oy * ry * 1.06);
      ctx.stroke();
    }

    // Side/rear surround target blips
    const blipAngles = [0.22, Math.PI - 0.22, Math.PI * 0.5];
    for (const a of blipAngles) {
      ctx.fillStyle = a === Math.PI * 0.5 ? 'rgba(255, 70, 85, 0.85)' : 'rgba(0, 212, 192, 0.78)';
      ctx.beginPath();
      ctx.arc(cx + Math.cos(a) * rx, cy + Math.sin(a) * ry, 2.1, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  return { wallX, wallY, wallW, wallH, floorY };
}

function drawArenaForeground(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  scenario: ScenarioConfig,
  bounds: ArenaBounds,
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
  } else if (scenario.arena === 'head_glitch') {
    // Sleek horizontal half-wall concealing bot torsos so outlined heads peek over the rail
    const baseH = h * 0.44 * Math.max(0.65, Math.min(1.25, scenario.targetRadius || 1));
    const botScale = baseH / 54;
    const botFeetY = bounds.floorY + 4;
    const railY = botFeetY - 40.8 * botScale;
    const wallLeft = w * 0.06;
    const wallRight = w * 0.94;
    const halfWallW = wallRight - wallLeft;
    const halfWallH = Math.max(18, bounds.floorY + 12 - railY);

    ctx.save();
    // Floor drop shadow behind lower barrier edge
    ctx.fillStyle = 'rgba(0, 0, 0, 0.42)';
    ctx.fillRect(wallLeft, railY + halfWallH - 2, halfWallW, 5);

    const barrierGrad = ctx.createLinearGradient(0, railY, 0, railY + halfWallH);
    barrierGrad.addColorStop(0, '#273444');
    barrierGrad.addColorStop(0.22, '#1B2531');
    barrierGrad.addColorStop(1, '#101720');
    ctx.fillStyle = barrierGrad;
    ctx.beginPath();
    ctx.roundRect(wallLeft, railY, halfWallW, halfWallH, [2.5, 2.5, 1, 1]);
    ctx.fill();

    // Subtle tactical vertical panel seams
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.07)';
    ctx.lineWidth = 0.9;
    for (let i = 1; i < 6; i += 1) {
      const sx = wallLeft + (halfWallW * i) / 6;
      ctx.beginPath();
      ctx.moveTo(sx, railY + 4);
      ctx.lineTo(sx, railY + halfWallH - 1);
      ctx.stroke();
    }

    // Subtle recessed steel band
    ctx.fillStyle = 'rgba(255, 255, 255, 0.05)';
    ctx.fillRect(wallLeft + 2, railY + 5, halfWallW - 4, 2.5);

    // Sleek crisp top rail highlight
    ctx.strokeStyle = 'rgba(0, 212, 192, 0.85)';
    ctx.lineWidth = 1.7;
    ctx.beginPath();
    ctx.moveTo(wallLeft, railY + 0.6);
    ctx.lineTo(wallRight, railY + 0.6);
    ctx.stroke();
    ctx.restore();
  }

  // Subtle 360° micro-tag tucked cleanly in bottom-left (no collision with card badges)
  if (scenario.spawnStyle === 'ring_360') {
    ctx.save();
    const tagText = '360°';
    ctx.font = '700 8.5px ui-monospace, SFMono-Regular, Menlo, monospace';
    const padX = 5;
    const tagW = Math.ceil(ctx.measureText(tagText).width + padX * 2);
    const tagH = 14;
    const tx = 7;
    const ty = h - tagH - 6;
    ctx.fillStyle = 'rgba(10, 15, 21, 0.72)';
    ctx.beginPath();
    ctx.roundRect(tx, ty, tagW, tagH, 4);
    ctx.fill();
    ctx.strokeStyle = 'rgba(0, 212, 192, 0.6)';
    ctx.lineWidth = 0.9;
    ctx.stroke();
    ctx.fillStyle = '#5EEAD4';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(tagText, tx + tagW / 2, ty + tagH / 2 + 0.4);
    ctx.restore();
  }
}

function drawFiveWindowsScene(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  bounds: ArenaBounds,
  scene: SceneSettings,
  headshotOnly: boolean,
  animate: boolean,
  tSec: number,
): void {
  const wallLeft = w * 0.05;
  const wallRight = w * 0.95;
  const wallW = wallRight - wallLeft;
  const wallTop = Math.max(6, bounds.wallY * 0.62);
  const wallBottom = Math.min(h - 6, bounds.floorY + 10);
  const wallH = wallBottom - wallTop;

  ctx.save();
  // Dark heavy sniper bunker wall
  const facadeGrad = ctx.createLinearGradient(0, wallTop, 0, wallBottom);
  facadeGrad.addColorStop(0, '#1B232E');
  facadeGrad.addColorStop(0.55, '#131A23');
  facadeGrad.addColorStop(1, '#0C1118');
  ctx.fillStyle = facadeGrad;
  ctx.fillRect(wallLeft, wallTop, wallW, wallH);

  // Subtle horizontal concrete bands
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.08)';
  ctx.lineWidth = 1;
  ctx.strokeRect(wallLeft, wallTop, wallW, wallH);

  const count = 5;
  const marginX = wallW * 0.055;
  const gap = wallW * 0.036;
  const winW = (wallW - marginX * 2 - gap * (count - 1)) / count;
  const winH = wallH * 0.56;
  const winY = wallTop + wallH * 0.2;

  const sequence = [3, 1, 4, 0, 2];
  const activeWinIdx = animate ? sequence[Math.floor(tSec * 0.95) % sequence.length] : 3;
  const localPhase = animate ? (tSec * 0.95) % 1 : 0.45;
  const peekShift = animate ? Math.sin(Math.min(1, localPhase * 1.4) * Math.PI) : 1;

  for (let i = 0; i < count; i += 1) {
    const wx = wallLeft + marginX + i * (winW + gap);
    const isActive = i === activeWinIdx;

    // Bright backlit interior cutout
    const innerGrad = ctx.createLinearGradient(0, winY, 0, winY + winH);
    if (isActive) {
      innerGrad.addColorStop(0, '#5A7690');
      innerGrad.addColorStop(0.55, '#3E556B');
      innerGrad.addColorStop(1, '#263646');
    } else {
      innerGrad.addColorStop(0, '#44596D');
      innerGrad.addColorStop(0.6, '#2D3E4E');
      innerGrad.addColorStop(1, '#1E2A36');
    }
    ctx.fillStyle = innerGrad;
    ctx.beginPath();
    ctx.roundRect(wx, winY, winW, winH, 2);
    ctx.fill();

    // Subtle interior depth frame
    ctx.fillStyle = 'rgba(255, 255, 255, 0.09)';
    ctx.fillRect(wx + 1.5, winY + 1.5, winW - 3, winH * 0.28);

    // Peeking bot silhouette inside the active window
    if (isActive) {
      ctx.save();
      ctx.beginPath();
      ctx.roundRect(wx, winY, winW, winH, 2);
      ctx.clip();
      const botH = Math.min(winH * 1.48, h * 0.48);
      const slideX = (1 - peekShift) * winW * 0.42;
      drawBotTarget(
        ctx,
        wx + winW * 0.5 + slideX,
        winY + winH + botH * 0.34,
        botH,
        scene,
        headshotOnly,
      );
      ctx.restore();
    }

    // Crisp bright window frame border
    ctx.strokeStyle = isActive
      ? 'rgba(255, 70, 85, 0.9)'
      : 'rgba(186, 230, 253, 0.52)';
    ctx.lineWidth = isActive ? 1.5 : 1.05;
    ctx.beginPath();
    ctx.roundRect(wx, winY, winW, winH, 2);
    ctx.stroke();

    // Window bottom sill ledge
    ctx.fillStyle = isActive ? '#FF4655' : 'rgba(0, 212, 192, 0.55)';
    ctx.fillRect(wx - 1, winY + winH + 1, winW + 2, 1.8);
  }

  ctx.restore();
}

function drawGrid4x4Preview(
  ctx: CanvasRenderingContext2D,
  drawHeight: number,
  bounds: ArenaBounds,
  scenario: ScenarioConfig,
  scene: SceneSettings,
  animate: boolean,
  tSec: number,
): void {
  const gridSize = Math.min(bounds.wallW * 0.6, bounds.wallH * 0.92);
  const startX = bounds.wallX + (bounds.wallW - gridSize) / 2;
  const startY = bounds.wallY + (bounds.wallH - gridSize) / 2;
  const gap = 2.5;
  const cell = (gridSize - gap * 3) / 4;

  ctx.save();
  for (let r = 0; r < 4; r += 1) {
    for (let c = 0; c < 4; c += 1) {
      const cx = startX + c * (cell + gap);
      const cy = startY + r * (cell + gap);
      ctx.fillStyle = 'rgba(255, 255, 255, 0.03)';
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
      ctx.lineWidth = 0.8;
      ctx.beginPath();
      ctx.roundRect(cx, cy, cell, cell, 2.5);
      ctx.fill();
      ctx.stroke();
    }
  }
  ctx.restore();

  const patterns: Array<[number, number, number]> = [
    [1, 6, 11],
    [4, 9, 2],
    [12, 5, 10],
    [0, 14, 7],
    [8, 3, 13],
  ];
  const idx = animate ? Math.floor(tSec * 1.9) % patterns.length : 0;
  const activeCells = patterns[idx];
  const rPx = Math.min(calcSpherePreviewRadius(scenario, drawHeight, 1), cell * 0.45);

  for (const cellIndex of activeCells) {
    const r = Math.floor(cellIndex / 4);
    const c = cellIndex % 4;
    const x = startX + c * (cell + gap) + cell / 2;
    const y = startY + r * (cell + gap) + cell / 2;
    drawSphereTarget(ctx, x, y, rPx, scene.targetColor, bounds.floorY, false);
  }
}

function drawDecisionPreview(
  ctx: CanvasRenderingContext2D,
  drawHeight: number,
  bounds: ArenaBounds,
  scenario: ScenarioConfig,
  animate: boolean,
  tSec: number,
): void {
  const midX = bounds.wallX + bounds.wallW * 0.5;
  const midY = bounds.wallY + bounds.wallH * 0.5;
  const offsetX = bounds.wallW * 0.29;
  const leftX = midX - offsetX;
  const rightX = midX + offsetX;
  const leftHex = '#FF4655';
  const rightHex = '#00D4C0';
  const cueIsRight = animate ? Math.floor(tSec * 0.95) % 2 === 1 : true;
  const cueHex = cueIsRight ? rightHex : leftHex;
  const orbR = calcSpherePreviewRadius(scenario, drawHeight, 1.05);
  const cueR = Math.max(3.2, orbR * 0.58);

  ctx.save();
  // Subtle dashed guide links from center cue dot to left & right targets
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.2)';
  ctx.lineWidth = 1;
  ctx.setLineDash([3, 3]);
  ctx.beginPath();
  ctx.moveTo(midX - cueR - 2, midY);
  ctx.lineTo(leftX + orbR + 3, midY);
  ctx.moveTo(midX + cueR + 2, midY);
  ctx.lineTo(rightX - orbR - 3, midY);
  ctx.stroke();
  ctx.setLineDash([]);

  // Soft target ring around matching-color orb
  const matchX = cueIsRight ? rightX : leftX;
  ctx.strokeStyle = cueIsRight ? 'rgba(0, 212, 192, 0.72)' : 'rgba(255, 70, 85, 0.72)';
  ctx.lineWidth = 1.25;
  ctx.beginPath();
  ctx.arc(matchX, midY, orbR + 3.2, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();

  drawSphereTarget(ctx, leftX, midY, orbR, leftHex, bounds.floorY);
  drawSphereTarget(ctx, rightX, midY, orbR, rightHex, bounds.floorY);

  // Center cue dot (no ground shadow so it reads as cognitive cue)
  ctx.save();
  ctx.beginPath();
  ctx.arc(midX, midY, cueR + 2.4, 0, Math.PI * 2);
  ctx.fillStyle = cueIsRight ? 'rgba(0, 212, 192, 0.22)' : 'rgba(255, 70, 85, 0.22)';
  ctx.fill();
  ctx.restore();
  drawSphereTarget(ctx, midX, midY, cueR, cueHex, bounds.floorY, false);
}

function drawLineTracePreview(
  ctx: CanvasRenderingContext2D,
  drawHeight: number,
  bounds: ArenaBounds,
  scenario: ScenarioConfig,
  scene: SceneSettings,
  animate: boolean,
  tSec: number,
): void {
  const waypoints: Array<[number, number]> = [
    [-0.31, 0.16],
    [0.29, -0.18],
    [-0.18, -0.22],
    [0.32, 0.14],
  ];
  const step = animate ? Math.floor(tSec * 1.1) % waypoints.length : 0;
  const from = waypoints[step];
  const to = waypoints[(step + 1) % waypoints.length];
  const cx = bounds.wallX + bounds.wallW * 0.5;
  const cy = bounds.wallY + bounds.wallH * 0.5;
  const ax = cx + from[0] * bounds.wallW;
  const ay = cy + from[1] * bounds.wallH;
  const bx = cx + to[0] * bounds.wallW;
  const by = cy + to[1] * bounds.wallH;
  const rPx = calcSpherePreviewRadius(scenario, drawHeight, 1);

  ctx.save();
  // Outer soft teal laser glow
  ctx.strokeStyle = 'rgba(0, 212, 192, 0.28)';
  ctx.lineWidth = 4.2;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(ax, ay);
  ctx.lineTo(bx, by);
  ctx.stroke();

  // Crisp solid teal vector core
  ctx.strokeStyle = 'rgba(0, 212, 192, 0.88)';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.moveTo(ax, ay);
  ctx.lineTo(bx, by);
  ctx.stroke();

  // Animated bright dashed highlight traveling from anchor to target
  ctx.strokeStyle = 'rgba(204, 251, 241, 0.9)';
  ctx.lineWidth = 1.1;
  ctx.setLineDash([4, 6]);
  ctx.lineDashOffset = animate ? -tSec * 28 : -4;
  ctx.beginPath();
  ctx.moveTo(ax, ay);
  ctx.lineTo(bx, by);
  ctx.stroke();
  ctx.setLineDash([]);

  // Previous-hit hollow anchor ring
  ctx.fillStyle = 'rgba(0, 212, 192, 0.22)';
  ctx.strokeStyle = '#00D4C0';
  ctx.lineWidth = 1.3;
  ctx.beginPath();
  ctx.arc(ax, ay, Math.max(3, rPx * 0.78), 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.restore();

  // Active target orb at destination
  drawSphereTarget(ctx, bx, by, rPx, scene.targetColor, bounds.floorY);
}

function drawSphereTarget(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  radius: number,
  color: string,
  floorY: number,
  showShadow = true,
): void {
  ctx.save();
  // Subtle shadow on floor
  if (showShadow) {
    ctx.fillStyle = 'rgba(0, 0, 0, 0.35)';
    ctx.beginPath();
    ctx.ellipse(x, floorY + 3, radius * 0.9, Math.max(1.2, radius * 0.22), 0, 0, Math.PI * 2);
    ctx.fill();
  }

  const isPinpoint = radius < 5.5;
  if (isPinpoint) {
    // Crisp luminous outer fringe so tiny angular beads remain legible on dark range walls
    ctx.save();
    ctx.globalAlpha = 0.28;
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(x, y, radius + 1.35, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // Radial lit orb
  const grad = ctx.createRadialGradient(
    x - radius * 0.3,
    y - radius * 0.32,
    Math.max(0.5, radius * 0.12),
    x,
    y,
    radius,
  );
  grad.addColorStop(0, '#FFFFFF');
  grad.addColorStop(isPinpoint ? 0.56 : 0.3, color);
  grad.addColorStop(1, isPinpoint ? 'rgba(20, 24, 32, 0.45)' : 'rgba(15, 18, 24, 0.82)');

  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(x, y, radius, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = isPinpoint ? 'rgba(255, 255, 255, 0.38)' : 'rgba(255, 255, 255, 0.22)';
  ctx.lineWidth = isPinpoint ? 0.55 : 0.7;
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
  lang,
}: ScenarioPreviewCanvasProps): React.ReactElement {
  const isEn =
    (lang ?? (typeof document !== 'undefined' ? document.documentElement?.lang : undefined)) ===
    'en-US';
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
      } else if (scenario.arena === 'five_windows') {
        drawFiveWindowsScene(
          ctx,
          width,
          drawHeight,
          bounds,
          scene,
          scenario.headshotOnly,
          animate,
          tSec,
        );
      } else if (scenario.spawnStyle === 'grid_4x4' && scenario.targetShape === 'sphere') {
        drawGrid4x4Preview(ctx, drawHeight, bounds, scenario, scene, animate, tSec);
      } else if (scenario.decisionMode && scenario.targetShape === 'sphere') {
        drawDecisionPreview(ctx, drawHeight, bounds, scenario, animate, tSec);
      } else if (scenario.lineTraceGuide && scenario.targetShape === 'sphere') {
        drawLineTracePreview(ctx, drawHeight, bounds, scenario, scene, animate, tSec);
      } else {
        const spanX = bounds.wallW * 0.42;
        const spanY = bounds.wallH * 0.3;
        const midX = bounds.wallX + bounds.wallW * 0.5;
        const midY = bounds.wallY + bounds.wallH * 0.48;
        const speedFactor = Math.max(0.7, Math.min(2.6, (scenario.speedMin + scenario.speedMax) * 0.18 || 1));

        // Motion-return preview: draw subtle central anchor cue behind sliding outer orb
        if (scenario.movement === 'motion_return' && scenario.targetShape === 'sphere') {
          const anchorR = Math.max(2.6, calcSpherePreviewRadius(scenario, drawHeight, 0.82));
          ctx.save();
          ctx.strokeStyle = 'rgba(255, 255, 255, 0.35)';
          ctx.fillStyle = 'rgba(255, 255, 255, 0.1)';
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.arc(midX, midY, anchorR, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
          ctx.restore();
        }

        for (let i = 0; i < seeds.length; i += 1) {
          const s = seeds[i];
          let ox = s.xNorm * spanX;
          let oy = s.yNorm * spanY;
          let depthScale =
            scenario.arena === 'head_glitch' || scenario.arena === 'slope_ramp'
              ? 1
              : 0.88 + s.depth * 0.24;

          // Evenly fan bots along the diagonal ramp for crisp ascending height steps
          if (scenario.arena === 'slope_ramp' && seeds.length >= 2) {
            const normIdx = i / (seeds.length - 1);
            ox = (normIdx * 2 - 1) * bounds.wallW * 0.34;
          }

          let tx = midX + ox;
          let ty = midY + oy;
          let drawCustomPositioned = false;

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
            case 'motion_return': {
              const glide = Math.sin(tSec * 2.3 * speedFactor + s.phase);
              ox = spanX * 0.48 + glide * spanX * 0.28;
              oy = -spanY * 0.16;
              tx = midX + ox;
              ty = midY + oy;
              drawCustomPositioned = true;
              ctx.save();
              ctx.strokeStyle = 'rgba(0, 212, 192, 0.38)';
              ctx.lineWidth = 1.2;
              ctx.setLineDash([2.5, 2.5]);
              ctx.beginPath();
              ctx.moveTo(tx - 16, ty);
              ctx.lineTo(tx + 12, ty);
              ctx.stroke();
              ctx.setLineDash([]);
              ctx.restore();
              break;
            }
            case 'bounce':
              ox += Math.sin(tSec * 1.9 * speedFactor + s.phase) * spanX * 0.48;
              oy -= Math.abs(Math.sin(tSec * 3.1 * speedFactor + s.phase)) * spanY * 0.55;
              break;
            case 'parabolic': {
              // Popcorn parabolic bounce arcs with faint dotted trajectory trails
              const slots = seeds.length;
              const slotNorm = slots === 1 ? 0 : (i / (slots - 1)) * 2 - 1;
              const centerX = midX + slotNorm * bounds.wallW * 0.3;
              const halfSpan = Math.min(bounds.wallW * 0.18, 28);
              const x0 = centerX - halfSpan * s.dir;
              const x1 = centerX + halfSpan * s.dir;
              const baseY = bounds.floorY - 3;
              const arcH = bounds.wallH * (0.5 + (i % 2) * 0.16);
              const u = ((tSec * 0.72 * speedFactor + i * 0.27 + 0.35) % 1 + 1) % 1;

              tx = x0 + (x1 - x0) * u;
              ty = baseY - 4 * arcH * u * (1 - u);
              drawCustomPositioned = true;

              ctx.save();
              ctx.strokeStyle = 'rgba(255, 255, 255, 0.28)';
              ctx.lineWidth = 1;
              ctx.setLineDash([2.2, 2.8]);
              ctx.beginPath();
              ctx.moveTo(x0, baseY);
              ctx.quadraticCurveTo((x0 + x1) * 0.5, baseY - arcH * 2, x1, baseY);
              ctx.stroke();
              ctx.setLineDash([]);
              ctx.restore();
              break;
            }
            case 'falling': {
              // Gravity drop trajectory with fading vertical trail above the falling orb
              const topY = bounds.wallY + 6;
              const dropSpan = bounds.wallH * 0.82;
              const u = ((tSec * 0.65 * speedFactor + i * 0.33 + 0.52) % 1 + 1) % 1;
              const drift = (i % 2 === 0 ? 1 : -1) * bounds.wallW * 0.08;
              const baseX = midX + (seeds.length === 1 ? -bounds.wallW * 0.04 : ox * 0.75);
              tx = baseX + u * drift;
              ty = topY + u * u * dropSpan;
              drawCustomPositioned = true;

              const trailStartY = Math.max(bounds.wallY + 2, ty - Math.max(14, bounds.wallH * 0.44 * u));
              const trailStartX = tx - drift * 0.25 * u;
              ctx.save();
              const trailGrad = ctx.createLinearGradient(trailStartX, trailStartY, tx, ty);
              trailGrad.addColorStop(0, 'rgba(255, 255, 255, 0)');
              trailGrad.addColorStop(0.65, 'rgba(255, 255, 255, 0.24)');
              trailGrad.addColorStop(1, scene.targetColor);
              ctx.strokeStyle = trailGrad;
              ctx.lineWidth = 2;
              ctx.lineCap = 'round';
              ctx.beginPath();
              ctx.moveTo(trailStartX, trailStartY);
              ctx.lineTo(tx, ty);
              ctx.stroke();

              for (const k of [0.35, 0.65]) {
                ctx.fillStyle = `rgba(255, 255, 255, ${0.14 + k * 0.16})`;
                ctx.beginPath();
                ctx.arc(
                  trailStartX + (tx - trailStartX) * k,
                  trailStartY + (ty - trailStartY) * k,
                  1.2 + k * 0.7,
                  0,
                  Math.PI * 2,
                );
                ctx.fill();
              }
              ctx.restore();
              break;
            }
            case 'static':
            default:
              if (animate) {
                depthScale *= 1 + Math.sin(tSec * 2.4 + s.phase) * 0.03;
              }
              break;
          }

          if (!drawCustomPositioned) {
            tx = midX + ox;
            ty = midY + oy;
          }

          if (scenario.targetShape === 'bot') {
            const baseH = drawHeight * 0.44 * Math.max(0.65, Math.min(1.25, scenario.targetRadius || 1));
            const botFeetY =
              scenario.arena === 'slope_ramp'
                ? getSlopeRampY(tx, bounds)
                : scenario.arena === 'head_glitch'
                  ? bounds.floorY + 4
                  : scenario.movement === 'floating'
                    ? bounds.floorY - bounds.wallH * 0.14 + oy * 0.5
                    : bounds.floorY + 3;
            drawBotTarget(ctx, tx, botFeetY, baseH * depthScale, scene, scenario.headshotOnly);
          } else {
            const baseR = calcSpherePreviewRadius(scenario, drawHeight, depthScale);
            const rPx = scenario.growAndPop
              ? baseR * (0.68 + ((i * 0.19 + (animate ? tSec * 0.55 : 0.25)) % 0.65))
              : baseR;
            const highlightCenter = scenario.movement === 'center_return' && i === 0;

            if (scenario.growAndPop || scenario.shrinkOverLifetime || scenario.detectionMode) {
              ctx.save();
              ctx.strokeStyle = scenario.detectionMode
                ? 'rgba(0, 212, 192, 0.55)'
                : 'rgba(255, 255, 255, 0.28)';
              ctx.lineWidth = 0.85;
              if (scenario.shrinkOverLifetime) ctx.setLineDash([2, 2]);
              ctx.beginPath();
              ctx.arc(tx, ty, rPx + 3.2, 0, Math.PI * 2);
              ctx.stroke();
              ctx.setLineDash([]);
              ctx.restore();
            }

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
      aria-label={isEn ? `${scenario.name} scenario preview` : `${scenario.name} 场景预览`}
    />
  );
}

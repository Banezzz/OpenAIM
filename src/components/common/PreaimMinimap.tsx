import type React from 'react';
import { useEffect, useRef } from 'react';
import {
  clipFloorEdge,
  floorRectContains,
  isSolidCoverBox,
  PREAIM_STEP_UP_HEIGHT,
  type PreaimDefenderAngle,
  type PreaimMapRoute,
} from '../../core/preaimTypes';
import type { AppLanguage, LivePreaimHudState } from '../../core/types';

export interface MinimapProps {
  route: PreaimMapRoute;
  lang: AppLanguage;
  teachingMode: boolean;
  state?: LivePreaimHudState | null;
  actualHfovDeg: number;
  onSelectCheckpoint?: (angleIndex: number) => void;
}

const SIZE = 176;
const RESOLUTION = 2;
type Bounds = Pick<PreaimMapRoute['arenaBounds'], 'xMin' | 'xMax' | 'zMin' | 'zMax'>;
const contentBounds = new WeakMap<PreaimMapRoute, Bounds>();
const floorplans = new WeakMap<PreaimMapRoute, { key: string; canvas: HTMLCanvasElement }>();

function boundsFor(route: PreaimMapRoute): Bounds {
  if (!route.carvedFloorOnly) return route.arenaBounds;
  const cached = contentBounds.get(route);
  if (cached) return cached;
  const bounds = { xMin: Infinity, xMax: -Infinity, zMin: Infinity, zMax: -Infinity };
  function include(x: number, z: number, w: number, d: number, yaw = 0) {
    const c = Math.abs(Math.cos(yaw)),
      s = Math.abs(Math.sin(yaw));
    const hx = (c * w + s * d) / 2,
      hz = (s * w + c * d) / 2;
    bounds.xMin = Math.min(bounds.xMin, x - hx);
    bounds.xMax = Math.max(bounds.xMax, x + hx);
    bounds.zMin = Math.min(bounds.zMin, z - hz);
    bounds.zMax = Math.max(bounds.zMax, z + hz);
  }
  for (const r of [...route.floorZones, ...route.ramps]) {
    if ('walkable' in r && r.walkable === false) continue;
    include(
      (r.xRange[0] + r.xRange[1]) / 2,
      (r.zRange[0] + r.zRange[1]) / 2,
      r.xRange[1] - r.xRange[0],
      r.zRange[1] - r.zRange[0],
      r.yawRad,
    );
  }
  for (const b of route.boxes) {
    if (isSolidCoverBox(b) && b.minimapRole !== 'hidden') {
      include(b.center[0], b.center[2], b.size[0], b.size[2], b.yawRad);
    }
  }
  const result = Number.isFinite(bounds.xMin) ? bounds : route.arenaBounds;
  contentBounds.set(route, result);
  return result;
}

function getMinimapProjection(route: PreaimMapRoute, state?: LivePreaimHudState | null) {
  const bounds = boundsFor(route);
  const width = bounds.xMax - bounds.xMin;
  const depth = bounds.zMax - bounds.zMin;
  const local = state != null && Math.max(width, depth) > 34;
  const scale = local
    ? (SIZE - 16) / 32
    : Math.min((SIZE - 18) / Math.max(1, width), (SIZE - 30) / Math.max(1, depth));
  const cx = local ? (state.playerX ?? route.playerSpawn[0]) : (bounds.xMin + bounds.xMax) / 2;
  const cz = local ? (state.playerZ ?? route.playerSpawn[2]) : (bounds.zMin + bounds.zMax) / 2;
  return {
    bounds,
    scale,
    x: (worldX: number) => SIZE / 2 + (worldX - cx) * scale,
    y: (worldZ: number) => (SIZE - 16) / 2 + (worldZ - cz) * scale,
  };
}

function getDisplayedAngles(
  route: PreaimMapRoute,
  state?: LivePreaimHudState | null,
): readonly PreaimDefenderAngle[] {
  if (state?.activeAngleIds && state.activeAngleIds.length > 0) {
    const filtered = route.angles.filter((a) => state.activeAngleIds!.includes(a.id));
    if (filtered.length > 0) return filtered;
  }
  return route.angles;
}

/**
 * Hit-tests a logical `(0..SIZE, 0..SIZE)` click coordinate on the Pre-Aim minimap
 * against the active numbered angle dots, returning the 0-based active angle index or `null`.
 */
export function hitTestPreaimMinimapCheckpoint(
  route: PreaimMapRoute,
  state: LivePreaimHudState | null | undefined,
  logicalX: number,
  logicalY: number,
  hitRadiusPx = 11,
): number | null {
  const p = getMinimapProjection(route, state);
  const activeAngles = getDisplayedAngles(route, state);
  let bestIdx: number | null = null;
  let bestDist = hitRadiusPx;
  for (let idx = 0; idx < activeAngles.length; idx++) {
    const angle = activeAngles[idx];
    const dist = Math.hypot(logicalX - p.x(angle.position[0]), logicalY - p.y(angle.position[2]));
    if (dist <= bestDist) {
      bestDist = dist;
      bestIdx = idx;
    }
  }
  return bestIdx;
}

function floorplan(route: PreaimMapRoute, bounds: Bounds, scale: number, refY: number) {
  const distant = (y: number) => Math.abs(y - refY) > 1.75;
  // Cache by visible story membership, so jumping and walking up ramps do not grow the cache.
  const key = [
    scale,
    ...route.floorZones.map((z) => distant(z.elevationY)),
    ...route.boxes.map((b) => distant(b.center[1] - b.size[1] / 2)),
  ].join(',');
  const old = floorplans.get(route);
  if (old?.key === key) return old.canvas;
  const layer = old?.canvas ?? document.createElement('canvas');
  layer.width = Math.ceil((bounds.xMax - bounds.xMin) * scale * RESOLUTION) + 2;
  layer.height = Math.ceil((bounds.zMax - bounds.zMin) * scale * RESOLUTION) + 2;
  const ctx = layer.getContext('2d');
  if (!ctx) return null;
  ctx.scale(RESOLUTION, RESOLUTION);
  const px = (x: number) => (x - bounds.xMin) * scale;
  const py = (z: number) => (z - bounds.zMin) * scale;
  const rect = (
    x: number,
    z: number,
    w: number,
    d: number,
    yaw: number,
    fill: string,
    stroke?: string,
  ) => {
    ctx.save();
    ctx.translate(px(x), py(z));
    ctx.rotate(-yaw);
    ctx.fillStyle = fill;
    ctx.fillRect((-w * scale) / 2, (-d * scale) / 2, w * scale, d * scale);
    if (stroke) {
      ctx.strokeStyle = stroke;
      ctx.strokeRect((-w * scale) / 2, (-d * scale) / 2, w * scale, d * scale);
    }
    ctx.restore();
  };
  if (!route.carvedFloorOnly) {
    ctx.fillStyle = '#384855';
    ctx.fillRect(0, 0, layer.width / RESOLUTION, layer.height / RESOLUTION);
  }
  for (const zone of route.floorZones) {
    if (route.carvedFloorOnly && zone.walkable === false) continue;
    const elevated = zone.elevationY > route.baseFloorY + 0.01;
    ctx.globalAlpha = distant(zone.elevationY) ? 0.36 : 1;
    rect(
      (zone.xRange[0] + zone.xRange[1]) / 2,
      (zone.zRange[0] + zone.zRange[1]) / 2,
      zone.xRange[1] - zone.xRange[0],
      zone.zRange[1] - zone.zRange[0],
      zone.yawRad ?? 0,
      zone.walkable === false
        ? '#0D1520'
        : zone.plantZone
          ? '#437D78'
          : elevated
            ? '#48627A'
            : '#334659',
      elevated && !zone.plantZone ? '#7DD3FC' : undefined,
    );
  }
  const plantZones = route.floorZones.filter(
    (zone) => zone.plantZone && (!route.carvedFloorOnly || zone.walkable !== false),
  );
  ctx.strokeStyle = '#99F6E4';
  ctx.lineWidth = 1;
  for (const zone of plantZones) {
    const neighbors = plantZones.filter(
      (other) =>
        other !== zone && Math.abs(other.elevationY - zone.elevationY) <= PREAIM_STEP_UP_HEIGHT,
    );
    const cx = (zone.xRange[0] + zone.xRange[1]) / 2,
      cz = (zone.zRange[0] + zone.zRange[1]) / 2;
    const hx = zone.xRange[1] - cx,
      hz = zone.zRange[1] - cz;
    const cos = Math.cos(zone.yawRad ?? 0),
      sin = Math.sin(zone.yawRad ?? 0);
    ctx.globalAlpha = distant(zone.elevationY) ? 0.36 : 1;
    ctx.beginPath();
    for (const alongX of [true, false]) {
      const half = alongX ? hx : hz,
        offset = alongX ? hz : hx;
      const tx = alongX ? cos : sin,
        tz = alongX ? -sin : cos;
      for (const sign of [-1, 1]) {
        const nx = sign * (alongX ? sin : cos),
          nz = sign * (alongX ? cos : -sin);
        const edgeX = cx + nx * offset,
          edgeZ = cz + nz * offset;
        const probeX = edgeX + nx * 0.04,
          probeZ = edgeZ + nz * 0.04;
        const cuts = new Set([-half, half]);
        for (const other of neighbors) {
          const interval = clipFloorEdge(other, probeX, probeZ, tx, tz, half, 1e-5);
          if (interval) {
            cuts.add(interval[0]);
            cuts.add(interval[1]);
          }
        }
        const sorted = [...cuts].sort((a, b) => a - b);
        for (let i = 1; i < sorted.length; i++) {
          const a = sorted[i - 1],
            b = sorted[i],
            mid = (a + b) / 2;
          if (
            b - a <= 1e-4 ||
            neighbors.some((other) =>
              floorRectContains(other, probeX + tx * mid, probeZ + tz * mid, 1e-5),
            )
          )
            continue;
          ctx.moveTo(px(edgeX + tx * a), py(edgeZ + tz * a));
          ctx.lineTo(px(edgeX + tx * b), py(edgeZ + tz * b));
        }
      }
    }
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
  for (const r of route.ramps) {
    const cx = (r.xRange[0] + r.xRange[1]) / 2,
      cz = (r.zRange[0] + r.zRange[1]) / 2;
    const w = r.xRange[1] - r.xRange[0],
      d = r.zRange[1] - r.zRange[0];
    rect(cx, cz, w, d, r.yawRad ?? 0, '#506175');
    ctx.save();
    ctx.translate(px(cx), py(cz));
    ctx.rotate(
      -(r.yawRad ?? 0) +
        (r.slopeAxis === 'x' ? 0 : Math.PI / 2) +
        (r.yAtMax < r.yAtMin ? Math.PI : 0),
    );
    const length = (r.slopeAxis === 'x' ? w : d) * scale;
    const halfWidth = Math.min(3, (r.slopeAxis === 'x' ? d : w) * scale * 0.4);
    ctx.strokeStyle = '#C3D7E0';
    for (const t of [-0.22, 0.22]) {
      ctx.beginPath();
      ctx.moveTo((t - 0.1) * length, -halfWidth);
      ctx.lineTo((t + 0.1) * length, 0);
      ctx.lineTo((t - 0.1) * length, halfWidth);
      ctx.stroke();
    }
    ctx.restore();
  }
  for (const box of route.boxes) {
    if (!isSolidCoverBox(box) || box.minimapRole === 'hidden' || box.minimapRole === 'roof')
      continue;
    const [x, y, z] = box.center,
      [w, h, d] = box.size;
    const role =
      box.minimapRole ??
      (box.kind === 'wall' || box.kind === 'pillar'
        ? 'wall'
        : box.kind === 'platform'
          ? 'elevated'
          : 'cover');
    ctx.globalAlpha = distant(y - h / 2) ? 0.36 : 1;
    rect(
      x,
      z,
      w,
      d,
      box.yawRad ?? 0,
      role === 'wall' ? '#94A5B3' : '#827562',
      role === 'elevated' ? '#7DD3FC' : undefined,
    );
  }
  floorplans.set(route, { key, canvas: layer });
  return layer;
}

export function drawPreaimMinimap(
  ctx: CanvasRenderingContext2D,
  { route, lang, teachingMode, state, actualHfovDeg }: MinimapProps,
): void {
  const p = getMinimapProjection(route, state);
  const { bounds, scale } = p;
  const layer = floorplan(route, bounds, scale, state?.playerY ?? route.playerSpawn[1]);
  if (!layer) return;
  ctx.setTransform(RESOLUTION, 0, 0, RESOLUTION, 0, 0);
  ctx.fillStyle = '#0D1520';
  ctx.fillRect(0, 0, SIZE, SIZE);
  ctx.drawImage(
    layer,
    p.x(bounds.xMin),
    p.y(bounds.zMin),
    layer.width / RESOLUTION,
    layer.height / RESOLUTION,
  );
  const x = p.x(state?.playerX ?? route.playerSpawn[0]);
  const y = p.y(state?.playerZ ?? route.playerSpawn[2]);
  const heading = -Math.PI / 2 - (state?.playerYawRad ?? route.playerSpawn[3]);
  const halfFov = (actualHfovDeg * Math.PI) / 360;
  ctx.fillStyle = 'rgba(94,234,212,0.32)';
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.arc(x, y, 23, heading - halfFov, heading + halfFov);
  ctx.closePath();
  ctx.fill();

  const dot = (px: number, py: number, radius: number, color: string) => {
    ctx.beginPath();
    ctx.arc(px, py, radius, 0, Math.PI * 2);
    ctx.fillStyle = color;
    ctx.fill();
  };

  // v6.0 Pulsing Red Over-Peek Sightlines when simultaneously exposed to >= 2 defender angles
  if (state?.overPeekAngleIds && state.overPeekAngleIds.length >= 2) {
    const exposedSet = new Set(state.overPeekAngleIds);
    const exposedAngles = route.angles.filter((a) => exposedSet.has(a.id));
    if (exposedAngles.length >= 2) {
      const pulse = 0.72 + 0.28 * Math.sin(performance.now() / 120);
      ctx.save();
      for (const expAngle of exposedAngles) {
        const ex = p.x(expAngle.position[0]);
        const ey = p.y(expAngle.position[2]);

        // Soft outer coral glow line
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(ex, ey);
        ctx.strokeStyle = `rgba(255, 70, 85, ${(0.34 * pulse).toFixed(2)})`;
        ctx.lineWidth = 3.6;
        if (typeof ctx.setLineDash === 'function') ctx.setLineDash([]);
        ctx.stroke();

        // Crisp dashed crimson sightline
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(ex, ey);
        ctx.strokeStyle = 'rgba(255, 70, 85, 0.85)';
        ctx.lineWidth = 1.65;
        if (typeof ctx.setLineDash === 'function') ctx.setLineDash([4, 3]);
        ctx.stroke();

        if (typeof ctx.setLineDash === 'function') ctx.setLineDash([]);
        dot(ex, ey, 6.2 + pulse * 1.4, 'rgba(255, 70, 85, 0.38)');
      }
      ctx.restore();
    }
  }

  if (teachingMode) {
    const activeAngles = getDisplayedAngles(route, state);
    const activeIdx = Math.max(0, Math.min(activeAngles.length - 1, state?.currentAngleIndex ?? 0));
    const active = activeAngles[activeIdx];
    const checkpointIdx =
      typeof state?.checkpointIndex === 'number' && state.checkpointIndex >= 0
        ? state.checkpointIndex
        : null;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (let idx = 0; idx < activeAngles.length; idx++) {
      const angle = activeAngles[idx];
      const px = p.x(angle.position[0]),
        py = p.y(angle.position[2]);
      const cleared = state?.clearedAngleIds?.includes(angle.id);
      const isOverPeekExposed =
        (state?.overPeekAngleIds?.length ?? 0) >= 2 &&
        Boolean(state?.overPeekAngleIds?.includes(angle.id));
      if (angle === active && !cleared) {
        dot(px, py, 6.5 + Math.sin(performance.now() / 200), 'rgba(251,191,36,0.42)');
      } else if (checkpointIdx === idx) {
        dot(px, py, 6.4, 'rgba(45, 212, 191, 0.42)');
      }
      dot(
        px,
        py,
        4.6,
        isOverPeekExposed
          ? '#FF4655'
          : cleared
            ? '#677580'
            : angle === active
              ? '#FCD34D'
              : '#FCA5A5',
      );
      ctx.fillStyle = isOverPeekExposed ? '#FFFFFF' : '#101820';
      ctx.font = 'bold 8px sans-serif';
      ctx.fillText(cleared ? '✓' : String(idx + 1), px, py);
    }
    if (active) {
      ctx.font = 'bold 10px sans-serif';
      ctx.fillStyle = '#FDE68A';
      ctx.fillText(
        activeIdx + 1 + ' · ' + (lang === 'en-US' ? active.calloutEn : active.calloutZh),
        SIZE / 2,
        SIZE - 9,
        SIZE - 12,
      );
    }
  }
  dot(x, y, 4, '#10232A');
  dot(x, y, 2.8, '#5EEAD4');
}

export interface PreaimMinimapProps extends Omit<MinimapProps, 'route'> {
  /** `null` while the map pack that owns the selected route is still downloading. */
  route: PreaimMapRoute | null;
  /** The pack failed to load; replaces the loading shimmer. */
  loadFailed?: boolean;
}

/** Same footprint as the canvas, so the HUD column does not jump when the geometry arrives. */
const FRAME_CLASS =
  'size-[148px] shrink-0 rounded-lg border border-white/20 bg-[#0D1520] shadow-lg xl:size-[176px]';

export function PreaimMinimap({ route, loadFailed = false, ...props }: PreaimMinimapProps) {
  if (route) return <MinimapCanvas route={route} {...props} />;
  const isEn = props.lang === 'en-US';
  return (
    <div
      role="status"
      data-testid="preaim-minimap-loading"
      className={`${FRAME_CLASS} flex flex-col items-center justify-center gap-2 px-3 text-center`}
    >
      <span
        className={`size-12 rounded-full border border-dashed border-teal-300/50 ${
          loadFailed ? 'opacity-40' : 'animate-pulse'
        }`}
      />
      <span className="text-[10.5px] font-semibold text-slate-300">
        {loadFailed
          ? isEn
            ? '3D sector unavailable'
            : '3D 扇区加载失败'
          : isEn
            ? 'Loading 3D Sector...'
            : '正在加载 3D 扇区...'}
      </span>
    </div>
  );
}

function MinimapCanvas({
  route,
  lang,
  teachingMode,
  state,
  actualHfovDeg,
  onSelectCheckpoint,
}: MinimapProps) {
  const ref = useRef<HTMLCanvasElement>(null);
  const label = lang === 'en-US' ? 'Tactical minimap' : '战术小地图';

  useEffect(() => {
    const ctx = ref.current?.getContext('2d');
    if (ctx) drawPreaimMinimap(ctx, { route, lang, teachingMode, state, actualHfovDeg });
  }, [route, lang, teachingMode, state, actualHfovDeg]);

  const handleClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (!onSelectCheckpoint) return;
    const rect = e.currentTarget.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const logicalX = ((e.clientX - rect.left) / rect.width) * SIZE;
    const logicalY = ((e.clientY - rect.top) / rect.height) * SIZE;
    const hitIdx = hitTestPreaimMinimapCheckpoint(route, state, logicalX, logicalY);
    if (hitIdx !== null) {
      onSelectCheckpoint(hitIdx);
    }
  };

  return (
    <canvas
      ref={ref}
      width={SIZE * RESOLUTION}
      height={SIZE * RESOLUTION}
      role="img"
      aria-label={label}
      onClick={onSelectCheckpoint ? handleClick : undefined}
      title={
        onSelectCheckpoint
          ? lang === 'en-US'
            ? 'Click a numbered angle dot to drill from that checkpoint'
            : '点击小地图编号圆点直接从该架点定点起练'
          : undefined
      }
      className={`block ${FRAME_CLASS} ${
        onSelectCheckpoint ? 'pointer-events-auto cursor-pointer' : ''
      }`}
    >
      {label}
    </canvas>
  );
}

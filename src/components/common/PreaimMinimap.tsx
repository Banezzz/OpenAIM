import { useEffect, useRef } from 'react';
import { isSolidCoverBox, type PreaimMapRoute } from '../../core/preaimMaps';
import type { AppLanguage, LivePreaimHudState } from '../../core/types';

interface MinimapProps {
  route: PreaimMapRoute;
  lang: AppLanguage;
  teachingMode: boolean;
  state?: LivePreaimHudState | null;
  actualHfovDeg: number;
}

const SIZE = 176;
const RESOLUTION = 2;
const floorplans = new WeakMap<PreaimMapRoute, Map<string, HTMLCanvasElement>>();

function projection(route: PreaimMapRoute) {
  const { xMin, xMax, zMin, zMax } = route.arenaBounds;
  const scale = Math.min((SIZE - 18) / (xMax - xMin), (SIZE - 30) / (zMax - zMin));
  return {
    scale,
    x: (x: number) => SIZE / 2 + (x - (xMax + xMin) / 2) * scale,
    y: (z: number) => (SIZE - 16) / 2 + (z - (zMax + zMin) / 2) * scale,
  };
}

function floorplan(route: PreaimMapRoute, lang: AppLanguage, teaching: boolean) {
  const key = lang + '/' + teaching;
  let layers = floorplans.get(route);
  if (!layers) {
    layers = new Map();
    floorplans.set(route, layers);
  }
  const existing = layers.get(key);
  if (existing) return existing;
  const layer = document.createElement('canvas');
  layer.width = layer.height = SIZE * RESOLUTION;
  const ctx = layer.getContext('2d');
  if (!ctx) return null;
  ctx.scale(RESOLUTION, RESOLUTION);
  const p = projection(route);
  const bounds = route.arenaBounds;
  const rect = (x0: number, x1: number, z0: number, z1: number, fill: string, elevated = false) => {
    ctx.fillStyle = fill;
    const w = (x1 - x0) * p.scale, h = (z1 - z0) * p.scale;
    ctx.fillRect(p.x(x0), p.y(z0), w, h);
    if (elevated) {
      ctx.setLineDash([2, 1.5]);
      ctx.strokeStyle = '#7DD3FC';
      ctx.strokeRect(p.x(x0), p.y(z0), w, h);
      ctx.setLineDash([]);
    }
  };
  rect(bounds.xMin, bounds.xMax, bounds.zMin, bounds.zMax, '#384855');
  for (const zone of route.floorZones) {
    const elevated = zone.elevationY > route.baseFloorY + 0.01;
    rect(...zone.xRange, ...zone.zRange, zone.surfaceHex ?? (zone.walkable === false
      ? '#0A1018' : elevated ? '#496672' : '#274452'), elevated);
  }
  for (const r of route.ramps) {
    rect(...r.xRange, ...r.zRange, '#506175');
    ctx.save();
    const width = (r.xRange[1] - r.xRange[0]) * p.scale, depth = (r.zRange[1] - r.zRange[0]) * p.scale;
    ctx.translate(p.x((r.xRange[0] + r.xRange[1]) / 2), p.y((r.zRange[0] + r.zRange[1]) / 2));
    ctx.rotate((r.slopeAxis === 'x' ? 0 : Math.PI / 2) + (r.yAtMax < r.yAtMin ? Math.PI : 0));
    const length = r.slopeAxis === 'x' ? width : depth;
    const halfWidth = Math.min(3, (r.slopeAxis === 'x' ? depth : width) * 0.4);
    ctx.strokeStyle = '#C3D7E0';
    for (const t of [-0.22, 0.22]) {
      ctx.beginPath();
      ctx.moveTo(t * length - length * 0.1, -halfWidth);
      ctx.lineTo(t * length + length * 0.1, 0);
      ctx.lineTo(t * length - length * 0.1, halfWidth);
      ctx.stroke();
    }
    ctx.restore();
  }
  for (const box of route.boxes) {
    if (!isSolidCoverBox(box) || box.minimapRole === 'hidden' || box.minimapRole === 'roof') continue;
    const [x, y, z] = box.center, [w, h, d] = box.size;

    const role = box.minimapRole ?? (box.kind === 'wall' || box.kind === 'pillar' ? 'wall' :
      box.kind === 'platform' ? 'elevated' : 'cover');
    if (y - h / 2 >= route.baseFloorY + 2.1) {
      if (role === 'elevated') rect(x - w / 2, x + w / 2, z - d / 2, z + d / 2, 'transparent', true);
      continue;
    }
    rect(x - w / 2, x + w / 2, z - d / 2, z + d / 2, role === 'wall' ? '#94A5B3' : '#827562', role === 'elevated');
  }
  layers.set(key, layer);
  return layer;
}

export function drawPreaimMinimap(ctx: CanvasRenderingContext2D, {
  route, lang, teachingMode, state, actualHfovDeg,
}: MinimapProps): void {
  const layer = floorplan(route, lang, teachingMode);
  if (!layer) return;
  ctx.setTransform(RESOLUTION, 0, 0, RESOLUTION, 0, 0);
  ctx.clearRect(0, 0, SIZE, SIZE);
  ctx.drawImage(layer, 0, 0, SIZE, SIZE);
  const p = projection(route);
  const x = p.x(state?.playerX ?? route.playerSpawn[0]);
  const y = p.y(state?.playerZ ?? route.playerSpawn[2]);
  const heading = -Math.PI / 2 - (state?.playerYawRad ?? route.playerSpawn[3]);
  const halfFov = actualHfovDeg * Math.PI / 360;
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
  if (teachingMode) {
    const active = route.angles[state?.currentAngleIndex ?? 0];
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (const angle of route.angles) {
      const px = p.x(angle.position[0]), py = p.y(angle.position[2]);
      const cleared = state?.clearedAngleIds?.includes(angle.id);
      if (angle === active && !cleared) {
        dot(px, py, 6.5 + Math.sin(performance.now() / 200), 'rgba(251,191,36,0.42)');
      }
      dot(px, py, 4.6, cleared ? '#677580' : angle === active ? '#FCD34D' : '#FCA5A5');
      ctx.fillStyle = '#101820';
      ctx.font = 'bold 8px sans-serif';
      ctx.fillText(cleared ? '✓' : String(angle.order), px, py);
    }
    if (active) {
      ctx.font = 'bold 10px sans-serif';
      ctx.fillStyle = '#FDE68A';
      ctx.fillText(active.order + ' · ' + (lang === 'en-US' ? active.calloutEn : active.calloutZh),
        SIZE / 2, SIZE - 9, SIZE - 12);
    }
  }
  dot(x, y, 4, '#10232A');
  dot(x, y, 2.8, '#5EEAD4');
}

export function PreaimMinimap({ route, lang, teachingMode, state, actualHfovDeg }: MinimapProps) {
  const ref = useRef<HTMLCanvasElement>(null);
  const label = lang === 'en-US' ? 'Tactical minimap' : '战术小地图';
  useEffect(() => {
    const ctx = ref.current?.getContext('2d');
    if (ctx) drawPreaimMinimap(ctx, { route, lang, teachingMode, state, actualHfovDeg });
  }, [route, lang, teachingMode, state, actualHfovDeg]);

  return <canvas ref={ref} width={SIZE * RESOLUTION} height={SIZE * RESOLUTION} role="img"
    aria-label={label} className="block size-[148px] shrink-0 rounded-lg border border-white/20 bg-[#101923]/85 shadow-lg backdrop-blur-sm xl:size-[176px]">{label}</canvas>;
}

import type React from 'react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Pause, Play, SkipBack, SkipForward } from 'lucide-react';
import { tr } from '../../core/i18n';
import { FULL_REPLAY_RUN_LIMIT } from '../../core/storage';
import type { AppLanguage, ReplayFrame } from '../../core/types';

export interface ReplayViewerProps {
  frames?: ReplayFrame[];
  durationSec: number;
  replayCompacted?: boolean;
  lang?: AppLanguage;
}

type ShotEvent = NonNullable<ReplayFrame['ev']>;

const TRAIL_SEC = 1.8;
const MARKER_SEC = 2.5;
const SPEEDS = [0.25, 0.5, 1, 2] as const;
const COLOR_TEAL = '#2DD4BF';
const COLOR_AMBER = '#F59E0B';
const COLOR_CORAL = '#FF4655';
const COLOR_GOLD = '#FBBF24';
const COLOR_KILL = '#34D399';
const COLOR_CURSOR = '#22D3EE';
const CANVAS_BG = '#0E141B';

const EVENT_COLOR: Record<ShotEvent, string> = {
  hit: COLOR_TEAL,
  head: COLOR_GOLD,
  kill: COLOR_KILL,
  miss: COLOR_CORAL,
};

interface ReplayData {
  n: number;
  ts: number[];
  /** Unwrapped cursor yaw (continuous across the 360° seam). */
  ys: number[];
  ps: number[];
  /** Unwrapped target yaw / pitch (NaN when the frame carried no target). */
  tys: number[];
  tps: number[];
  evs: (ShotEvent | undefined)[];
  eventIdx: number[];
  minY: number;
  maxY: number;
  minP: number;
  maxP: number;
  endSec: number;
}

interface Viewport {
  cy: number;
  cp: number;
  degPerPx: number;
}

function wrapDeg(a: number): number {
  return ((((a + 180) % 360) + 360) % 360) - 180;
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

function buildReplayData(frames: ReplayFrame[]): ReplayData {
  const n = frames.length;
  const ts: number[] = new Array(n);
  const ys: number[] = new Array(n);
  const ps: number[] = new Array(n);
  const tys: number[] = new Array(n);
  const tps: number[] = new Array(n);
  const evs: (ShotEvent | undefined)[] = new Array(n);
  const eventIdx: number[] = [];
  let minY = Infinity;
  let maxY = -Infinity;
  let minP = Infinity;
  let maxP = -Infinity;
  let lastT = 0;
  for (let i = 0; i < n; i++) {
    const f = frames[i];
    ts[i] = Math.max(f.t, lastT);
    lastT = ts[i];
    ys[i] = i === 0 ? f.y : ys[i - 1] + wrapDeg(f.y - frames[i - 1].y);
    ps[i] = f.p;
    if (f.ty !== undefined && f.tp !== undefined) {
      tys[i] = ys[i] + wrapDeg(f.ty - f.y);
      tps[i] = f.tp;
    } else {
      tys[i] = Number.NaN;
      tps[i] = Number.NaN;
    }
    evs[i] = f.ev;
    if (f.ev) eventIdx.push(i);
    minY = Math.min(minY, ys[i], Number.isNaN(tys[i]) ? Infinity : tys[i]);
    maxY = Math.max(maxY, ys[i], Number.isNaN(tys[i]) ? -Infinity : tys[i]);
    minP = Math.min(minP, ps[i], Number.isNaN(tps[i]) ? Infinity : tps[i]);
    maxP = Math.max(maxP, ps[i], Number.isNaN(tps[i]) ? -Infinity : tps[i]);
  }
  return { n, ts, ys, ps, tys, tps, evs, eventIdx, minY, maxY, minP, maxP, endSec: lastT };
}

/** Last frame index whose timestamp is <= time. */
function frameIndexAt(d: ReplayData, time: number): number {
  let lo = 0;
  let hi = d.n - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (d.ts[mid] <= time) lo = mid;
    else hi = mid - 1;
  }
  return lo;
}

function poseAt(d: ReplayData, time: number): { y: number; p: number; idx: number } {
  const i = frameIndexAt(d, time);
  if (i >= d.n - 1) return { y: d.ys[i], p: d.ps[i], idx: i };
  const span = d.ts[i + 1] - d.ts[i];
  const f = span > 1e-6 ? clamp((time - d.ts[i]) / span, 0, 1) : 0;
  return {
    y: d.ys[i] + (d.ys[i + 1] - d.ys[i]) * f,
    p: d.ps[i] + (d.ps[i + 1] - d.ps[i]) * f,
    idx: i,
  };
}

function lerpColor(a: [number, number, number], b: [number, number, number], t: number): string {
  const r = Math.round(a[0] + (b[0] - a[0]) * t);
  const g = Math.round(a[1] + (b[1] - a[1]) * t);
  const bl = Math.round(a[2] + (b[2] - a[2]) * t);
  return `${r},${g},${bl}`;
}

const RGB_TEAL: [number, number, number] = [0x2d, 0xd4, 0xbf];
const RGB_AMBER: [number, number, number] = [0xf5, 0x9e, 0x0b];
const RGB_CORAL: [number, number, number] = [0xff, 0x46, 0x55];

/** Returns "r,g,b" for an angular speed in deg/s (teal slow -> amber -> coral fast). */
function heatRgb(speedDegPerSec: number): string {
  const f = clamp(Math.log1p(speedDegPerSec / 20) / Math.log1p(30), 0, 1);
  return f < 0.5
    ? lerpColor(RGB_TEAL, RGB_AMBER, f / 0.5)
    : lerpColor(RGB_AMBER, RGB_CORAL, (f - 0.5) / 0.5);
}

function computeViewport(d: ReplayData, w: number, h: number, head: { y: number; p: number }): Viewport {
  const spanY = d.maxY - d.minY;
  const spanP = d.maxP - d.minP;
  const aspect = h / w;
  // Very wide sweeps (e.g. 360° scenarios) follow the playhead instead of fitting the whole run
  if (spanY > 90 || spanP > 50) {
    const halfW = 18;
    return { cy: head.y, cp: head.p, degPerPx: halfW / (w / 2) };
  }
  const halfW = Math.max(6, (spanY / 2) * 1.15 + 0.5);
  const halfH = Math.max(6 * aspect, (spanP / 2) * 1.15 + 0.5);
  return {
    cy: (d.minY + d.maxY) / 2,
    cp: (d.minP + d.maxP) / 2,
    degPerPx: Math.max(halfW / (w / 2), halfH / (h / 2)),
  };
}

function drawReplay(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  d: ReplayData,
  time: number,
  showGhost: boolean,
): void {
  ctx.clearRect(0, 0, w, h);
  ctx.fillStyle = CANVAS_BG;
  ctx.fillRect(0, 0, w, h);

  const head = poseAt(d, time);
  const vp = computeViewport(d, w, h, head);
  // Right-handed camera: -yaw looks right, so flip yaw for a screen-intuitive horizontal axis
  const sx = (yaw: number): number => w / 2 - (yaw - vp.cy) / vp.degPerPx;
  const sy = (pitch: number): number => h / 2 - (pitch - vp.cp) / vp.degPerPx;

  // Degree grid
  const halfDegW = (w / 2) * vp.degPerPx;
  const halfDegH = (h / 2) * vp.degPerPx;
  const viewSpan = Math.max(halfDegW, halfDegH) * 2;
  const step = viewSpan > 160 ? 20 : viewSpan > 70 ? 10 : 5;
  ctx.font = '9px ui-monospace, SFMono-Regular, Menlo, monospace';
  ctx.textBaseline = 'top';
  const drawGridLine = (horizontal: boolean, value: number): void => {
    const isAxis = value === 0;
    const isMajor = Math.abs(value) % (step * 2) === 0;
    ctx.strokeStyle = isAxis
      ? 'rgba(148,163,184,0.38)'
      : isMajor
        ? 'rgba(148,163,184,0.17)'
        : 'rgba(148,163,184,0.09)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    if (horizontal) {
      const y = Math.round(sy(value)) + 0.5;
      ctx.moveTo(0, y);
      ctx.lineTo(w, y);
    } else {
      const x = Math.round(sx(value)) + 0.5;
      ctx.moveTo(x, 0);
      ctx.lineTo(x, h);
    }
    ctx.stroke();
    if (isMajor || isAxis) {
      ctx.fillStyle = 'rgba(148,163,184,0.5)';
      if (horizontal) ctx.fillText(`${value}°`, 3, sy(value) + 2);
      else ctx.fillText(`${value}°`, sx(value) + 3, 2);
    }
  };
  const yawLo = Math.floor((vp.cy - halfDegW) / step) * step;
  const yawHi = Math.ceil((vp.cy + halfDegW) / step) * step;
  for (let v = yawLo; v <= yawHi; v += step) drawGridLine(false, v);
  const pLo = Math.floor((vp.cp - halfDegH) / step) * step;
  const pHi = Math.ceil((vp.cp + halfDegH) / step) * step;
  for (let v = pLo; v <= pHi; v += step) drawGridLine(true, v);

  // Faint full-run ghost path
  if (showGhost && d.n > 1) {
    ctx.strokeStyle = 'rgba(148,163,184,0.26)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let i = 0; i < d.n; i++) {
      const x = sx(d.ys[i]);
      const y = sy(d.ps[i]);
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
  }

  // Active target (step-held from the latest frame, smoothed when both ends carry a nearby target)
  const ti = head.idx;
  if (!Number.isNaN(d.tys[ti])) {
    let tyaw = d.tys[ti];
    let tpitch = d.tps[ti];
    if (ti < d.n - 1 && !Number.isNaN(d.tys[ti + 1])) {
      const dist = Math.hypot(d.tys[ti + 1] - tyaw, d.tps[ti + 1] - tpitch);
      const span = d.ts[ti + 1] - d.ts[ti];
      if (dist < 3 && span > 1e-6) {
        const f = clamp((time - d.ts[ti]) / span, 0, 1);
        tyaw += (d.tys[ti + 1] - tyaw) * f;
        tpitch += (d.tps[ti + 1] - tpitch) * f;
      }
    }
    const tx = sx(tyaw);
    const ty = sy(tpitch);
    const r = Math.max(7, 0.65 / vp.degPerPx);
    ctx.fillStyle = 'rgba(255,70,85,0.14)';
    ctx.strokeStyle = 'rgba(255,70,85,0.85)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(tx, ty, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }

  // Velocity-heat trail over the recent TRAIL_SEC window
  const trailStart = Math.max(0, time - TRAIL_SEC);
  const startPose = poseAt(d, trailStart);
  const pts: { t: number; y: number; p: number }[] = [{ t: trailStart, y: startPose.y, p: startPose.p }];
  for (let i = startPose.idx + 1; i < d.n && d.ts[i] < time; i++) {
    if (d.ts[i] > trailStart) pts.push({ t: d.ts[i], y: d.ys[i], p: d.ps[i] });
  }
  pts.push({ t: time, y: head.y, p: head.p });
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1];
    const b = pts[i];
    const dt = Math.max(b.t - a.t, 0.02);
    const speed = Math.hypot(b.y - a.y, b.p - a.p) / dt;
    const age = clamp((time - (a.t + b.t) / 2) / TRAIL_SEC, 0, 1);
    ctx.strokeStyle = `rgba(${heatRgb(speed)},${(1 - age * 0.78).toFixed(3)})`;
    ctx.lineWidth = 2.2 - age * 0.9;
    ctx.beginPath();
    ctx.moveTo(sx(a.y), sy(a.p));
    ctx.lineTo(sx(b.y), sy(b.p));
    ctx.stroke();
  }

  // Shot markers from the last MARKER_SEC
  for (const i of d.eventIdx) {
    const age = time - d.ts[i];
    if (age < 0 || age > MARKER_SEC) continue;
    const ev = d.evs[i] as ShotEvent;
    const x = sx(d.ys[i]);
    const y = sy(d.ps[i]);
    const fade = 1 - age / MARKER_SEC;
    const color = EVENT_COLOR[ev];
    ctx.save();
    ctx.globalAlpha = clamp(fade * 1.2, 0, 1);
    ctx.strokeStyle = color;
    ctx.fillStyle = color;
    if (ev === 'miss') {
      const s = 5;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(x - s, y - s);
      ctx.lineTo(x + s, y + s);
      ctx.moveTo(x + s, y - s);
      ctx.lineTo(x - s, y + s);
      ctx.stroke();
    } else {
      const grow = 1 - (1 - Math.min(1, age / 0.5)) ** 3;
      const radius = (ev === 'kill' ? 7 : 5) + (ev === 'kill' ? 20 : 13) * grow;
      ctx.lineWidth = ev === 'kill' ? 2.4 : 1.8;
      ctx.beginPath();
      ctx.arc(x, y, radius, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(x, y, 2.2, 0, Math.PI * 2);
      ctx.fill();
      if (ev === 'kill') {
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        for (let k = 0; k < 8; k++) {
          const ang = (k / 8) * Math.PI * 2;
          ctx.moveTo(x + Math.cos(ang) * (radius + 2), y + Math.sin(ang) * (radius + 2));
          ctx.lineTo(x + Math.cos(ang) * (radius + 2 + 6 * (1 - grow)), y + Math.sin(ang) * (radius + 2 + 6 * (1 - grow)));
        }
        ctx.stroke();
      }
    }
    ctx.restore();
  }

  // Cursor crosshair
  const cx = sx(head.y);
  const cyPx = sy(head.p);
  ctx.strokeStyle = COLOR_CURSOR;
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(cx - 9, cyPx);
  ctx.lineTo(cx - 3, cyPx);
  ctx.moveTo(cx + 3, cyPx);
  ctx.lineTo(cx + 9, cyPx);
  ctx.moveTo(cx, cyPx - 9);
  ctx.lineTo(cx, cyPx - 3);
  ctx.moveTo(cx, cyPx + 3);
  ctx.lineTo(cx, cyPx + 9);
  ctx.stroke();
  ctx.fillStyle = COLOR_CURSOR;
  ctx.beginPath();
  ctx.arc(cx, cyPx, 1.4, 0, Math.PI * 2);
  ctx.fill();
}

function pad(sec: number): string {
  return `${sec.toFixed(1).padStart(4, '0')}s`;
}

export function ReplayViewer({
  frames,
  durationSec,
  replayCompacted,
  lang,
}: ReplayViewerProps): React.ReactElement {
  const zh = lang !== 'en-US';
  const data = useMemo(
    () => (frames && frames.length > 2 ? buildReplayData(frames) : null),
    [frames],
  );
  const total = data ? Math.max(durationSec, data.endSec, 0.1) : Math.max(durationSec, 0.1);

  const [time, setTime] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState<number>(1);
  const [showGhost, setShowGhost] = useState(false);
  const [box, setBox] = useState({ w: 0, h: 0, dpr: 1 });

  const timeRef = useRef(0);
  const speedRef = useRef(1);
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  speedRef.current = speed;

  const seek = useCallback((t: number) => {
    timeRef.current = t;
    setTime(t);
  }, []);

  // Reset playback whenever a different run's frames arrive
  useEffect(() => {
    timeRef.current = 0;
    setTime(0);
    setPlaying(false);
  }, [frames]);

  // Playback loop
  useEffect(() => {
    if (!playing) return;
    let raf = 0;
    let last = performance.now();
    const tick = (now: number): void => {
      const dt = Math.min(0.1, (now - last) / 1000);
      last = now;
      const next = timeRef.current + dt * speedRef.current;
      if (next >= total) {
        timeRef.current = total;
        setTime(total);
        setPlaying(false);
        return;
      }
      timeRef.current = next;
      setTime(next);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [playing, total]);

  // High-DPI canvas sizing
  const hasCanvas = data !== null && !replayCompacted;
  useEffect(() => {
    const el = wrapRef.current;
    if (!hasCanvas || !el) return;
    const measure = (): void => {
      const rect = el.getBoundingClientRect();
      setBox({
        w: Math.max(1, Math.floor(rect.width)),
        h: Math.max(1, Math.floor(rect.height)),
        dpr: window.devicePixelRatio || 1,
      });
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [hasCanvas]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!hasCanvas || !data || !canvas || box.w < 2) return;
    const pxW = Math.round(box.w * box.dpr);
    const pxH = Math.round(box.h * box.dpr);
    if (canvas.width !== pxW) canvas.width = pxW;
    if (canvas.height !== pxH) canvas.height = pxH;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(box.dpr, 0, 0, box.dpr, 0, 0);
    drawReplay(ctx, box.w, box.h, data, time, showGhost);
  }, [hasCanvas, data, box, time, showGhost]);

  if (!data || replayCompacted) {
    return (
      <div className="flex items-center justify-center rounded-xl border border-dashed border-[var(--border-strong)] bg-[#0E141B] px-4 py-8 text-center text-xs leading-relaxed text-slate-400">
        {tr(lang, 'replay.empty', { n: FULL_REPLAY_RUN_LIMIT })}
      </div>
    );
  }

  const eventTimes = data.eventIdx.map((i) => data.ts[i]);
  const shotsDone = eventTimes.filter((t) => t <= time + 1e-6).length;

  const togglePlay = (): void => {
    if (playing) {
      setPlaying(false);
      return;
    }
    if (timeRef.current >= total - 0.001) seek(0);
    setPlaying(true);
  };
  const jumpPrev = (): void => {
    const target = [...eventTimes].reverse().find((t) => t < time - 0.05);
    seek(target ?? 0);
  };
  const jumpNext = (): void => {
    const target = eventTimes.find((t) => t > time + 0.02);
    if (target !== undefined) seek(target);
  };

  const btn =
    'inline-flex h-7 items-center justify-center gap-1 rounded-md border border-[var(--border-main)] bg-[var(--bg-subtle)] px-2 text-[11px] font-semibold text-[var(--text-secondary)] transition hover:border-[var(--border-strong)] hover:text-[var(--text-primary)] disabled:cursor-not-allowed disabled:opacity-40';

  return (
    <div className="flex flex-col gap-2.5">
      <div
        ref={wrapRef}
        className="relative aspect-[16/9] max-h-[240px] w-full overflow-hidden rounded-lg border border-[var(--border-main)]"
        style={{ background: CANVAS_BG }}
      >
        <canvas ref={canvasRef} className="absolute inset-0 h-full w-full" />
      </div>

      <div className="flex flex-wrap items-center gap-1.5">
        <button type="button" onClick={togglePlay} className={`${btn} min-w-[68px]`}>
          {playing ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
          {tr(lang, playing ? 'replay.pause' : 'replay.play')}
        </button>
        <button type="button" onClick={jumpPrev} disabled={eventTimes.length === 0} className={btn}>
          <SkipBack className="h-3.5 w-3.5" />
          {tr(lang, 'replay.prevShot')}
        </button>
        <button type="button" onClick={jumpNext} disabled={eventTimes.length === 0} className={btn}>
          {tr(lang, 'replay.nextShot')}
          <SkipForward className="h-3.5 w-3.5" />
        </button>
        <div className="ml-1 inline-flex items-center gap-1">
          {SPEEDS.map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => setSpeed(s)}
              aria-pressed={speed === s}
              className={`${btn} font-mono-num ${
                speed === s
                  ? '!border-[var(--accent-teal)] !bg-[var(--accent-teal-soft)] !text-[var(--accent-teal)]'
                  : ''
              }`}
            >
              {s}×
            </button>
          ))}
        </div>
        <label className="ml-1 inline-flex cursor-pointer items-center gap-1 text-[11px] text-[var(--text-secondary)]">
          <input
            type="checkbox"
            checked={showGhost}
            onChange={(e) => setShowGhost(e.target.checked)}
            style={{ accentColor: COLOR_TEAL }}
          />
          {zh ? '全程轨迹' : 'Full path'}
        </label>
        <div className="font-mono-num ml-auto flex items-center gap-3 text-[11px] text-[var(--text-muted)]">
          <span>
            {pad(time)} / {pad(total)}
          </span>
          <span>
            {zh
              ? `第 ${shotsDone} / ${eventTimes.length} 枪`
              : `Shot ${shotsDone} / ${eventTimes.length}`}
          </span>
        </div>
      </div>

      <div className="relative h-6">
        <div className="pointer-events-none absolute inset-x-[7px] top-0 h-2">
          {data.eventIdx.map((i) => (
            <span
              key={i}
              className="absolute top-0 h-2 w-px"
              style={{
                left: `${clamp(data.ts[i] / total, 0, 1) * 100}%`,
                background: EVENT_COLOR[data.evs[i] as ShotEvent],
                opacity: 0.9,
              }}
            />
          ))}
        </div>
        <input
          type="range"
          min={0}
          max={total}
          step={0.01}
          value={Math.min(time, total)}
          aria-label={tr(lang, 'replay.title')}
          onChange={(e) => {
            setPlaying(false);
            seek(Number(e.target.value));
          }}
          className="absolute inset-x-0 bottom-0 h-4 w-full cursor-pointer"
          style={{ accentColor: COLOR_TEAL }}
        />
      </div>

      <div className="flex flex-wrap items-center gap-x-3.5 gap-y-1 text-[10px] text-[var(--text-muted)]">
        <span className="inline-flex items-center gap-1">
          <span
            className="h-1.5 w-8 rounded-full"
            style={{ background: `linear-gradient(90deg, ${COLOR_TEAL}, ${COLOR_AMBER}, ${COLOR_CORAL})` }}
          />
          {tr(lang, 'replay.legendTrail')}
        </span>
        <span className="inline-flex items-center gap-1">
          <span className="h-2 w-2 rounded-full border" style={{ borderColor: COLOR_CORAL }} />
          {tr(lang, 'replay.legendTarget')}
        </span>
        <span className="inline-flex items-center gap-1">
          <span className="h-2 w-2 rounded-full border" style={{ borderColor: COLOR_TEAL }} />
          {tr(lang, 'replay.legendHit')}
        </span>
        <span className="inline-flex items-center gap-1" style={{ color: COLOR_CORAL }}>
          ×<span className="text-[var(--text-muted)]">{tr(lang, 'replay.legendMiss')}</span>
        </span>
      </div>
    </div>
  );
}

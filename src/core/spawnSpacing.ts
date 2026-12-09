/**
 * Pure 1D & 2D anti-squeeze and anti-same-pocket target spawn placement helpers.
 *
 * Solves the 1D pigeonhole pocket-trapping problem in multi-target static line drills
 * (such as `headshot-line`, `slope-flick`, and `micro-horizontal-switch`) as well as
 * compact 2D multi-target clusters (`three-target-micro`, `sniper-micro`, `four-target`),
 * ensuring replacement targets never repeatedly respawn in the exact pocket just cleared.
 */

export interface Interval1D {
  readonly start: number;
  readonly end: number;
}

export interface SpawnPoint3D {
  x: number;
  y: number;
  z: number;
}

export interface AntiSqueeze1DParams {
  halfWidth: number;
  minSpacing: number;
  existingXs: readonly number[];
  lastKilledX?: number | null;
  minFromLastKill?: number;
  rng?: () => number;
}

export interface AntiSqueeze2DParams {
  halfWidth: number;
  halfHeight: number;
  centerY: number;
  minY: number;
  distMin: number;
  distMax: number;
  minSpacing: number;
  existingPositions: ReadonlyArray<{ x: number; y: number; z: number }>;
  lastKilledPos?: { x: number; y: number; z: number } | null;
  minFromLastKill?: number;
  rng?: () => number;
  /** Optional upper Y clamp (defaults to Math.min(9.5, Math.max(minY, centerY + halfHeight))). */
  maxY?: number;
  /** Optional center-return outer-ring constraint matching AimEngine center_return / motion_return. */
  avoidCenter?: boolean;
}

const EPSILON = 1e-9;
const MIN_USABLE_INTERVAL_WIDTH = 1e-5;

function clampUnitRandom(raw: number): number {
  if (!Number.isFinite(raw) || raw <= 0) return 0;
  if (raw >= 1) return 1 - 1e-12;
  return raw;
}

function clamp(value: number, min: number, max: number): number {
  if (value < min) return min;
  if (value > max) return max;
  return value;
}

/**
 * Computes exact closed valid intervals within `[-halfWidth, +halfWidth]` that satisfy
 * `|x - existing| >= minSpacing` for every finite coordinate in `existingXs`.
 */
export function computeValid1DIntervals(
  halfWidth: number,
  minSpacing: number,
  existingXs: readonly number[],
): Interval1D[] {
  const hw = Number.isFinite(halfWidth) ? Math.max(0, halfWidth) : 0;
  const spacing = Number.isFinite(minSpacing) ? Math.max(0, minSpacing) : 0;
  if (hw === 0) {
    for (let i = 0; i < existingXs.length; i++) {
      const e = existingXs[i];
      if (Number.isFinite(e) && Math.abs(e) < spacing - EPSILON) {
        return [];
      }
    }
    return [{ start: 0, end: 0 }];
  }

  if (spacing <= 0 || existingXs.length === 0) {
    return [{ start: -hw, end: hw }];
  }

  // Collect open forbidden intervals (e - spacing, e + spacing)
  const forbidden: Array<{ start: number; end: number }> = [];
  for (let i = 0; i < existingXs.length; i++) {
    const e = existingXs[i];
    if (!Number.isFinite(e)) continue;
    const fStart = e - spacing;
    const fEnd = e + spacing;
    if (fEnd <= -hw || fStart >= hw) continue;
    forbidden.push({ start: fStart, end: fEnd });
  }

  if (forbidden.length === 0) {
    return [{ start: -hw, end: hw }];
  }

  forbidden.sort((a, b) => a.start - b.start || a.end - b.end);

  // Merge strictly overlapping open intervals: (a, b) U (b, c) leaves x = b valid!
  const merged: Array<{ start: number; end: number }> = [forbidden[0]];
  for (let i = 1; i < forbidden.length; i++) {
    const cur = merged[merged.length - 1];
    const next = forbidden[i];
    if (next.start < cur.end - EPSILON) {
      if (next.end > cur.end) cur.end = next.end;
    } else {
      merged.push({ start: next.start, end: next.end });
    }
  }

  const valid: Interval1D[] = [];
  let cursor = -hw;

  for (let i = 0; i < merged.length; i++) {
    const f = merged[i];
    if (f.end <= cursor) continue;
    if (f.start > hw) break;

    if (f.start >= cursor) {
      const segEnd = Math.min(hw, f.start);
      if (segEnd >= cursor - EPSILON) {
        valid.push({ start: cursor, end: Math.max(cursor, segEnd) });
      }
    }
    cursor = Math.max(cursor, f.end);
    if (cursor > hw) break;
  }

  if (cursor <= hw) {
    valid.push({ start: cursor, end: hw });
  }

  return valid;
}

/**
 * Subtracts a single open interval `(exStart, exEnd)` from sorted closed intervals.
 */
function subtractOpenInterval(
  intervals: readonly Interval1D[],
  exStart: number,
  exEnd: number,
): Interval1D[] {
  if (exEnd <= exStart + EPSILON) return [...intervals];
  const out: Interval1D[] = [];

  for (let i = 0; i < intervals.length; i++) {
    const seg = intervals[i];
    if (exEnd <= seg.start || exStart >= seg.end) {
      // Disjoint (or open exclusion merely touches closed endpoint, leaving endpoint valid)
      if (exEnd === seg.start || exStart === seg.end) {
        out.push(seg);
      } else if (exEnd < seg.start || exStart > seg.end) {
        out.push(seg);
      }
      continue;
    }

    // Left surviving closed piece [seg.start, exStart]
    if (exStart >= seg.start) {
      out.push({ start: seg.start, end: exStart });
    }
    // Right surviving closed piece [exEnd, seg.end]
    if (exEnd <= seg.end) {
      out.push({ start: exEnd, end: seg.end });
    }
  }

  return out;
}

/**
 * Picks a sample from valid closed intervals weighted by interval width and distance from `lastKilledX`.
 */
function sampleWeightedIntervals(
  intervals: readonly Interval1D[],
  halfWidth: number,
  lastKilledX: number | null,
  rng: () => number,
): number {
  const nonDegenerate = intervals.filter((s) => s.end - s.start >= MIN_USABLE_INTERVAL_WIDTH);
  const pool = nonDegenerate.length > 0 ? nonDegenerate : intervals;

  if (pool.length === 0) return 0;

  if (pool.length === 1) {
    const only = pool[0];
    const span = only.end - only.start;
    if (span <= MIN_USABLE_INTERVAL_WIDTH) return 0.5 * (only.start + only.end);
    return only.start + clampUnitRandom(rng()) * span;
  }

  const invHw = halfWidth > EPSILON ? 1 / halfWidth : 1;
  let totalWeight = 0;
  const weights = new Array<number>(pool.length);

  for (let i = 0; i < pool.length; i++) {
    const seg = pool[i];
    const width = Math.max(1e-4, seg.end - seg.start);
    const mid = 0.5 * (seg.start + seg.end);
    const farBonus =
      lastKilledX !== null ? 1 + 0.75 * Math.abs(mid - lastKilledX) * invHw : 1;
    const w = width * farBonus;
    weights[i] = w;
    totalWeight += w;
  }

  let pick = clampUnitRandom(rng()) * totalWeight;
  let chosen = pool[pool.length - 1];
  for (let i = 0; i < pool.length; i++) {
    pick -= weights[i];
    if (pick <= 0) {
      chosen = pool[i];
      break;
    }
  }

  const span = chosen.end - chosen.start;
  if (span <= MIN_USABLE_INTERVAL_WIDTH) {
    return 0.5 * (chosen.start + chosen.end);
  }
  return chosen.start + clampUnitRandom(rng()) * span;
}

/**
 * Deterministic largest-gap midpoint fallback when 1D `minSpacing` is over-packed.
 * Excludes the gap containing `lastKilledX` whenever any other gap >= `minSpacing * 0.75` exists.
 */
function pickLargestOpenGapFallback1D(
  halfWidth: number,
  minSpacing: number,
  existingXs: readonly number[],
  lastKilledX: number | null,
): number {
  const inside: number[] = [];
  for (let i = 0; i < existingXs.length; i++) {
    const e = existingXs[i];
    if (Number.isFinite(e) && e > -halfWidth && e < halfWidth) {
      inside.push(e);
    }
  }
  inside.sort((a, b) => a - b);

  if (inside.length === 0) {
    if (lastKilledX !== null) {
      return lastKilledX >= 0 ? -halfWidth * 0.5 : halfWidth * 0.5;
    }
    return 0;
  }

  interface GapCandidate {
    start: number;
    end: number;
    width: number;
    mid: number;
    containsLastKill: boolean;
  }

  const boundaries = [-halfWidth, ...inside, halfWidth];
  const gaps: GapCandidate[] = [];

  for (let i = 0; i < boundaries.length - 1; i++) {
    const start = boundaries[i];
    const end = boundaries[i + 1];
    const width = end - start;
    if (width <= EPSILON) continue;
    const mid = 0.5 * (start + end);
    const containsLastKill =
      lastKilledX !== null &&
      lastKilledX >= start - EPSILON &&
      lastKilledX <= end + EPSILON;
    gaps.push({ start, end, width, mid, containsLastKill });
  }

  if (gaps.length === 0) return 0;

  const altMinWidth = minSpacing * 0.75;
  const freshGaps =
    lastKilledX !== null
      ? gaps.filter((g) => !g.containsLastKill && g.width >= altMinWidth - EPSILON)
      : [];

  const candidates = freshGaps.length > 0 ? freshGaps : gaps;
  let best = candidates[0];
  for (let i = 1; i < candidates.length; i++) {
    const g = candidates[i];
    if (g.width > best.width + EPSILON) {
      best = g;
    } else if (
      Math.abs(g.width - best.width) <= EPSILON &&
      lastKilledX !== null &&
      Math.abs(g.mid - lastKilledX) > Math.abs(best.mid - lastKilledX)
    ) {
      best = g;
    }
  }

  return clamp(best.mid, -halfWidth, halfWidth);
}

/**
 * Picks an anti-squeeze 1D horizontal X coordinate in `[-halfWidth, +halfWidth]` that:
 * 1. Respects `|x - existing| >= minSpacing` for all surviving targets whenever feasible,
 * 2. Strongly excludes `[lastKilledX - minFromLastKill, lastKilledX + minFromLastKill]`
 *    (default `Math.max(minSpacing * 1.15, halfWidth * 0.42)`), relaxing smoothly to the
 *    farthest valid sub-intervals if all surviving targets pack one side of the range,
 * 3. Falls back to the midpoint of the largest open gap (excluding `lastKilledX` whenever
 *    any other gap >= `minSpacing * 0.75` exists) if `minSpacing` is over-packed.
 */
export function pickAntiSqueeze1DX(params: AntiSqueeze1DParams): number {
  const hw = Number.isFinite(params.halfWidth) ? Math.max(0, params.halfWidth) : 0;
  if (hw === 0) return 0;

  const spacing = Number.isFinite(params.minSpacing) ? Math.max(0, params.minSpacing) : 0;
  const rng = params.rng ?? Math.random;
  const hasLastKill =
    typeof params.lastKilledX === 'number' && Number.isFinite(params.lastKilledX);
  const killX = hasLastKill ? params.lastKilledX! : null;
  const defaultMinFromKill = Math.max(spacing * 1.15, hw * 0.42);
  const killRadius = hasLastKill
    ? Math.max(
        0,
        typeof params.minFromLastKill === 'number' && Number.isFinite(params.minFromLastKill)
          ? params.minFromLastKill
          : defaultMinFromKill,
      )
    : 0;

  const livingValid = computeValid1DIntervals(hw, spacing, params.existingXs);
  if (livingValid.length === 0) {
    return pickLargestOpenGapFallback1D(hw, spacing, params.existingXs, killX);
  }

  if (killX === null || killRadius <= 0) {
    return clamp(sampleWeightedIntervals(livingValid, hw, null, rng), -hw, hw);
  }

  const strictValid = subtractOpenInterval(
    livingValid,
    killX - killRadius,
    killX + killRadius,
  );
  const strictNonDegenerate = strictValid.filter(
    (s) => s.end - s.start >= MIN_USABLE_INTERVAL_WIDTH,
  );

  if (strictNonDegenerate.length > 0) {
    return clamp(sampleWeightedIntervals(strictNonDegenerate, hw, killX, rng), -hw, hw);
  }

  // If strict killRadius covered all livingValid intervals (e.g. 3 bots tightly packed on one half),
  // compute the exact maximum achievable |x - killX| inside livingValid and sample its outer band.
  let maxKillDist = 0;
  for (let i = 0; i < livingValid.length; i++) {
    const seg = livingValid[i];
    const dStart = Math.abs(seg.start - killX);
    const dEnd = Math.abs(seg.end - killX);
    if (dStart > maxKillDist) maxKillDist = dStart;
    if (dEnd > maxKillDist) maxKillDist = dEnd;
  }

  if (maxKillDist > MIN_USABLE_INTERVAL_WIDTH) {
    const targetFloor = Math.min(spacing * 1.2, maxKillDist * 0.96);
    const bandWidth = Math.min(spacing * 0.22, maxKillDist * 0.14);
    const relaxedRadius = Math.max(targetFloor, maxKillDist - bandWidth);
    const relaxedValid = subtractOpenInterval(
      livingValid,
      killX - relaxedRadius,
      killX + relaxedRadius,
    );
    if (relaxedValid.length > 0) {
      return clamp(sampleWeightedIntervals(relaxedValid, hw, killX, rng), -hw, hw);
    }
  }

  if (strictValid.length > 0) {
    return clamp(sampleWeightedIntervals(strictValid, hw, killX, rng), -hw, hw);
  }

  return clamp(sampleWeightedIntervals(livingValid, hw, killX, rng), -hw, hw);
}

/** Ergonomic alias for `pickAntiSqueeze1DX` when replacing `pickSpacedHorizontalX` in `AimEngine`. */
export const pickAntiSqueezeHorizontalX = pickAntiSqueeze1DX;

/**
 * Picks an anti-squeeze 3D world spawn position `{ x, y, z }` across 2D/3D target zones:
 * - Enforces distance `>= minSpacing` from all living targets AND `>= minFromLastKill`
 *   from `lastKilledPos` (checking frontal XY separation whenever the frontal box is wide
 *   enough so targets never stack directly behind each other along `-Z`).
 * - Delegates quasi-1D horizontal strips (`spanY <= minSpacing * 0.55`) to exact `pickAntiSqueeze1DX`.
 * - Uses random + stratified grid-jitter candidates and selects the candidate maximizing
 *   `minDistToLiving + 0.65 * distToLastKill` if all attempts collide.
 */
export function pickAntiSqueeze2D(params: AntiSqueeze2DParams): SpawnPoint3D {
  const hw = Number.isFinite(params.halfWidth) ? Math.max(0, params.halfWidth) : 0;
  const hh = Number.isFinite(params.halfHeight) ? Math.max(0, params.halfHeight) : 0;
  const dMin = Number.isFinite(params.distMin) ? Math.max(0.5, params.distMin) : 15;
  const dMax = Number.isFinite(params.distMax) ? Math.max(dMin, params.distMax) : dMin;
  const spacing = Number.isFinite(params.minSpacing) ? Math.max(0, params.minSpacing) : 0;
  const rng = params.rng ?? Math.random;

  const lowY = Math.max(params.minY, params.centerY - hh);
  const defaultHighY = Math.min(9.5, params.centerY + hh);
  const highY = Math.max(
    lowY,
    typeof params.maxY === 'number' && Number.isFinite(params.maxY)
      ? params.maxY
      : defaultHighY,
  );

  const spanX = 2 * hw;
  const spanY = highY - lowY;
  const avoidCenter = Boolean(params.avoidCenter);

  const hasLastKill =
    params.lastKilledPos != null &&
    Number.isFinite(params.lastKilledPos.x) &&
    Number.isFinite(params.lastKilledPos.y) &&
    Number.isFinite(params.lastKilledPos.z);
  const killPos = hasLastKill ? params.lastKilledPos! : null;

  const isHorizontalStrip = spanY <= Math.max(1e-4, spacing * 0.55) && spanX >= spacing * 1.5;
  const reachHalf = Math.hypot(hw, spanY * 0.5);
  const defaultMinFromKill = isHorizontalStrip
    ? Math.max(spacing * 1.15, hw * 0.42)
    : Math.max(spacing * 1.2, reachHalf * 0.36);
  const killRadius = hasLastKill
    ? Math.max(
        0,
        typeof params.minFromLastKill === 'number' && Number.isFinite(params.minFromLastKill)
          ? params.minFromLastKill
          : defaultMinFromKill,
      )
    : 0;

  // Fast exact 1D interval solver for horizontal line / narrow strip drills (headshot-line, micro-horizontal-switch)
  if (isHorizontalStrip && !avoidCenter) {
    const existingXs = new Array<number>(params.existingPositions.length);
    for (let i = 0; i < params.existingPositions.length; i++) {
      existingXs[i] = params.existingPositions[i].x;
    }
    const x = pickAntiSqueeze1DX({
      halfWidth: hw,
      minSpacing: spacing,
      existingXs,
      lastKilledX: killPos ? killPos.x : null,
      minFromLastKill: killRadius,
      rng,
    });
    const y = spanY > EPSILON ? lowY + clampUnitRandom(rng()) * spanY : lowY;
    const z = -(dMin + (dMax > dMin ? clampUnitRandom(rng()) * (dMax - dMin) : 0));
    return { x, y, z };
  }

  const useFrontal2D = Math.hypot(spanX, spanY) >= spacing * 1.25;
  const minCenterDist = avoidCenter
    ? Math.min(Math.max(2.0, spacing), Math.max(spacing, reachHalf * 0.52))
    : 0;

  let best: SpawnPoint3D = {
    x: 0,
    y: clamp(params.centerY, lowY, highY),
    z: -dMin,
  };
  let bestObjective = -Infinity;

  // 24 uniform random attempts (frontal 2D anti-occlusion when wide enough) +
  // 16 stratified 4x4 grid-jitter attempts ensuring tight corners are never missed.
  const RANDOM_ATTEMPTS = 24;
  const GRID_COLS = 4;
  const GRID_ROWS = 4;
  const TOTAL_ATTEMPTS = RANDOM_ATTEMPTS + GRID_COLS * GRID_ROWS;
  const gridOffset = Math.floor(clampUnitRandom(rng()) * (GRID_COLS * GRID_ROWS));

  for (let attempt = 0; attempt < TOTAL_ATTEMPTS; attempt++) {
    let cx: number;
    let cy: number;
    if (attempt < RANDOM_ATTEMPTS) {
      cx = -hw + clampUnitRandom(rng()) * spanX;
      cy = spanY > EPSILON ? lowY + clampUnitRandom(rng()) * spanY : lowY;
    } else {
      const cellIdx = (attempt - RANDOM_ATTEMPTS + gridOffset) % (GRID_COLS * GRID_ROWS);
      const col = cellIdx % GRID_COLS;
      const row = Math.floor(cellIdx / GRID_COLS);
      const u = (col + clampUnitRandom(rng())) / GRID_COLS;
      const v = (row + clampUnitRandom(rng())) / GRID_ROWS;
      cx = -hw + u * spanX;
      cy = spanY > EPSILON ? lowY + v * spanY : lowY;
    }
    const cz = -(dMin + (dMax > dMin ? clampUnitRandom(rng()) * (dMax - dMin) : 0));

    if (avoidCenter) {
      const distFromCenter = Math.hypot(cx, cy - params.centerY);
      if (distFromCenter < minCenterDist) continue;
    }

    let minDist2DLiving = Infinity;
    let minDist3DLiving = Infinity;
    const existing = params.existingPositions;
    for (let i = 0; i < existing.length; i++) {
      const other = existing[i];
      const dx = cx - other.x;
      const dy = cy - other.y;
      const dz = cz - other.z;
      const d2 = Math.hypot(dx, dy);
      const d3 = Math.hypot(dx, dy, dz);
      if (d2 < minDist2DLiving) minDist2DLiving = d2;
      if (d3 < minDist3DLiving) minDist3DLiving = d3;
    }

    let dist2DLastKill = 0;
    let dist3DLastKill = 0;
    if (killPos !== null) {
      const kdx = cx - killPos.x;
      const kdy = cy - killPos.y;
      const kdz = cz - killPos.z;
      dist2DLastKill = Math.hypot(kdx, kdy);
      dist3DLastKill = Math.hypot(kdx, kdy, kdz);
    }

    // Prefer frontal 2D (X, Y) clearance first so targets never stack along sightline -Z
    const checkFrontal = useFrontal2D && attempt < RANDOM_ATTEMPTS + 8;
    const effLivingDist = checkFrontal ? minDist2DLiving : minDist3DLiving;
    const effKillDist = checkFrontal ? dist2DLastKill : dist3DLastKill;

    const livingOk = existing.length === 0 || effLivingDist >= spacing;
    const killOk = killPos === null || effKillDist >= killRadius;

    if (livingOk && killOk) {
      return { x: cx, y: cy, z: cz };
    }

    // Fallback objective: maximize minDistToLiving + 0.65 * distToLastKill
    const scoreLiving =
      existing.length === 0
        ? 0
        : useFrontal2D
          ? minDist2DLiving
          : minDist3DLiving;
    const scoreKill =
      killPos === null ? 0 : useFrontal2D ? dist2DLastKill : dist3DLastKill;
    const objective = scoreLiving + 0.65 * scoreKill;

    if (objective > bestObjective) {
      bestObjective = objective;
      best = { x: cx, y: cy, z: cz };
    }
  }

  return best;
}

/** Ergonomic alias for `pickAntiSqueeze2D` when replacing `pickSpacedPosition` in `AimEngine`. */
export const pickAntiSqueezePosition = pickAntiSqueeze2D;

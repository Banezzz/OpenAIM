import { describe, expect, it } from 'vitest';
import { BUILTIN_SCENARIOS } from '../scenarios';
import {
  computeValid1DIntervals,
  pickAntiSqueeze1DX,
  pickAntiSqueeze2D,
  pickAntiSqueezeHorizontalX,
  pickAntiSqueezePosition,
} from '../spawnSpacing';

/** Deterministic Mulberry32 PRNG for reproducible empirical spawn simulations. */
function createMulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

describe('computeValid1DIntervals', () => {
  it('subtracts open exclusion intervals and preserves exact boundary clearances', () => {
    // Targets at -4, 0, +4 with minSpacing = 2 on [-6, +6] leave isolated valid points -6, -2, +2, +6
    const tight = computeValid1DIntervals(6, 2, [-4, 0, 4]);
    expect(tight).toEqual([
      { start: -6, end: -6 },
      { start: -2, end: -2 },
      { start: 2, end: 2 },
      { start: 6, end: 6 },
    ]);

    // Target at -5 with minSpacing = 2 on [-6, +6] eliminates [-6, -3) and leaves [-3, +6]
    const clippedLeft = computeValid1DIntervals(6, 2, [-5]);
    expect(clippedLeft).toEqual([{ start: -3, end: 6 }]);

    // 3 bots on widened headshot-line [-8.2, +8.2] with minSpacing = 1.85 leave 4 distinct open pockets
    const open = computeValid1DIntervals(8.2, 1.85, [-5.1, -0.4, 4.8]);
    expect(open).toHaveLength(4);
    const totalWidth = open.reduce((acc, seg) => acc + (seg.end - seg.start), 0);
    expect(totalWidth).toBeCloseTo(5.3, 5);
  });
});

describe('1D horizontal anti-squeeze respawn (headshot-line, slope-flick, micro-horizontal-switch)', () => {
  it('exposes widened anti-squeeze slack on headshot-line, slope-flick, and micro-horizontal-switch (+ strafe variants)', () => {
    const headshot = BUILTIN_SCENARIOS.find((s) => s.id === 'headshot-line')!;
    expect(headshot.targetCount).toBe(4);
    expect(headshot.spawnWidth).toBe(16.4);
    expect(headshot.minSpacing).toBe(1.85);
    expect(headshot.distanceMin).toBe(16.5);
    expect(headshot.distanceMax).toBe(18.5);

    const headshotStrafe = BUILTIN_SCENARIOS.find((s) => s.id === 'headshot-line-strafe')!;
    expect(headshotStrafe.spawnWidth).toBe(16.4);
    expect(headshotStrafe.minSpacing).toBe(1.85);

    const slope = BUILTIN_SCENARIOS.find((s) => s.id === 'slope-flick')!;
    expect(slope.spawnWidth).toBe(14.6);
    expect(slope.minSpacing).toBe(1.95);

    const slopeStrafe = BUILTIN_SCENARIOS.find((s) => s.id === 'slope-flick-strafe')!;
    expect(slopeStrafe.spawnWidth).toBe(14.6);
    expect(slopeStrafe.minSpacing).toBe(1.95);

    const microHoriz = BUILTIN_SCENARIOS.find((s) => s.id === 'micro-horizontal-switch')!;
    expect(microHoriz.spawnWidth).toBe(4.4);
    expect(microHoriz.minSpacing).toBe(0.52);

    expect(pickAntiSqueezeHorizontalX).toBe(pickAntiSqueeze1DX);
    expect(pickAntiSqueezePosition).toBe(pickAntiSqueeze2D);
  });

  it('prevents same-pocket clustering across 200 consecutive single-target kills on headshot-line (frozen 3 static bots)', () => {
    const headshot = BUILTIN_SCENARIOS.find((s) => s.id === 'headshot-line')!;
    const halfWidth = headshot.spawnWidth * 0.5; // 8.2
    const minSpacing = headshot.minSpacing; // 1.85
    const seeds = [0x51a7e1, 0x10293847, 0xdeadbeef, 0x7f4a7c15, 0x31415926];
    const allSpawnedXs: number[] = [];

    for (const seed of seeds) {
      const rng = createMulberry32(seed);
      const bots: number[] = [];
      for (let i = 0; i < headshot.targetCount; i++) {
        bots.push(
          pickAntiSqueeze1DX({
            halfWidth,
            minSpacing,
            existingXs: bots,
            rng,
          }),
        );
      }
      expect(bots).toHaveLength(4);

      // Simulate 200 consecutive kills where the player ONLY shoots the 1 active replacement bot
      // (leaving the other 3 static bots completely untouched for the entire run)
      const spawnedXs: number[] = [];
      let farRespawnCount = 0;
      const totalKills = 200;

      for (let k = 0; k < totalKills; k++) {
        const lastKilledX = bots.pop()!;
        const newX = pickAntiSqueeze1DX({
          halfWidth,
          minSpacing,
          existingXs: bots,
          lastKilledX,
          rng,
        });

        expect(newX).toBeGreaterThanOrEqual(-halfWidth);
        expect(newX).toBeLessThanOrEqual(halfWidth);

        for (const survivingX of bots) {
          expect(Math.abs(newX - survivingX)).toBeGreaterThanOrEqual(minSpacing - 1e-6);
        }

        if (Math.abs(newX - lastKilledX) >= 2.2) {
          farRespawnCount += 1;
        }

        bots.push(newX);
        spawnedXs.push(newX);
        allSpawnedXs.push(newX);
      }

      // Must exceed 95% anti-pocket jump rate (mathematically guaranteed 100% by Lebesgue slack >= 5.30m)
      expect(farRespawnCount / totalKills).toBeGreaterThan(0.95);
      expect(farRespawnCount).toBe(totalKills);

      // Verify widened headshot-line always leaves >= 5.3m of valid open span even with 3 frozen bots,
      // and the 200 respawns explore > 92% of the full legally unblocked span while the 4-bot line spans > 13.5m.
      const validDomain = computeValid1DIntervals(halfWidth, minSpacing, bots.slice(0, 3));
      const validSpan =
        validDomain[validDomain.length - 1].end - validDomain[0].start;
      expect(validSpan).toBeGreaterThanOrEqual(5.3 - 1e-6);

      const minSpawn = Math.min(...spawnedXs);
      const maxSpawn = Math.max(...spawnedXs);
      expect(maxSpawn - minSpawn).toBeGreaterThan(validSpan * 0.92);

      const fullMin = Math.min(...bots.slice(0, 3), minSpawn);
      const fullMax = Math.max(...bots.slice(0, 3), maxSpawn);
      expect(fullMax - fullMin).toBeGreaterThan(13.5);
    }

    // Across runs, respawns cover the full [-8.2, +8.2] horizontal line (> 15.5m span)
    expect(Math.min(...allSpawnedXs)).toBeLessThan(-7.8);
    expect(Math.max(...allSpawnedXs)).toBeGreaterThan(7.8);
  });

  it('prevents zone-camping and lazy-crosshair farming across 200 kills (right-edge camp & adversarial 1-side pack)', () => {
    const halfWidth = 8.2;
    const minSpacing = 1.85;
    const rng = createMulberry32(0x9b3779b9);

    // 1. Right-edge zone camper: player always shoots whichever of the 4 bots is rightmost
    const bots: number[] = [];
    for (let i = 0; i < 4; i++) {
      bots.push(pickAntiSqueeze1DX({ halfWidth, minSpacing, existingXs: bots, rng }));
    }

    let farCount = 0;
    const spawnedXs: number[] = [];
    for (let k = 0; k < 200; k++) {
      let rightmostIdx = 0;
      for (let i = 1; i < bots.length; i++) {
        if (bots[i] > bots[rightmostIdx]) rightmostIdx = i;
      }
      const [lastKilledX] = bots.splice(rightmostIdx, 1);
      const newX = pickAntiSqueeze1DX({
        halfWidth,
        minSpacing,
        existingXs: bots,
        lastKilledX,
        rng,
      });

      for (const bx of bots) {
        expect(Math.abs(newX - bx)).toBeGreaterThanOrEqual(minSpacing - 1e-6);
      }
      if (Math.abs(newX - lastKilledX) >= 2.2) farCount += 1;
      bots.push(newX);
      spawnedXs.push(newX);
    }

    expect(farCount / 200).toBeGreaterThan(0.95);
    expect(Math.min(...spawnedXs)).toBeLessThan(-6.5);
    expect(Math.max(...spawnedXs)).toBeGreaterThan(6.5);

    // 2. Worst-case adversarial packing: 3 frozen bots seal [-8.2, +2.70] completely (3.60m < 3.70m apart),
    //    and lastKilledX = +5.45 sits dead-center of the remaining [+2.70, +8.20] open interval.
    const adversarialFrozen = [-6.35, -2.75, 0.85];
    let lastKill = 5.45;
    for (let k = 0; k < 200; k++) {
      const nextX = pickAntiSqueeze1DX({
        halfWidth,
        minSpacing,
        existingXs: adversarialFrozen,
        lastKilledX: lastKill,
        rng,
      });
      for (const bx of adversarialFrozen) {
        expect(Math.abs(nextX - bx)).toBeGreaterThanOrEqual(minSpacing - 1e-6);
      }
      expect(Math.abs(nextX - lastKill)).toBeGreaterThanOrEqual(2.2);
      lastKill = nextX;
    }
  });

  it('prevents same-pocket respawns on slope-flick and micro-horizontal-switch over 200 kills', () => {
    const rng = createMulberry32(0x27d4eb2f);

    // slope-flick: 3 bots on 14.6m (halfWidth = 7.3), minSpacing = 1.95
    const slopeBots = [-5.2, 0.4];
    let lastSlopeKill = 5.6;
    const slopeSpawns: number[] = [];
    for (let k = 0; k < 200; k++) {
      const nx = pickAntiSqueeze1DX({
        halfWidth: 7.3,
        minSpacing: 1.95,
        existingXs: slopeBots,
        lastKilledX: lastSlopeKill,
        rng,
      });
      for (const bx of slopeBots) {
        expect(Math.abs(nx - bx)).toBeGreaterThanOrEqual(1.95 - 1e-6);
      }
      expect(Math.abs(nx - lastSlopeKill)).toBeGreaterThanOrEqual(2.9);
      slopeSpawns.push(nx);
      lastSlopeKill = nx;
    }
    expect(Math.max(...slopeSpawns) - Math.min(...slopeSpawns)).toBeGreaterThan(12.5);

    // micro-horizontal-switch: 3 spheres on 4.4m (halfWidth = 2.2), minSpacing = 0.52
    const microSpheres = [-1.45, 0.25];
    let lastMicroKill = 1.55;
    const microSpawns: number[] = [];
    for (let k = 0; k < 200; k++) {
      const nx = pickAntiSqueeze1DX({
        halfWidth: 2.2,
        minSpacing: 0.52,
        existingXs: microSpheres,
        lastKilledX: lastMicroKill,
        rng,
      });
      for (const sx of microSpheres) {
        expect(Math.abs(nx - sx)).toBeGreaterThanOrEqual(0.52 - 1e-6);
      }
      expect(Math.abs(nx - lastMicroKill)).toBeGreaterThanOrEqual(0.85);
      microSpawns.push(nx);
      lastMicroKill = nx;
    }
    expect(Math.max(...microSpawns) - Math.min(...microSpawns)).toBeGreaterThan(3.8);
  });

  it('falls back to the midpoint of the largest open gap excluding lastKilledX when over-packed', () => {
    // Over-packed custom drill: halfWidth = 4.5, minSpacing = 2.0, existing = [-3.6, -0.8, +1.4, +3.3]
    // Gaps: [-4.5, -3.6] (0.9m), [-3.6, -0.8] (2.8m, mid -2.2), [-0.8, 1.4] (2.2m, mid 0.3),
    //       [1.4, 3.3] (1.9m, mid 2.35), [3.3, 4.5] (1.2m).
    // Every interior gap < 4.0m and both wall gaps < 2.0m, so zero points satisfy >= 2.0m clearance.
    const dense = [-3.6, -0.8, 1.4, 3.3];
    expect(computeValid1DIntervals(4.5, 2.0, dense)).toHaveLength(0);

    // Kill happened at -2.1 (inside the largest 2.8m gap [-3.6, -0.8]); next largest gap >= 1.5m is [-0.8, 1.4] -> mid +0.3
    const jumpedCenterRight = pickAntiSqueeze1DX({
      halfWidth: 4.5,
      minSpacing: 2.0,
      existingXs: dense,
      lastKilledX: -2.1,
    });
    expect(jumpedCenterRight).toBeCloseTo(0.3, 5);

    // Kill happened at +0.2 (inside [-0.8, 1.4]); largest fresh gap >= 1.5m is [-3.6, -0.8] -> mid -2.2
    const jumpedLeft = pickAntiSqueeze1DX({
      halfWidth: 4.5,
      minSpacing: 2.0,
      existingXs: dense,
      lastKilledX: 0.2,
    });
    expect(jumpedLeft).toBeCloseTo(-2.2, 5);
  });
});

describe('pickAntiSqueeze2D multi-target & sightline anti-camping', () => {
  it('prevents same-spot and Z-stacked sightline respawns on sniper-micro and three-target-micro', () => {
    const rng = createMulberry32(0x13579bdf);

    // sniper-micro has depth stagger distMin=24..distMax=26 (dz up to 2.0m > minSpacing 0.85m).
    // Frontal 2D (X, Y) spacing must still be >= 0.85m and >= minFromLastKill so a new sphere
    // never spawns directly behind lastKilledPos at the exact same crosshair angle!
    const living = [
      { x: -1.6, y: 1.55, z: -24.3 },
      { x: 1.4, y: 2.35, z: -25.6 },
    ];
    let lastKilledPos = { x: 0.1, y: 1.95, z: -24.2 };

    for (let k = 0; k < 200; k++) {
      const next = pickAntiSqueeze2D({
        halfWidth: 2.6,
        halfHeight: 1.2,
        centerY: 2.0,
        minY: 0.8,
        distMin: 24,
        distMax: 26,
        minSpacing: 0.85,
        existingPositions: living,
        lastKilledPos,
        rng,
      });

      expect(next.x).toBeGreaterThanOrEqual(-2.6);
      expect(next.x).toBeLessThanOrEqual(2.6);
      expect(next.y).toBeGreaterThanOrEqual(0.8);
      expect(next.y).toBeLessThanOrEqual(3.2);
      expect(next.z).toBeGreaterThanOrEqual(-26);
      expect(next.z).toBeLessThanOrEqual(-24);

      for (const other of living) {
        const frontalDist = Math.hypot(next.x - other.x, next.y - other.y);
        expect(frontalDist).toBeGreaterThanOrEqual(0.85 - 1e-6);
      }

      const frontalKillDist = Math.hypot(next.x - lastKilledPos.x, next.y - lastKilledPos.y);
      expect(frontalKillDist).toBeGreaterThanOrEqual(1.0);
      lastKilledPos = next;
    }
  });

  it('delegates horizontal strips (headshot-line) with depth stagger while preserving 1D X spacing', () => {
    const rng = createMulberry32(0x42424242);
    const living = [
      { x: -5.5, y: 0, z: -16.8 },
      { x: -1.2, y: 0, z: -18.2 },
      { x: 3.6, y: 0, z: -17.4 },
    ];
    const lastKilledPos = { x: 6.8, y: 0, z: -16.6 };

    for (let k = 0; k < 60; k++) {
      const pos = pickAntiSqueeze2D({
        halfWidth: 8.2,
        halfHeight: 0,
        centerY: 0,
        minY: 0,
        distMin: 16.5,
        distMax: 18.5,
        minSpacing: 1.85,
        existingPositions: living,
        lastKilledPos,
        rng,
      });

      expect(pos.y).toBe(0);
      expect(pos.z).toBeGreaterThanOrEqual(-18.5);
      expect(pos.z).toBeLessThanOrEqual(-16.5);
      for (const b of living) {
        expect(Math.abs(pos.x - b.x)).toBeGreaterThanOrEqual(1.85 - 1e-6);
      }
      expect(Math.abs(pos.x - lastKilledPos.x)).toBeGreaterThanOrEqual(2.2);
    }
  });

  it('maximizes minDistToLiving + 0.65 * distToLastKill when an over-packed 2D box forces fallback', () => {
    const rng = createMulberry32(0xabcdef01);
    // Tiny 2x2 box (halfWidth=1, halfHeight=1, centerY=2) with impossible minSpacing=5.0
    // Living target sits bottom-left (-0.9, 1.1) and lastKilledPos sits bottom-right (+0.9, 1.1);
    // fallback objective should push candidate into the upper region (y > 2.2) away from both.
    const pos = pickAntiSqueeze2D({
      halfWidth: 1.0,
      halfHeight: 1.0,
      centerY: 2.0,
      minY: 1.0,
      distMin: 15,
      distMax: 15,
      minSpacing: 5.0,
      existingPositions: [{ x: -0.9, y: 1.1, z: -15 }],
      lastKilledPos: { x: 0.9, y: 1.1, z: -15 },
      minFromLastKill: 5.0,
      rng,
    });

    expect(pos.y).toBeGreaterThan(2.4);
    expect(Math.hypot(pos.x - 0.9, pos.y - 1.1)).toBeGreaterThan(1.4);
  });
});

import { describe, expect, it } from 'vitest';
import { TrajectoryTracker } from '../TrajectoryTracker';

describe('TrajectoryTracker v2 anchor-based metrics', () => {
  it('returns pathSampleCount=0 and pathEfficiency=0 when no valid flicks occurred', () => {
    const tracker = new TrajectoryTracker();
    tracker.reset(0, 0);
    const summary = tracker.getSummary(false);
    expect(summary.pathSampleCount).toBe(0);
    expect(summary.pathEfficiency).toBe(0);
    expect(summary.trackingSampleSec).toBe(0);
  });

  it('preserves flick anchor when sweeping across an intermediate multi-target sphere', () => {
    const tracker = new TrajectoryTracker();
    tracker.reset(0, 0);

    // Sweep straight from 0 -> 10 deg while activeTarget flips to intermediate sphere C at 5 deg
    tracker.recordFrame(0.016, 3, 0, { id: 'C', yawDeg: 5, pitchDeg: 0 }, false);
    tracker.recordFrame(0.016, 6, 0, { id: 'C', yawDeg: 5, pitchDeg: 0 }, false);
    tracker.recordFrame(0.016, 10, 0, { id: 'D', yawDeg: 10, pitchDeg: 0 }, false);

    tracker.recordShot({
      yawDeg: 10,
      pitchDeg: 0,
      targetYawDeg: 10,
      targetPitchDeg: 0,
      hit: true,
      headshot: false,
      isKill: true,
      targetRadiusDeg: 1.0,
    });

    const summary = tracker.getSummary(false);
    expect(summary.pathSampleCount).toBe(1);
    expect(summary.pathEfficiency).toBeCloseTo(1.0, 2);
    expect(summary.overshootRate).toBe(0);
  });

  it('detects overshoot when sweeping past target and pulling back before clicking', () => {
    const tracker = new TrajectoryTracker();
    tracker.reset(0, 0);

    tracker.recordFrame(0.016, 8, 0, { id: 'T', yawDeg: 10, pitchDeg: 0 }, false);
    tracker.recordFrame(0.016, 13.5, 0, { id: 'T', yawDeg: 10, pitchDeg: 0 }, false);
    tracker.recordFrame(0.016, 10, 0, { id: 'T', yawDeg: 10, pitchDeg: 0 }, false);

    tracker.recordShot({
      yawDeg: 10,
      pitchDeg: 0,
      targetYawDeg: 10,
      targetPitchDeg: 0,
      hit: true,
      headshot: false,
      isKill: true,
      targetRadiusDeg: 1.0,
    });

    const summary = tracker.getSummary(false);
    expect(summary.pathSampleCount).toBe(1);
    expect(summary.pathEfficiency).toBeLessThan(0.7);
    expect(summary.overshootRate).toBeGreaterThan(0.5);
  });

  it('keeps trackingSampleSec at 0 when player sits completely idle off-target', () => {
    const tracker = new TrajectoryTracker();
    tracker.reset(0, 0);

    for (let i = 0; i < 60; i++) {
      tracker.recordFrame(
        0.05,
        0,
        0,
        { id: 'bot', yawDeg: 8, pitchDeg: 0, velYawDegPerSec: 12, onTarget: false },
        true,
      );
    }

    const summary = tracker.getSummary(true);
    expect(summary.trackingSampleSec).toBe(0);
    expect(summary.overshootRate).toBe(0);
    expect(summary.undershootRate).toBe(0);
  });

  it('does not leak pre-spawn cursor motion into post-spawn segment path after setAnchor', () => {
    const tracker = new TrajectoryTracker();
    tracker.reset(0, 0);

    // Target spawns while cursor is already at 10 deg; setAnchor must sync prevYawDeg/prevPitchDeg
    tracker.setAnchor(10, 0);
    tracker.recordFrame(0.016, 10, 0, null, false);
    tracker.recordFrame(0.016, 11, 0, null, false);
    tracker.recordShot({
      yawDeg: 11,
      pitchDeg: 0,
      targetYawDeg: 11,
      targetPitchDeg: 0,
      hit: true,
      headshot: false,
      isKill: true,
      targetRadiusDeg: 1.0,
    });

    const summary = tracker.getSummary(false);
    expect(summary.pathSampleCount).toBe(1);
    expect(summary.pathEfficiency).toBeCloseTo(1.0, 2);
  });

  it('records undershoot when actively tracking behind a moving target', () => {
    const tracker = new TrajectoryTracker();
    tracker.reset(0, 0);

    for (let i = 1; i <= 20; i++) {
      // Bot moves right (+yaw), cursor moves right too but stays 4 deg behind
      const botYaw = i * 0.6;
      const curYaw = botYaw - 4.0;
      tracker.recordFrame(
        0.05,
        curYaw,
        0,
        { id: 'bot', yawDeg: botYaw, pitchDeg: 0, velYawDegPerSec: 12, onTarget: false },
        true,
      );
    }

    const summary = tracker.getSummary(true);
    expect(summary.trackingSampleSec).toBeGreaterThan(0.8);
    expect(summary.undershootRate).toBeGreaterThan(0.8);
  });
});

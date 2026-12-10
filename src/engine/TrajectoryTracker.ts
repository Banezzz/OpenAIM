import type { MissOffset, ReplayFrame } from '../core/types';

export interface ActiveTargetAngles {
  id: string;
  yawDeg: number;
  pitchDeg: number;
  velYawDegPerSec?: number;
  velPitchDegPerSec?: number;
  onTarget?: boolean;
}

export interface ShotRecordInput {
  yawDeg: number;
  pitchDeg: number;
  targetYawDeg: number;
  targetPitchDeg: number;
  hit: boolean;
  headshot: boolean;
  isKill: boolean;
  targetRadiusDeg?: number;
  moving?: boolean;
}

export interface TrajectorySummary {
  overshootRate: number;
  undershootRate: number;
  pathEfficiency: number;
  pathSampleCount: number;
  trackingSampleSec: number;
  avgReactionMs: number;
  bestReactionMs: number;
  avgTtkMs: number;
  avgPreaimErrorDeg: number;
  missOffsets: MissOffset[];
  velocitySamples: number[];
  replayFrames: ReplayFrame[];
}

const MAX_SAMPLES = 120;
const VELOCITY_SAMPLE_INTERVAL_SEC = 1 / 3;
const SEGMENT_RING_CAPACITY = 64;
const MIN_PATH_IDEAL_DEG = 0.45;
const MIN_SEGMENT_SAMPLE_STEP_DEG = 0.05;
const MIN_ACTIVE_MOTION_STEP_DEG = 0.015;
const ACTIVE_MOTION_WINDOW_SEC = 0.35;
const MAX_REPLAY_FRAMES = 480;
const REPLAY_INTERVAL_SEC = 0.04;

/**
 * Tracks objective per-run biomechanical aiming metrics in angular coordinates (degrees).
 * Uses anchor-based segment tracking so sweeping across intermediate targets never resets the flick path.
 */
export class TrajectoryTracker {
  private prevYawDeg = 0;
  private prevPitchDeg = 0;
  private hasPrev = false;

  private velAccumDeg = 0;
  private velAccumSec = 0;
  private velocitySamples: number[] = [];

  // Anchor-based flick segment state (fixed ring buffer to avoid per-frame allocations)
  private anchorYawDeg = 0;
  private anchorPitchDeg = 0;
  private segmentPathDeg = 0;
  private readonly segmentYaw = new Float64Array(SEGMENT_RING_CAPACITY);
  private readonly segmentPitch = new Float64Array(SEGMENT_RING_CAPACITY);
  private segmentWriteIdx = 0;
  private segmentCount = 0;
  private lastSampleYawDeg = 0;
  private lastSamplePitchDeg = 0;

  private efficiencySamples: number[] = [];
  private flickOvershoots = 0;
  private flickUndershoots = 0;
  private flickEvaluations = 0;

  // Tracking mode directional counters (only populated during active tracking)
  private trackOvershootSec = 0;
  private trackUndershootSec = 0;
  private trackOffTargetSec = 0;
  private trackingSampleSec = 0;
  private recentMotionTimerSec = 0;

  private missOffsets: MissOffset[] = [];
  private reactionTimesMs: number[] = [];
  private ttkSamplesMs: number[] = [];
  private preaimErrorsDeg: number[] = [];

  // Replay timeline (~25Hz, halved on overflow so the whole run always fits in MAX_REPLAY_FRAMES)
  private replayFrames: ReplayFrame[] = [];
  private replayStrideSec = REPLAY_INTERVAL_SEC;
  private replayAccumSec = REPLAY_INTERVAL_SEC;
  private elapsedRunSec = 0;

  public reset(yawDeg: number, pitchDeg: number): void {
    this.prevYawDeg = yawDeg;
    this.prevPitchDeg = pitchDeg;
    this.hasPrev = true;

    this.velAccumDeg = 0;
    this.velAccumSec = 0;
    this.velocitySamples = [];

    this.setAnchor(yawDeg, pitchDeg);

    this.efficiencySamples = [];
    this.flickOvershoots = 0;
    this.flickUndershoots = 0;
    this.flickEvaluations = 0;

    this.trackOvershootSec = 0;
    this.trackUndershootSec = 0;
    this.trackOffTargetSec = 0;
    this.trackingSampleSec = 0;
    this.recentMotionTimerSec = 0;

    this.missOffsets = [];
    this.reactionTimesMs = [];
    this.ttkSamplesMs = [];
    this.preaimErrorsDeg = [];

    this.replayFrames = [];
    this.replayStrideSec = REPLAY_INTERVAL_SEC;
    this.replayAccumSec = REPLAY_INTERVAL_SEC;
    this.elapsedRunSec = 0;
  }

  /**
   * Starts a fresh flick segment anchored at the given cursor pose.
   */
  public setAnchor(yawDeg: number, pitchDeg: number): void {
    this.anchorYawDeg = yawDeg;
    this.anchorPitchDeg = pitchDeg;
    // Sync prev pose so pre-spawn mouse movement never leaks into the post-spawn segment path
    this.prevYawDeg = yawDeg;
    this.prevPitchDeg = pitchDeg;
    this.hasPrev = true;
    this.segmentPathDeg = 0;
    this.segmentWriteIdx = 0;
    this.segmentCount = 0;
    this.pushSegmentSample(yawDeg, pitchDeg);
  }

  /**
   * Backwards-compatible alias for setAnchor.
   */
  public beginFlick(
    yawDeg: number,
    pitchDeg: number,
    _targetId?: string | null,
    _targetYawDeg?: number,
    _targetPitchDeg?: number,
  ): void {
    this.setAnchor(yawDeg, pitchDeg);
  }

  public recordFrame(
    dt: number,
    yawDeg: number,
    pitchDeg: number,
    activeTarget: ActiveTargetAngles | null,
    isTrackingMode: boolean,
  ): void {
    if (dt <= 0) return;
    this.elapsedRunSec += dt;

    if (!this.hasPrev) {
      this.prevYawDeg = yawDeg;
      this.prevPitchDeg = pitchDeg;
      this.hasPrev = true;
      this.setAnchor(yawDeg, pitchDeg);
      return;
    }

    const stepYaw = wrapDeg(yawDeg - this.prevYawDeg);
    const stepPitch = pitchDeg - this.prevPitchDeg;
    const stepDist = Math.hypot(stepYaw, stepPitch);

    this.prevYawDeg = yawDeg;
    this.prevPitchDeg = pitchDeg;

    // Velocity sampling (~3 times/sec, capped at 120)
    this.velAccumDeg += stepDist;
    this.velAccumSec += dt;
    if (this.velAccumSec >= VELOCITY_SAMPLE_INTERVAL_SEC) {
      const degPerSec = this.velAccumDeg / this.velAccumSec;
      pushCapped(this.velocitySamples, Math.round(degPerSec * 10) / 10, MAX_SAMPLES);
      this.velAccumDeg = 0;
      this.velAccumSec = 0;
    }

    // Replay sampling runs before the tracking-mode early returns so every frame is covered
    this.replayAccumSec += dt;
    if (this.replayAccumSec >= this.replayStrideSec) {
      this.replayAccumSec = 0;
      this.pushReplayFrame(
        this.makeReplayFrame(
          yawDeg,
          pitchDeg,
          activeTarget ? activeTarget.yawDeg : undefined,
          activeTarget ? activeTarget.pitchDeg : undefined,
        ),
      );
    }

    if (isTrackingMode) {
      if (stepDist >= MIN_ACTIVE_MOTION_STEP_DEG) {
        this.recentMotionTimerSec = ACTIVE_MOTION_WINDOW_SEC;
      } else if (this.recentMotionTimerSec > 0) {
        this.recentMotionTimerSec = Math.max(0, this.recentMotionTimerSec - dt);
      }

      if (!activeTarget) return;

      if (activeTarget.onTarget) {
        this.trackingSampleSec += dt;
        return;
      }

      // Only count off-target directional comparison while player is actively tracking
      if (this.recentMotionTimerSec <= 0) return;

      const vx = activeTarget.velYawDegPerSec ?? 0;
      const vy = activeTarget.velPitchDegPerSec ?? 0;
      const speed = Math.hypot(vx, vy);
      if (speed >= 0.8) {
        const errYaw = wrapDeg(yawDeg - activeTarget.yawDeg);
        const errPitch = pitchDeg - activeTarget.pitchDeg;
        const alongVel = (errYaw * vx + errPitch * vy) / speed;
        if (Math.abs(alongVel) > 0.12) {
          this.trackOffTargetSec += dt;
          this.trackingSampleSec += dt;
          if (alongVel > 0) {
            // Cursor is ahead of moving target -> overshoot
            this.trackOvershootSec += dt;
          } else {
            // Cursor is trailing behind moving target -> undershoot
            this.trackUndershootSec += dt;
          }
        }
      }
      return;
    }

    // Anchor-based flicking segment accumulation: never reset mid-sweep when another target passes closer
    this.segmentPathDeg += stepDist;
    const sampleDelta = Math.hypot(
      wrapDeg(yawDeg - this.lastSampleYawDeg),
      pitchDeg - this.lastSamplePitchDeg,
    );
    if (sampleDelta >= MIN_SEGMENT_SAMPLE_STEP_DEG) {
      this.pushSegmentSample(yawDeg, pitchDeg);
    }
  }

  public recordShot(input: ShotRecordInput): void {
    // Capture any sub-frame mouse movement between the last rAF sample and this click
    if (this.hasPrev) {
      const pendingYaw = wrapDeg(input.yawDeg - this.prevYawDeg);
      const pendingPitch = input.pitchDeg - this.prevPitchDeg;
      const pendingDist = Math.hypot(pendingYaw, pendingPitch);
      if (pendingDist > 1e-4) {
        this.segmentPathDeg += pendingDist;
        this.velAccumDeg += pendingDist;
        this.pushSegmentSample(input.yawDeg, input.pitchDeg);
      }
    } else {
      this.hasPrev = true;
      this.setAnchor(input.yawDeg, input.pitchDeg);
    }
    this.prevYawDeg = input.yawDeg;
    this.prevPitchDeg = input.pitchDeg;

    this.pushReplayFrame(
      this.makeReplayFrame(
        input.yawDeg,
        input.pitchDeg,
        input.targetYawDeg,
        input.targetPitchDeg,
        input.hit ? (input.isKill ? 'kill' : input.headshot ? 'head' : 'hit') : 'miss',
      ),
    );

    // Convert right-handed camera yaw (-yaw = look right) to screen-intuitive +dx right, +dy up
    const dxDeg = round2(wrapDeg(input.targetYawDeg - input.yawDeg));
    const dyDeg = round2(input.pitchDeg - input.targetPitchDeg);

    pushCapped(
      this.missOffsets,
      {
        dxDeg,
        dyDeg,
        hit: input.hit,
        headshot: input.headshot,
        ...(input.moving !== undefined ? { moving: input.moving } : {}),
      },
      MAX_SAMPLES,
    );

    const dirYaw = wrapDeg(input.targetYawDeg - this.anchorYawDeg);
    const dirPitch = input.targetPitchDeg - this.anchorPitchDeg;
    const idealDistDeg = Math.hypot(dirYaw, dirPitch);
    const targetRadiusDeg = Math.max(0.12, input.targetRadiusDeg ?? 0.65);

    let overshot = false;
    let shotProjNorm = 1;
    let targetHalfAngleNorm = 0;

    if (idealDistDeg >= MIN_PATH_IDEAL_DEG) {
      const idealDistSq = idealDistDeg * idealDistDeg;
      targetHalfAngleNorm = targetRadiusDeg / idealDistDeg;
      const overshootThreshold = 1 + targetHalfAngleNorm;

      for (let i = 0; i < this.segmentCount; i++) {
        const relYaw = wrapDeg(this.segmentYaw[i] - this.anchorYawDeg);
        const relPitch = this.segmentPitch[i] - this.anchorPitchDeg;
        const projNorm = (relYaw * dirYaw + relPitch * dirPitch) / idealDistSq;
        if (projNorm > overshootThreshold) {
          overshot = true;
          break;
        }
      }

      const shotRelYaw = wrapDeg(input.yawDeg - this.anchorYawDeg);
      const shotRelPitch = input.pitchDeg - this.anchorPitchDeg;
      shotProjNorm = (shotRelYaw * dirYaw + shotRelPitch * dirPitch) / idealDistSq;
      if (shotProjNorm > overshootThreshold) {
        overshot = true;
      }
    }

    if (input.hit) {
      if (idealDistDeg >= MIN_PATH_IDEAL_DEG && this.segmentPathDeg >= MIN_SEGMENT_SAMPLE_STEP_DEG) {
        const eff = clamp(idealDistDeg / Math.max(idealDistDeg, this.segmentPathDeg), 0.1, 1.0);
        this.efficiencySamples.push(eff);
      }

      if (idealDistDeg >= MIN_PATH_IDEAL_DEG) {
        this.flickEvaluations += 1;
        if (overshot) {
          this.flickOvershoots += 1;
        }
      }
    } else {
      // Miss evaluation: distinguish overshoot vs undershoot along the approach axis
      this.flickEvaluations += 1;
      if (idealDistDeg >= MIN_PATH_IDEAL_DEG) {
        if (overshot || shotProjNorm > 1 + targetHalfAngleNorm * 0.35) {
          this.flickOvershoots += 1;
        } else if (shotProjNorm < 1 - targetHalfAngleNorm * 0.35) {
          this.flickUndershoots += 1;
        }
      } else if (this.segmentPathDeg > targetRadiusDeg * 1.8) {
        this.flickOvershoots += 1;
      } else if (this.segmentPathDeg >= MIN_SEGMENT_SAMPLE_STEP_DEG) {
        this.flickUndershoots += 1;
      }
    }

    // Re-anchor next segment strictly at the cursor pose where this shot occurred
    this.setAnchor(input.yawDeg, input.pitchDeg);
  }

  public recordReaction(ms: number): void {
    if (Number.isFinite(ms) && ms >= 60 && ms <= 10000) {
      this.reactionTimesMs.push(ms);
    }
  }

  public recordTtk(ms: number): void {
    if (Number.isFinite(ms) && ms >= 0 && ms <= 20000) {
      this.ttkSamplesMs.push(ms);
    }
  }

  public recordPreaimError(deg: number): void {
    if (Number.isFinite(deg) && deg >= 0 && deg <= 180) {
      this.preaimErrorsDeg.push(deg);
    }
  }

  public getAvgReactionMs(): number {
    return mean(this.reactionTimesMs);
  }

  public getSummary(isTrackingMode: boolean): TrajectorySummary {
    let overshootRate = 0;
    let undershootRate = 0;

    if (isTrackingMode) {
      if (this.trackOffTargetSec > 0.05) {
        overshootRate = clamp(this.trackOvershootSec / this.trackOffTargetSec, 0, 1);
        undershootRate = clamp(this.trackUndershootSec / this.trackOffTargetSec, 0, 1);
      }
    } else if (this.flickEvaluations > 0) {
      overshootRate = clamp(this.flickOvershoots / this.flickEvaluations, 0, 1);
      undershootRate = clamp(this.flickUndershoots / this.flickEvaluations, 0, 1);
    }

    const pathSampleCount = this.efficiencySamples.length;
    const pathEfficiency = pathSampleCount > 0 ? clamp(mean(this.efficiencySamples), 0, 1) : 0;

    const avgReactionMs = mean(this.reactionTimesMs);
    const bestReactionMs =
      this.reactionTimesMs.length > 0 ? Math.min(...this.reactionTimesMs) : 0;
    const avgTtkMs = mean(this.ttkSamplesMs);
    const avgPreaimErrorDeg = mean(this.preaimErrorsDeg);

    return {
      overshootRate,
      undershootRate,
      pathEfficiency,
      pathSampleCount,
      trackingSampleSec: this.trackingSampleSec,
      avgReactionMs,
      bestReactionMs,
      avgTtkMs,
      avgPreaimErrorDeg,
      missOffsets: [...this.missOffsets],
      velocitySamples: [...this.velocitySamples],
      replayFrames: [...this.replayFrames],
    };
  }

  private makeReplayFrame(
    yawDeg: number,
    pitchDeg: number,
    targetYawDeg?: number,
    targetPitchDeg?: number,
    ev?: ReplayFrame['ev'],
  ): ReplayFrame {
    const frame: ReplayFrame = {
      t: round2(this.elapsedRunSec),
      y: round2(wrapDeg(yawDeg)),
      p: round2(pitchDeg),
    };
    if (targetYawDeg !== undefined && targetPitchDeg !== undefined) {
      frame.ty = round2(wrapDeg(targetYawDeg));
      frame.tp = round2(targetPitchDeg);
    }
    if (ev) frame.ev = ev;
    return frame;
  }

  private pushReplayFrame(frame: ReplayFrame): void {
    // Halve non-event density (keeping first/last frame and every shot event) until there is room
    while (this.replayFrames.length >= MAX_REPLAY_FRAMES && this.thinReplayFrames()) {
      this.replayStrideSec *= 2;
    }
    if (this.replayFrames.length >= MAX_REPLAY_FRAMES) {
      // Buffer is saturated with shot events: only another event may evict the oldest non-first frame
      if (!frame.ev) return;
      this.replayFrames.splice(1, 1);
    }
    this.replayFrames.push(frame);
  }

  private thinReplayFrames(): boolean {
    const frames = this.replayFrames;
    const kept: ReplayFrame[] = [];
    let nonEventIdx = 0;
    for (let i = 0; i < frames.length; i++) {
      const f = frames[i];
      if (f.ev || i === 0 || i === frames.length - 1) {
        kept.push(f);
        continue;
      }
      if (nonEventIdx % 2 === 0) kept.push(f);
      nonEventIdx += 1;
    }
    const changed = kept.length < frames.length;
    if (changed) this.replayFrames = kept;
    return changed;
  }

  private pushSegmentSample(yawDeg: number, pitchDeg: number): void {
    this.segmentYaw[this.segmentWriteIdx] = yawDeg;
    this.segmentPitch[this.segmentWriteIdx] = pitchDeg;
    this.segmentWriteIdx = (this.segmentWriteIdx + 1) % SEGMENT_RING_CAPACITY;
    if (this.segmentCount < SEGMENT_RING_CAPACITY) {
      this.segmentCount += 1;
    }
    this.lastSampleYawDeg = yawDeg;
    this.lastSamplePitchDeg = pitchDeg;
  }
}

export function wrapDeg(angleDeg: number): number {
  let a = ((angleDeg + 180) % 360 + 360) % 360 - 180;
  if (a === -180) a = 180;
  return a;
}

function pushCapped<T>(arr: T[], item: T, cap: number): void {
  if (arr.length >= cap) {
    arr.shift();
  }
  arr.push(item);
}

function mean(arr: number[]): number {
  if (arr.length === 0) return 0;
  let sum = 0;
  for (let i = 0; i < arr.length; i++) {
    sum += arr[i];
  }
  return sum / arr.length;
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function round2(v: number): number {
  return Math.round(v * 100) / 100;
}

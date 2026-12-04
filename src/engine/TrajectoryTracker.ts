import type { MissOffset } from '../core/types';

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
}

export interface TrajectorySummary {
  overshootRate: number;
  undershootRate: number;
  pathEfficiency: number;
  avgReactionMs: number;
  bestReactionMs: number;
  avgTtkMs: number;
  avgPreaimErrorDeg: number;
  missOffsets: MissOffset[];
  velocitySamples: number[];
}

const MAX_SAMPLES = 120;
const VELOCITY_SAMPLE_INTERVAL_SEC = 1 / 3;

/**
 * Tracks objective per-run biomechanical aiming metrics in angular coordinates (degrees).
 */
export class TrajectoryTracker {
  private prevYawDeg = 0;
  private prevPitchDeg = 0;
  private hasPrev = false;

  private velAccumDeg = 0;
  private velAccumSec = 0;
  private velocitySamples: number[] = [];

  private flickStartYawDeg = 0;
  private flickStartPitchDeg = 0;
  private flickTargetId: string | null = null;
  private flickTargetYawDeg = 0;
  private flickTargetPitchDeg = 0;
  private flickInitialDistDeg = 0;
  private flickPathDeg = 0;
  private flickCrossedCenter = false;

  private efficiencySamples: number[] = [];
  private flickOvershoots = 0;
  private flickUndershoots = 0;
  private flickEvaluations = 0;

  private trackOvershootSec = 0;
  private trackUndershootSec = 0;
  private trackOffTargetSec = 0;

  private missOffsets: MissOffset[] = [];
  private reactionTimesMs: number[] = [];
  private ttkSamplesMs: number[] = [];
  private preaimErrorsDeg: number[] = [];

  public reset(yawDeg: number, pitchDeg: number): void {
    this.prevYawDeg = yawDeg;
    this.prevPitchDeg = pitchDeg;
    this.hasPrev = true;

    this.velAccumDeg = 0;
    this.velAccumSec = 0;
    this.velocitySamples = [];

    this.flickStartYawDeg = yawDeg;
    this.flickStartPitchDeg = pitchDeg;
    this.flickTargetId = null;
    this.flickTargetYawDeg = yawDeg;
    this.flickTargetPitchDeg = pitchDeg;
    this.flickInitialDistDeg = 0;
    this.flickPathDeg = 0;
    this.flickCrossedCenter = false;

    this.efficiencySamples = [];
    this.flickOvershoots = 0;
    this.flickUndershoots = 0;
    this.flickEvaluations = 0;

    this.trackOvershootSec = 0;
    this.trackUndershootSec = 0;
    this.trackOffTargetSec = 0;

    this.missOffsets = [];
    this.reactionTimesMs = [];
    this.ttkSamplesMs = [];
    this.preaimErrorsDeg = [];
  }

  public beginFlick(
    yawDeg: number,
    pitchDeg: number,
    targetId: string | null,
    targetYawDeg: number,
    targetPitchDeg: number,
  ): void {
    this.flickStartYawDeg = yawDeg;
    this.flickStartPitchDeg = pitchDeg;
    this.flickTargetId = targetId;
    this.flickTargetYawDeg = targetYawDeg;
    this.flickTargetPitchDeg = targetPitchDeg;
    const dx = wrapDeg(yawDeg - targetYawDeg);
    const dy = pitchDeg - targetPitchDeg;
    this.flickInitialDistDeg = Math.hypot(dx, dy);
    this.flickPathDeg = 0;
    this.flickCrossedCenter = false;
  }

  public recordFrame(
    dt: number,
    yawDeg: number,
    pitchDeg: number,
    activeTarget: ActiveTargetAngles | null,
    isTrackingMode: boolean,
  ): void {
    if (dt <= 0) return;

    if (!this.hasPrev) {
      this.prevYawDeg = yawDeg;
      this.prevPitchDeg = pitchDeg;
      this.hasPrev = true;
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

    if (!activeTarget) return;

    if (isTrackingMode) {
      if (!activeTarget.onTarget) {
        const vx = activeTarget.velYawDegPerSec ?? 0;
        const vy = activeTarget.velPitchDegPerSec ?? 0;
        const speed = Math.hypot(vx, vy);
        if (speed >= 0.8) {
          // Cursor offset relative to target in yaw/pitch space
          const errYaw = wrapDeg(yawDeg - activeTarget.yawDeg);
          const errPitch = pitchDeg - activeTarget.pitchDeg;
          const alongVel = (errYaw * vx + errPitch * vy) / speed;
          if (Math.abs(alongVel) > 0.12) {
            this.trackOffTargetSec += dt;
            if (alongVel > 0) {
              // Cursor is ahead of moving target -> overshoot
              this.trackOvershootSec += dt;
            } else {
              // Cursor is trailing behind moving target -> undershoot
              this.trackUndershootSec += dt;
            }
          }
        }
      }
      return;
    }

    // Flicking mode path & overshoot crossing detection
    if (this.flickTargetId !== activeTarget.id) {
      this.beginFlick(yawDeg, pitchDeg, activeTarget.id, activeTarget.yawDeg, activeTarget.pitchDeg);
      return;
    }

    this.flickTargetYawDeg = activeTarget.yawDeg;
    this.flickTargetPitchDeg = activeTarget.pitchDeg;
    this.flickPathDeg += stepDist;

    if (!this.flickCrossedCenter && this.flickInitialDistDeg >= 1.2) {
      const dirYaw = wrapDeg(this.flickTargetYawDeg - this.flickStartYawDeg);
      const dirPitch = this.flickTargetPitchDeg - this.flickStartPitchDeg;
      const dirLen = Math.hypot(dirYaw, dirPitch);
      if (dirLen >= 1.0) {
        const relYaw = wrapDeg(yawDeg - this.flickTargetYawDeg);
        const relPitch = pitchDeg - this.flickTargetPitchDeg;
        // Signed distance past target center along the initial approach vector
        const pastDeg = (relYaw * dirYaw + relPitch * dirPitch) / dirLen;
        if (pastDeg > 0.42) {
          this.flickCrossedCenter = true;
        }
      }
    }
  }

  public recordShot(input: ShotRecordInput): void {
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
      },
      MAX_SAMPLES,
    );

    const dirYaw = wrapDeg(input.targetYawDeg - this.flickStartYawDeg);
    const dirPitch = input.targetPitchDeg - this.flickStartPitchDeg;
    const idealDist = Math.hypot(dirYaw, dirPitch);
    const radiusTol = Math.max(0.18, (input.targetRadiusDeg ?? 0.65) * 0.45);

    if (input.hit) {
      if (idealDist >= 1.0 && this.flickPathDeg > 0.05) {
        const eff = clamp(idealDist / Math.max(idealDist, this.flickPathDeg), 0.12, 1.0);
        this.efficiencySamples.push(eff);
      }

      if (idealDist >= 1.0) {
        this.flickEvaluations += 1;
        if (this.flickCrossedCenter) {
          this.flickOvershoots += 1;
        }
      }
      return;
    }

    // Miss evaluation: distinguish overshoot vs undershoot along the approach axis
    this.flickEvaluations += 1;
    if (this.flickCrossedCenter) {
      this.flickOvershoots += 1;
      return;
    }

    if (idealDist >= 0.8) {
      const relYaw = wrapDeg(input.yawDeg - input.targetYawDeg);
      const relPitch = input.pitchDeg - input.targetPitchDeg;
      const pastDeg = (relYaw * dirYaw + relPitch * dirPitch) / idealDist;
      if (pastDeg > radiusTol * 0.3) {
        this.flickOvershoots += 1;
      } else if (pastDeg < -radiusTol * 0.3) {
        this.flickUndershoots += 1;
      }
    } else if (this.flickPathDeg > radiusTol * 2.2) {
      this.flickOvershoots += 1;
    } else {
      this.flickUndershoots += 1;
    }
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

    const pathEfficiency =
      this.efficiencySamples.length > 0 ? clamp(mean(this.efficiencySamples), 0, 1) : isTrackingMode ? 0.85 : 0;

    const avgReactionMs = mean(this.reactionTimesMs);
    const bestReactionMs =
      this.reactionTimesMs.length > 0 ? Math.min(...this.reactionTimesMs) : 0;
    const avgTtkMs = mean(this.ttkSamplesMs);
    const avgPreaimErrorDeg = mean(this.preaimErrorsDeg);

    return {
      overshootRate,
      undershootRate,
      pathEfficiency,
      avgReactionMs,
      bestReactionMs,
      avgTtkMs,
      avgPreaimErrorDeg,
      missOffsets: [...this.missOffsets],
      velocitySamples: [...this.velocitySamples],
    };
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

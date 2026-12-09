import type { LiveHudSnapshot } from './types';

export function makeInitialHudSnapshot(durationSec: number): LiveHudSnapshot {
  return {
    phase: 'idle',
    countdownValue: 0,
    timeRemainingSec: durationSec,
    elapsedSec: 0,
    score: 0,
    hits: 0,
    shots: 0,
    kills: 0,
    headshots: 0,
    accuracyPct: 0,
    streak: 0,
    trackingPct: 0,
    avgReactionMs: 0,
    fps: 0,
    frameTimeMs: 0,
    rawInputActive: false,
    pointerLocked: false,
    pointerLockStatus: 'unlocked',
    actualHfovDeg: 103,
    actualVfovDeg: 70.53,
    pbTargetScore: null,
    pbPaceDelta: null,
    metronomeBeatSeq: 0,
    playerSpeed: 0,
    counterStrafeClean: true,
    isScoped: false,
    zoomLevel: 1,
    activeSlot: 'primary',
    flashState: {
      blindAlpha: 0,
      warningDir: null,
      feedbackText: null,
      dodged: 0,
      total: 0,
    },
    hitMarker: {
      kind: 'none',
      seq: 0,
    },
    preaimLastErrorDeg: null,
    preaimState: null,
    moveErrorNorm: 0,
    fireErrorNorm: 0,
    seedCode: null,
    clickToStartWaiting: false,
    earlyFireByMs: null,
    earlyFireSeq: 0,
    adaptiveScalePct: null,
    scatterPointCount: 0,
    scatterHitCount: 0,
    scatterMissCount: 0,
    scatterCloudVisible: false,
  };
}

export interface HudStore {
  getSnapshot: () => LiveHudSnapshot;
  setSnapshot: (next: LiveHudSnapshot) => void;
  subscribe: (listener: () => void) => () => void;
}

/**
 * Tiny external store designed for React `useSyncExternalStore`.
 * Keeps 30Hz WebGL HUD updates isolated to ViewportHud & compact progress bar,
 * eliminating root App & modal tree re-renders during gameplay.
 */
export function createHudStore(initialDurationSec: number): HudStore {
  let current = makeInitialHudSnapshot(initialDurationSec);
  const listeners = new Set<() => void>();

  return {
    getSnapshot: () => current,
    setSnapshot: (next: LiveHudSnapshot) => {
      current = next;
      for (const listener of listeners) {
        listener();
      }
    },
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}

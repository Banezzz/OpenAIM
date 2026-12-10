import { COMPREHENSIVE_SCENARIO_IDS } from './defaults';
import type {
  ActivePlaylistRun,
  ComprehensiveSessionState,
  RunTelemetry,
  ScenarioConfig,
  TrainingPlaylist,
} from './types';

export const IDLE_COMPREHENSIVE_STATE: ComprehensiveSessionState = {
  active: false,
  scenarioIds: [...COMPREHENSIVE_SCENARIO_IDS],
  currentIndex: 0,
  loadedScenarioId: undefined,
  pendingAdvance: false,
  runs: [],
  completed: false,
};

export function createComprehensiveSession(): ComprehensiveSessionState {
  const firstId = COMPREHENSIVE_SCENARIO_IDS[0];
  return {
    active: true,
    scenarioIds: [...COMPREHENSIVE_SCENARIO_IDS],
    currentIndex: 0,
    loadedScenarioId: firstId,
    pendingAdvance: false,
    runs: [],
    completed: false,
  };
}

/**
 * Records a completed run for the current cursor WITHOUT advancing currentIndex yet.
 * Retrying the same step replaces the recorded run at `currentIndex` instead of skipping ahead.
 */
export function recordComprehensiveRun(
  state: ComprehensiveSessionState,
  run: RunTelemetry,
): { next: ComprehensiveSessionState; allDone: boolean } {
  if (!state.active || state.completed) return { next: state, allDone: false };
  const expectedId = state.scenarioIds[state.currentIndex];
  if (expectedId && run.scenarioId !== expectedId) {
    return { next: state, allDone: false };
  }

  const runs = [...state.runs];
  if (state.currentIndex < runs.length) {
    runs[state.currentIndex] = run;
  } else {
    runs.push(run);
  }

  const isLast = state.currentIndex >= state.scenarioIds.length - 1;
  if (isLast) {
    return {
      next: {
        ...state,
        runs,
        pendingAdvance: false,
        completed: true,
      },
      allDone: true,
    };
  }

  return {
    next: {
      ...state,
      runs,
      pendingAdvance: true,
      loadedScenarioId: expectedId,
      completed: false,
    },
    allDone: false,
  };
}

/**
 * Explicitly advances `currentIndex` by 1 and returns the next scenario ID to load.
 */
export function advanceComprehensiveSession(
  state: ComprehensiveSessionState,
): { next: ComprehensiveSessionState; nextScenarioId: string | null } {
  if (!state.active || state.completed) return { next: state, nextScenarioId: null };
  const targetIndex = state.pendingAdvance ? state.currentIndex + 1 : state.currentIndex;
  if (targetIndex >= state.scenarioIds.length) {
    return {
      next: { ...state, pendingAdvance: false, completed: true },
      nextScenarioId: null,
    };
  }
  const nextScenarioId = state.scenarioIds[targetIndex];
  return {
    next: {
      ...state,
      currentIndex: targetIndex,
      loadedScenarioId: nextScenarioId,
      pendingAdvance: false,
    },
    nextScenarioId,
  };
}

export function markComprehensiveRetry(state: ComprehensiveSessionState): ComprehensiveSessionState {
  if (!state.active || state.completed) return state;
  return {
    ...state,
    pendingAdvance: false,
  };
}

export function createPlaylistRun(
  playlist: TrainingPlaylist,
  allScenarios: ScenarioConfig[],
): ActivePlaylistRun | null {
  const expandedQueue: ActivePlaylistRun['expandedQueue'] = [];
  for (const item of playlist.items) {
    const scen = allScenarios.find((s) => s.id === item.scenarioId);
    if (!scen) continue;
    const reps = Math.max(1, item.reps);
    for (let r = 1; r <= reps; r++) {
      expandedQueue.push({
        scenarioId: scen.id,
        durationSec: item.durationSec,
        label: reps > 1 ? `${scen.name} (${r}/${reps})` : scen.name,
        ...(item.preaimRouteId ? { preaimRouteId: item.preaimRouteId } : {}),
        ...(item.preaimSpawnMode ? { preaimSpawnMode: item.preaimSpawnMode } : {}),
        ...(item.preaimThreatLevel ? { preaimThreatLevel: item.preaimThreatLevel } : {}),
        ...(item.weaponOverride ? { weaponOverride: item.weaponOverride } : {}),
        ...(item.flashEnabledOverride !== undefined
          ? { flashEnabledOverride: item.flashEnabledOverride }
          : {}),
        ...(item.goalReps ? { goalReps: item.goalReps } : {}),
        ...(item.goalKills ? { goalKills: item.goalKills } : {}),
        ...(item.noteZh ? { noteZh: item.noteZh } : {}),
        ...(item.noteEn ? { noteEn: item.noteEn } : {}),
      });
    }
  }
  if (expandedQueue.length === 0) return null;
  return {
    playlist,
    expandedQueue,
    currentIndex: 0,
    loadedScenarioId: expandedQueue[0].scenarioId,
    pendingAdvance: false,
    runs: [],
    completed: false,
  };
}

/**
 * Records a completed playlist step WITHOUT prematurely incrementing currentIndex.
 * Retrying replaces the step's run cleanly instead of duplicating/skipping items.
 */
export function recordPlaylistStepRun(
  state: ActivePlaylistRun,
  run: RunTelemetry,
): { next: ActivePlaylistRun; allDone: boolean } {
  if (state.completed) return { next: state, allDone: false };
  const expected = state.expandedQueue[state.currentIndex];
  if (expected && run.scenarioId !== expected.scenarioId) {
    return { next: state, allDone: false };
  }

  const runs = [...state.runs];
  if (state.currentIndex < runs.length) {
    runs[state.currentIndex] = run;
  } else {
    runs.push(run);
  }

  const isLast = state.currentIndex >= state.expandedQueue.length - 1;
  if (isLast) {
    return {
      next: {
        ...state,
        runs,
        pendingAdvance: false,
        completed: true,
      },
      allDone: true,
    };
  }

  return {
    next: {
      ...state,
      runs,
      pendingAdvance: true,
      loadedScenarioId: expected?.scenarioId,
      completed: false,
    },
    allDone: false,
  };
}

export function advancePlaylistSession(
  state: ActivePlaylistRun,
): {
  next: ActivePlaylistRun;
  nextStep: ActivePlaylistRun['expandedQueue'][number] | null;
} {
  if (state.completed) return { next: state, nextStep: null };
  const targetIndex = state.pendingAdvance ? state.currentIndex + 1 : state.currentIndex;
  if (targetIndex >= state.expandedQueue.length) {
    return {
      next: { ...state, pendingAdvance: false, completed: true },
      nextStep: null,
    };
  }
  const nextStep = state.expandedQueue[targetIndex];
  return {
    next: {
      ...state,
      currentIndex: targetIndex,
      loadedScenarioId: nextStep.scenarioId,
      pendingAdvance: false,
    },
    nextStep,
  };
}

export function markPlaylistRetry(state: ActivePlaylistRun): ActivePlaylistRun {
  if (state.completed) return state;
  return {
    ...state,
    pendingAdvance: false,
  };
}

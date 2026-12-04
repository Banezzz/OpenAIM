import * as THREE from 'three';
import { diagnoseSensitivity } from '../core/analytics';
import { ASPECT_RATIO_VALUES, WEAPON_SPECS } from '../core/defaults';
import { computeStereoPan, evaluateFlashDetonation } from '../core/flashMath';
import {
  calcCmPer360,
  calcEdpi,
  computeActualFov,
  computeComplementaryHex,
  getActiveSens,
  getYawForGame,
  vfovToHfov,
} from '../core/sensitivity';
import type {
  AppSettings,
  EngineRunOverrides,
  LiveHudSnapshot,
  PointerLockStatus,
  QuickTweak,
  RunTelemetry,
  ScenarioConfig,
  WeaponId,
  WeaponSpec,
} from '../core/types';
import { AudioSynth } from './AudioSynth';
import { EffectsManager } from './EffectsManager';
import { SceneBuilder } from './SceneBuilder';
import { createTarget, type TargetHandle, type TargetUserData } from './TargetFactory';
import { TrajectoryTracker, wrapDeg } from './TrajectoryTracker';
import { WeaponViewmodel, type WeaponSlot } from './WeaponViewmodel';

export interface AimEngineCallbacks {
  onHudUpdate: (snapshot: LiveHudSnapshot) => void;
  onRunComplete: (telemetry: RunTelemetry) => void;
}

type RunPhase = LiveHudSnapshot['phase'];
type PeekStage = 'hidden' | 'peeking_out' | 'holding' | 'retreating';

interface ActiveTarget {
  id: string;
  handle: TargetHandle;
  position: THREE.Vector3;
  velocity: THREE.Vector3;
  hp: number;
  maxHp: number;
  baseRadius: number;
  initialGroupScale: number;
  targetGroupScale: number;
  spawnSizeMult: number;
  hitFlash: number;
  spawnedAtMs: number;
  visibleAtMs: number | null;
  firstHitAtMs: number | null;
  lifetimeRemainingSec: number; // <= 0 means infinite if hasLifetime is false
  hasLifetime: boolean;

  // Movement pattern state
  strafeDir: number;
  strafeSpeed: number;
  strafeTimer: number;
  pauseTimer: number;
  stridePhase: number;
  smoothLeanRad: number;
  footstepAccumDist: number;
  verticalVel: number;
  jumpTimer: number;
  orbitPhase: number;
  orbitFreqX: number;
  orbitFreqY: number;
  orbitFreqZ: number;
  orbitCenterZ: number;

  // Peek / Iso peek state
  peekStage: PeekStage;
  peekSide: -1 | 1;
  peekHideX: number;
  peekTargetX: number;
  peekHoldTimer: number;

  // Schulte grid state
  gridNumber: number;
  gridRow: number;
  gridCol: number;
  gridCleared: boolean;
  gridErrorTimer: number;

  // Preaim peek tracking
  wasOccluded: boolean;
  preaimMeasured: boolean;

  // Previous angular position for tracking velocity computation
  prevYawDeg: number;
  prevPitchDeg: number;
  hasPrevAngles: boolean;
}

interface PendingSpawn {
  delaySec: number;
}

interface ActiveFlashOrb {
  group: THREE.Group;
  coreMat: THREE.MeshBasicMaterial;
  haloMesh: THREE.Mesh;
  haloMat: THREE.MeshBasicMaterial;
  startPos: THREE.Vector3;
  endPos: THREE.Vector3;
  arcHeight: number;
  elapsed: number;
  fuseSec: number;
}

interface CoverHitResult {
  dist: number;
  point: THREE.Vector3;
  normal: THREE.Vector3;
}

interface TrackingHitResult {
  point: THREE.Vector3;
  isHead: boolean;
}

interface YawPitchDeg {
  yawDeg: number;
  pitchDeg: number;
}

type RequestPointerLockFn = (options?: { unadjustedMovement?: boolean }) => Promise<void> | void;

const RAD_TO_DEG = 180 / Math.PI;
const DEG_TO_RAD = Math.PI / 180;
const STAND_EYE_Y = 1.58;
const CROUCH_EYE_Y = 1.08;
const MAX_PITCH_RAD = 86 * DEG_TO_RAD;
const COUNTER_STRAFE_THRESHOLD = 0.75; // m/s horizontal
const HUD_EMIT_INTERVAL_MS = 33; // ~30 Hz steady-state updates
const PLAYER_RADIUS = 0.42;
const PREAIM_BADGE_DURATION_SEC = 1.6;
const TRACKING_AUDIO_INTERVAL_SEC = 0.14;
const POINTER_RAW_SUPPRESS_MS = 120;

// Controllable 2–4 shot tactical burst recoil pattern (degrees per shot at Vandal baseline kick 0.32)
const BURST_PITCH_STEPS_DEG = [0.42, 0.72, 0.92, 0.78, 0.52, 0.36] as const;
const BURST_YAW_STEPS_DEG = [0.0, 0.08, -0.14, 0.19, -0.22, 0.16] as const;

// Multi-probe bot visibility points in bot-local space (head center, head edges, shoulders)
const BOT_OCCLUSION_PROBES: ReadonlyArray<readonly [number, number, number]> = [
  [0, 1.56, 0],
  [-0.13, 1.56, 0],
  [0.13, 1.56, 0],
  [-0.31, 1.29, 0],
  [0.31, 1.29, 0],
];

const PREAIM_SPOTS: ReadonlyArray<{ x: number; z: number; lane: 'left' | 'right' | 'mid' }> = [
  { x: -5.6, z: -15.2, lane: 'left' },
  { x: -2.15, z: -14.2, lane: 'left' },
  { x: -5.1, z: -19.5, lane: 'left' },
  { x: -1.65, z: -18.8, lane: 'left' },
  { x: 1.85, z: -14.4, lane: 'right' },
  { x: 5.55, z: -18.0, lane: 'right' },
  { x: 1.95, z: -20.2, lane: 'right' },
  { x: 5.35, z: -13.6, lane: 'right' },
  { x: -0.45, z: -21.0, lane: 'mid' },
  { x: 0.55, z: -20.4, lane: 'mid' },
];

/**
 * Decoupled Three.js 3D FPS aim trainer engine controller.
 */
export class AimEngine {
  private readonly container: HTMLElement;
  private readonly callbacks: AimEngineCallbacks;
  private readonly audio: AudioSynth;
  private readonly sceneBuilder: SceneBuilder;
  private readonly effects: EffectsManager;
  private readonly viewmodel: WeaponViewmodel;
  private readonly tracker: TrajectoryTracker;

  private readonly scene: THREE.Scene;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly targetsGroup = new THREE.Group();
  private readonly flashGroup = new THREE.Group();
  private renderer: THREE.WebGLRenderer | null = null;
  private canvas: HTMLCanvasElement;
  private readonly fallbackEl: HTMLElement | null = null;
  private readonly webglAvailable: boolean = false;
  private currentAntiAliasing = false;
  private pendingAaRebuild = false;
  private readonly raycaster = new THREE.Raycaster();
  private resizeObserver: ResizeObserver | null = null;

  private settings: AppSettings;
  private scenario: ScenarioConfig;
  private quickTweak: QuickTweak;

  // Session run overrides (sensitivity tuner, sniper lock, PB pacing, forced finite runs)
  private baseSensOverride: number | null = null;
  private sniperMultOverride: number | null = null;
  private forcedWeaponOverride: WeaponId | null = null;
  private requireScopeOverride = false;
  private disableFreeplayOverride = false;
  private pbTargetScore: number | null = null;

  // Cached rendered projection FOV
  private actualHfovDeg = 103;
  private actualVfovDeg = 70.53;

  // Run lifecycle
  private phase: RunPhase = 'idle';
  private countdownRemaining = 0;
  private lastCountdownInt = 0;
  private elapsedSec = 0;
  private runDurationSec = 30;
  private idleTimeSec = 0;
  private disposed = false;

  // Frame loop & phase-accumulated FPS pacing
  private rafId: number | null = null;
  private lastFrameTs = 0;
  private nextRenderTs = 0;
  private lastHudEmitTs = 0;
  private smoothedFrameMs = 16.67;

  // Pointer lock & high-polling-rate mouse input state
  private pointerLocked = false;
  private rawInputActive = false;
  private pointerLockStatus: PointerLockStatus = 'unlocked';
  private pointerLockRequestId = 0;
  private pointerLockPendingRaw = false;
  private pointerLockRawIsPromise = false;
  private pointerLockPlainIsPromise = false;
  private pointerLockPausedForError = false;
  private lockAcquiredAtMs = 0;
  private readonly pointerRawSupported: boolean;
  private lastPointerRawTs = -Infinity;
  private radPerCountX = 0;
  private radPerCountY = 0;
  private pressedKeys = new Set<string>();
  private lmbDown = false;
  private crouchToggled = false;
  private walkToggled = false;
  private lastWheelSwitchMs = 0;

  // Camera, unified recoil & player physics
  private yawRad = 0;
  private pitchRad = 0;
  private recoilPitchRad = 0;
  private recoilYawRad = 0;
  private burstShotCount = 0;
  private burstResetTimerSec = 0;
  private playerPos = new THREE.Vector3(0, 0, 0);
  private playerVel = new THREE.Vector3(0, 0, 0);
  private playerGrounded = true;
  private currentEyeY = STAND_EYE_Y;
  private footstepAccumDist = 0;
  private isoShieldLowered = true;

  // Weapon & firing state
  private activeSlot: WeaponSlot = 'primary';
  private lastSlot: WeaponSlot = 'melee';
  private zoomLevel = 1;
  private smoothZoom = 1;
  private lastFireMs = 0;
  private fireErrorNorm = 0;
  private moveErrorNorm = 0;
  private trackingTickAccum = 0;
  private trackingAudioAccum = 0;

  // Single per-frame tracking raycast cache
  private cachedTrackingTargetId: string | null = null;
  private cachedTrackingHit: TrackingHitResult | null = null;
  private cachedTrackingValid = false;

  // BPM metronome state
  private metronomeAccumSec = 0;
  private metronomeBeatCount = 0;
  private metronomeBeatSeq = 0;

  // Targets
  private targets: ActiveTarget[] = [];
  private pendingSpawns: PendingSpawn[] = [];
  private targetSeq = 0;
  private nextIsCenter = true;
  private lastPreaimLane: 'left' | 'right' | 'mid' = 'mid';

  // Run scoring & telemetry counters
  private score = 0;
  private hits = 0;
  private shots = 0;
  private kills = 0;
  private headshots = 0;
  private streak = 0;
  private killStreak = 0;
  private maxStreak = 0;
  private onTargetSec = 0;
  private csTotalShots = 0;
  private csCleanShots = 0;
  private schulteNext = 0;
  private preaimLastErrorDeg: number | null = null;
  private preaimErrorTimerSec = 0;
  private hitMarker: LiveHudSnapshot['hitMarker'] = { kind: 'none', seq: 0 };

  // Flash-dodge subsystem
  private flashOrbGeo: THREE.SphereGeometry;
  private flashHaloGeo: THREE.SphereGeometry;
  private activeFlash: ActiveFlashOrb | null = null;
  private nextFlashTimerSec = 5;
  private blindAlpha = 0;
  private blindHoldSec = 0;
  private flashWarningDir: 'left' | 'right' | 'center' | null = null;
  private flashFeedbackText: string | null = null;
  private flashFeedbackTimerSec = 0;
  private flashesDodged = 0;
  private flashesTotal = 0;

  // Reusable scratch math objects (zero allocations in hot per-frame paths)
  private readonly tmpEye = new THREE.Vector3();
  private readonly tmpShotDir = new THREE.Vector3();
  private readonly tmpSpreadLocal = new THREE.Vector3();
  private readonly tmpTracerEnd = new THREE.Vector3();
  private readonly tmpMuzzle = new THREE.Vector3();
  private readonly tmpAimPt = new THREE.Vector3();
  private readonly tmpAuxPt = new THREE.Vector3();
  private readonly tmpOccDir = new THREE.Vector3();
  private readonly tmpLocalProbe = new THREE.Vector3();
  private readonly tmpWorldProbe = new THREE.Vector3();
  private readonly tmpRay = new THREE.Ray();
  private readonly tmpHitPt = new THREE.Vector3();
  private readonly tmpCoverBestPt = new THREE.Vector3();
  private readonly tmpCoverNormal = new THREE.Vector3();
  private readonly tmpCoverHit: CoverHitResult;
  private readonly tmpHitNormal = new THREE.Vector3();
  private readonly tmpNormalMat = new THREE.Matrix3();
  private readonly tmpTrackHitPt = new THREE.Vector3();
  private readonly tmpTrackHit: TrackingHitResult;
  private readonly tmpQuat = new THREE.Quaternion();
  private readonly tmpEuler = new THREE.Euler(0, 0, 0, 'YXZ');
  private readonly tmpAngles: YawPitchDeg = { yawDeg: 0, pitchDeg: 0 };
  private readonly tmpClosestAngles: YawPitchDeg = { yawDeg: 0, pitchDeg: 0 };
  private readonly tmpHitMeshes: THREE.Object3D[] = [];

  // Bound event listeners for clean teardown
  private readonly boundPointerLockChange: () => void;
  private readonly boundPointerLockError: () => void;
  private readonly boundPointerRawUpdate: (e: Event) => void;
  private readonly boundMouseMove: (e: MouseEvent) => void;
  private readonly boundMouseDown: (e: MouseEvent) => void;
  private readonly boundMouseUp: (e: MouseEvent) => void;
  private readonly boundWheel: (e: WheelEvent) => void;
  private readonly boundContextMenu: (e: MouseEvent) => void;
  private readonly boundKeyDown: (e: KeyboardEvent) => void;
  private readonly boundKeyUp: (e: KeyboardEvent) => void;
  private readonly boundWindowBlur: () => void;
  private readonly boundWindowResize: () => void;

  constructor(
    container: HTMLElement,
    settings: AppSettings,
    scenario: ScenarioConfig,
    quickTweak: QuickTweak,
    callbacks: AimEngineCallbacks,
  ) {
    this.container = container;
    this.settings = structuredClone(settings);
    this.scenario = structuredClone(scenario);
    this.quickTweak = { ...quickTweak };
    this.callbacks = callbacks;

    this.tmpCoverHit = { dist: 0, point: this.tmpCoverBestPt, normal: this.tmpCoverNormal };
    this.tmpTrackHit = { point: this.tmpTrackHitPt, isHead: false };
    this.pointerRawSupported =
      typeof document !== 'undefined' &&
      'onpointerrawupdate' in document &&
      (typeof window === 'undefined' || Boolean(window.isSecureContext));

    this.audio = new AudioSynth(this.settings.audio);
    this.sceneBuilder = new SceneBuilder();
    this.effects = new EffectsManager();
    this.viewmodel = new WeaponViewmodel();
    this.tracker = new TrajectoryTracker();

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(70.53, 16 / 9, 0.05, 140);
    this.camera.rotation.order = 'YXZ';
    this.camera.add(this.viewmodel.root);

    this.targetsGroup.name = 'targets-group';
    this.flashGroup.name = 'flash-group';
    this.scene.add(this.sceneBuilder.group, this.targetsGroup, this.effects.group, this.flashGroup, this.camera);

    this.flashOrbGeo = new THREE.SphereGeometry(0.18, 16, 12);
    this.flashHaloGeo = new THREE.SphereGeometry(0.42, 16, 12);

    // Prepare container styling for clean pillarbox/letterbox presentation
    if (getComputedStyle(this.container).position === 'static') {
      this.container.style.position = 'relative';
    }
    this.container.style.overflow = 'hidden';
    this.container.style.backgroundColor = '#0B0F14';

    // Safe WebGL initialization with graceful fallback
    let createdCanvas: HTMLCanvasElement;
    this.currentAntiAliasing = Boolean(this.settings.display.antiAliasing);
    try {
      const renderer = this.createWebGLRenderer(this.currentAntiAliasing);
      this.renderer = renderer;
      this.webglAvailable = true;
      createdCanvas = renderer.domElement;
      this.container.appendChild(createdCanvas);
    } catch {
      this.renderer = null;
      this.webglAvailable = false;
      createdCanvas = document.createElement('canvas');
      createdCanvas.style.display = 'block';
      createdCanvas.style.width = '100%';
      createdCanvas.style.height = '100%';
      const fallback = document.createElement('div');
      fallback.style.position = 'absolute';
      fallback.style.inset = '0';
      fallback.style.display = 'flex';
      fallback.style.alignItems = 'center';
      fallback.style.justifyContent = 'center';
      fallback.style.background = '#111820';
      fallback.style.color = '#94A3B8';
      fallback.style.fontSize = '14px';
      fallback.style.pointerEvents = 'none';
      fallback.textContent = '当前环境未启用 WebGL 3D 渲染';
      this.fallbackEl = fallback;
      this.container.appendChild(createdCanvas);
      this.container.appendChild(fallback);
    }
    this.canvas = createdCanvas;

    // Bind listeners
    this.boundPointerLockChange = this.handlePointerLockChange.bind(this);
    this.boundPointerLockError = this.handlePointerLockError.bind(this);
    this.boundPointerRawUpdate = this.handlePointerRawUpdate.bind(this);
    this.boundMouseMove = this.handleMouseMove.bind(this);
    this.boundMouseDown = this.handleMouseDown.bind(this);
    this.boundMouseUp = this.handleMouseUp.bind(this);
    this.boundWheel = this.handleWheel.bind(this);
    this.boundContextMenu = (e: MouseEvent) => e.preventDefault();
    this.boundKeyDown = this.handleKeyDown.bind(this);
    this.boundKeyUp = this.handleKeyUp.bind(this);
    this.boundWindowBlur = this.handleWindowBlur.bind(this);
    this.boundWindowResize = this.updateViewport.bind(this);

    document.addEventListener('pointerlockchange', this.boundPointerLockChange);
    document.addEventListener('pointerlockerror', this.boundPointerLockError);
    if (this.pointerRawSupported) {
      document.addEventListener('pointerrawupdate', this.boundPointerRawUpdate);
    }
    document.addEventListener('mousemove', this.boundMouseMove);
    this.bindCanvasListeners(this.canvas);
    window.addEventListener('mouseup', this.boundMouseUp);
    window.addEventListener('keydown', this.boundKeyDown);
    window.addEventListener('keyup', this.boundKeyUp);
    window.addEventListener('blur', this.boundWindowBlur);
    window.addEventListener('resize', this.boundWindowResize);

    if (typeof ResizeObserver !== 'undefined') {
      this.resizeObserver = new ResizeObserver(() => this.updateViewport());
      this.resizeObserver.observe(this.container);
    }

    // Build initial arena + attractive live idle scene
    this.applyArenaAndSky();
    this.syncWeaponViewmodel();
    this.recomputeMouseScale();
    this.updateViewport();
    this.enterIdlePreview();

    // Start render loop immediately
    const now = performance.now();
    this.lastFrameTs = now;
    this.nextRenderTs = 0;
    this.rafId = window.requestAnimationFrame(this.loop);
  }

  public updateSettings(settings: AppSettings): void {
    if (this.disposed) return;
    const prevFpsCap = this.settings.display.fpsCap;
    this.settings = structuredClone(settings);
    this.audio.updateSettings(this.settings.audio);
    this.sceneBuilder.updateColors(this.settings.scene);
    this.updateSkyColor();

    for (const t of this.targets) {
      t.handle.updateSceneStyle(this.settings.scene);
    }

    if (this.settings.display.fpsCap !== prevFpsCap) {
      this.nextRenderTs = 0;
    }

    this.syncWeaponViewmodel();
    this.recomputeMouseScale();

    // Hot-rebuild WebGLRenderer when antiAliasing changes (deferred if currently locked/running)
    const nextAA = Boolean(this.settings.display.antiAliasing);
    if (this.webglAvailable && nextAA !== this.currentAntiAliasing) {
      if (this.pointerLocked || this.phase === 'running' || this.phase === 'countdown') {
        this.pendingAaRebuild = true;
      } else {
        this.rebuildRenderer(nextAA);
      }
    } else {
      this.pendingAaRebuild = false;
    }

    this.updateViewport();
    this.emitHud(true);
  }

  public setScenario(scenario: ScenarioConfig, quickTweak: QuickTweak): void {
    if (this.disposed) return;
    const prevLayout = this.sceneBuilder.getLayout();
    this.scenario = structuredClone(scenario);
    this.quickTweak = { ...quickTweak };

    if (prevLayout !== this.scenario.arena) {
      this.applyArenaAndSky();
    } else {
      this.updateIsoShieldForIdle();
    }

    this.activeSlot = 'primary';
    this.lastSlot = 'melee';
    this.zoomLevel = 1;
    this.smoothZoom = 1;
    this.syncWeaponViewmodel();
    this.recomputeMouseScale();
    this.exitPointerLockSafely();
    this.enterIdlePreview();
  }

  /**
   * Applies run-scoped overrides (tuner blind-test sensitivity, forced sniper scope, PB ghost target, freeplay lock).
   */
  public setRunOverrides(overrides: EngineRunOverrides | null): void {
    if (this.disposed) return;
    if (!overrides) {
      this.baseSensOverride = null;
      this.sniperMultOverride = null;
      this.forcedWeaponOverride = null;
      this.requireScopeOverride = false;
      this.disableFreeplayOverride = false;
      this.pbTargetScore = null;
    } else {
      this.baseSensOverride =
        typeof overrides.baseSens === 'number' && Number.isFinite(overrides.baseSens)
          ? Math.max(0.001, overrides.baseSens)
          : null;
      this.sniperMultOverride =
        typeof overrides.sniperMult === 'number' && Number.isFinite(overrides.sniperMult)
          ? Math.max(0.001, overrides.sniperMult)
          : null;
      this.forcedWeaponOverride = overrides.forcedWeapon ?? null;
      this.requireScopeOverride = Boolean(overrides.requireScope);
      this.disableFreeplayOverride = Boolean(overrides.disableFreeplay);
      this.pbTargetScore =
        typeof overrides.pbTargetScore === 'number' &&
        Number.isFinite(overrides.pbTargetScore) &&
        overrides.pbTargetScore > 0
          ? overrides.pbTargetScore
          : null;
    }

    if (this.forcedWeaponOverride !== null && this.activeSlot === 'secondary') {
      this.activeSlot = 'primary';
      if (this.lastSlot === 'secondary') this.lastSlot = 'melee';
    }

    const activeWeapon = this.getActiveWeapon();
    if (this.zoomLevel > 1 && activeWeapon.adsZoom <= 1) {
      this.zoomLevel = 1;
    }

    this.syncWeaponViewmodel();
    this.recomputeMouseScale();
    this.emitHud(true);
  }

  public setSensitivityOverride(value: number | null, mode?: 'base' | 'sniper'): void {
    let nextBase = this.baseSensOverride;
    let nextSniper = this.sniperMultOverride;
    if (value === null) {
      if (mode === 'base') {
        nextBase = null;
      } else if (mode === 'sniper') {
        nextSniper = null;
      } else {
        nextBase = null;
        nextSniper = null;
      }
    } else {
      const safeVal = Math.max(0.001, value);
      if (mode === 'sniper') {
        nextSniper = safeVal;
      } else {
        nextBase = safeVal;
      }
    }

    this.setRunOverrides({
      baseSens: nextBase,
      sniperMult: nextSniper,
      forcedWeapon: this.forcedWeaponOverride,
      requireScope: this.requireScopeOverride,
      disableFreeplay: this.disableFreeplayOverride,
      pbTargetScore: this.pbTargetScore,
    });
  }

  /**
   * Non-destructive live quick-tweak update: rescales active targets, adjusts movement speeds,
   * and updates duration without exiting Pointer Lock or resetting counters.
   */
  public updateQuickTweak(quickTweak: QuickTweak): void {
    if (this.disposed) return;
    const prevSpeedMult = Math.max(0.1, this.quickTweak.speedMultiplier || 1);
    const nextSizeMult = clamp(quickTweak.sizeMultiplier || 1, 0.5, 2.0);
    const nextSpeedMult = clamp(quickTweak.speedMultiplier || 1, 0.5, 2.0);

    this.quickTweak = {
      sizeMultiplier: nextSizeMult,
      speedMultiplier: nextSpeedMult,
      durationSec: quickTweak.durationSec,
    };

    const newDuration = this.getEffectiveDurationSec();
    if (this.phase === 'running' || this.phase === 'paused') {
      this.runDurationSec = Math.max(this.elapsedSec + 1, newDuration);
    } else {
      this.runDurationSec = newDuration;
    }

    const speedRatio = nextSpeedMult / prevSpeedMult;
    const isSchulte = this.scenario.scoringMode === 'schulte';
    const schulteScale = clamp(this.scenario.targetRadius * nextSizeMult, 0.45, 1.25);
    const colStep = Math.max(this.scenario.minSpacing, 1.38 * schulteScale);
    const rowStep = Math.max(this.scenario.minSpacing * 0.92, 1.28 * schulteScale);
    const schulteCenterY = Math.max(0.72 + 1.5 * rowStep, this.scenario.spawnCenterY);

    for (const t of this.targets) {
      if (t.handle.shape === 'sphere') {
        const effRadius = this.scenario.targetRadius * nextSizeMult;
        t.baseRadius = effRadius;
        t.targetGroupScale = t.initialGroupScale * (nextSizeMult / Math.max(0.01, t.spawnSizeMult));
        const minY = effRadius + 0.45;
        if (t.position.y < minY) {
          t.position.y = minY;
          t.handle.group.position.y = minY;
        }
      } else if (t.handle.shape === 'bot') {
        const origScale = clamp(this.scenario.targetRadius * t.spawnSizeMult, 0.45, 2.2);
        const nextScale = clamp(this.scenario.targetRadius * nextSizeMult, 0.45, 2.2);
        t.baseRadius = 0.22 * nextScale;
        t.targetGroupScale = t.initialGroupScale * (nextScale / origScale);
      } else if (t.handle.shape === 'grid_number' && isSchulte) {
        const origScale = clamp(this.scenario.targetRadius * t.spawnSizeMult, 0.45, 1.25);
        t.baseRadius = 0.6 * schulteScale;
        t.targetGroupScale = t.initialGroupScale * (schulteScale / origScale);
        if (t.gridRow >= 0 && t.gridCol >= 0) {
          t.position.x = (t.gridCol - 1.5) * colStep;
          t.position.y = schulteCenterY + (1.5 - t.gridRow) * rowStep;
          t.handle.group.position.copy(t.position);
        }
      }

      if (Math.abs(speedRatio - 1) > 1e-4) {
        t.strafeSpeed *= speedRatio;
        if (this.scenario.movement === 'floating') {
          t.velocity.x *= speedRatio;
          t.velocity.y *= speedRatio;
        } else if (this.scenario.movement === 'bounce') {
          t.velocity.x *= speedRatio;
        }
      }
    }

    this.emitHud(true);
  }

  public start(): void {
    if (this.disposed) return;
    this.audio.unlock();
    this.beginNewRun();
    this.requestPointerLock();
  }

  public resume(): void {
    if (this.disposed) return;
    if (this.phase !== 'paused') return;
    this.audio.unlock();
    this.clearTransientInputs();
    if (this.countdownRemaining > 0) {
      this.phase = 'countdown';
    } else {
      this.phase = 'running';
    }
    this.requestPointerLock();
    this.emitHud(true);
  }

  public pause(): void {
    if (this.disposed) return;
    if (this.phase !== 'running' && this.phase !== 'countdown') return;
    this.phase = 'paused';
    this.pointerLockPausedForError = false;
    this.clearTransientInputs();
    this.exitPointerLockSafely();
    this.flushPendingAaRebuild();
    this.emitHud(true);
  }

  public restart(): void {
    if (this.disposed) return;
    this.audio.unlock();
    this.beginNewRun();
    this.requestPointerLock();
  }

  public stopToIdle(): void {
    if (this.disposed) return;
    this.exitPointerLockSafely();
    this.enterIdlePreview();
  }

  public getAudio(): AudioSynth {
    return this.audio;
  }

  public dispose(): void {
    if (this.disposed) return;
    this.disposed = true;

    if (this.rafId !== null) {
      window.cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }

    this.exitPointerLockSafely();

    document.removeEventListener('pointerlockchange', this.boundPointerLockChange);
    document.removeEventListener('pointerlockerror', this.boundPointerLockError);
    if (this.pointerRawSupported) {
      document.removeEventListener('pointerrawupdate', this.boundPointerRawUpdate);
    }
    document.removeEventListener('mousemove', this.boundMouseMove);
    this.unbindCanvasListeners(this.canvas);
    window.removeEventListener('mouseup', this.boundMouseUp);
    window.removeEventListener('keydown', this.boundKeyDown);
    window.removeEventListener('keyup', this.boundKeyUp);
    window.removeEventListener('blur', this.boundWindowBlur);
    window.removeEventListener('resize', this.boundWindowResize);

    if (this.resizeObserver) {
      this.resizeObserver.disconnect();
      this.resizeObserver = null;
    }

    this.clearTargets();
    this.clearActiveFlash();
    this.flashOrbGeo.dispose();
    this.flashHaloGeo.dispose();
    this.effects.dispose();
    this.viewmodel.dispose();
    this.sceneBuilder.dispose();
    this.audio.dispose();

    if (this.renderer) {
      this.renderer.dispose();
    }
    if (this.canvas.parentElement === this.container) {
      this.container.removeChild(this.canvas);
    }
    if (this.fallbackEl && this.fallbackEl.parentElement === this.container) {
      this.container.removeChild(this.fallbackEl);
    }
  }

  // =========================================================================
  // Lifecycle & Setup Helpers
  // =========================================================================

  private createWebGLRenderer(antialias: boolean): THREE.WebGLRenderer {
    const renderer = new THREE.WebGLRenderer({
      antialias,
      powerPreference: 'high-performance',
      alpha: false,
    });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.04;
    const dom = renderer.domElement;
    dom.style.display = 'block';
    dom.style.position = 'absolute';
    dom.style.left = '50%';
    dom.style.top = '50%';
    dom.style.transform = 'translate(-50%, -50%)';
    dom.style.userSelect = 'none';
    dom.style.touchAction = 'none';
    return renderer;
  }

  private bindCanvasListeners(canvas: HTMLCanvasElement): void {
    canvas.addEventListener('mousedown', this.boundMouseDown);
    canvas.addEventListener('wheel', this.boundWheel, { passive: false });
    canvas.addEventListener('contextmenu', this.boundContextMenu);
  }

  private unbindCanvasListeners(canvas: HTMLCanvasElement): void {
    canvas.removeEventListener('mousedown', this.boundMouseDown);
    canvas.removeEventListener('wheel', this.boundWheel);
    canvas.removeEventListener('contextmenu', this.boundContextMenu);
  }

  private rebuildRenderer(nextAA: boolean): void {
    if (this.disposed || !this.webglAvailable || !this.renderer) return;
    if (nextAA === this.currentAntiAliasing) {
      this.pendingAaRebuild = false;
      return;
    }

    let nextRenderer: THREE.WebGLRenderer;
    try {
      nextRenderer = this.createWebGLRenderer(nextAA);
    } catch {
      // Keep the existing renderer intact if a fresh WebGL context cannot be allocated
      this.pendingAaRebuild = false;
      return;
    }

    const oldRenderer = this.renderer;
    const oldCanvas = this.canvas;
    this.unbindCanvasListeners(oldCanvas);
    oldRenderer.dispose();
    if (oldCanvas.parentElement === this.container) {
      this.container.removeChild(oldCanvas);
    }

    this.renderer = nextRenderer;
    this.canvas = nextRenderer.domElement;
    this.currentAntiAliasing = nextAA;
    this.pendingAaRebuild = false;

    if (this.fallbackEl && this.fallbackEl.parentElement === this.container) {
      this.container.insertBefore(this.canvas, this.fallbackEl);
    } else {
      this.container.appendChild(this.canvas);
    }
    this.bindCanvasListeners(this.canvas);
    this.updateViewport();
    this.renderer.render(this.scene, this.camera);
  }

  private flushPendingAaRebuild(): void {
    if (!this.pendingAaRebuild || this.pointerLocked) return;
    if (this.phase === 'running' || this.phase === 'countdown') return;
    this.rebuildRenderer(Boolean(this.settings.display.antiAliasing));
  }

  private get runClockMs(): number {
    return this.elapsedSec * 1000;
  }

  private isFreeplayActive(): boolean {
    return this.settings.training.freeplayMode && !this.disableFreeplayOverride;
  }

  private isScopeRequired(): boolean {
    return Boolean(this.requireScopeOverride || this.scenario.requireScope);
  }

  private isTacticalRecoilEnabled(): boolean {
    return Boolean(this.settings.training.tacticalRecoilMode || this.scenario.enableRecoilPattern);
  }

  private getEffectiveYawRad(): number {
    return this.yawRad + this.recoilYawRad;
  }

  private getEffectivePitchRad(): number {
    return clamp(this.pitchRad + this.recoilPitchRad, -MAX_PITCH_RAD, MAX_PITCH_RAD);
  }

  private getEffectiveYawDeg(): number {
    return this.getEffectiveYawRad() * RAD_TO_DEG;
  }

  private getEffectivePitchDeg(): number {
    return this.getEffectivePitchRad() * RAD_TO_DEG;
  }

  private resetRecoil(): void {
    this.recoilPitchRad = 0;
    this.recoilYawRad = 0;
    this.burstShotCount = 0;
    this.burstResetTimerSec = 0;
  }

  private applyShotRecoilKick(weapon: WeaponSpec): void {
    if (this.isTacticalRecoilEnabled()) {
      if (weapon.automatic) {
        const idx = Math.min(this.burstShotCount, BURST_PITCH_STEPS_DEG.length - 1);
        const scale = clamp(weapon.recoilKick / 0.32, 0.55, 1.45);
        this.recoilPitchRad = clamp(
          this.recoilPitchRad + BURST_PITCH_STEPS_DEG[idx] * scale * DEG_TO_RAD,
          0,
          4.2 * DEG_TO_RAD,
        );
        this.recoilYawRad = clamp(
          this.recoilYawRad + BURST_YAW_STEPS_DEG[idx] * scale * DEG_TO_RAD,
          -1.8 * DEG_TO_RAD,
          1.8 * DEG_TO_RAD,
        );
      } else {
        this.recoilPitchRad = clamp(
          this.recoilPitchRad + weapon.recoilKick * 0.018,
          0,
          2.8 * DEG_TO_RAD,
        );
      }
      this.burstShotCount = Math.min(12, this.burstShotCount + 1);
      this.burstResetTimerSec = Math.max(0.28, (weapon.fireRateMs / 1000) * 2.8);
      return;
    }

    this.recoilPitchRad = Math.min(0.024, this.recoilPitchRad + weapon.recoilKick * 0.0085);
    this.recoilYawRad = 0;
    this.burstShotCount = 0;
    this.burstResetTimerSec = 0;
  }

  private setIsoPlayerShield(lowered: boolean, playSound: boolean): void {
    if (this.scenario.arena !== 'iso_duel') return;
    this.sceneBuilder.setIsoPlayerShieldLowered(lowered);
    if (playSound && this.isoShieldLowered !== lowered) {
      this.audio.playIsoShield(lowered);
    }
    this.isoShieldLowered = lowered;
  }

  private recomputeMouseScale(): void {
    const sensX = this.getEffectiveBaseSens();
    const sensY = this.settings.game.separateXY
      ? sensX * Math.max(0.1, this.settings.game.sensYRatio)
      : sensX;
    const yawDegPerCount = getYawForGame(this.settings.game.activeGame, this.settings.game.customYaw);
    const activeWeapon = this.getActiveWeapon();
    const scopeMultiplier = activeWeapon.isSniper
      ? this.getEffectiveSniperMult()
      : Math.max(0.1, this.settings.game.adsMultiplier);
    const zoomScale = this.zoomLevel > 1 ? scopeMultiplier / this.zoomLevel : 1;
    const signX = this.settings.controls.invertX ? 1 : -1;
    const signY = this.settings.controls.invertY ? 1 : -1;
    this.radPerCountX = signX * sensX * yawDegPerCount * zoomScale * DEG_TO_RAD;
    this.radPerCountY = signY * sensY * yawDegPerCount * zoomScale * DEG_TO_RAD;
  }

  private applyArenaAndSky(): void {
    this.sceneBuilder.setArena(this.scenario.arena, this.settings.scene);
    this.updateIsoShieldForIdle();
    this.updateSkyColor();
  }

  private updateSkyColor(): void {
    const skyHex = this.sceneBuilder.getSkyColorHex(this.settings.scene);
    const skyColor = new THREE.Color(skyHex);
    this.scene.background = skyColor;
    // Subtle distance fog adds spatial depth without reducing target contrast
    const fogFar = this.scenario.arena === 'iso_duel' ? 62 : 76;
    this.scene.fog = new THREE.Fog(skyColor, 26, fogFar);
  }

  private updateIsoShieldForIdle(): void {
    if (this.scenario.arena !== 'iso_duel') return;
    // Lower the player-side center shield during preview/defense so both glowing hex shields are cleanly visible
    this.setIsoPlayerShield(true, false);
  }

  private getEffectiveDurationSec(): number {
    const q = this.quickTweak.durationSec;
    if (Number.isFinite(q) && q > 0) return Math.max(5, Math.min(300, q));
    return Math.max(5, this.scenario.defaultDurationSec || this.settings.training.defaultDurationSec);
  }

  private getPrimaryWeapon(): WeaponSpec {
    const id = this.forcedWeaponOverride ?? this.scenario.forcedWeapon ?? this.settings.game.weapon;
    return WEAPON_SPECS[id] ?? WEAPON_SPECS.vandal;
  }

  private getActiveWeapon(): WeaponSpec {
    if (this.activeSlot === 'secondary') return WEAPON_SPECS.sheriff;
    return this.getPrimaryWeapon();
  }

  private syncWeaponViewmodel(): void {
    this.viewmodel.setWeapon(this.activeSlot, this.getActiveWeapon());
  }

  private resetPlayerTransform(forIdlePreview: boolean): void {
    this.playerPos.set(0, 0, 0);
    // Offset idle camera slightly around the center corridor cover box so preview reveals the bot lane
    if (forIdlePreview && this.scenario.arena === 'preaim_corridor') {
      this.playerPos.set(2.15, 0, 0.2);
      this.yawRad = 0.08;
      this.pitchRad = -0.01;
    } else if (forIdlePreview && this.scenario.arena === 'peek_corner') {
      this.yawRad = -0.04;
      this.pitchRad = 0;
    } else {
      this.yawRad = 0;
      this.pitchRad = 0;
    }
    this.playerVel.set(0, 0, 0);
    this.playerGrounded = true;
    this.currentEyeY = STAND_EYE_Y;
    this.resetRecoil();
    this.footstepAccumDist = 0;
    this.crouchToggled = false;
    this.walkToggled = false;
  }

  private resetCounters(): void {
    this.runDurationSec = this.getEffectiveDurationSec();
    this.elapsedSec = 0;
    this.score = 0;
    this.hits = 0;
    this.shots = 0;
    this.kills = 0;
    this.headshots = 0;
    this.streak = 0;
    this.killStreak = 0;
    this.maxStreak = 0;
    this.onTargetSec = 0;
    this.csTotalShots = 0;
    this.csCleanShots = 0;
    this.schulteNext = 0;
    this.preaimLastErrorDeg = null;
    this.preaimErrorTimerSec = 0;
    this.fireErrorNorm = 0;
    this.moveErrorNorm = 0;
    this.trackingTickAccum = 0;
    this.trackingAudioAccum = 0;
    this.cachedTrackingValid = false;
    this.cachedTrackingTargetId = null;
    this.cachedTrackingHit = null;
    this.metronomeAccumSec = 0;
    this.metronomeBeatCount = 0;
    this.metronomeBeatSeq = 0;
    this.nextIsCenter = true;
    this.lastPreaimLane = 'mid';
    this.hitMarker = { kind: 'none', seq: this.hitMarker.seq };
    this.resetRecoil();

    this.clearActiveFlash();
    this.blindAlpha = 0;
    this.blindHoldSec = 0;
    this.flashWarningDir = null;
    this.flashFeedbackText = null;
    this.flashFeedbackTimerSec = 0;
    this.flashesDodged = 0;
    this.flashesTotal = 0;
    this.scheduleNextFlash(true);

    this.tracker.reset(this.getEffectiveYawDeg(), this.getEffectivePitchDeg());
  }

  private enterIdlePreview(): void {
    this.phase = 'idle';
    this.countdownRemaining = 0;
    this.lastCountdownInt = 0;
    this.clearTransientInputs();
    this.effects.clear();
    this.clearTargets();
    this.resetPlayerTransform(true);
    this.resetCounters();
    this.zoomLevel = 1;
    this.smoothZoom = 1;
    this.recomputeMouseScale();
    this.updateIsoShieldForIdle();
    this.updateCameraProjection();
    this.flushPendingAaRebuild();

    // Populate attractive live idle preview targets for the selected scenario
    this.spawnIdlePreviewTargets();
    this.applyCameraTransform(0);
    this.emitHud(true);
  }

  private beginNewRun(): void {
    this.clearTransientInputs();
    this.effects.clear();
    this.clearTargets();
    this.activeSlot = 'primary';
    this.lastSlot = 'melee';
    this.zoomLevel = 1;
    this.smoothZoom = 1;
    this.syncWeaponViewmodel();
    this.recomputeMouseScale();
    this.resetPlayerTransform(false);
    this.resetCounters();

    const cd = Math.max(0, Math.round(this.settings.training.countdownSec));
    if (this.scenario.arena === 'iso_duel') {
      // Raise player shield during countdown in attack mode, keep lowered in stationary defense
      this.setIsoPlayerShield(!this.scenario.allowPlayerMove, this.scenario.allowPlayerMove);
    }

    if (cd > 0) {
      this.phase = 'countdown';
      this.countdownRemaining = cd;
      this.lastCountdownInt = cd;
      this.audio.playCountdown(false);
      // Pre-populate static preview targets softly for Schulte/static clicking so player sees layout
      if (this.scenario.scoringMode === 'clicking' && this.scenario.spawnDelayMaxMs === 0) {
        this.spawnInitialRunTargets(false);
      }
    } else {
      this.enterRunningPhase();
    }

    this.updateCameraProjection();
    this.applyCameraTransform(0);
    this.emitHud(true);
  }

  private enterRunningPhase(): void {
    this.phase = 'running';
    this.countdownRemaining = 0;
    this.lastCountdownInt = 0;
    this.audio.playCountdown(true);

    if (this.scenario.arena === 'iso_duel') {
      this.setIsoPlayerShield(true, true);
    }

    if (this.targets.length === 0 && this.pendingSpawns.length === 0) {
      this.spawnInitialRunTargets(true);
    } else {
      // Refresh pause-safe spawn timestamps so reaction time starts when the run begins
      const runNow = this.runClockMs;
      for (const t of this.targets) {
        t.spawnedAtMs = runNow;
        t.visibleAtMs = t.wasOccluded ? null : runNow;
      }
    }

    this.tracker.reset(this.getEffectiveYawDeg(), this.getEffectivePitchDeg());
    this.emitHud(true);
  }

  private finishRun(earlyClearBonus = 0): void {
    if (this.phase === 'finished') return;
    this.phase = 'finished';
    this.score = Math.max(0, this.score + earlyClearBonus);
    this.clearTransientInputs();
    this.resetRecoil();
    this.clearActiveFlash();
    this.blindAlpha = 0;
    this.flashWarningDir = null;
    this.zoomLevel = 1;
    this.recomputeMouseScale();
    this.exitPointerLockSafely();
    this.flushPendingAaRebuild();
    this.audio.playFinish();

    const telemetry = this.buildRunTelemetry();
    this.emitHud(true);
    this.callbacks.onRunComplete(telemetry);
  }

  private clearTransientInputs(): void {
    this.pressedKeys.clear();
    this.lmbDown = false;
    if (this.settings.controls.adsMode === 'hold' && this.zoomLevel !== 1) {
      this.zoomLevel = 1;
      this.recomputeMouseScale();
    }
  }

  // =========================================================================
  // Pointer Lock & High-Polling-Rate Input Handlers
  // =========================================================================

  private requestPointerLock(): void {
    if (this.disposed || typeof document === 'undefined') return;
    if (document.pointerLockElement === this.canvas) {
      this.pointerLocked = true;
      this.pointerLockStatus = this.rawInputActive ? 'locked_raw' : 'locked_browser';
      return;
    }

    const reqId = ++this.pointerLockRequestId;
    const requestLock = this.canvas.requestPointerLock as unknown as RequestPointerLockFn | undefined;
    if (typeof requestLock !== 'function') {
      this.rawInputActive = false;
      this.pointerLockPendingRaw = false;
      this.pointerLockRawIsPromise = false;
      this.pointerLockStatus = isAutomatedBrowser() ? 'pending' : 'error';
      this.emitHud(true);
      return;
    }

    this.pointerLockStatus = 'pending';

    if (this.settings.game.useRawInput) {
      this.pointerLockPendingRaw = true;
      this.pointerLockRawIsPromise = false;
      try {
        const result = requestLock.call(this.canvas, { unadjustedMovement: true });
        if (result && typeof result.then === 'function') {
          this.pointerLockRawIsPromise = true;
          result
            .then(() => {
              if (this.disposed || reqId !== this.pointerLockRequestId) return;
              this.pointerLockPendingRaw = false;
              this.pointerLockRawIsPromise = false;
              if (document.pointerLockElement === this.canvas) {
                this.markPointerLocked(true);
              }
            })
            .catch((err: unknown) => {
              if (this.disposed || reqId !== this.pointerLockRequestId) return;
              this.rawInputActive = false;
              this.pointerLockPendingRaw = false;
              this.pointerLockRawIsPromise = false;
              const errName =
                err && typeof err === 'object' && 'name' in err
                  ? String((err as { name?: unknown }).name)
                  : '';
              if (errName === 'SecurityError' || errName === 'NotAllowedError') {
                this.handleExplicitPointerLockReject(reqId);
                return;
              }
              // Fall back to standard browser pointer lock (e.g., NotSupportedError on macOS/older drivers)
              this.requestPlainPointerLock(reqId);
            });
        }
      } catch {
        this.rawInputActive = false;
        this.pointerLockPendingRaw = false;
        this.pointerLockRawIsPromise = false;
        this.requestPlainPointerLock(reqId);
      }
    } else {
      this.rawInputActive = false;
      this.pointerLockPendingRaw = false;
      this.pointerLockRawIsPromise = false;
      this.requestPlainPointerLock(reqId);
    }
  }

  private requestPlainPointerLock(reqId: number): void {
    if (this.disposed || reqId !== this.pointerLockRequestId) return;
    this.pointerLockPlainIsPromise = false;
    try {
      const requestLock = this.canvas.requestPointerLock as unknown as RequestPointerLockFn | undefined;
      if (typeof requestLock !== 'function') return;
      const res = requestLock.call(this.canvas);
      if (res && typeof res.then === 'function') {
        this.pointerLockPlainIsPromise = true;
        res
          .then(() => {
            if (this.disposed || reqId !== this.pointerLockRequestId) return;
            this.pointerLockPlainIsPromise = false;
            if (document.pointerLockElement === this.canvas) {
              this.markPointerLocked(false);
            }
          })
          .catch(() => {
            if (this.disposed || reqId !== this.pointerLockRequestId) return;
            this.pointerLockPlainIsPromise = false;
            this.handleExplicitPointerLockReject(reqId);
          });
      }
    } catch {
      this.pointerLockPlainIsPromise = false;
      this.handleExplicitPointerLockReject(reqId);
    }
  }

  private markPointerLocked(isRaw: boolean): void {
    const wasLocked = this.pointerLocked;
    this.pointerLocked = true;
    this.rawInputActive = isRaw;
    this.pointerLockStatus = isRaw ? 'locked_raw' : 'locked_browser';
    if (!wasLocked) {
      // Always arm initial 45ms spike protection regardless of Promise vs pointerlockchange ordering
      this.lockAcquiredAtMs = performance.now();
      this.lastPointerRawTs = -Infinity;
    }
    if (this.pointerLockPausedForError && this.phase === 'paused') {
      this.pointerLockPausedForError = false;
      this.phase = this.countdownRemaining > 0 ? 'countdown' : 'running';
    }
    this.emitHud(true);
  }

  private handleExplicitPointerLockReject(reqId: number): void {
    if (this.disposed || reqId !== this.pointerLockRequestId) return;
    if (document.pointerLockElement === this.canvas) return;
    this.rawInputActive = false;
    this.pointerLockPendingRaw = false;
    this.pointerLockRawIsPromise = false;
    this.pointerLockPlainIsPromise = false;
    this.pointerLocked = false;

    // Allow headless automated browsers (where Pointer Lock is unavailable) to run without stalling
    if (isAutomatedBrowser()) {
      this.pointerLockStatus = 'pending';
      this.emitHud(true);
      return;
    }

    this.pointerLockStatus = 'error';
    if (this.phase === 'running' || this.phase === 'countdown') {
      this.phase = 'paused';
      this.pointerLockPausedForError = true;
      this.clearTransientInputs();
    }
    this.emitHud(true);
  }

  private exitPointerLockSafely(): void {
    this.pointerLockRequestId += 1;
    this.pointerLockPendingRaw = false;
    this.pointerLockRawIsPromise = false;
    this.pointerLockPlainIsPromise = false;
    this.pointerLockPausedForError = false;
    if (typeof document === 'undefined') return;
    if (document.pointerLockElement === this.canvas && typeof document.exitPointerLock === 'function') {
      try {
        document.exitPointerLock();
      } catch {
        // Ignore safely
      }
    } else {
      this.pointerLocked = false;
      this.rawInputActive = false;
      this.pointerLockStatus = 'unlocked';
    }
  }

  private handlePointerLockChange(): void {
    if (this.disposed) return;
    const wasLocked = this.pointerLocked;
    const isLocked = document.pointerLockElement === this.canvas;

    if (isLocked && !wasLocked) {
      this.markPointerLocked(this.pointerLockPendingRaw);
      return;
    }

    this.pointerLocked = isLocked;
    if (!isLocked && wasLocked) {
      this.pointerLockRequestId += 1;
      this.rawInputActive = false;
      this.pointerLockPendingRaw = false;
      this.pointerLockRawIsPromise = false;
      this.pointerLockPlainIsPromise = false;
      this.pointerLockPausedForError = false;
      this.lastPointerRawTs = -Infinity;
      this.pointerLockStatus = 'unlocked';
      if (this.phase === 'running' || this.phase === 'countdown') {
        this.phase = 'paused';
        this.clearTransientInputs();
      }
      this.flushPendingAaRebuild();
      this.emitHud(true);
    }
  }

  private handlePointerLockError(): void {
    if (this.disposed) return;
    if (this.pointerLockPendingRaw) {
      if (this.pointerLockRawIsPromise) {
        // Promise rejection handler will fall back to plain Pointer Lock or surface error
        return;
      }
      this.pointerLockPendingRaw = false;
      this.rawInputActive = false;
      this.requestPlainPointerLock(this.pointerLockRequestId);
      return;
    }
    if (this.pointerLockPlainIsPromise) {
      // Ignore late pointerlockerror from raw fallback while plain Pointer Lock Promise is still pending
      return;
    }
    this.handleExplicitPointerLockReject(this.pointerLockRequestId);
  }

  private handlePointerRawUpdate(e: Event): void {
    if (this.disposed || !this.pointerLocked) return;
    if (this.phase !== 'running' && this.phase !== 'countdown') return;
    const pe = e as PointerEvent;
    if (pe.pointerType && pe.pointerType !== 'mouse') return;

    const now = performance.now();
    this.lastPointerRawTs = now;
    this.consumeMouseEvent(pe, now);
  }

  private handleMouseMove(e: MouseEvent): void {
    if (this.disposed || !this.pointerLocked) return;
    if (this.phase !== 'running' && this.phase !== 'countdown') return;

    const now = performance.now();
    // Suppress mousemove while pointerrawupdate is actively delivering deltas to avoid double-counting
    if (this.pointerRawSupported && now - this.lastPointerRawTs < POINTER_RAW_SUPPRESS_MS) {
      return;
    }

    this.consumeMouseEvent(e, now);
  }

  private consumeMouseEvent(e: MouseEvent | PointerEvent, now: number): void {
    const maybePointer = e as PointerEvent;
    if (typeof maybePointer.getCoalescedEvents === 'function') {
      const coalesced = maybePointer.getCoalescedEvents();
      if (coalesced && coalesced.length > 0) {
        let hasNonZero = false;
        for (let i = 0; i < coalesced.length; i++) {
          if (coalesced[i].movementX !== 0 || coalesced[i].movementY !== 0) {
            hasNonZero = true;
            break;
          }
        }
        if (hasNonZero) {
          for (let i = 0; i < coalesced.length; i++) {
            this.applyMouseDelta(coalesced[i].movementX, coalesced[i].movementY, now);
          }
          return;
        }
      }
    }
    this.applyMouseDelta(e.movementX, e.movementY, now);
  }

  private applyMouseDelta(dx: number, dy: number, now: number): void {
    if (dx === 0 && dy === 0) return;
    if (!Number.isFinite(dx) || !Number.isFinite(dy)) return;

    // DPI-adaptive OS warp guard: rejects browser pointer-centering spikes without dropping fast high-DPI flicks
    const dpi = Math.max(400, this.settings.game.dpi || 800);
    if (now - this.lockAcquiredAtMs < 45) {
      const initialGuard = Math.max(450, dpi * 0.4);
      if (Math.abs(dx) > initialGuard || Math.abs(dy) > initialGuard) return;
    } else {
      const warpGuard = Math.max(1800, dpi * 1.4);
      if (Math.abs(dx) > warpGuard || Math.abs(dy) > warpGuard) return;
    }

    this.yawRad += dx * this.radPerCountX;
    this.pitchRad = clamp(this.pitchRad + dy * this.radPerCountY, -MAX_PITCH_RAD, MAX_PITCH_RAD);
  }

  private handleMouseDown(e: MouseEvent): void {
    if (this.disposed) return;

    if (this.phase === 'paused') {
      if (e.button === 0) {
        this.resume();
      }
      return;
    }

    if (this.phase !== 'running' && this.phase !== 'countdown') return;

    this.audio.unlock();

    // If running/countdown without pointer lock, clicking canvas re-acquires lock gracefully
    if (!this.pointerLocked) {
      this.requestPointerLock();
      return;
    }

    if (e.button === 0) {
      this.lmbDown = true;
      if (this.phase === 'running' && (this.scenario.scoringMode !== 'tracking' || this.activeSlot === 'melee')) {
        this.tryFire(true);
      }
    } else if (e.button === 2) {
      e.preventDefault();
      if (this.phase === 'running') {
        this.handleAdsPress();
      }
    }
  }

  private handleMouseUp(e: MouseEvent): void {
    if (this.disposed) return;
    if (e.button === 0) {
      this.lmbDown = false;
    } else if (e.button === 2) {
      if (this.settings.controls.adsMode === 'hold' && this.zoomLevel > 1) {
        this.zoomLevel = 1;
        this.recomputeMouseScale();
        this.emitHud(true);
      }
    }
  }

  private handleWheel(e: WheelEvent): void {
    if (this.disposed || !this.pointerLocked) return;
    if (this.phase !== 'running') return;
    e.preventDefault();

    const now = performance.now();
    if (now - this.lastWheelSwitchMs < 95) return;
    this.lastWheelSwitchMs = now;

    const order: WeaponSlot[] =
      this.forcedWeaponOverride !== null ? ['primary', 'melee'] : ['primary', 'secondary', 'melee'];
    const idx = Math.max(0, order.indexOf(this.activeSlot));
    const dir = e.deltaY > 0 ? 1 : -1;
    const next = order[(idx + dir + order.length) % order.length];
    this.switchWeaponSlot(next);
  }

  private handleKeyDown(e: KeyboardEvent): void {
    if (this.disposed) return;
    if (isEditableTarget(e.target)) return;

    const binds = this.settings.controls.keybinds;
    const code = e.code;

    // Quick restart shortcut (R)
    if (code === binds.restart && !e.repeat) {
      const dialogOpen = Boolean(document.querySelector('[role="dialog"]'));
      if (
        this.phase === 'running' ||
        this.phase === 'countdown' ||
        ((this.phase === 'paused' || this.phase === 'finished') && !dialogOpen)
      ) {
        e.preventDefault();
        this.restart();
        return;
      }
    }

    if (this.phase !== 'running' && this.phase !== 'countdown') return;

    if (code === binds.jump) {
      e.preventDefault();
      if (this.phase === 'running' && this.scenario.allowPlayerMove && this.playerGrounded && !e.repeat) {
        this.playerVel.y = 5.65;
        this.playerGrounded = false;
      }
    }

    if (!e.repeat) {
      if (code === binds.crouch && this.settings.controls.crouchMode === 'toggle') {
        this.crouchToggled = !this.crouchToggled;
      }
      if (code === binds.walk && this.settings.controls.walkMode === 'toggle') {
        this.walkToggled = !this.walkToggled;
      }

      if (this.phase === 'running') {
        if (code === binds.primary) {
          this.switchWeaponSlot('primary');
        } else if (code === binds.secondary) {
          this.switchWeaponSlot('secondary');
        } else if (code === binds.melee) {
          this.switchWeaponSlot('melee');
        } else if (code === binds.lastWeapon) {
          this.switchWeaponSlot(this.lastSlot);
        } else if (code === binds.inspect) {
          this.viewmodel.triggerInspect();
        } else if (code === binds.reload) {
          this.viewmodel.triggerReload();
        }
      }
    }

    this.pressedKeys.add(code);
  }

  private handleKeyUp(e: KeyboardEvent): void {
    this.pressedKeys.delete(e.code);
  }

  private handleWindowBlur(): void {
    this.clearTransientInputs();
  }

  private handleAdsPress(): void {
    if (this.activeSlot !== 'primary') return;
    const weapon = this.getActiveWeapon();
    if (weapon.adsZoom <= 1) return;

    if (this.settings.controls.adsMode === 'hold') {
      this.zoomLevel = weapon.adsZoom;
    } else {
      // Toggle cycles 1 -> adsZoom -> secondaryZoom (for Operator 2.5x -> 5.0x) -> 1
      if (this.zoomLevel <= 1.01) {
        this.zoomLevel = weapon.adsZoom;
      } else if (weapon.secondaryZoom && this.zoomLevel < weapon.secondaryZoom - 0.1) {
        this.zoomLevel = weapon.secondaryZoom;
      } else {
        this.zoomLevel = 1;
      }
    }
    this.recomputeMouseScale();
    this.emitHud(true);
  }

  private switchWeaponSlot(next: WeaponSlot): void {
    if (this.forcedWeaponOverride !== null && next === 'secondary') return;
    if (next === this.activeSlot) return;
    this.lastSlot = this.activeSlot;
    this.activeSlot = next;
    this.zoomLevel = 1;
    this.resetRecoil();
    this.syncWeaponViewmodel();
    this.recomputeMouseScale();
    this.audio.playWeaponSwitch();
    this.emitHud(true);
  }

  // =========================================================================
  // Viewport & Projection
  // =========================================================================

  private updateViewport(): void {
    if (this.disposed) return;
    const rect = this.container.getBoundingClientRect();
    const containerW = Math.max(1, Math.floor(rect.width));
    const containerH = Math.max(1, Math.floor(rect.height));

    const aspectId = this.settings.display.aspectRatio;
    const targetAspect = ASPECT_RATIO_VALUES[aspectId] ?? 16 / 9;
    const stretched = this.settings.display.stretched;
    const strictAspect = Boolean(this.settings.display.strictAspectRatio);
    const renderScale = clamp(this.settings.display.renderScale || 1, 0.5, 1.5);
    const dpr = Math.min(window.devicePixelRatio || 1, 2);

    let cssW = containerW;
    let cssH = containerH;
    let camAspect = containerW / containerH;

    if (stretched) {
      cssW = containerW;
      cssH = containerH;
      camAspect = targetAspect;
    } else if (strictAspect || aspectId !== '16:9') {
      const containerAspect = containerW / containerH;
      if (containerAspect > targetAspect) {
        cssH = containerH;
        cssW = Math.max(1, Math.round(containerH * targetAspect));
      } else {
        cssW = containerW;
        cssH = Math.max(1, Math.round(containerW / targetAspect));
      }
      camAspect = targetAspect;
    }

    this.canvas.style.width = `${cssW}px`;
    this.canvas.style.height = `${cssH}px`;

    if (this.renderer) {
      this.renderer.setPixelRatio(dpr * renderScale);
      const bufW = stretched ? Math.max(1, Math.round(cssH * targetAspect)) : cssW;
      const bufH = cssH;
      this.renderer.setSize(bufW, bufH, false);
    }

    this.camera.aspect = Math.max(0.5, camAspect);
    this.updateCameraProjection();
  }

  private updateCameraProjection(): void {
    const { vfov } = computeActualFov(
      this.settings.game.activeGame,
      this.settings.display.aspectRatio,
      this.settings.game.customHfov,
      this.smoothZoom,
    );
    if (Math.abs(this.camera.fov - vfov) > 0.01) {
      this.camera.fov = vfov;
    }
    this.camera.updateProjectionMatrix();
    this.actualVfovDeg = Math.round(vfov * 100) / 100;
    this.actualHfovDeg = Math.round(vfovToHfov(vfov, this.camera.aspect) * 100) / 100;
  }

  // =========================================================================
  // Main Render Loop
  // =========================================================================

  private readonly loop = (now: number): void => {
    if (this.disposed) return;
    this.rafId = window.requestAnimationFrame(this.loop);

    // Phase-accumulated FPS pacing (avoids beat-frequency halving such as 120 cap on 144Hz -> 72 FPS)
    const cap = this.settings.display.fpsCap;
    if (cap > 0) {
      const minIntervalMs = 1000 / cap;
      const toleranceMs = minIntervalMs * 0.15;
      if (this.nextRenderTs === 0) {
        this.nextRenderTs = now;
      }
      if (now < this.nextRenderTs - toleranceMs) {
        return;
      }
      if (now - this.nextRenderTs > minIntervalMs * 2) {
        this.nextRenderTs = now + minIntervalMs;
      } else {
        this.nextRenderTs += minIntervalMs;
      }
    } else {
      this.nextRenderTs = 0;
    }

    const rawDtMs = Math.max(0.2, now - this.lastFrameTs);
    this.lastFrameTs = now;

    // Smooth FPS/frametime with gentle EMA
    const clampedFrameMs = Math.min(200, rawDtMs);
    this.smoothedFrameMs += (clampedFrameMs - this.smoothedFrameMs) * 0.14;

    // Separate wall-clock delta (capped at 0.25s) from fixed stability physics delta (capped at 0.05s)
    const wallDt = Math.min(0.25, rawDtMs / 1000);
    const dt = Math.min(0.05, rawDtMs / 1000);
    this.stepSimulation(dt, wallDt, now);

    if (this.renderer && this.webglAvailable) {
      this.renderer.render(this.scene, this.camera);
    }

    if (now - this.lastHudEmitTs >= HUD_EMIT_INTERVAL_MS) {
      this.emitHud(false, now);
    }
  };

  private stepSimulation(dt: number, wallDt: number, now: number): void {
    this.idleTimeSec += dt;
    this.sceneBuilder.update(dt, this.idleTimeSec);
    this.effects.update(dt);

    // Smooth live quick-tweak target rescaling across all phases (idle/running/paused)
    const scaleLerp = 1 - Math.exp(-18 * dt);
    for (let i = 0; i < this.targets.length; i++) {
      const t = this.targets[i];
      const curScale = t.handle.group.scale.x;
      const diff = t.targetGroupScale - curScale;
      if (Math.abs(diff) > 0.001) {
        t.handle.group.scale.setScalar(curScale + diff * scaleLerp);
      } else if (curScale !== t.targetGroupScale) {
        t.handle.group.scale.setScalar(t.targetGroupScale);
      }
    }

    // Smooth zoom FOV interpolation (instant feel for snipers, crisp transition for rifles)
    const activeWeapon = this.getActiveWeapon();
    const zoomRate = activeWeapon.isSniper ? 32 : 20;
    const zoomLerp = 1 - Math.exp(-zoomRate * dt);
    if (Math.abs(this.zoomLevel - this.smoothZoom) > 0.002) {
      this.smoothZoom += (this.zoomLevel - this.smoothZoom) * zoomLerp;
      this.updateCameraProjection();
    } else if (this.smoothZoom !== this.zoomLevel) {
      this.smoothZoom = this.zoomLevel;
      this.updateCameraProjection();
    }

    // Unified camera recoil & dynamic crosshair error recovery
    if (this.burstResetTimerSec > 0) {
      this.burstResetTimerSec = Math.max(0, this.burstResetTimerSec - dt);
      if (this.burstResetTimerSec === 0) {
        this.burstShotCount = 0;
      }
    }
    const recoilRate = this.isTacticalRecoilEnabled()
      ? this.lmbDown && this.burstResetTimerSec > 0.14
        ? 5.5
        : 13.5
      : 22;
    const recoilDecay = Math.exp(-recoilRate * dt);
    this.recoilPitchRad *= recoilDecay;
    this.recoilYawRad *= recoilDecay;
    if (Math.abs(this.recoilPitchRad) < 1e-5) this.recoilPitchRad = 0;
    if (Math.abs(this.recoilYawRad) < 1e-5) this.recoilYawRad = 0;

    this.fireErrorNorm = Math.max(0, this.fireErrorNorm - dt * 4.2);

    if (this.phase === 'idle') {
      this.updateIdleTargets(dt);
      this.applyCameraTransform(this.idleTimeSec);
      this.viewmodel.update(dt, {
        speedNorm: 0,
        strafeSign: 0,
        grounded: true,
        isAds: false,
        isScopedSniper: false,
        showViewmodel: this.settings.display.showViewmodel,
        leftHanded: this.settings.display.leftHanded,
      });
      return;
    }

    if (this.phase === 'countdown') {
      if (this.pointerLockStatus !== 'error' || isAutomatedBrowser()) {
        this.countdownRemaining -= wallDt;
        const ceilInt = Math.ceil(this.countdownRemaining);
        if (ceilInt > 0 && ceilInt < this.lastCountdownInt) {
          this.lastCountdownInt = ceilInt;
          this.audio.playCountdown(false);
          this.emitHud(true, now);
        }
        if (this.countdownRemaining <= 0) {
          this.enterRunningPhase();
        }
      }
      this.applyCameraTransform(0);
      this.viewmodel.update(dt, {
        speedNorm: 0,
        strafeSign: 0,
        grounded: true,
        isAds: false,
        isScopedSniper: false,
        showViewmodel: this.settings.display.showViewmodel,
        leftHanded: this.settings.display.leftHanded,
      });
      return;
    }

    if (this.phase !== 'running') {
      this.applyCameraTransform(0);
      return;
    }

    if (this.pointerLockStatus === 'error' && !isAutomatedBrowser()) {
      this.applyCameraTransform(0);
      return;
    }

    // Active running phase (pause-safe wall clock)
    this.elapsedSec += wallDt;
    this.cachedTrackingValid = false;
    this.cachedTrackingTargetId = null;
    this.cachedTrackingHit = null;

    // Auto-clear preaim angular error HUD badge after 1.6s
    if (this.preaimErrorTimerSec > 0) {
      this.preaimErrorTimerSec -= wallDt;
      if (this.preaimErrorTimerSec <= 0) {
        this.preaimErrorTimerSec = 0;
        this.preaimLastErrorDeg = null;
      }
    }

    // BPM metronome pulse
    if (this.settings.training.metronomeEnabled) {
      const bpm = clamp(this.settings.training.metronomeBpm || 120, 60, 220);
      const beatIntervalSec = 60 / bpm;
      this.metronomeAccumSec += wallDt;
      if (this.metronomeAccumSec >= beatIntervalSec) {
        if (this.metronomeAccumSec >= beatIntervalSec * 2) {
          this.metronomeAccumSec %= beatIntervalSec;
        } else {
          this.metronomeAccumSec -= beatIntervalSec;
        }
        const accent = this.metronomeBeatCount % 4 === 0;
        this.metronomeBeatCount += 1;
        this.metronomeBeatSeq += 1;
        this.audio.playMetronomeTick(accent);
        this.emitHud(true, now);
      }
    } else if (this.metronomeAccumSec > 0 || this.metronomeBeatCount > 0) {
      this.metronomeAccumSec = 0;
      this.metronomeBeatCount = 0;
    }

    // Player movement & counter-strafe physics
    const strafeSign = this.updatePlayerMovement(dt);
    const horizSpeed = Math.hypot(this.playerVel.x, this.playerVel.z);
    this.moveErrorNorm = clamp(
      Math.max(0, horizSpeed - COUNTER_STRAFE_THRESHOLD) / 4.65 + (this.playerGrounded ? 0 : 0.65),
      0,
      1,
    );

    this.applyCameraTransform(0);

    // Delayed target spawns
    for (let i = this.pendingSpawns.length - 1; i >= 0; i--) {
      this.pendingSpawns[i].delaySec -= dt;
      if (this.pendingSpawns[i].delaySec <= 0) {
        this.pendingSpawns.splice(i, 1);
        this.spawnSingleTarget(false);
      }
    }

    // Update target movement, multi-probe peek occlusion, preaim measurement, and despawn timers
    this.updateActiveTargets(dt, now);

    // Auto-fire for automatic weapons (or continuous tracking evaluation)
    if (this.scenario.scoringMode === 'tracking') {
      this.updateTracking(dt, wallDt);
    } else if (this.lmbDown && this.pointerLocked) {
      if (this.activeSlot !== 'melee' && this.getActiveWeapon().automatic) {
        this.tryFire(false);
      }
    }

    // Record angular trajectory frame for biomechanics & sensitivity diagnosis (using unified effective pose)
    const effYawDeg = this.getEffectiveYawDeg();
    const effPitchDeg = this.getEffectivePitchDeg();
    const isTrackingMode = this.scenario.scoringMode === 'tracking';
    const primaryTarget = this.findClosestTargetForTrajectory();
    if (primaryTarget) {
      const eye = this.getEyePosition(this.tmpEye);
      const aimPt = primaryTarget.handle.getAimPointWorld(
        this.tmpAimPt,
        primaryTarget.handle.shape === 'bot',
      );
      worldPointToYawPitchDegInto(eye, aimPt, this.tmpAngles);
      let velYaw = 0;
      let velPitch = 0;
      if (primaryTarget.hasPrevAngles && dt > 1e-4) {
        velYaw = wrapDeg(this.tmpAngles.yawDeg - primaryTarget.prevYawDeg) / dt;
        velPitch = (this.tmpAngles.pitchDeg - primaryTarget.prevPitchDeg) / dt;
      }
      primaryTarget.prevYawDeg = this.tmpAngles.yawDeg;
      primaryTarget.prevPitchDeg = this.tmpAngles.pitchDeg;
      primaryTarget.hasPrevAngles = true;

      const onTarget = isTrackingMode ? this.getTrackingHitCached(primaryTarget) !== null : false;

      this.tracker.recordFrame(
        dt,
        effYawDeg,
        effPitchDeg,
        {
          id: primaryTarget.id,
          yawDeg: this.tmpAngles.yawDeg,
          pitchDeg: this.tmpAngles.pitchDeg,
          velYawDegPerSec: velYaw,
          velPitchDegPerSec: velPitch,
          onTarget,
        },
        isTrackingMode,
      );
    } else {
      this.tracker.recordFrame(dt, effYawDeg, effPitchDeg, null, isTrackingMode);
    }

    // Flash-dodge subsystem
    this.updateFlashSystem(dt);

    // First-person weapon viewmodel animation
    const isScoped = this.activeSlot === 'primary' && this.zoomLevel > 1.01;
    this.viewmodel.update(dt, {
      speedNorm: clamp(horizSpeed / 5.4, 0, 1),
      strafeSign,
      grounded: this.playerGrounded,
      isAds: isScoped,
      isScopedSniper: isScoped && activeWeapon.isSniper,
      showViewmodel: this.settings.display.showViewmodel,
      leftHanded: this.settings.display.leftHanded,
    });

    // Check run time limit (skipped only in active freeplay mode without session override)
    if (!this.isFreeplayActive() && this.elapsedSec >= this.runDurationSec) {
      this.elapsedSec = this.runDurationSec;
      this.finishRun(0);
    }
  }

  private applyCameraTransform(idleSec: number): void {
    let idleYaw = 0;
    let idlePitch = 0;
    if (this.phase === 'idle') {
      idleYaw = Math.sin(idleSec * 0.42) * 0.008;
      idlePitch = Math.cos(idleSec * 0.65) * 0.004;
    }
    this.camera.position.set(
      this.playerPos.x,
      this.playerPos.y + this.currentEyeY,
      this.playerPos.z,
    );
    this.camera.rotation.set(
      clamp(this.getEffectivePitchRad() + idlePitch, -MAX_PITCH_RAD, MAX_PITCH_RAD),
      this.getEffectiveYawRad() + idleYaw,
      0,
      'YXZ',
    );
    this.camera.updateMatrixWorld();
  }

  private getEyePosition(out: THREE.Vector3): THREE.Vector3 {
    return out.set(this.playerPos.x, this.playerPos.y + this.currentEyeY, this.playerPos.z);
  }

  // =========================================================================
  // Player Movement (WASD, Counter-Strafe, Crouch, Jump, Collision)
  // =========================================================================

  private updatePlayerMovement(dt: number): number {
    const binds = this.settings.controls.keybinds;

    const crouched =
      this.scenario.allowPlayerMove &&
      (this.settings.controls.crouchMode === 'toggle'
        ? this.crouchToggled
        : this.pressedKeys.has(binds.crouch));

    const targetEyeY = crouched ? CROUCH_EYE_Y : STAND_EYE_Y;
    this.currentEyeY += (targetEyeY - this.currentEyeY) * (1 - Math.exp(-15 * dt));

    if (!this.scenario.allowPlayerMove) {
      this.playerVel.set(0, 0, 0);
      this.playerPos.y = 0;
      this.playerGrounded = true;
      return 0;
    }

    const walking =
      this.settings.controls.walkMode === 'toggle'
        ? this.walkToggled
        : this.pressedKeys.has(binds.walk);

    let forwardInput = 0;
    let rightInput = 0;
    if (this.pressedKeys.has(binds.forward)) forwardInput += 1;
    if (this.pressedKeys.has(binds.backward)) forwardInput -= 1;
    if (this.pressedKeys.has(binds.right)) rightInput += 1;
    if (this.pressedKeys.has(binds.left)) rightInput -= 1;

    const sinY = Math.sin(this.yawRad);
    const cosY = Math.cos(this.yawRad);
    // Facing -Z at yaw = 0 -> forward = (-sinY, 0, -cosY), right = (cosY, 0, -sinY)
    let wishX = -sinY * forwardInput + cosY * rightInput;
    let wishZ = -cosY * forwardInput - sinY * rightInput;
    const wishLen = Math.hypot(wishX, wishZ);
    if (wishLen > 1e-4) {
      wishX /= wishLen;
      wishZ /= wishLen;
    }

    let maxSpeed = 5.4;
    if (crouched) maxSpeed = 2.25;
    else if (walking) maxSpeed = 2.95;

    if (this.activeSlot === 'melee') maxSpeed *= 1.18;
    else if (this.zoomLevel > 1.01 && this.getActiveWeapon().isSniper) maxSpeed *= 0.62;

    if (wishLen > 1e-4) {
      const targetVx = wishX * maxSpeed;
      const targetVz = wishZ * maxSpeed;
      const dot = this.playerVel.x * wishX + this.playerVel.z * wishZ;
      // Snappier acceleration when counter-strafing opposite to current velocity
      const accel = this.playerGrounded ? (dot < -0.2 ? 68 : 42) : 12;
      this.playerVel.x = moveToward(this.playerVel.x, targetVx, accel * dt);
      this.playerVel.z = moveToward(this.playerVel.z, targetVz, accel * dt);
    } else if (this.playerGrounded) {
      // Crisp Valorant-like deceleration (~110ms stop from 5.4 m/s -> ~49 m/s^2)
      const speed = Math.hypot(this.playerVel.x, this.playerVel.z);
      const drop = 50 * dt;
      if (speed <= drop) {
        this.playerVel.x = 0;
        this.playerVel.z = 0;
      } else {
        const scale = (speed - drop) / speed;
        this.playerVel.x *= scale;
        this.playerVel.z *= scale;
      }
    }

    // Gravity & jump integration
    if (!this.playerGrounded || this.playerVel.y > 0) {
      this.playerVel.y -= 16.8 * dt;
      this.playerPos.y += this.playerVel.y * dt;
      if (this.playerPos.y <= 0) {
        this.playerPos.y = 0;
        this.playerVel.y = 0;
        this.playerGrounded = true;
      }
    }

    this.playerPos.x += this.playerVel.x * dt;
    this.playerPos.z += this.playerVel.z * dt;

    // Arena boundary clamp keeping player inside the tactical engagement zone
    const xBound = this.scenario.arena === 'preaim_corridor' ? 7.2 : 11.5;
    const zMin = this.scenario.arena === 'preaim_corridor' ? -7.2 : -6.2;
    const zMax = 4.6;

    if (this.playerPos.x < -xBound) {
      this.playerPos.x = -xBound;
      this.playerVel.x = Math.max(0, this.playerVel.x);
    } else if (this.playerPos.x > xBound) {
      this.playerPos.x = xBound;
      this.playerVel.x = Math.min(0, this.playerVel.x);
    }
    if (this.playerPos.z < zMin) {
      this.playerPos.z = zMin;
      this.playerVel.z = Math.max(0, this.playerVel.z);
    } else if (this.playerPos.z > zMax) {
      this.playerPos.z = zMax;
      this.playerVel.z = Math.min(0, this.playerVel.z);
    }

    // Circle vs AABB collision clamp against solid cover boxes (movement collision uses forShooting = false)
    const boxes = this.sceneBuilder.getCoverBoxes(false);
    for (const box of boxes) {
      const closestX = clamp(this.playerPos.x, box.min.x, box.max.x);
      const closestZ = clamp(this.playerPos.z, box.min.z, box.max.z);
      const dx = this.playerPos.x - closestX;
      const dz = this.playerPos.z - closestZ;
      const distSq = dx * dx + dz * dz;
      if (distSq < PLAYER_RADIUS * PLAYER_RADIUS) {
        if (distSq > 1e-6) {
          const dist = Math.sqrt(distSq);
          const push = PLAYER_RADIUS - dist;
          const nx = dx / dist;
          const nz = dz / dist;
          this.playerPos.x += nx * push;
          this.playerPos.z += nz * push;
          const vn = this.playerVel.x * nx + this.playerVel.z * nz;
          if (vn < 0) {
            this.playerVel.x -= vn * nx;
            this.playerVel.z -= vn * nz;
          }
        } else {
          // Player center somehow landed inside AABB; push out toward +Z
          this.playerPos.z = box.max.z + PLAYER_RADIUS;
          this.playerVel.z = Math.max(0, this.playerVel.z);
        }
      }
    }

    // Subtle rhythmic footstep cues when running
    const horizSpeed = Math.hypot(this.playerVel.x, this.playerVel.z);
    if (this.playerGrounded && !walking && !crouched && horizSpeed > 3.1) {
      this.footstepAccumDist += horizSpeed * dt;
      if (this.footstepAccumDist >= 1.95) {
        this.footstepAccumDist = 0;
        this.audio.playFootstep();
      }
    } else {
      this.footstepAccumDist = Math.min(this.footstepAccumDist, 1.1);
    }

    return rightInput;
  }

  // =========================================================================
  // Firing, Raycasting, Tracking, & Scoring
  // =========================================================================

  private tryFire(isInitialClick: boolean): void {
    const now = performance.now();

    if (this.activeSlot === 'melee') {
      if (!isInitialClick || now - this.lastFireMs < 320) return;
      this.lastFireMs = now;
      this.viewmodel.triggerRecoil(0.5, true);
      this.audio.playWeaponSwitch();
      return;
    }

    const weapon = this.getActiveWeapon();
    if (!isInitialClick && !weapon.automatic) return;
    if (now - this.lastFireMs < weapon.fireRateMs) return;
    this.lastFireMs = now;

    // Sync camera immediately so mouse deltas received since the previous rAF take effect with zero 1-frame lag
    this.applyCameraTransform(this.idleTimeSec);
    this.camera.updateMatrixWorld();

    // Capture exact effective aiming pose matching camera center crosshair BEFORE adding this shot's recoil kick
    const shotYawDeg = this.getEffectiveYawDeg();
    const shotPitchDeg = this.getEffectivePitchDeg();

    // Counter-strafe evaluation
    const horizSpeed = Math.hypot(this.playerVel.x, this.playerVel.z);
    const cleanShot = horizSpeed <= COUNTER_STRAFE_THRESHOLD && this.playerGrounded;
    if (this.scenario.requireCounterStrafe) {
      this.csTotalShots += 1;
      if (cleanShot) this.csCleanShots += 1;
    }

    // Compute shot spread angle (degrees)
    let spreadDeg = 0;
    if (this.scenario.requireCounterStrafe && !cleanShot) {
      const moveRatio = clamp((horizSpeed - COUNTER_STRAFE_THRESHOLD) / 4.65, 0.25, 1.15);
      spreadDeg += weapon.moveSpreadDeg * moveRatio;
      if (!this.playerGrounded) spreadDeg += weapon.moveSpreadDeg * 0.65;
    }
    if (this.isScopeRequired() && this.zoomLevel <= 1.01) {
      spreadDeg += Math.max(5.5, weapon.moveSpreadDeg);
    }

    const eye = this.getEyePosition(this.tmpEye);
    const shotDir = this.computeShotDirection(spreadDeg, this.tmpShotDir);
    const muzzleWorld = this.viewmodel.getMuzzleWorldPosition(this.camera, this.tmpMuzzle);

    // 1. Check solid cover occlusion first (forShooting = true clears lowering Iso shield immediately)
    const coverHit = this.raycastCoverBoxes(eye, shotDir, 90, true);
    const maxTargetDist = coverHit ? coverHit.dist : 90;

    // 2. Raycast against visible active targets
    this.tmpHitMeshes.length = 0;
    for (let i = 0; i < this.targets.length; i++) {
      const t = this.targets[i];
      if (!t.handle.group.visible) continue;
      const meshes = t.handle.hitMeshes;
      for (let j = 0; j < meshes.length; j++) {
        this.tmpHitMeshes.push(meshes[j]);
      }
    }

    this.raycaster.set(eye, shotDir);
    this.raycaster.near = 0.05;
    this.raycaster.far = maxTargetDist;
    const intersections = this.raycaster.intersectObjects(this.tmpHitMeshes, false);

    // Trigger gunshot audio, viewmodel impulse, and dynamic crosshair bloom
    this.audio.playGunshot(weapon.soundProfile);
    this.viewmodel.triggerRecoil(weapon.recoilKick, false);
    this.fireErrorNorm = Math.min(1, this.fireErrorNorm + 0.35 + weapon.recoilKick * 0.45);

    const tracerEnd = this.tmpTracerEnd.copy(eye).addScaledVector(shotDir, 45);
    this.shots += 1;

    let resolvedTargetHit = false;
    if (intersections.length > 0) {
      const hit = intersections[0];
      const userData = hit.object.userData as TargetUserData | undefined;
      const target = userData ? this.targets.find((t) => t.id === userData.targetId) : undefined;
      tracerEnd.copy(hit.point);

      if (this.settings.training.showTracers) {
        this.effects.spawnTracer(muzzleWorld, tracerEnd);
      }

      if (target && userData) {
        const worldNormal = this.getIntersectionWorldNormal(hit, shotDir, this.tmpHitNormal);
        this.processTargetShotHit(
          target,
          userData.zone === 'head',
          hit.point,
          worldNormal,
          shotYawDeg,
          shotPitchDeg,
        );
        resolvedTargetHit = true;
      }
    }

    if (!resolvedTargetHit) {
      // Shot missed targets (either hit cover wall, room environment, or sky)
      if (coverHit) {
        tracerEnd.copy(coverHit.point);
        this.effects.spawnDecal(coverHit.point, coverHit.normal, this.settings.display.missDecal);
      } else {
        this.raycaster.set(eye, shotDir);
        this.raycaster.near = 0.1;
        this.raycaster.far = 90;
        const envHits = this.raycaster.intersectObjects(
          this.sceneBuilder.getEnvironmentMeshes(),
          false,
        );
        if (envHits.length > 0) {
          const eh = envHits[0];
          tracerEnd.copy(eh.point);
          const normal = this.getIntersectionWorldNormal(eh, shotDir, this.tmpHitNormal);
          this.effects.spawnDecal(eh.point, normal, this.settings.display.missDecal);
        }
      }

      if (this.settings.training.showTracers) {
        this.effects.spawnTracer(muzzleWorld, tracerEnd);
      }

      this.streak = 0;
      const refTarget = this.findClosestTargetForTrajectory();
      if (refTarget) {
        const isBotRef = refTarget.handle.shape === 'bot';
        const aimPt = refTarget.handle.getAimPointWorld(this.tmpAimPt, isBotRef);
        worldPointToYawPitchDegInto(eye, aimPt, this.tmpAngles);
        const dist = Math.max(1, eye.distanceTo(aimPt));
        const approxRadiusDeg = this.computeTargetRadiusDeg(refTarget, isBotRef, dist);
        this.tracker.recordShot({
          yawDeg: shotYawDeg,
          pitchDeg: shotPitchDeg,
          targetYawDeg: this.tmpAngles.yawDeg,
          targetPitchDeg: this.tmpAngles.pitchDeg,
          hit: false,
          headshot: false,
          isKill: false,
          targetRadiusDeg: approxRadiusDeg,
        });
      }
    }

    // Apply this shot's recoil kick AFTER evaluating hit detection and recording shot telemetry
    if (this.phase === 'running') {
      this.applyShotRecoilKick(weapon);
    }

    this.emitHud(true, now);
  }

  private computeTargetRadiusDeg(target: ActiveTarget, isHeadAim: boolean, dist: number): number {
    const safeDist = Math.max(1, dist);
    if (target.handle.shape === 'bot') {
      const botScale = clamp(this.scenario.targetRadius * this.quickTweak.sizeMultiplier, 0.45, 2.2);
      const radiusM = (isHeadAim ? 0.15 : 0.24) * botScale;
      return Math.atan2(radiusM, safeDist) * RAD_TO_DEG;
    }
    return Math.atan2(target.baseRadius, safeDist) * RAD_TO_DEG;
  }

  private processTargetShotHit(
    target: ActiveTarget,
    isHeadZone: boolean,
    hitPoint: THREE.Vector3,
    hitNormal: THREE.Vector3,
    shotYawDeg: number,
    shotPitchDeg: number,
  ): void {
    const eye = this.getEyePosition(this.tmpEye);
    const runNow = this.runClockMs;
    const pan = computeStereoPan(eye, this.yawRad, hitPoint);

    // Special Schulte 4x4 grid handling
    if (this.scenario.scoringMode === 'schulte') {
      if (target.gridCleared) {
        this.streak = 0;
        return;
      }

      const aimPt = target.handle.getAimPointWorld(this.tmpAimPt, false);
      worldPointToYawPitchDegInto(eye, aimPt, this.tmpAngles);
      const dist = Math.max(1, eye.distanceTo(aimPt));

      if (target.gridNumber === this.schulteNext) {
        target.gridCleared = true;
        target.handle.setGridState('cleared');
        this.hits += 1;
        this.kills += 1;
        this.streak += 1;
        this.maxStreak = Math.max(this.maxStreak, this.streak);

        const isFinalTile = this.schulteNext >= 15;
        this.schulteNext += 1;

        const refMs = target.visibleAtMs ?? target.spawnedAtMs;
        if (this.hits === 1) {
          this.tracker.recordReaction(runNow - refMs);
        }

        this.score += 150 + Math.min(80, this.streak * 8);
        this.triggerHitMarker(isFinalTile ? 'kill' : 'body');
        this.audio.playHit(isFinalTile, isFinalTile, { pan, comboStreak: this.streak });
        this.effects.spawnDecal(hitPoint, hitNormal, this.settings.display.hitDecal);
        if (this.settings.training.showKillParticles) {
          this.effects.spawnKillBurst(hitPoint, '#00D4C0', isFinalTile ? 14 : 10, false);
        }

        this.tracker.recordShot({
          yawDeg: shotYawDeg,
          pitchDeg: shotPitchDeg,
          targetYawDeg: this.tmpAngles.yawDeg,
          targetPitchDeg: this.tmpAngles.pitchDeg,
          hit: true,
          headshot: false,
          isKill: true,
          targetRadiusDeg: this.computeTargetRadiusDeg(target, false, dist),
        });

        if (this.schulteNext >= 16) {
          const remaining = Math.max(0, this.runDurationSec - this.elapsedSec);
          const speedBonus = Math.round(remaining * 45);
          this.finishRun(speedBonus);
        }
      } else {
        // Out-of-order click -> amber error flash
        target.gridErrorTimer = 0.34;
        target.handle.setGridState('error');
        this.streak = 0;
        this.audio.playError();
        this.effects.spawnDecal(hitPoint, hitNormal, this.settings.display.missDecal);
      }
      return;
    }

    // Headshot-only override check (applies strictly to humanoid bot targets)
    const headshotOnly =
      target.handle.shape === 'bot' &&
      (this.scenario.headshotOnly || this.settings.training.headshotOnlyOverride);

    if (headshotOnly && !isHeadZone) {
      this.streak = 0;
      this.effects.spawnDecal(hitPoint, hitNormal, this.settings.display.missDecal);
      const headPt = target.handle.getAimPointWorld(this.tmpAimPt, true);
      worldPointToYawPitchDegInto(eye, headPt, this.tmpAngles);
      const dist = Math.max(1, eye.distanceTo(headPt));
      this.tracker.recordShot({
        yawDeg: shotYawDeg,
        pitchDeg: shotPitchDeg,
        targetYawDeg: this.tmpAngles.yawDeg,
        targetPitchDeg: this.tmpAngles.pitchDeg,
        hit: false,
        headshot: false,
        isKill: false,
        targetRadiusDeg: this.computeTargetRadiusDeg(target, true, dist),
      });
      return;
    }

    const weapon = this.getActiveWeapon();
    const isHead = target.handle.shape === 'bot' && isHeadZone;
    const damage =
      target.maxHp <= 1 ? 1 : isHead ? weapon.headDamage : weapon.bodyDamage;

    this.hits += 1;
    if (isHead) this.headshots += 1;
    this.streak += 1;
    this.maxStreak = Math.max(this.maxStreak, this.streak);

    const reactionBaseMs = target.visibleAtMs ?? target.spawnedAtMs;
    if (target.firstHitAtMs === null) {
      target.firstHitAtMs = runNow;
      this.tracker.recordReaction(runNow - reactionBaseMs);
    }

    target.hp = Math.max(0, target.hp - damage);
    target.hitFlash = 1.0;
    target.handle.setHpRatio(target.hp / Math.max(1, target.maxHp));

    const isKill = target.hp <= 0;
    const hitColor = this.getEffectiveHitColor();
    this.effects.spawnDecal(hitPoint, hitNormal, this.settings.display.hitDecal);

    const preferHead = isHead || target.handle.shape === 'bot';
    const aimPt = target.handle.getAimPointWorld(this.tmpAimPt, preferHead);
    worldPointToYawPitchDegInto(eye, aimPt, this.tmpAngles);
    const dist = Math.max(1, eye.distanceTo(aimPt));
    this.tracker.recordShot({
      yawDeg: shotYawDeg,
      pitchDeg: shotPitchDeg,
      targetYawDeg: this.tmpAngles.yawDeg,
      targetPitchDeg: this.tmpAngles.pitchDeg,
      hit: true,
      headshot: isHead,
      isKill,
      targetRadiusDeg: this.computeTargetRadiusDeg(target, preferHead, dist),
    });

    if (isKill) {
      this.kills += 1;
      this.killStreak += 1;
      // Pause-safe TTK from target spawn/visible to kill (1-tap kills report TTK == reactionMs)
      const ttkMs = Math.max(0, runNow - reactionBaseMs);
      this.tracker.recordTtk(ttkMs);

      const basePts = this.scenario.scoringMode === 'reaction' ? 160 : 100;
      const headBonus = isHead ? 45 : 0;
      const speedBonus =
        this.scenario.scoringMode === 'reaction' || this.scenario.scoringMode === 'duel'
          ? Math.round(clamp((850 - ttkMs) / 8, 0, 90))
          : Math.min(40, this.streak * 2);
      this.score += basePts + headBonus + speedBonus;

      this.triggerHitMarker('kill');
      this.audio.playHit(isHead, true, { pan, comboStreak: this.killStreak });

      if (this.settings.training.showKillParticles) {
        const burstPos = target.handle.shape === 'bot' ? hitPoint : target.position;
        this.effects.spawnKillBurst(
          burstPos,
          isHead ? '#FFE066' : hitColor,
          isHead ? 16 : 12,
          isHead,
        );
      }

      this.removeTarget(target);

      // Check finite target kill limit (bypassed only in active freeplay mode without session override)
      if (
        !this.isFreeplayActive() &&
        this.scenario.totalTargetsLimit &&
        this.kills >= this.scenario.totalTargetsLimit
      ) {
        this.finishRun(0);
        return;
      }

      this.scheduleReplacementSpawn();
    } else {
      // Non-lethal hit (e.g. target switching / duel body shot)
      this.score += isHead ? 35 : 18;
      this.triggerHitMarker(isHead ? 'head' : 'body');
      this.audio.playHit(isHead, false, { pan, comboStreak: this.streak });
    }
  }

  private updateTracking(dt: number, wallDt: number): void {
    if (this.targets.length === 0) return;

    const target = this.targets[0];
    const hitInfo = this.getTrackingHitCached(target);
    const onTarget = hitInfo !== null;
    const eye = this.getEyePosition(this.tmpEye);

    if (onTarget) {
      this.onTargetSec = Math.min(this.elapsedSec, this.onTargetSec + wallDt);
      const isHead = hitInfo.isHead;
      this.score += (isHead ? 135 : 100) * dt;
      target.hitFlash = Math.min(1, target.hitFlash + dt * 11);
      if (target.firstHitAtMs === null) {
        const runNow = this.runClockMs;
        target.firstHitAtMs = runNow;
        this.tracker.recordReaction(runNow - (target.visibleAtMs ?? target.spawnedAtMs));
      }

      if (this.settings.training.trackingAudioFeedback) {
        this.trackingAudioAccum += dt;
        if (this.trackingAudioAccum >= TRACKING_AUDIO_INTERVAL_SEC) {
          this.trackingAudioAccum -= TRACKING_AUDIO_INTERVAL_SEC;
          const pan = computeStereoPan(eye, this.yawRad, hitInfo.point);
          this.audio.playTrackingTick(isHead, { pan });
        }
      } else {
        this.trackingAudioAccum = 0;
      }
    } else {
      this.trackingAudioAccum = Math.min(this.trackingAudioAccum, TRACKING_AUDIO_INTERVAL_SEC * 0.5);
    }

    // Both hovering AND holding LMB score cleanly; holding LMB adds tactile hit ticks & tracers
    if (this.lmbDown && this.pointerLocked && this.activeSlot !== 'melee') {
      const weapon = this.getActiveWeapon();
      const tickInterval = Math.max(0.085, weapon.fireRateMs / 1000);
      this.trackingTickAccum += dt;
      if (this.trackingTickAccum >= tickInterval) {
        this.trackingTickAccum -= tickInterval;
        this.shots += 1;
        this.viewmodel.triggerRecoil(weapon.recoilKick * 0.35, false);
        this.fireErrorNorm = Math.min(0.6, this.fireErrorNorm + 0.16);

        if (onTarget) {
          this.hits += 1;
          if (hitInfo.isHead) this.headshots += 1;
          const pan = computeStereoPan(eye, this.yawRad, hitInfo.point);
          this.audio.playHit(hitInfo.isHead, false, { pan });
          this.triggerHitMarker(hitInfo.isHead ? 'head' : 'body');
          if (this.settings.training.showTracers) {
            const muzzle = this.viewmodel.getMuzzleWorldPosition(this.camera, this.tmpMuzzle);
            this.effects.spawnTracer(muzzle, hitInfo.point, '#80FFEA');
          }
        } else if (this.settings.training.showTracers) {
          const fwd = this.computeShotDirection(0, this.tmpShotDir);
          const muzzle = this.viewmodel.getMuzzleWorldPosition(this.camera, this.tmpMuzzle);
          this.effects.spawnTracer(muzzle, this.tmpTracerEnd.copy(eye).addScaledVector(fwd, 32));
        }
      }
    } else {
      this.trackingTickAccum = 0.08;
    }
  }

  private getTrackingHitCached(target: ActiveTarget): TrackingHitResult | null {
    if (this.cachedTrackingValid && this.cachedTrackingTargetId === target.id) {
      return this.cachedTrackingHit;
    }
    this.cachedTrackingTargetId = target.id;
    this.cachedTrackingHit = this.isCrosshairOnTarget(target);
    this.cachedTrackingValid = true;
    return this.cachedTrackingHit;
  }

  private isCrosshairOnTarget(target: ActiveTarget): TrackingHitResult | null {
    if (!target.handle.group.visible) return null;
    const eye = this.getEyePosition(this.tmpEye);
    const fwd = this.computeShotDirection(0, this.tmpShotDir);
    const coverHit = this.raycastCoverBoxes(eye, fwd, 90, true);
    this.raycaster.set(eye, fwd);
    this.raycaster.near = 0.05;
    this.raycaster.far = coverHit ? coverHit.dist : 90;
    const hits = this.raycaster.intersectObjects(target.handle.hitMeshes, false);
    if (hits.length === 0) return null;
    const ud = hits[0].object.userData as TargetUserData | undefined;
    this.tmpTrackHitPt.copy(hits[0].point);
    this.tmpTrackHit.isHead = target.handle.shape === 'bot' && ud?.zone === 'head';
    return this.tmpTrackHit;
  }

  private computeShotDirection(spreadDeg: number, out: THREE.Vector3): THREE.Vector3 {
    this.tmpEuler.set(this.getEffectivePitchRad(), this.getEffectiveYawRad(), 0, 'YXZ');
    this.tmpQuat.setFromEuler(this.tmpEuler);
    out.set(0, 0, -1).applyQuaternion(this.tmpQuat);

    if (spreadDeg > 0.001) {
      const r = Math.sqrt(Math.random()) * spreadDeg * DEG_TO_RAD;
      const theta = Math.random() * Math.PI * 2;
      this.tmpSpreadLocal
        .set(Math.sin(r) * Math.cos(theta), Math.sin(r) * Math.sin(theta), -Math.cos(r))
        .applyQuaternion(this.tmpQuat);
      out.copy(this.tmpSpreadLocal).normalize();
    }
    return out;
  }

  private raycastCoverBoxes(
    origin: THREE.Vector3,
    dir: THREE.Vector3,
    maxDist: number,
    forShooting = true,
  ): CoverHitResult | null {
    const boxes = this.sceneBuilder.getCoverBoxes(forShooting);
    if (boxes.length === 0) return null;

    this.tmpRay.set(origin, dir);
    let bestDist = maxDist;
    let bestBox: THREE.Box3 | null = null;

    for (let i = 0; i < boxes.length; i++) {
      const box = boxes[i];
      const hit = this.tmpRay.intersectBox(box, this.tmpHitPt);
      if (!hit) continue;
      const d = origin.distanceTo(hit);
      if (d > 0.01 && d < bestDist) {
        bestDist = d;
        this.tmpCoverBestPt.copy(hit);
        bestBox = box;
      }
    }

    if (!bestBox) return null;
    this.tmpCoverHit.dist = bestDist;
    computeBoxHitNormalInto(bestBox, this.tmpCoverBestPt, this.tmpCoverNormal);
    return this.tmpCoverHit;
  }

  private isPointOccludedFromEye(
    eye: THREE.Vector3,
    worldPoint: THREE.Vector3,
    forShooting = true,
  ): boolean {
    this.tmpOccDir.subVectors(worldPoint, eye);
    const dist = this.tmpOccDir.length();
    if (dist < 0.2) return false;
    this.tmpOccDir.divideScalar(dist);
    return this.raycastCoverBoxes(eye, this.tmpOccDir, dist - 0.12, forShooting) !== null;
  }

  /**
   * Multi-probe bot cover occlusion: checks head center, left/right head edges, and left/right shoulders.
   * Returns false (visible) as soon as the first probe has clear line of sight.
   */
  private isTargetOccludedFromEye(eye: THREE.Vector3, handle: TargetHandle): boolean {
    if (handle.shape === 'bot') {
      handle.group.updateMatrixWorld();
      for (let i = 0; i < BOT_OCCLUSION_PROBES.length; i++) {
        const probe = BOT_OCCLUSION_PROBES[i];
        this.tmpLocalProbe.set(probe[0], probe[1], probe[2]);
        this.tmpWorldProbe.copy(this.tmpLocalProbe).applyMatrix4(handle.group.matrixWorld);
        if (!this.isPointOccludedFromEye(eye, this.tmpWorldProbe, true)) {
          return false;
        }
      }
      return true;
    }
    const aimPt = handle.getAimPointWorld(this.tmpWorldProbe, false);
    return this.isPointOccludedFromEye(eye, aimPt, true);
  }

  private getIntersectionWorldNormal(
    hit: THREE.Intersection,
    shotDir: THREE.Vector3,
    out: THREE.Vector3,
  ): THREE.Vector3 {
    if (hit.face) {
      this.tmpNormalMat.getNormalMatrix(hit.object.matrixWorld);
      out.copy(hit.face.normal).applyMatrix3(this.tmpNormalMat).normalize();
      if (out.dot(shotDir) > 0) out.negate();
      return out;
    }
    return out.copy(shotDir).negate();
  }

  private triggerHitMarker(kind: LiveHudSnapshot['hitMarker']['kind']): void {
    if (!this.settings.training.showHitFeedback) return;
    this.hitMarker = { kind, seq: this.hitMarker.seq + 1 };
  }

  // =========================================================================
  // Target Spawning & 10 Movement Patterns
  // =========================================================================

  private spawnIdlePreviewTargets(): void {
    this.clearTargets();
    if (this.scenario.scoringMode === 'schulte') {
      this.spawnSchulteGrid();
      return;
    }
    const count = Math.max(1, Math.min(this.scenario.targetCount, 8));
    for (let i = 0; i < count; i++) {
      this.spawnSingleTarget(true);
    }
  }

  private spawnInitialRunTargets(allowDelays: boolean): void {
    this.clearTargets();
    if (this.scenario.scoringMode === 'schulte') {
      this.spawnSchulteGrid();
      return;
    }
    const count = Math.max(1, this.scenario.targetCount);
    for (let i = 0; i < count; i++) {
      if (allowDelays && this.scenario.spawnDelayMaxMs > 0) {
        const delayMs =
          this.scenario.movement === 'peek' || this.scenario.movement === 'iso_peek'
            ? randRange(
                Math.min(350, this.scenario.spawnDelayMinMs),
                Math.min(900, this.scenario.spawnDelayMaxMs),
              )
            : randRange(this.scenario.spawnDelayMinMs, this.scenario.spawnDelayMaxMs);
        this.pendingSpawns.push({ delaySec: delayMs / 1000 });
      } else {
        this.spawnSingleTarget(false);
      }
    }
  }

  private scheduleReplacementSpawn(): void {
    if (this.scenario.arena === 'iso_duel' && this.scenario.allowPlayerMove) {
      // Briefly pulse up the player-side hex barrier between attack rounds
      this.setIsoPlayerShield(false, true);
    }
    if (this.scenario.spawnDelayMaxMs > 0) {
      const delayMs = randRange(this.scenario.spawnDelayMinMs, this.scenario.spawnDelayMaxMs);
      this.pendingSpawns.push({ delaySec: delayMs / 1000 });
    } else {
      this.spawnSingleTarget(false);
    }
  }

  private spawnSchulteGrid(): void {
    const numbers = Array.from({ length: 16 }, (_, i) => i);
    for (let i = numbers.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      const tmp = numbers[i];
      numbers[i] = numbers[j];
      numbers[j] = tmp;
    }

    const sizeMult = clamp(this.quickTweak.sizeMultiplier || 1, 0.5, 2.0);
    const scale = clamp(this.scenario.targetRadius * sizeMult, 0.45, 1.25);
    const colStep = Math.max(this.scenario.minSpacing, 1.38 * scale);
    const rowStep = Math.max(this.scenario.minSpacing * 0.92, 1.28 * scale);
    const z = -Math.max(8, this.scenario.distanceMin);
    const minCenterY = 0.72 + 1.5 * rowStep;
    const centerY = Math.max(minCenterY, this.scenario.spawnCenterY);
    const runNow = this.runClockMs;

    for (let idx = 0; idx < 16; idx++) {
      const row = Math.floor(idx / 4);
      const col = idx % 4;
      const x = (col - 1.5) * colStep;
      const y = centerY + (1.5 - row) * rowStep;
      const id = `t-${++this.targetSeq}`;
      const gridNumber = numbers[idx];

      const handle = createTarget({
        targetId: id,
        shape: 'grid_number',
        radius: scale,
        maxHp: 1,
        sceneSettings: this.settings.scene,
        gridNumber,
      });
      handle.group.position.set(x, y, z);
      this.targetsGroup.add(handle.group);
      const initialGroupScale = handle.group.scale.x || 1;

      this.targets.push({
        id,
        handle,
        position: new THREE.Vector3(x, y, z),
        velocity: new THREE.Vector3(),
        hp: 1,
        maxHp: 1,
        baseRadius: 0.6 * scale,
        initialGroupScale,
        targetGroupScale: initialGroupScale,
        spawnSizeMult: sizeMult,
        hitFlash: 0,
        spawnedAtMs: runNow,
        visibleAtMs: runNow,
        firstHitAtMs: null,
        lifetimeRemainingSec: 0,
        hasLifetime: false,
        strafeDir: 1,
        strafeSpeed: 0,
        strafeTimer: 0,
        pauseTimer: 0,
        stridePhase: 0,
        smoothLeanRad: 0,
        footstepAccumDist: 0,
        verticalVel: 0,
        jumpTimer: 0,
        orbitPhase: 0,
        orbitFreqX: 1,
        orbitFreqY: 1,
        orbitFreqZ: 1,
        orbitCenterZ: z,
        peekStage: 'holding',
        peekSide: 1,
        peekHideX: x,
        peekTargetX: x,
        peekHoldTimer: 0,
        gridNumber,
        gridRow: row,
        gridCol: col,
        gridCleared: false,
        gridErrorTimer: 0,
        wasOccluded: false,
        preaimMeasured: true,
        prevYawDeg: 0,
        prevPitchDeg: 0,
        hasPrevAngles: false,
      });
    }
  }

  private spawnSingleTarget(forIdlePreview: boolean): void {
    const id = `t-${++this.targetSeq}`;
    const sizeMult = clamp(this.quickTweak.sizeMultiplier || 1, 0.5, 2.0);
    const effRadius = this.scenario.targetRadius * sizeMult;
    const maxHp = Math.max(1, this.scenario.targetHp);
    const speedMult = clamp(this.quickTweak.speedMultiplier || 1, 0.5, 2.0);

    const handle = createTarget({
      targetId: id,
      shape: this.scenario.targetShape,
      radius: effRadius,
      maxHp,
      sceneSettings: this.settings.scene,
    });
    const initialGroupScale = handle.group.scale.x || 1;

    const isBot = this.scenario.targetShape === 'bot';
    const distMin = Math.max(6, this.scenario.distanceMin);
    const distMax = Math.max(distMin, this.scenario.distanceMax);
    const baseZ = -randRange(distMin, distMax);
    const halfW = Math.max(0.5, this.scenario.spawnWidth * 0.5);
    const halfH = Math.max(0, this.scenario.spawnHeight * 0.5);

    let x = 0;
    let y = isBot ? 0 : this.scenario.spawnCenterY;
    let z = baseZ;

    let peekStage: PeekStage = 'holding';
    let peekSide: -1 | 1 = 1;
    let peekHideX = 0;
    let peekTargetX = 0;
    let peekHoldTimer = 0;

    const move = this.scenario.movement;
    const isPreaimSpawn =
      this.scenario.spawnStyle === 'preaim_corridor' || this.scenario.arena === 'preaim_corridor';

    if (move === 'peek') {
      // angle-hold / jiggle-peek: emerges from behind peek_corner wall (x in [-11.6, -0.6], z = -14.5)
      z = -16.0;
      peekHideX = -2.15;
      const roll = Math.random();
      if (roll < 0.34) {
        peekTargetX = randRange(0.35, 1.0); // tight shoulder peek
      } else if (roll < 0.68) {
        peekTargetX = randRange(1.05, 1.85); // standard peek
      } else {
        peekTargetX = randRange(2.15, 3.45); // wide swing
      }
      if (forIdlePreview) {
        x = 1.15;
        peekStage = 'holding';
      } else {
        x = peekHideX;
        peekStage = 'peeking_out';
      }
      peekHoldTimer = Math.max(0.45, this.scenario.targetLifetimeSec * 0.72 || 1.1);
    } else if (move === 'iso_peek') {
      // iso_duel: 2 enemy glowing hex shields at x = ±2.8, z = -14.6 (width 3.4 each)
      if (this.scenario.arena === 'iso_duel' && this.scenario.allowPlayerMove && !forIdlePreview) {
        this.setIsoPlayerShield(true, true);
      }
      z = -randRange(Math.max(15.8, distMin), Math.max(16.6, distMax));
      peekSide = Math.random() < 0.5 ? -1 : 1;
      peekHideX = peekSide * 2.8;
      const peekInward = Math.random() < 0.52;
      peekTargetX = peekInward
        ? peekSide * randRange(0.15, 0.55)
        : peekSide * randRange(4.95, Math.min(6.2, halfW + 0.4));
      if (forIdlePreview) {
        x = 0.0;
        peekStage = 'holding';
      } else {
        x = peekHideX;
        peekStage = 'peeking_out';
      }
      peekHoldTimer = Math.max(0.55, this.scenario.targetLifetimeSec * 0.75 || 1.3);
    } else if (isPreaimSpawn) {
      const eye = this.getEyePosition(this.tmpEye);
      const spot = this.pickPreaimSpot(eye, forIdlePreview);
      x = spot.x;
      z = spot.z;
      y = 0;
    } else if (move === 'center_return') {
      z = -((distMin + distMax) * 0.5);
      if (this.nextIsCenter || forIdlePreview) {
        x = 0;
        y = isBot ? 0 : this.scenario.spawnCenterY;
      } else {
        const picked = this.pickSpacedPosition(halfW, halfH, isBot, effRadius, distMin, distMax, true);
        x = picked.x;
        y = picked.y;
        z = picked.z;
      }
      if (!forIdlePreview) this.nextIsCenter = !this.nextIsCenter;
    } else if (move === 'orbit') {
      x = 0;
      y = isBot ? 0 : this.scenario.spawnCenterY;
      z = -((distMin + distMax) * 0.5);
    } else {
      const picked = this.pickSpacedPosition(halfW, halfH, isBot, effRadius, distMin, distMax, false);
      x = picked.x;
      y = picked.y;
      z = picked.z;
    }

    handle.group.position.set(x, y, z);
    if (isBot) {
      handle.group.rotation.y = Math.atan2(this.playerPos.x - x, this.playerPos.z - z);
    }
    this.targetsGroup.add(handle.group);
    handle.group.updateMatrixWorld();

    const eye = this.getEyePosition(this.tmpEye);
    if (isBot) {
      handle.updateOutlineDistance?.(eye.distanceTo(handle.group.position));
    }

    const speed = randRange(this.scenario.speedMin, this.scenario.speedMax) * speedMult;
    const strafeDir = Math.random() < 0.5 ? -1 : 1;
    const velocity = new THREE.Vector3();
    if (move === 'floating' || move === 'bounce') {
      const angle = Math.random() * Math.PI * 2;
      velocity.set(
        Math.cos(angle) * speed,
        move === 'bounce' ? randRange(1.2, 3.0) : Math.sin(angle) * speed * 0.65,
        0,
      );
    }

    const occluded = this.isTargetOccludedFromEye(eye, handle);
    const runNow = this.runClockMs;

    const hasLifetime =
      !forIdlePreview &&
      this.scenario.targetLifetimeSec > 0 &&
      move !== 'peek' &&
      move !== 'iso_peek';

    const botScale = clamp(effRadius, 0.45, 2.2);
    this.targets.push({
      id,
      handle,
      position: new THREE.Vector3(x, y, z),
      velocity,
      hp: maxHp,
      maxHp,
      baseRadius: isBot ? 0.22 * botScale : effRadius,
      initialGroupScale,
      targetGroupScale: initialGroupScale,
      spawnSizeMult: sizeMult,
      hitFlash: 0,
      spawnedAtMs: runNow,
      visibleAtMs: occluded ? null : runNow,
      firstHitAtMs: null,
      lifetimeRemainingSec: this.scenario.targetLifetimeSec,
      hasLifetime,
      strafeDir,
      strafeSpeed: speed,
      strafeTimer: randRange(
        Math.max(0.15, this.scenario.strafeIntervalMin),
        Math.max(0.25, this.scenario.strafeIntervalMax),
      ),
      pauseTimer: 0,
      stridePhase: Math.random() * Math.PI * 2,
      smoothLeanRad: 0,
      footstepAccumDist: peekStage === 'peeking_out' ? 0.75 : 0,
      verticalVel: 0,
      jumpTimer: randRange(1.6, 3.4),
      orbitPhase: Math.random() * Math.PI * 2,
      orbitFreqX: randRange(0.75, 1.05),
      orbitFreqY: randRange(1.15, 1.55),
      orbitFreqZ: randRange(0.45, 0.7),
      orbitCenterZ: -((distMin + distMax) * 0.5),
      peekStage,
      peekSide,
      peekHideX,
      peekTargetX,
      peekHoldTimer,
      gridNumber: -1,
      gridRow: -1,
      gridCol: -1,
      gridCleared: false,
      gridErrorTimer: 0,
      wasOccluded: occluded,
      preaimMeasured: !occluded,
      prevYawDeg: 0,
      prevPitchDeg: 0,
      hasPrevAngles: false,
    });

    // For single-target scenarios, anchor the flick segment right when the lone target spawns visibly
    if (!forIdlePreview && this.phase === 'running' && this.targets.length === 1 && !occluded) {
      this.tracker.setAnchor(this.getEffectiveYawDeg(), this.getEffectivePitchDeg());
    }
  }

  private pickPreaimSpot(
    eye: THREE.Vector3,
    forIdlePreview: boolean,
  ): { x: number; z: number; lane: 'left' | 'right' | 'mid' } {
    if (forIdlePreview) {
      return { x: 1.95, z: -15.2, lane: 'right' };
    }
    const opposite = PREAIM_SPOTS.filter((s) => s.lane !== this.lastPreaimLane);
    const pool = opposite.length > 0 ? opposite : PREAIM_SPOTS;

    // Prefer spots fully occluded (head + shoulders) so peeking out measures authentic preaim error
    const fullyOccluded = pool.filter(
      (s) =>
        this.isPointOccludedFromEye(eye, this.tmpAuxPt.set(s.x, 1.56, s.z), true) &&
        this.isPointOccludedFromEye(eye, this.tmpAuxPt.set(s.x - 0.3, 1.29, s.z), true) &&
        this.isPointOccludedFromEye(eye, this.tmpAuxPt.set(s.x + 0.3, 1.29, s.z), true),
    );
    const headOccluded =
      fullyOccluded.length > 0
        ? fullyOccluded
        : pool.filter((s) =>
            this.isPointOccludedFromEye(eye, this.tmpAuxPt.set(s.x, 1.56, s.z), true),
          );
    const candidates = headOccluded.length > 0 ? headOccluded : pool;
    const chosen = candidates[Math.floor(Math.random() * candidates.length)];
    this.lastPreaimLane = chosen.lane;
    return chosen;
  }

  private pickSpacedPosition(
    halfW: number,
    halfH: number,
    isBot: boolean,
    effRadius: number,
    distMin: number,
    distMax: number,
    avoidCenter: boolean,
  ): THREE.Vector3 {
    const minSpace = Math.max(this.scenario.minSpacing, isBot ? 1.15 * effRadius : effRadius * 2.4);
    const minY = isBot ? 0 : Math.max(effRadius + 0.45, this.scenario.spawnCenterY - halfH);
    const maxY = isBot ? 0 : Math.min(9.5, this.scenario.spawnCenterY + halfH);

    let best = new THREE.Vector3(0, isBot ? 0 : this.scenario.spawnCenterY, -distMin);
    let bestClearance = -1;

    for (let attempt = 0; attempt < 28; attempt++) {
      const cx = randRange(-halfW, halfW);
      const cy = isBot ? 0 : randRange(minY, maxY);
      const cz = -randRange(distMin, distMax);

      if (avoidCenter) {
        const distFromCenter = Math.hypot(cx, cy - this.scenario.spawnCenterY);
        if (distFromCenter < Math.max(2.0, minSpace)) continue;
      }

      let clearance = 999;
      for (const other of this.targets) {
        const d = Math.hypot(cx - other.position.x, cy - other.position.y, cz - other.position.z);
        if (d < clearance) clearance = d;
      }

      if (clearance >= minSpace) {
        return new THREE.Vector3(cx, cy, cz);
      }
      if (clearance > bestClearance) {
        bestClearance = clearance;
        best.set(cx, cy, cz);
      }
    }

    return best;
  }

  private updateIdleTargets(dt: number): void {
    const move = this.scenario.movement;
    const eye = this.getEyePosition(this.tmpEye);
    for (let i = 0; i < this.targets.length; i++) {
      const t = this.targets[i];
      if (t.handle.shape === 'sphere' && move !== 'static' && move !== 'center_return') {
        t.orbitPhase += dt * 0.9;
        t.handle.group.position.x = t.position.x + Math.sin(t.orbitPhase + i) * 0.55;
        t.handle.group.position.y = t.position.y + Math.cos(t.orbitPhase * 1.3 + i) * 0.25;
      } else if (t.handle.shape === 'bot') {
        t.stridePhase += dt * 1.6;
        if (move === 'strafe' || move === 'erratic' || move === 'kinetic') {
          const offset = Math.sin(this.idleTimeSec * 0.85 + i * 1.7) * 1.1;
          const vel = Math.cos(this.idleTimeSec * 0.85 + i * 1.7) * 0.85 * 1.1;
          t.handle.group.position.x = t.position.x + offset;
          t.handle.setStride(this.idleTimeSec * 4.2 + i, 0.35, clamp(-vel * 0.04, -0.1, 0.1));
        } else {
          t.handle.setStride(t.stridePhase, 0.04, 0);
        }
        t.handle.updateOutlineDistance?.(eye.distanceTo(t.handle.group.position));
      }
    }
  }

  private updateActiveTargets(dt: number, now: number): void {
    const move = this.scenario.movement;
    const halfW = Math.max(1.0, this.scenario.spawnWidth * 0.5);
    const halfH = Math.max(0.2, this.scenario.spawnHeight * 0.5);
    const speedMult = clamp(this.quickTweak.speedMultiplier || 1, 0.5, 2.0);
    const hitColor = this.getEffectiveHitColor();
    const baseColor = this.settings.scene.targetColor;
    const eye = this.getEyePosition(this.tmpEye);
    const runNow = this.runClockMs;
    const botCounterStrafePause = Boolean(this.scenario.botCounterStrafePause);
    const measurePreaim = Boolean(this.scenario.measurePreaim);
    const leanLerp = 1 - Math.exp(-14 * dt);

    for (let i = this.targets.length - 1; i >= 0; i--) {
      const t = this.targets[i];
      const isBot = t.handle.shape === 'bot';

      // Decay hit flash tint smoothly
      if (t.hitFlash > 0) {
        t.hitFlash = Math.max(0, t.hitFlash - dt * (this.scenario.scoringMode === 'tracking' ? 6.5 : 5.2));
        t.handle.setHitFlash(t.hitFlash, hitColor, baseColor);
      }

      // Decay Schulte error amber flash
      if (t.gridErrorTimer > 0) {
        t.gridErrorTimer -= dt;
        if (t.gridErrorTimer <= 0 && !t.gridCleared) {
          t.handle.setGridState('idle');
        }
      }

      // Track horizontal delta for bot leg stride animation
      const prevX = t.position.x;
      const prevZ = t.position.z;

      switch (move) {
        case 'static':
        case 'center_return':
          break;

        case 'strafe': {
          if (t.pauseTimer > 0) {
            t.pauseTimer -= dt;
            break;
          }
          t.strafeTimer -= dt;
          if (t.strafeTimer <= 0) {
            t.strafeDir *= -1;
            t.strafeSpeed = randRange(this.scenario.speedMin, this.scenario.speedMax) * speedMult;
            t.strafeTimer = randRange(
              Math.max(0.2, this.scenario.strafeIntervalMin),
              Math.max(0.35, this.scenario.strafeIntervalMax),
            );
            // Realistic occasional counter-strafe micro-pause when enabled declaratively on scenario
            if (botCounterStrafePause && Math.random() < 0.48) {
              t.pauseTimer = randRange(0.12, 0.24);
            }
          }
          t.position.x += t.strafeDir * t.strafeSpeed * dt;
          if (t.position.x > halfW) {
            t.position.x = halfW;
            t.strafeDir = -1;
          } else if (t.position.x < -halfW) {
            t.position.x = -halfW;
            t.strafeDir = 1;
          }
          break;
        }

        case 'erratic': {
          // High-frequency snappy ADAD direction reversals
          t.strafeTimer -= dt;
          if (t.strafeTimer <= 0) {
            t.strafeDir = Math.random() < 0.82 ? -t.strafeDir : t.strafeDir;
            t.strafeSpeed = randRange(this.scenario.speedMin, this.scenario.speedMax) * speedMult;
            t.strafeTimer = randRange(
              Math.max(0.14, this.scenario.strafeIntervalMin),
              Math.max(0.26, this.scenario.strafeIntervalMax),
            );
          }
          const targetVx = t.strafeDir * t.strafeSpeed;
          t.velocity.x = moveToward(t.velocity.x, targetVx, 58 * dt);
          t.position.x += t.velocity.x * dt;
          if (t.position.x > halfW) {
            t.position.x = halfW;
            t.strafeDir = -1;
            t.velocity.x = -Math.abs(t.velocity.x);
          } else if (t.position.x < -halfW) {
            t.position.x = -halfW;
            t.strafeDir = 1;
            t.velocity.x = Math.abs(t.velocity.x);
          }
          break;
        }

        case 'kinetic': {
          // Variable sinusoidal speed surge + subtle depth weave + occasional ballistic hop
          t.orbitPhase += dt * (1.2 + speedMult * 0.45);
          t.strafeTimer -= dt;
          if (t.strafeTimer <= 0) {
            t.strafeDir *= -1;
            t.strafeTimer = randRange(
              Math.max(0.35, this.scenario.strafeIntervalMin),
              Math.max(0.65, this.scenario.strafeIntervalMax),
            );
          }
          const minS = this.scenario.speedMin * speedMult;
          const maxS = this.scenario.speedMax * speedMult;
          const wave = 0.5 + 0.5 * Math.sin(t.orbitPhase * 1.35);
          const surgeSpeed = minS + (maxS - minS) * wave;
          t.position.x += t.strafeDir * surgeSpeed * dt;
          if (t.position.x > halfW) {
            t.position.x = halfW;
            t.strafeDir = -1;
          } else if (t.position.x < -halfW) {
            t.position.x = -halfW;
            t.strafeDir = 1;
          }

          const depthSpan = Math.max(0, (this.scenario.distanceMax - this.scenario.distanceMin) * 0.45);
          if (depthSpan > 0.05) {
            t.position.z = t.orbitCenterZ + Math.sin(t.orbitPhase * 0.65) * depthSpan;
          }

          // Occasional jump arc
          t.jumpTimer -= dt;
          if (t.jumpTimer <= 0 && t.position.y <= 0.001) {
            t.verticalVel = randRange(4.8, 6.2);
            t.jumpTimer = randRange(1.8, 3.6);
          }
          if (t.position.y > 0 || t.verticalVel > 0) {
            t.verticalVel -= 15.5 * dt;
            t.position.y += t.verticalVel * dt;
            if (t.position.y < 0) {
              t.position.y = 0;
              t.verticalVel = 0;
            }
          }
          break;
        }

        case 'orbit': {
          // Smooth 3D Lissajous curve
          const avgSpeed = (this.scenario.speedMin + this.scenario.speedMax) * 0.5 * speedMult;
          const angularRate = Math.max(0.35, avgSpeed / Math.max(3.5, halfW));
          t.orbitPhase += dt * angularRate;
          t.position.x = Math.sin(t.orbitPhase * t.orbitFreqX) * halfW * 0.92;
          t.position.y = Math.max(
            t.baseRadius + 0.45,
            this.scenario.spawnCenterY + Math.sin(t.orbitPhase * t.orbitFreqY + 0.9) * halfH * 0.88,
          );
          const depthAmp = Math.max(0.4, (this.scenario.distanceMax - this.scenario.distanceMin) * 0.48);
          t.position.z = t.orbitCenterZ + Math.cos(t.orbitPhase * t.orbitFreqZ) * depthAmp;
          break;
        }

        case 'floating': {
          // Gentle 2D drift bouncing smoothly off spawn bounds (Pasu style)
          t.strafeTimer -= dt;
          if (t.strafeTimer <= 0) {
            const nudge = randRange(-0.9, 0.9);
            const curAngle = Math.atan2(t.velocity.y, t.velocity.x) + nudge;
            const spd = randRange(this.scenario.speedMin, this.scenario.speedMax) * speedMult;
            t.velocity.x = Math.cos(curAngle) * spd;
            t.velocity.y = Math.sin(curAngle) * spd * 0.68;
            t.strafeTimer = randRange(
              Math.max(0.45, this.scenario.strafeIntervalMin),
              Math.max(0.85, this.scenario.strafeIntervalMax),
            );
          }
          t.position.x += t.velocity.x * dt;
          t.position.y += t.velocity.y * dt;

          const minY = Math.max(t.baseRadius + 0.45, this.scenario.spawnCenterY - halfH);
          const maxY = Math.min(9.5, this.scenario.spawnCenterY + halfH);

          if (t.position.x > halfW) {
            t.position.x = halfW;
            t.velocity.x = -Math.abs(t.velocity.x);
          } else if (t.position.x < -halfW) {
            t.position.x = -halfW;
            t.velocity.x = Math.abs(t.velocity.x);
          }
          if (t.position.y > maxY) {
            t.position.y = maxY;
            t.velocity.y = -Math.abs(t.velocity.y);
          } else if (t.position.y < minY) {
            t.position.y = minY;
            t.velocity.y = Math.abs(t.velocity.y);
          }
          break;
        }

        case 'bounce': {
          // Gentle parabolic arc bounce inside vertical/horizontal spawn box
          const minY = Math.max(t.baseRadius + 0.45, this.scenario.spawnCenterY - halfH);
          const maxY = Math.min(9.6, this.scenario.spawnCenterY + halfH);

          t.velocity.y -= 5.4 * speedMult * dt;
          t.position.x += t.velocity.x * dt;
          t.position.y += t.velocity.y * dt;

          if (t.position.x > halfW) {
            t.position.x = halfW;
            t.velocity.x = -Math.abs(t.velocity.x);
          } else if (t.position.x < -halfW) {
            t.position.x = -halfW;
            t.velocity.x = Math.abs(t.velocity.x);
          }
          if (t.position.y <= minY) {
            t.position.y = minY;
            t.velocity.y = randRange(2.8, 4.6) * Math.max(0.75, Math.sqrt(speedMult));
          } else if (t.position.y >= maxY) {
            t.position.y = maxY;
            t.velocity.y = -Math.abs(t.velocity.y) * 0.7;
          }
          break;
        }

        case 'peek':
        case 'iso_peek': {
          const step = Math.max(1.2, t.strafeSpeed) * dt;
          if (t.peekStage === 'peeking_out') {
            t.position.x = moveToward(t.position.x, t.peekTargetX, step);
            if (Math.abs(t.position.x - t.peekTargetX) < 0.02) {
              t.peekStage = 'holding';
            }
          } else if (t.peekStage === 'holding') {
            t.peekHoldTimer -= dt;
            if (t.peekHoldTimer <= 0) {
              t.peekStage = 'retreating';
            }
          } else if (t.peekStage === 'retreating') {
            t.position.x = moveToward(t.position.x, t.peekHideX, step * 1.15);
            if (Math.abs(t.position.x - t.peekHideX) < 0.02) {
              // Missed peek window -> despawn cleanly and schedule next peek
              this.streak = 0;
              this.removeTarget(t);
              this.scheduleReplacementSpawn();
              continue;
            }
          }
          break;
        }
      }

      // Sync mesh transform, distance-aware bot outline, lateral strafe lean, and peek footsteps
      t.handle.group.position.copy(t.position);
      if (isBot) {
        const toPlayerX = this.playerPos.x - t.position.x;
        const toPlayerZ = this.playerPos.z - t.position.z;
        t.handle.group.rotation.y = Math.atan2(toPlayerX, toPlayerZ);

        const dist = eye.distanceTo(t.position);
        t.handle.updateOutlineDistance?.(dist);

        const moveDx = t.position.x - prevX;
        const moveDz = t.position.z - prevZ;
        const movedDist = Math.hypot(moveDx, moveDz);
        const instSpeed = dt > 1e-4 ? movedDist / dt : 0;

        // Compute horizontal strafe lean relative to bot's facing right axis
        const fwdLen = Math.max(1e-4, Math.hypot(toPlayerX, toPlayerZ));
        const botRightX = toPlayerZ / fwdLen;
        const botRightZ = -toPlayerX / fwdLen;
        const latVel = dt > 1e-4 ? (moveDx * botRightX + moveDz * botRightZ) / dt : 0;
        const targetLean =
          instSpeed > 0.25 && t.position.y <= 0.05
            ? clamp((-latVel / 5.4) * 0.11, -0.14, 0.14)
            : 0;
        t.smoothLeanRad += (targetLean - t.smoothLeanRad) * leanLerp;

        if (instSpeed > 0.25 && t.position.y <= 0.05) {
          t.stridePhase += dt * (4.5 + instSpeed * 1.65);
          t.handle.setStride(t.stridePhase, clamp(instSpeed / 5.4, 0, 1), t.smoothLeanRad);

          if ((move === 'peek' || move === 'iso_peek') && t.peekStage === 'peeking_out') {
            t.footstepAccumDist += movedDist;
            if (t.footstepAccumDist >= 1.35) {
              t.footstepAccumDist = 0;
              const pan = computeStereoPan(eye, this.yawRad, t.position);
              const distanceAtten = clamp(16 / Math.max(8, dist), 0.35, 0.9);
              this.audio.playBotFootstep({ pan, distanceAtten });
            }
          }
        } else {
          t.handle.setStride(t.stridePhase, 0, t.smoothLeanRad);
        }
      }

      // Multi-probe cover occlusion detection (pause-safe pure reaction time + preaim angular error)
      const nowOccluded = this.isTargetOccludedFromEye(eye, t.handle);
      if (t.visibleAtMs === null && !nowOccluded) {
        t.visibleAtMs = runNow;
        if (this.targets.length === 1) {
          this.tracker.setAnchor(this.getEffectiveYawDeg(), this.getEffectivePitchDeg());
        }
      }

      if (measurePreaim && !t.preaimMeasured && t.wasOccluded && !nowOccluded) {
        t.preaimMeasured = true;
        const aimPt = t.handle.getAimPointWorld(this.tmpAimPt, isBot);
        const camFwd = this.computeShotDirection(0, this.tmpShotDir);
        this.tmpAuxPt.subVectors(aimPt, eye).normalize();
        const errDeg = Math.acos(clamp(camFwd.dot(this.tmpAuxPt), -1, 1)) * RAD_TO_DEG;
        this.preaimLastErrorDeg = Math.round(errDeg * 10) / 10;
        this.preaimErrorTimerSec = PREAIM_BADGE_DURATION_SEC;
        this.tracker.recordPreaimError(errDeg);
        this.emitHud(true, now);
      }
      t.wasOccluded = nowOccluded;

      // Finite despawn lifetime (e.g., reaction-single, quick-scope)
      if (t.hasLifetime) {
        t.lifetimeRemainingSec -= dt;
        if (t.lifetimeRemainingSec <= 0) {
          this.streak = 0;
          this.removeTarget(t);
          this.scheduleReplacementSpawn();
        }
      }
    }
  }

  private removeTarget(target: ActiveTarget): void {
    const idx = this.targets.indexOf(target);
    if (idx !== -1) this.targets.splice(idx, 1);
    this.targetsGroup.remove(target.handle.group);
    target.handle.dispose();
  }

  private clearTargets(): void {
    for (const t of this.targets) {
      this.targetsGroup.remove(t.handle.group);
      t.handle.dispose();
    }
    this.targets = [];
    this.pendingSpawns = [];
  }

  private findClosestTargetForTrajectory(): ActiveTarget | null {
    if (this.targets.length === 0) return null;

    if (this.scenario.scoringMode === 'schulte') {
      return this.targets.find((t) => t.gridNumber === this.schulteNext && !t.gridCleared) ?? null;
    }

    const eye = this.getEyePosition(this.tmpEye);
    const curYaw = this.getEffectiveYawDeg();
    const curPitch = this.getEffectivePitchDeg();

    let best: ActiveTarget | null = null;
    let bestDist = Infinity;

    for (let i = 0; i < this.targets.length; i++) {
      const t = this.targets[i];
      if (t.visibleAtMs === null) continue;
      const aimPt = t.handle.getAimPointWorld(this.tmpAuxPt, t.handle.shape === 'bot');
      worldPointToYawPitchDegInto(eye, aimPt, this.tmpClosestAngles);
      const d = Math.hypot(
        wrapDeg(curYaw - this.tmpClosestAngles.yawDeg),
        curPitch - this.tmpClosestAngles.pitchDeg,
      );
      if (d < bestDist) {
        bestDist = d;
        best = t;
      }
    }

    return best;
  }

  // =========================================================================
  // Flash-Dodge Subsystem (背闪模式)
  // =========================================================================

  private scheduleNextFlash(isFirst: boolean): void {
    const minS = Math.max(1.5, this.settings.flash.intervalMinSec);
    const maxS = Math.max(minS, this.settings.flash.intervalMaxSec);
    const base = randRange(minS, maxS);
    this.nextFlashTimerSec = isFirst ? Math.max(2.2, minS * 0.65) : base;
  }

  private updateFlashSystem(dt: number): void {
    // Decay flash feedback banner
    if (this.flashFeedbackTimerSec > 0) {
      this.flashFeedbackTimerSec -= dt;
      if (this.flashFeedbackTimerSec <= 0) {
        this.flashFeedbackText = null;
      }
    }

    // Smoothly decay blind alpha over ~1.4s
    if (this.blindHoldSec > 0) {
      this.blindHoldSec -= dt;
    } else if (this.blindAlpha > 0) {
      this.blindAlpha = Math.max(0, this.blindAlpha - dt / 1.4);
    }

    if (!this.settings.flash.enabled) {
      if (this.activeFlash) {
        this.clearActiveFlash();
        this.flashWarningDir = null;
      }
      return;
    }

    if (!this.activeFlash) {
      this.nextFlashTimerSec -= dt;
      if (this.nextFlashTimerSec <= 0) {
        this.spawnFlashOrb();
      }
      return;
    }

    const orb = this.activeFlash;
    orb.elapsed += dt;
    const u = clamp(orb.elapsed / orb.fuseSec, 0, 1);

    // Smooth parabolic throw trajectory
    orb.group.position.lerpVectors(orb.startPos, orb.endPos, 1 - Math.pow(1 - u, 2));
    orb.group.position.y += Math.sin(u * Math.PI) * orb.arcHeight;

    // Rapid bright charging pulse right before detonation
    const pulse = 1 + Math.sin(orb.elapsed * (18 + u * 28)) * 0.25 + u * 0.55;
    orb.haloMesh.scale.setScalar(pulse);
    orb.haloMat.opacity = 0.45 + u * 0.48;

    // Update directional warning indicator relative to current camera heading
    this.flashWarningDir = this.computeFlashWarningDir(orb.group.position);

    if (orb.elapsed >= orb.fuseSec) {
      this.detonateFlashOrb(orb.group.position);
      this.clearActiveFlash();
      this.flashWarningDir = null;
      this.scheduleNextFlash(false);
      this.emitHud(true);
    }
  }

  private spawnFlashOrb(): void {
    const types = this.settings.flash.flashTypes;
    const enabled: Array<'popLeftRight' | 'highSky' | 'peekCorner'> = [];
    if (types.popLeftRight) enabled.push('popLeftRight');
    if (types.highSky) enabled.push('highSky');
    if (types.peekCorner) enabled.push('peekCorner');
    const chosen =
      enabled.length > 0 ? enabled[Math.floor(Math.random() * enabled.length)] : 'popLeftRight';

    const px = this.playerPos.x;
    const pz = this.playerPos.z;
    const startPos = new THREE.Vector3();
    const endPos = new THREE.Vector3();
    let arcHeight = 0.9;

    if (chosen === 'popLeftRight') {
      const side = Math.random() < 0.5 ? -1 : 1;
      startPos.set(px + side * 11.5, 1.8, pz - randRange(8.5, 11.5));
      endPos.set(px + side * randRange(4.8, 7.6), randRange(2.3, 3.6), pz - randRange(7.5, 10.5));
      arcHeight = 1.1;
    } else if (chosen === 'highSky') {
      const ox = randRange(-3.2, 3.2);
      startPos.set(px + ox * 1.4, 2.2, pz - 15.5);
      endPos.set(px + ox, randRange(5.8, 7.4), pz - randRange(9.5, 12.0));
      arcHeight = 2.0;
    } else {
      const side = this.scenario.arena === 'peek_corner' ? -1 : Math.random() < 0.5 ? -1 : 1;
      startPos.set(px + side * 4.2, 1.7, pz - 14.2);
      endPos.set(px + side * randRange(0.9, 2.6), randRange(2.0, 2.8), pz - randRange(11.0, 13.0));
      arcHeight = 0.65;
    }

    const group = new THREE.Group();
    group.position.copy(startPos);

    const coreMat = new THREE.MeshBasicMaterial({ color: '#FFFFFF' });
    const coreMesh = new THREE.Mesh(this.flashOrbGeo, coreMat);

    const haloMat = new THREE.MeshBasicMaterial({
      color: this.settings.flash.darkFlash ? '#C4B5FD' : '#FEF08A',
      transparent: true,
      opacity: 0.55,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const haloMesh = new THREE.Mesh(this.flashHaloGeo, haloMat);

    group.add(coreMesh, haloMesh);
    this.flashGroup.add(group);

    this.activeFlash = {
      group,
      coreMat,
      haloMesh,
      haloMat,
      startPos,
      endPos,
      arcHeight,
      elapsed: 0,
      fuseSec: clamp(this.settings.flash.fuseTimeSec, 0.3, 2.5),
    };

    this.flashWarningDir = this.computeFlashWarningDir(endPos);
    const eye = this.getEyePosition(this.tmpEye);
    const throwPan = computeStereoPan(eye, this.yawRad, startPos);
    this.audio.playFlashThrow({ pan: throwPan });
    this.emitHud(true);
  }

  private computeFlashWarningDir(orbPos: THREE.Vector3): 'left' | 'right' | 'center' {
    const dx = orbPos.x - this.playerPos.x;
    const dz = orbPos.z - this.playerPos.z;
    const len = Math.hypot(dx, dz);
    if (len < 1e-4) return 'center';

    const lat = (dx * Math.cos(this.yawRad) - dz * Math.sin(this.yawRad)) / len;
    if (lat < -0.22) return 'left';
    if (lat > 0.22) return 'right';
    return 'center';
  }

  private detonateFlashOrb(orbPos: THREE.Vector3): void {
    const eye = this.getEyePosition(this.tmpEye);
    const occluded = this.isPointOccludedFromEye(eye, orbPos, true);
    const evaluation = evaluateFlashDetonation({
      eyePos: eye,
      camYawRad: this.yawRad,
      orbPos,
      occluded,
    });

    this.flashesTotal += 1;

    switch (evaluation.outcome) {
      case 'occluded':
        this.flashesDodged += 1;
        this.flashFeedbackText = '掩体遮挡免盲！';
        this.flashFeedbackTimerSec = 1.35;
        this.audio.playFlashDodge();
        break;

      case 'dodged':
        this.flashesDodged += 1;
        this.blindAlpha = Math.max(this.blindAlpha, evaluation.blindRatio);
        this.flashFeedbackText = '成功背闪！';
        this.flashFeedbackTimerSec = 1.35;
        this.audio.playFlashDodge();
        break;

      case 'partial':
        this.blindAlpha = Math.max(this.blindAlpha, evaluation.blindRatio);
        this.blindHoldSec = Math.max(this.blindHoldSec, evaluation.holdSec);
        this.flashFeedbackText = '部分致盲';
        this.flashFeedbackTimerSec = 1.35;
        this.audio.playFlashPop(evaluation.blindRatio, { pan: evaluation.pan });
        break;

      case 'blind':
        this.blindAlpha = Math.max(this.blindAlpha, evaluation.blindRatio);
        this.blindHoldSec = Math.max(this.blindHoldSec, evaluation.holdSec);
        this.flashFeedbackText = '全白致盲！';
        this.flashFeedbackTimerSec = 1.45;
        this.audio.playFlashPop(evaluation.blindRatio, { pan: evaluation.pan });
        break;
    }
  }

  private clearActiveFlash(): void {
    if (!this.activeFlash) return;
    this.flashGroup.remove(this.activeFlash.group);
    this.activeFlash.coreMat.dispose();
    this.activeFlash.haloMat.dispose();
    this.activeFlash = null;
  }

  // =========================================================================
  // Telemetry & HUD Snapshots
  // =========================================================================

  private getEffectiveBaseSens(): number {
    if (this.baseSensOverride !== null) return this.baseSensOverride;
    return getActiveSens(this.settings.game);
  }

  private getEffectiveSniperMult(): number {
    if (this.sniperMultOverride !== null) return this.sniperMultOverride;
    return Math.max(0.1, this.settings.game.sniperMultiplier);
  }

  private getEffectiveHitColor(): string {
    return this.settings.scene.autoComplementaryHit
      ? computeComplementaryHex(this.settings.scene.targetColor)
      : this.settings.scene.targetHitColor;
  }

  private buildHudSnapshot(): LiveHudSnapshot {
    const isTracking = this.scenario.scoringMode === 'tracking';
    const trackingPct =
      this.elapsedSec > 0.05 ? clamp((this.onTargetSec / this.elapsedSec) * 100, 0, 100) : 0;
    const accuracyPct = isTracking
      ? trackingPct
      : this.shots > 0
        ? clamp((this.hits / this.shots) * 100, 0, 100)
        : 0;

    const horizSpeed = Math.hypot(this.playerVel.x, this.playerVel.z);
    const frameTimeMs = Math.round(this.smoothedFrameMs * 10) / 10;
    const fps = frameTimeMs > 0.1 ? Math.round(1000 / frameTimeMs) : 0;
    const remaining = this.isFreeplayActive()
      ? this.runDurationSec
      : Math.max(0, this.runDurationSec - this.elapsedSec);
    const pbPaceDelta =
      this.pbTargetScore !== null && this.runDurationSec > 0
        ? Math.round(
            this.score - this.pbTargetScore * clamp(this.elapsedSec / this.runDurationSec, 0, 1),
          )
        : null;

    return {
      phase: this.phase,
      countdownValue: Math.max(0, Math.ceil(this.countdownRemaining)),
      timeRemainingSec: remaining,
      elapsedSec: this.elapsedSec,
      score: Math.round(this.score),
      hits: this.hits,
      shots: this.shots,
      kills: this.kills,
      headshots: this.headshots,
      accuracyPct,
      streak: this.streak,
      trackingPct,
      avgReactionMs: Math.round(this.tracker.getAvgReactionMs()),
      fps,
      frameTimeMs,
      rawInputActive: this.rawInputActive,
      pointerLocked: this.pointerLocked,
      pointerLockStatus: this.pointerLockStatus,
      actualHfovDeg: this.actualHfovDeg,
      actualVfovDeg: this.actualVfovDeg,
      pbTargetScore: this.pbTargetScore,
      pbPaceDelta,
      metronomeBeatSeq: this.metronomeBeatSeq,
      playerSpeed: Math.round(horizSpeed * 100) / 100,
      counterStrafeClean: horizSpeed <= COUNTER_STRAFE_THRESHOLD && this.playerGrounded,
      isScoped: this.activeSlot === 'primary' && this.zoomLevel > 1.01,
      zoomLevel: this.zoomLevel,
      activeSlot: this.activeSlot,
      flashState: {
        blindAlpha: clamp(this.blindAlpha, 0, 1),
        warningDir: this.flashWarningDir,
        feedbackText: this.flashFeedbackText,
        dodged: this.flashesDodged,
        total: this.flashesTotal,
      },
      hitMarker: { ...this.hitMarker },
      schulteNext: this.scenario.scoringMode === 'schulte' ? this.schulteNext : undefined,
      preaimLastErrorDeg: this.scenario.measurePreaim ? this.preaimLastErrorDeg : undefined,
      moveErrorNorm: this.moveErrorNorm,
      fireErrorNorm: this.fireErrorNorm,
    };
  }

  private emitHud(force: boolean, now = performance.now()): void {
    if (this.disposed) return;
    if (!force && now - this.lastHudEmitTs < HUD_EMIT_INTERVAL_MS) return;
    this.lastHudEmitTs = now;
    this.callbacks.onHudUpdate(this.buildHudSnapshot());
  }

  private buildRunTelemetry(): RunTelemetry {
    const isTracking = this.scenario.scoringMode === 'tracking';
    const sens = this.getEffectiveBaseSens();
    const dpi = Math.max(50, this.settings.game.dpi);
    const yawDeg = getYawForGame(this.settings.game.activeGame, this.settings.game.customYaw);
    const edpi = calcEdpi(sens, dpi);
    const cm360 = calcCmPer360(sens, dpi, yawDeg);

    const durationSec = Math.max(0.1, this.elapsedSec);
    const trackingPct = isTracking ? clamp((this.onTargetSec / durationSec) * 100, 0, 100) : 0;
    const accuracyPct = isTracking
      ? trackingPct
      : this.shots > 0
        ? clamp((this.hits / this.shots) * 100, 0, 100)
        : 0;
    const headshotPct = this.hits > 0 ? clamp((this.headshots / this.hits) * 100, 0, 100) : 0;

    const summary = this.tracker.getSummary(isTracking);
    const counterStrafeRate =
      this.scenario.requireCounterStrafe && this.csTotalShots > 0
        ? clamp(this.csCleanShots / this.csTotalShots, 0, 1)
        : 1;

    const diagnosis = diagnoseSensitivity({
      currentSens: sens,
      scoringMode: this.scenario.scoringMode,
      shots: this.shots,
      hits: this.hits,
      accuracyPct,
      trackingPct,
      overshootRate: summary.overshootRate,
      undershootRate: summary.undershootRate,
      pathEfficiency: summary.pathEfficiency,
      durationSec,
      pathSampleCount: summary.pathSampleCount,
      trackingSampleSec: summary.trackingSampleSec,
    });

    const p = this.settings.peripherals;
    const peripheralParts = [p.mouse.trim(), p.mousepad.trim()].filter(Boolean);
    const peripheralTag = peripheralParts.length > 0 ? peripheralParts.join(' · ') : undefined;

    return {
      id: `run-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`,
      timestamp: Date.now(),
      scenarioId: this.scenario.id,
      scenarioName: this.scenario.name,
      scoringMode: this.scenario.scoringMode,
      gameId: this.settings.game.activeGame,
      sensitivity: sens,
      dpi,
      edpi,
      cm360,
      durationSec,
      score: Math.round(this.score),
      hits: this.hits,
      shots: this.shots,
      kills: this.kills,
      headshots: this.headshots,
      accuracyPct,
      headshotPct,
      avgReactionMs: summary.avgReactionMs,
      avgTtkMs: summary.avgTtkMs,
      bestReactionMs: summary.bestReactionMs,
      trackingPct,
      onTargetSec: this.onTargetSec,
      overshootRate: summary.overshootRate,
      undershootRate: summary.undershootRate,
      pathEfficiency: summary.pathEfficiency,
      counterStrafeRate,
      avgPreaimErrorDeg: summary.avgPreaimErrorDeg,
      flashesDodged: this.flashesDodged,
      flashesTotal: this.flashesTotal,
      maxStreak: this.maxStreak,
      missOffsets: summary.missOffsets,
      velocitySamples: summary.velocitySamples,
      pathSampleCount: summary.pathSampleCount,
      trackingSampleSec: summary.trackingSampleSec,
      metricsVersion: 2,
      diagnosis,
      peripheralTag,
    };
  }
}

function worldPointToYawPitchDegInto(
  eye: THREE.Vector3,
  target: THREE.Vector3,
  out: YawPitchDeg,
): YawPitchDeg {
  const dx = target.x - eye.x;
  const dy = target.y - eye.y;
  const dz = target.z - eye.z;
  const horiz = Math.hypot(dx, dz);
  out.yawDeg = Math.atan2(-dx, -dz) * RAD_TO_DEG;
  out.pitchDeg = Math.atan2(dy, Math.max(1e-5, horiz)) * RAD_TO_DEG;
  return out;
}

function computeBoxHitNormalInto(
  box: THREE.Box3,
  pt: THREE.Vector3,
  out: THREE.Vector3,
): THREE.Vector3 {
  const dMinX = Math.abs(pt.x - box.min.x);
  const dMaxX = Math.abs(pt.x - box.max.x);
  const dMinY = Math.abs(pt.y - box.min.y);
  const dMaxY = Math.abs(pt.y - box.max.y);
  const dMinZ = Math.abs(pt.z - box.min.z);
  const dMaxZ = Math.abs(pt.z - box.max.z);
  const minD = Math.min(dMinX, dMaxX, dMinY, dMaxY, dMinZ, dMaxZ);
  if (minD === dMinX) return out.set(-1, 0, 0);
  if (minD === dMaxX) return out.set(1, 0, 0);
  if (minD === dMinY) return out.set(0, -1, 0);
  if (minD === dMaxY) return out.set(0, 1, 0);
  if (minD === dMinZ) return out.set(0, 0, -1);
  return out.set(0, 0, 1);
}

function isAutomatedBrowser(): boolean {
  return typeof navigator !== 'undefined' && Boolean(navigator.webdriver);
}

function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable;
}

function moveToward(current: number, target: number, maxDelta: number): number {
  if (Math.abs(target - current) <= maxDelta) return target;
  return current + Math.sign(target - current) * maxDelta;
}

function randRange(min: number, max: number): number {
  if (max <= min) return min;
  return min + Math.random() * (max - min);
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

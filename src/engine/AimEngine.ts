import * as THREE from 'three';
import { diagnoseSensitivity } from '../core/analytics';
import { ASPECT_RATIO_VALUES, WEAPON_SPECS } from '../core/defaults';
import {
  computeStereoPan,
  evaluateFlashDetonation,
  FLASH_AGENT_SPECS,
  getEnabledFlashAgents,
  type FlashAgentSpec,
} from '../core/flashMath';
import {
  coverFootprintDistance,
  coverIntersectionParameter,
  type AabbLike,
  decomposePreaimError,
  evaluateOverPeekExposure,
  getDefenderHeadPosition,
  getFloorElevationAt,
  getPreaimSupportElevationAt,
  getPreaimFloorSurface,
  PREAIM_STEP_UP_HEIGHT,
  localCoverBounds,
  minWalkableFloorY,
  getPreaimVoidBarriers,
  rampEdgeHeightAt,
  PREAIM_BIOMES,
  PREAIM_PLAYER_RADIUS,
  hasLineOfSight,
  PREAIM_THREAT_REACTION_MS,
  type CustomPreaimAngleInput,
  type PreaimAngleTelemetry,
  type PreaimDefenderAngle,
  type PreaimErrorDecomposition,
  type PreaimMapRoute,
  type PreaimRouteId,
  type PreaimSpawnMode,
  type PreaimThreatLevel,
} from '../core/preaimTypes';
import {
  getLoadedPreaimRoute,
  getPreaimRandomSlotCount,
  resolveEffectiveLoadedPreaimRoute,
} from '../core/preaimRouteStore';
import {
  ADAPTIVE_SCALE_DEFAULT,
  createSeededRng,
  normalizeSeedCode,
  seededRange,
  stepAdaptiveTargetScale,
} from '../core/prng';
import {
  calcCmPer360,
  calcEdpi,
  computeActualFov,
  computeComplementaryHex,
  getActiveSens,
  getYawForGame,
  vfovToHfov,
} from '../core/sensitivity';
import {
  resolvePostShotScopeZoom,
  resolveScopePressZoom,
  resolveScopeReleaseZoom,
} from '../core/sniperScope';
import { pickAntiSqueeze1DX, pickAntiSqueeze2D } from '../core/spawnSpacing';
import type {
  AppSettings,
  CustomAudioMap,
  EngineRunOverrides,
  FlashAgentType,
  LiveHudSnapshot,
  PointerLockStatus,
  PreaimRecorderDraftState,
  QuickTweak,
  RunTelemetry,
  ScenarioConfig,
  SceneSettings,
  SpawnStyle,
  WeaponId,
  WeaponSpec,
} from '../core/types';
import { AudioSynth } from './AudioSynth';
import { EffectsManager } from './EffectsManager';
import {
  AUDIO_HOLD_CORNER_EDGE_X,
  FIVE_WINDOW_XS,
  getSlopeRampHeightAt,
  HEAD_GLITCH_WALL_Y,
  SceneBuilder,
  SMOKE_GROUNDED_SPEC,
  SMOKE_ONEWAY_SPEC,
} from './SceneBuilder';
import { createTarget, type TargetHandle, type TargetUserData } from './TargetFactory';
import { TrajectoryTracker, wrapDeg } from './TrajectoryTracker';
import { WeaponViewmodel, type WeaponSlot } from './WeaponViewmodel';

export interface AimEngineCallbacks {
  onHudUpdate: (snapshot: LiveHudSnapshot) => void;
  onRunComplete: (telemetry: RunTelemetry) => void;
  onCustomPreaimAnglesChange?: (
    routeId: PreaimRouteId,
    angles: CustomPreaimAngleInput[],
  ) => void;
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
  smoothQuickScale: number;
  dynamicScaleFactor: number;
  spawnSizeMult: number;
  hitFlash: number;
  spawnedAtMs: number;
  visibleAtMs: number | null;
  firstHitAtMs: number | null;
  initialLifetimeSec: number;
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
  isStaticAnchor: boolean;

  // Extended v3 spawn layout & mode state
  gridCell: number; // 0..15 for grid_4x4, else -1
  windowIndex: number; // 0..4 for five_windows, else -1
  isRing360: boolean;
  ringAngle: number;
  ringRadius: number;
  decisionRole: 'none' | 'cue' | 'match' | 'decoy';
  colorOverrideHex: string | null;
  popWarningActive: boolean;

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

  // Preaim peek & reactive threat tracking
  wasOccluded: boolean;
  preaimMeasured: boolean;
  preaimAngle?: PreaimDefenderAngle;
  crouched?: boolean;
  exposedAccumSec?: number;
  threatExposureSec?: number;

  // v6.0 Combat-transfer mechanics state
  dashPhase?: 'windup' | 'burst' | 'settle';
  dashTimer?: number;
  dashStyle?: 'jet_dash' | 'satchel_hop' | 'neon_slide';
  dashVelX?: number;
  dashVelZ?: number;
  peekLeadTimer?: number;
  isPrimaryThreat?: boolean;
  silentTightPeek?: boolean;
  smokeLane?: 'grounded' | 'oneway';

  // Previous angular position for tracking velocity computation
  prevYawDeg: number;
  prevPitchDeg: number;
  hasPrevAngles: boolean;
}

interface PendingSpawn {
  delaySec: number;
  smokeLane?: 'grounded' | 'oneway';
  doubleSwingPair?: boolean;
}

interface PreaimAngleRunStat {
  angle: PreaimDefenderAngle;
  cleared: boolean;
  errorSumDeg: number;
  yawErrorSumDeg: number;
  pitchErrorSumDeg: number;
  errorSamples: number;
  exposureMsSum: number;
  exposureSamples: number;
  liveExposedSec: number;
  overPeeked: boolean;
  counterFired: number;
}

interface ActiveFlashOrb {
  agent: FlashAgentType;
  spawnKind: FlashAgentSpec['spawnKind'];
  side: -1 | 1;
  group: THREE.Group;
  coreMat: THREE.MeshBasicMaterial;
  haloMesh: THREE.Mesh;
  haloMat: THREE.MeshBasicMaterial;
  startPos: THREE.Vector3;
  midPos: THREE.Vector3;
  endPos: THREE.Vector3;
  arcHeight: number;
  elapsed: number;
  fuseSec: number;
  bouncePlayed: boolean;
  warningLabel: string;
  warningColorHex: string;
  blindTintHex: string;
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

/** English counterparts of `FlashAgentSpec.shortName`. */
const FLASH_SHORT_NAME_EN: Readonly<Record<FlashAgentType, string>> = {
  phoenix: 'Phoenix Curveball',
  breach: 'Breach Flashpoint',
  yoru: 'Yoru Blindside',
  skye: 'Skye Guiding Light',
  kayo: 'KAY/O FLASH/drive',
  cs2: 'CS2 Flashbang',
};
const COUNTER_STRAFE_THRESHOLD = 0.75; // m/s horizontal
const HUD_EMIT_INTERVAL_MS = 33; // ~30 Hz steady-state updates
const PLAYER_RADIUS = PREAIM_PLAYER_RADIUS;
const PREAIM_BADGE_DURATION_SEC = 1.6;
const TRACKING_AUDIO_INTERVAL_SEC = 0.14;
const POINTER_RAW_SUPPRESS_MS = 120;
const POINTER_LOCK_WATCHDOG_MS = 280;
const QUICK_MULT_MIN = 0.4;
const QUICK_MULT_MAX = 2.2;
const SPHERE_RADIUS_MIN = 0.05;
const DECISION_COLOR_RED = '#FF4655' as const;
const DECISION_COLOR_TEAL = '#00D4C0' as const;
const UP_AXIS = new THREE.Vector3(0, 1, 0);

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
  // Drawing buffer dimensions last applied to `renderer`; zero forces the next viewport update to apply
  private lastViewportW = 0;
  private lastViewportH = 0;
  private lastPixelRatio = 0;
  private readonly raycaster = new THREE.Raycaster();
  private resizeObserver: ResizeObserver | null = null;

  private settings: AppSettings;
  /** Scene palette being rendered: `settings.scene`, or a transient Theme Studio hover preview. */
  private renderScene: SceneSettings;
  private readonly skyColor = new THREE.Color();
  private readonly skyFog = new THREE.Fog('#000000', 26, 76);
  private scenario: ScenarioConfig;
  private quickTweak: QuickTweak;

  // Session run overrides (sensitivity tuner, sniper lock, PB pacing, Pre-Aim & playlist quotas)
  private baseSensOverride: number | null = null;
  private sniperMultOverride: number | null = null;
  private forcedWeaponOverride: WeaponId | null = null;
  private requireScopeOverride = false;
  private disableFreeplayOverride = false;
  private pbTargetScore: number | null = null;
  private preaimRouteIdOverride: PreaimRouteId | null = null;
  private preaimSpawnModeOverride: PreaimSpawnMode | null = null;
  private preaimThreatLevelOverride: PreaimThreatLevel | null = null;
  private preaimCheckpointIndex: number | null = null;
  private preaimFocusAngleIds: string[] | null = null;
  private customPreaimAngles: CustomPreaimAngleInput[] | null = null;
  private preaimRouteLoading = false;
  private preaimRouteLoadError: string | null = null;
  private flashEnabledOverride: boolean | null = null;
  private goalRepsOverride: number | null = null;
  private goalKillsOverride: number | null = null;
  private customPreaimRecorderDisabled = false;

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
  private rawInputUnsupported = false;
  private pointerLockStatus: PointerLockStatus = 'unlocked';
  private pointerLockRequestId = 0;
  private pointerLockPendingRaw = false;
  private pointerLockRawIsPromise = false;
  private pointerLockPlainIsPromise = false;
  private pointerLockWatchdogTimer: ReturnType<typeof setTimeout> | null = null;
  private lockAcquiredAtMs = 0;
  private readonly pointerRawSupported: boolean;
  private lastPointerRawTs = -Infinity;
  private radPerCountX = 0;
  private radPerCountY = 0;
  private pressedKeys = new Set<string>();
  /**
   * Modifier keys that are physically down: `e.ctrlKey` and its siblings do not tell left from right.
   * Unlike `pressedKeys` this survives a restart, because the player may keep holding crouch.
   */
  private heldModifierCodes = new Set<string>();
  private lmbDown = false;
  private rmbDown = false;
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

  // Targets & deterministic seeded PRNG
  private targets: ActiveTarget[] = [];
  private pendingSpawns: PendingSpawn[] = [];
  private targetSeq = 0;
  private nextIsCenter = true;
  private lastPreaimLane: 'left' | 'right' | 'mid' = 'mid';
  private lastKilledGridCell = -1;
  private lastWindowIndex = -1;
  private lastKilledPos: { x: number; y: number; z: number } | null = null;
  private targetRng: () => number = Math.random;
  private activeSeedCode: string | null = null;

  // Click-to-start center anchor sphere state
  private clickToStartWaiting = false;
  private anchorOrbGroup: THREE.Group | null = null;
  private anchorOrbHitMesh: THREE.Mesh | null = null;
  private anchorOrbHaloMesh: THREE.Mesh | null = null;
  private anchorOrbRingMesh: THREE.Mesh | null = null;
  private anchorOrbGeos: THREE.BufferGeometry[] = [];
  private anchorOrbMats: THREE.Material[] = [];
  private anchorPulseSec = 0;

  // Adaptive target sizing state
  private adaptiveScale = ADAPTIVE_SCALE_DEFAULT;
  private smoothAdaptiveScale = ADAPTIVE_SCALE_DEFAULT;

  // Counter-strafe early-shot feedback state
  private earlyFireByMs: number | null = null;
  private earlyFireTimerSec = 0;
  private earlyFireSeq = 0;

  // Decisionshot & Linetrace mode state
  private decisionPhase: 'cue' | 'choice' = 'cue';
  private decisionCueColor: '#FF4655' | '#00D4C0' = DECISION_COLOR_RED;
  private readonly lineTraceGeo: THREE.CylinderGeometry;
  private readonly lineTraceMat: THREE.MeshBasicMaterial;
  private readonly lineTraceMesh: THREE.Mesh;
  private readonly lineTraceAnchor = new THREE.Vector3(0, 2.0, -18);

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
  private preaimLastSplitError: PreaimErrorDecomposition | null = null;
  private preaimClearedAngleIds = new Set<string>();
  private preaimActiveWaypointIdx = 0;
  private preaimReachedWaypointIdx = 0;
  private preaimRepsCompleted = 0;
  private preaimOverPeekHoldSec = 0;
  private preaimOverPeekFlagged = false;
  private preaimOverPeekCount = 0;
  private preaimOverPeekSoundPlayed = false;
  private preaimActiveAngles: PreaimDefenderAngle[] = [];
  private readonly tmpLivingPreaimAngles: PreaimDefenderAngle[] = [];
  private preaimOverPeekAngleIds: string[] = [];
  private preaimMaxThreatRatio = 0;
  private preaimCounterFireCount = 0;
  private preaimCounterFireSeq = 0;
  private preaimCounterFireAngle: PreaimDefenderAngle | null = null;
  private preaimRecorderDraft: PreaimRecorderDraftState = {
    active: false,
    stance: 'standing',
    botPos: null,
    safePos: null,
  };
  private readonly preaimRunAngleStats = new Map<string, PreaimAngleRunStat>();
  private lastSprayTransferKillMs: number | null = null;
  private hitMarker: LiveHudSnapshot['hitMarker'] = { kind: 'none', seq: 0 };

  // Flash-dodge subsystem
  private flashOrbGeo: THREE.SphereGeometry;
  private flashHaloGeo: THREE.SphereGeometry;
  private activeFlash: ActiveFlashOrb | null = null;
  private nextFlashTimerSec = 5;
  private blindAlpha = 0;
  private blindHoldSec = 0;
  private lastBlindTintHex = '#FFFFFF';
  private flashWarningDir: 'left' | 'right' | 'center' | null = null;
  private flashWarningLabel: string | null = null;
  private flashWarningColorHex: string | null = null;
  private flashFeedbackText: string | null = null;
  private flashFeedbackTimerSec = 0;
  private flashesDodged = 0;
  private flashesTotal = 0;
  private lastFlashSide: -1 | 1 = 1;
  private chaosForcedSide: -1 | 1 | null = null;
  private lastFlashWasChaosDouble = false;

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
  private readonly footprintNormal = { x: 0, z: 0 };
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
  private readonly tmpLineDir = new THREE.Vector3();
  private readonly tmpLineMid = new THREE.Vector3();
  private readonly tmpHitMeshes: THREE.Object3D[] = [];

  // Bound event listeners for clean teardown
  private readonly boundPointerLockChange: () => void;
  private readonly boundPointerLockError: () => void;
  private readonly boundPointerRawUpdate: (e: Event) => void;
  private readonly boundMouseMove: (e: MouseEvent) => void;
  private readonly boundMouseDown: (e: MouseEvent) => void;
  private readonly boundContainerMouseDown: (e: MouseEvent) => void;
  private readonly boundMouseUp: (e: MouseEvent) => void;
  private readonly boundWheel: (e: WheelEvent) => void;
  private readonly boundContainerWheel: (e: WheelEvent) => void;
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
    this.renderScene = this.settings.scene;
    this.scenario = structuredClone(scenario);
    this.quickTweak = normalizeQuickTweak(quickTweak);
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
    this.scene.background = this.skyColor;
    this.scene.fog = this.skyFog;
    this.camera = new THREE.PerspectiveCamera(70.53, 16 / 9, 0.05, 280);
    this.camera.rotation.order = 'YXZ';
    this.camera.add(this.viewmodel.root);

    this.targetsGroup.name = 'targets-group';
    this.flashGroup.name = 'flash-group';
    this.scene.add(this.sceneBuilder.group, this.targetsGroup, this.effects.group, this.flashGroup, this.camera);

    this.flashOrbGeo = new THREE.SphereGeometry(0.18, 16, 12);
    this.flashHaloGeo = new THREE.SphereGeometry(0.42, 16, 12);

    // Reusable glowing teal laser guide cylinder for Linetrace (crisp width across Metal/ANGLE WebGL)
    this.lineTraceGeo = new THREE.CylinderGeometry(0.022, 0.022, 1, 6, 1, true);
    this.lineTraceMat = new THREE.MeshBasicMaterial({
      color: '#2DD4BF',
      transparent: true,
      opacity: 0.62,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.lineTraceMesh = new THREE.Mesh(this.lineTraceGeo, this.lineTraceMat);
    this.lineTraceMesh.name = 'linetrace-guide';
    this.lineTraceMesh.visible = false;
    this.lineTraceMesh.renderOrder = 3;
    this.scene.add(this.lineTraceMesh);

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
      createdCanvas.tabIndex = -1;
      createdCanvas.style.outline = 'none';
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
      fallback.textContent =
        this.settings.display.language === 'en-US'
          ? 'WebGL 3D rendering is unavailable in this environment'
          : '当前环境未启用 WebGL 3D 渲染';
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
    this.boundContainerMouseDown = (e: MouseEvent) => {
      if (e.target === this.canvas) return;
      this.handleMouseDown(e);
    };
    this.boundMouseUp = this.handleMouseUp.bind(this);
    this.boundWheel = this.handleWheel.bind(this);
    this.boundContainerWheel = (e: WheelEvent) => {
      if (e.target === this.canvas) return;
      this.handleWheel(e);
    };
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
    this.container.addEventListener('mousedown', this.boundContainerMouseDown);
    this.container.addEventListener('wheel', this.boundContainerWheel, { passive: false });
    this.container.addEventListener('contextmenu', this.boundContextMenu);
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
    this.viewmodel.setVisualStyles(
      this.settings.display.weaponStyle,
      this.settings.display.meleeStyle,
    );
    this.syncWeaponViewmodel();
    if (this.settings.controls.adsMode === 'hold' && !this.rmbDown && this.zoomLevel !== 1) {
      this.zoomLevel = 1;
    }
    this.recomputeMouseScale();
    this.updateViewport();
    this.enterIdlePreview();

    // Start render loop immediately
    const now = performance.now();
    this.lastFrameTs = now;
    this.nextRenderTs = 0;
    this.rafId = window.requestAnimationFrame(this.loop);
  }

  public setCustomAudio(map: CustomAudioMap): void {
    if (this.disposed) return;
    this.audio.loadCustomAudioMap(map);
  }

  public updateSettings(settings: AppSettings): void {
    if (this.disposed) return;
    const prevFpsCap = this.settings.display.fpsCap;
    const prevUseRawInput = Boolean(this.settings.game.useRawInput);
    const prevChaos = Boolean(this.settings.flash.chaosMode);
    const prevLanguage = this.settings.display.language;
    const prevPreaimRouteId = this.getEffectivePreaimRouteId();
    const prevPreaimTeaching = Boolean(this.settings.training.preaimTeachingMode);
    const prevPreaimSpawnMode = this.getEffectivePreaimSpawnMode();
    const prevPreaimThreat = this.getEffectivePreaimThreatLevel();
    this.settings = structuredClone(settings);
    if (Boolean(this.settings.game.useRawInput) !== prevUseRawInput) {
      this.rawInputUnsupported = false;
    }
    this.renderScene = this.settings.scene;
    this.audio.updateSettings(this.settings.audio);
    this.sceneBuilder.updateColors(this.renderScene);

    if (this.fallbackEl && this.settings.display.language !== prevLanguage) {
      this.fallbackEl.textContent =
        this.settings.display.language === 'en-US'
          ? 'WebGL 3D rendering is unavailable in this environment'
          : '当前环境未启用 WebGL 3D 渲染';
    }

    this.clearPreaimLoadStateOnRouteChange(prevPreaimRouteId);
    if (this.isPreaimCorridorMode()) {
      const nextRouteId = this.getEffectivePreaimRouteId();
      const nextTeaching = Boolean(this.settings.training.preaimTeachingMode);
      const nextSpawnMode = this.getEffectivePreaimSpawnMode();
      const nextThreat = this.getEffectivePreaimThreatLevel();
      const nextLanguage = this.settings.display.language;
      if (nextRouteId !== prevPreaimRouteId) {
        this.preaimCheckpointIndex = null;
        this.preaimFocusAngleIds = null;
        this.customPreaimAngles = null;
        this.refreshPreaimRouteAndTargets(this.phase === 'idle', false);
      } else if (nextSpawnMode !== prevPreaimSpawnMode) {
        const forIdle = this.phase === 'idle';
        this.preaimCheckpointIndex = null;
        this.preaimActiveAngles = [];
        this.resetPlayerTransform(forIdle);
        this.spawnPreaimRouteTargets(forIdle);
        this.applyCameraTransform(forIdle && !this.preaimRecorderDraft.active ? this.idleTimeSec : 0);
        this.emitHud(true);
      } else {
        if (nextThreat !== prevPreaimThreat && nextThreat === 'off') {
          this.preaimMaxThreatRatio = 0;
        }
        if (nextLanguage !== prevLanguage || nextTeaching !== prevPreaimTeaching) {
          this.syncPreaimTeachingState();
        }
      }
    }

    this.updateSkyColor();
    this.applySceneStyleToTargets();

    if (this.settings.display.fpsCap !== prevFpsCap) {
      this.nextRenderTs = 0;
    }

    if (this.settings.flash.chaosMode && !prevChaos && this.nextFlashTimerSec > 2.9) {
      this.nextFlashTimerSec = randRange(1.3, 2.4);
    }

    this.viewmodel.setVisualStyles(
      this.settings.display.weaponStyle,
      this.settings.display.meleeStyle,
    );
    this.syncWeaponViewmodel();
    if (this.settings.controls.adsMode === 'hold' && !this.rmbDown && this.zoomLevel !== 1) {
      this.zoomLevel = 1;
    }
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

  /**
   * Live hover preview for Theme Studio. Recolors the arena, sky and current targets only; the next
   * `updateSettings` (or a preview of the saved palette) ends it.
   */
  public previewSceneColors(scene: SceneSettings): void {
    if (this.disposed) return;
    this.renderScene = { ...scene };
    this.sceneBuilder.updateColors(this.renderScene);
    this.updateSkyColor();
    this.applySceneStyleToTargets();
  }

  /** Reports map pack import progress for the selected Pre-Aim route to the HUD. */
  public setPreaimRouteLoadingState(loading: boolean, error: string | null = null): void {
    if (this.disposed) return;
    this.preaimRouteLoading = loading;
    this.preaimRouteLoadError = error;
    this.emitHud(true);
  }

  /** Call once `routeId` is registered in `preaimRouteStore` to swap the waiting shell for its map. */
  public notifyPreaimRouteLoaded(routeId: PreaimRouteId): void {
    if (this.disposed) return;
    this.preaimRouteLoading = false;
    this.preaimRouteLoadError = null;
    if (this.isPreaimCorridorMode() && this.getEffectivePreaimRouteId() === routeId) {
      this.ensurePreaimRouteReady();
    }
    this.emitHud(true);
  }

  /**
   * Updates localized display metadata (`name`, `subtitle`, `description`, `tags`)
   * without resetting the active arena, score, targets, or run overrides.
   */
  public syncScenarioMetadata(scenario: ScenarioConfig): void {
    if (this.disposed || this.scenario.id !== scenario.id) return;
    this.scenario.name = scenario.name;
    this.scenario.subtitle = scenario.subtitle;
    this.scenario.description = scenario.description;
    this.scenario.tags = [...scenario.tags];
  }

  public setScenario(scenario: ScenarioConfig, quickTweak: QuickTweak): void {
    if (this.disposed) return;
    const prevLayout = this.sceneBuilder.getLayout();
    const prevMechanic = this.sceneBuilder.getCombatMechanic();
    this.scenario = structuredClone(scenario);
    this.quickTweak = normalizeQuickTweak(quickTweak);

    if (!this.isPreaimCorridorMode() && this.preaimRecorderDraft.active) {
      this.resetPreaimRecorderDraft();
    }

    if (
      prevLayout !== this.scenario.arena ||
      prevMechanic !== this.scenario.combatMechanic ||
      this.isPreaimCorridorMode()
    ) {
      this.applyArenaAndSky();
    } else {
      this.updateIsoShieldForIdle();
    }

    this.effects.clearScatter();
    this.targetsGroup.visible = true;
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
   * Applies run-scoped overrides (tuner blind-test sensitivity, forced sniper scope, PB ghost target, Pre-Aim & playlist quotas).
   */
  public setRunOverrides(overrides: EngineRunOverrides | null): void {
    if (this.disposed) return;
    const prevRouteId = this.getEffectivePreaimRouteId();
    const prevSpawnMode = this.getEffectivePreaimSpawnMode();
    const prevCheckpoint = this.preaimCheckpointIndex;
    const prevFocusKey = this.preaimFocusAngleIds ? this.preaimFocusAngleIds.join('|') : '';
    const prevCustomKey = this.customPreaimAngles ? JSON.stringify(this.customPreaimAngles) : '';

    if (!overrides) {
      this.baseSensOverride = null;
      this.sniperMultOverride = null;
      this.forcedWeaponOverride = null;
      this.requireScopeOverride = false;
      this.disableFreeplayOverride = false;
      this.pbTargetScore = null;
      this.preaimRouteIdOverride = null;
      this.preaimSpawnModeOverride = null;
      this.preaimThreatLevelOverride = null;
      this.preaimCheckpointIndex = null;
      this.preaimFocusAngleIds = null;
      this.customPreaimAngles = null;
      this.flashEnabledOverride = null;
      this.goalRepsOverride = null;
      this.goalKillsOverride = null;
      this.customPreaimRecorderDisabled = false;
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
      this.preaimRouteIdOverride = overrides.preaimRouteId ?? null;
      this.preaimSpawnModeOverride = overrides.preaimSpawnMode ?? null;
      this.preaimThreatLevelOverride = overrides.preaimThreatLevel ?? null;
      this.preaimCheckpointIndex =
        typeof overrides.preaimCheckpointIndex === 'number' &&
        Number.isFinite(overrides.preaimCheckpointIndex) &&
        overrides.preaimCheckpointIndex >= 0
          ? Math.floor(overrides.preaimCheckpointIndex)
          : null;
      this.preaimFocusAngleIds =
        overrides.preaimFocusAngleIds && overrides.preaimFocusAngleIds.length > 0
          ? [...overrides.preaimFocusAngleIds]
          : null;
      this.customPreaimAngles =
        overrides.customPreaimAngles && overrides.customPreaimAngles.length > 0
          ? overrides.customPreaimAngles.map((a) => ({
              calloutZh: a.calloutZh,
              calloutEn: a.calloutEn,
              stance: a.stance,
              position: [a.position[0], a.position[1], a.position[2]],
              safePos: [a.safePos[0], a.safePos[1], a.safePos[2]],
              peekPos: [a.peekPos[0], a.peekPos[1], a.peekPos[2]],
            }))
          : null;
      this.flashEnabledOverride =
        typeof overrides.flashEnabledOverride === 'boolean' ? overrides.flashEnabledOverride : null;
      this.goalRepsOverride =
        typeof overrides.goalReps === 'number' &&
        Number.isFinite(overrides.goalReps) &&
        overrides.goalReps > 0
          ? Math.floor(overrides.goalReps)
          : null;
      this.goalKillsOverride =
        typeof overrides.goalKills === 'number' &&
        Number.isFinite(overrides.goalKills) &&
        overrides.goalKills > 0
          ? Math.floor(overrides.goalKills)
          : null;
      this.customPreaimRecorderDisabled = Boolean(overrides.disableCustomPreaimRecorder);
    }
    if (this.customPreaimRecorderDisabled) this.resetPreaimRecorderDraft();

    if (this.getEffectivePreaimThreatLevel() === 'off') {
      this.preaimMaxThreatRatio = 0;
    }

    this.clearPreaimLoadStateOnRouteChange(prevRouteId);
    if (this.isPreaimCorridorMode()) {
      const nextRouteId = this.getEffectivePreaimRouteId();
      const nextSpawnMode = this.getEffectivePreaimSpawnMode();
      const nextFocusKey = this.preaimFocusAngleIds ? this.preaimFocusAngleIds.join('|') : '';
      const nextCustomKey = this.customPreaimAngles ? JSON.stringify(this.customPreaimAngles) : '';
      if (
        nextRouteId !== prevRouteId ||
        nextCustomKey !== prevCustomKey
      ) {
        this.refreshPreaimRouteAndTargets(this.phase === 'idle', false);
      } else if (
        nextSpawnMode !== prevSpawnMode ||
        this.preaimCheckpointIndex !== prevCheckpoint ||
        nextFocusKey !== prevFocusKey
      ) {
        const forIdle = this.phase === 'idle';
        this.preaimActiveAngles = [];
        this.resetPlayerTransform(forIdle);
        this.spawnPreaimRouteTargets(forIdle);
        this.applyCameraTransform(forIdle && !this.preaimRecorderDraft.active ? this.idleTimeSec : 0);
      }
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
      preaimRouteId: this.preaimRouteIdOverride,
      preaimSpawnMode: this.preaimSpawnModeOverride,
      preaimThreatLevel: this.preaimThreatLevelOverride,
      preaimCheckpointIndex: this.preaimCheckpointIndex,
      preaimFocusAngleIds: this.preaimFocusAngleIds,
      customPreaimAngles: this.customPreaimAngles,
      flashEnabledOverride: this.flashEnabledOverride,
      goalReps: this.goalRepsOverride,
      goalKills: this.goalKillsOverride,
      disableCustomPreaimRecorder: this.customPreaimRecorderDisabled,
    });
  }

  public setPreaimCheckpoint(checkpointIndex: number | null): void {
    if (this.disposed) return;
    this.preaimCheckpointIndex =
      typeof checkpointIndex === 'number' &&
      Number.isFinite(checkpointIndex) &&
      checkpointIndex >= 0
        ? Math.floor(checkpointIndex)
        : null;
    if (this.isPreaimCorridorMode()) {
      const forIdle = this.phase === 'idle';
      this.resetPlayerTransform(forIdle);
      this.spawnPreaimRouteTargets(forIdle);
      this.applyCameraTransform(forIdle && !this.preaimRecorderDraft.active ? this.idleTimeSec : 0);
    }
    this.emitHud(true);
  }

  public setPreaimFocusAngles(angleIds: readonly string[] | null): void {
    if (this.disposed) return;
    this.preaimFocusAngleIds = angleIds && angleIds.length > 0 ? [...angleIds] : null;
    this.preaimCheckpointIndex = null;
    if (this.isPreaimCorridorMode()) {
      const forIdle = this.phase === 'idle';
      this.preaimActiveAngles = [];
      this.resetPlayerTransform(forIdle);
      this.spawnPreaimRouteTargets(forIdle);
      this.applyCameraTransform(forIdle && !this.preaimRecorderDraft.active ? this.idleTimeSec : 0);
    }
    this.emitHud(true);
  }

  public setCustomPreaimAngles(angles: readonly CustomPreaimAngleInput[] | null): void {
    if (this.disposed) return;
    this.customPreaimAngles =
      angles && angles.length > 0
        ? angles.map((a) => ({
            calloutZh: a.calloutZh,
            calloutEn: a.calloutEn,
            stance: a.stance,
            position: [a.position[0], a.position[1], a.position[2]],
            safePos: [a.safePos[0], a.safePos[1], a.safePos[2]],
            peekPos: [a.peekPos[0], a.peekPos[1], a.peekPos[2]],
          }))
        : null;
    this.preaimCheckpointIndex = null;
    this.preaimFocusAngleIds = null;
    if (this.isPreaimCorridorMode()) {
      this.refreshPreaimRouteAndTargets(this.phase === 'idle', this.preaimRecorderDraft.active);
    }
    this.emitHud(true);
  }

  public recordCustomPreaimStep(step: 'bot' | 'safe' | 'peek'): CustomPreaimAngleInput | null {
    if (this.disposed || !this.isPreaimCorridorMode()) return null;
    if (this.customPreaimRecorderDisabled) return null;
    if (this.phase !== 'idle' && this.phase !== 'paused' && this.phase !== 'running') {
      return null;
    }
    // Poses taken inside the waiting shell have no meaning on the real map
    const route = this.getActivePreaimRoute();
    if (!route) return null;

    const pos: [number, number, number] = [
      round2(this.playerPos.x),
      round2(this.playerPos.y),
      round2(this.playerPos.z),
    ];

    if (step === 'bot') {
      const stance = this.isCrouched() ? 'crouch' : 'standing';
      this.preaimRecorderDraft = {
        ...this.preaimRecorderDraft,
        botPos: pos,
        stance,
      };
      this.audio.playRecorderStep('bot');
      this.emitHud(true);
      return null;
    }

    if (step === 'safe') {
      this.preaimRecorderDraft = {
        ...this.preaimRecorderDraft,
        safePos: pos,
      };
      this.audio.playRecorderStep('safe');
      this.emitHud(true);
      return null;
    }

    // step === 'peek': finalize custom angle with sensible fallbacks if botPos or safePos was skipped
    const bounds = route.arenaBounds;
    const clampX = (x: number) =>
      round2(clamp(x, bounds.xMin + PLAYER_RADIUS, bounds.xMax - PLAYER_RADIUS));
    const clampZ = (z: number) =>
      round2(clamp(z, bounds.zMin + PLAYER_RADIUS, bounds.zMax - PLAYER_RADIUS));

    const peekPos: [number, number, number] = pos;
    let botPos = this.preaimRecorderDraft.botPos;
    if (!botPos) {
      const bx = clampX(peekPos[0] - Math.sin(this.yawRad) * 7.5);
      const bz = clampZ(peekPos[2] - Math.cos(this.yawRad) * 7.5);
      const by = round2(getFloorElevationAt(route, bx, bz, peekPos[1]));
      botPos = [bx, by, bz];
    }

    let safePos = this.preaimRecorderDraft.safePos;
    if (!safePos) {
      const toBotX = botPos[0] - peekPos[0];
      const toBotZ = botPos[2] - peekPos[2];
      const len = Math.hypot(toBotX, toBotZ);
      const latX = len > 1e-4 ? -toBotZ / len : Math.cos(this.yawRad);
      const latZ = len > 1e-4 ? toBotX / len : -Math.sin(this.yawRad);
      const sx = clampX(peekPos[0] - latX * 1.15);
      const sz = clampZ(peekPos[2] - latZ * 1.15);
      const sy = round2(getFloorElevationAt(route, sx, sz, peekPos[1]));
      safePos = [sx, sy, sz];
    }

    const nextIdx = (this.customPreaimAngles?.length ?? 0) + 1;
    const created: CustomPreaimAngleInput = {
      calloutZh: `自定义架点 #${nextIdx}`,
      calloutEn: `Custom Hold #${nextIdx}`,
      stance: this.preaimRecorderDraft.stance,
      position: [botPos[0], botPos[1], botPos[2]],
      safePos: [safePos[0], safePos[1], safePos[2]],
      peekPos: [peekPos[0], peekPos[1], peekPos[2]],
    };

    this.customPreaimAngles = [...(this.customPreaimAngles ?? []), created];
    this.preaimRecorderDraft = {
      ...this.preaimRecorderDraft,
      botPos: null,
      safePos: null,
    };

    this.refreshPreaimRouteAndTargets(this.phase === 'idle', true);
    this.audio.playRecorderStep('peek');
    this.callbacks.onCustomPreaimAnglesChange?.(
      this.getEffectivePreaimRouteId(),
      [...this.customPreaimAngles],
    );
    this.emitHud(true);
    return created;
  }

  private resetPreaimRecorderDraft(): void {
    this.preaimRecorderDraft = {
      active: false,
      stance: 'standing',
      botPos: null,
      safePos: null,
    };
  }

  public togglePreaimRecorder(active?: boolean): void {
    if (this.disposed || this.customPreaimRecorderDisabled) return;
    const next = typeof active === 'boolean' ? active : !this.preaimRecorderDraft.active;
    this.preaimRecorderDraft = {
      active: next,
      stance: next ? (this.isCrouched() ? 'crouch' : 'standing') : 'standing',
      botPos: next ? (this.preaimRecorderDraft.botPos ?? null) : null,
      safePos: next ? (this.preaimRecorderDraft.safePos ?? null) : null,
    };
    if (!next && this.phase === 'idle') {
      this.clearTransientInputs();
      this.exitPointerLockSafely();
    }
    this.audio.playRecorderStep('toggle');
    this.emitHud(true);
  }

  /**
   * Non-destructive live quick-tweak update: rescales active targets, adjusts movement speeds,
   * and updates duration without exiting Pointer Lock or resetting counters.
   */
  public updateQuickTweak(quickTweak: QuickTweak): void {
    if (this.disposed) return;
    const prevSpeedMult = Math.max(0.1, this.quickTweak.speedMultiplier || 1);
    const nextSizeMult = clamp(quickTweak.sizeMultiplier || 1, QUICK_MULT_MIN, QUICK_MULT_MAX);
    const nextSpeedMult = clamp(quickTweak.speedMultiplier || 1, QUICK_MULT_MIN, QUICK_MULT_MAX);

    const prevSeed = normalizeSeedCode(this.quickTweak.seedCode);
    const nextSeed = normalizeSeedCode(quickTweak.seedCode);

    this.quickTweak = {
      sizeMultiplier: nextSizeMult,
      speedMultiplier: nextSpeedMult,
      durationSec: quickTweak.durationSec,
      forceCounterStrafe: Boolean(quickTweak.forceCounterStrafe),
      adaptiveSize: Boolean(quickTweak.adaptiveSize),
      seedCode: nextSeed || undefined,
    };

    if (!this.quickTweak.adaptiveSize) {
      this.adaptiveScale = ADAPTIVE_SCALE_DEFAULT;
    }
    if (prevSeed !== nextSeed && this.phase === 'idle') {
      this.reseedTargetRng();
    }

    const newDuration = this.getEffectiveDurationSec();
    if (this.phase === 'running' || this.phase === 'paused') {
      this.runDurationSec = Math.max(this.elapsedSec + 1, newDuration);
    } else {
      this.runDurationSec = newDuration;
    }

    const speedRatio = nextSpeedMult / prevSpeedMult;
    const sqrtSpeedRatio = Math.sqrt(Math.max(0.05, speedRatio));
    const isSchulte = this.scenario.scoringMode === 'schulte';
    const isGrid4x4 = this.getEffectiveSpawnStyle() === 'grid_4x4';
    const schulteScale = clamp(this.scenario.targetRadius * nextSizeMult, 0.45, 1.25);
    const colStep = Math.max(this.scenario.minSpacing, 1.38 * schulteScale);
    const rowStep = Math.max(this.scenario.minSpacing * 0.92, 1.28 * schulteScale);
    const schulteCenterY = Math.max(0.72 + 1.5 * rowStep, this.scenario.spawnCenterY);

    const nextSphereRadius = Math.max(SPHERE_RADIUS_MIN, this.scenario.targetRadius * nextSizeMult);
    const grid4Layout = isGrid4x4 ? this.computeGrid4x4Layout(nextSphereRadius) : null;

    for (const t of this.targets) {
      if (t.preaimAngle) continue;
      if (t.handle.shape === 'sphere') {
        const origRadius = Math.max(SPHERE_RADIUS_MIN, this.scenario.targetRadius * t.spawnSizeMult);
        t.baseRadius = nextSphereRadius;
        t.targetGroupScale = t.initialGroupScale * (nextSphereRadius / origRadius);
        if (grid4Layout && t.gridCell >= 0) {
          const row = Math.floor(t.gridCell / 4);
          const col = t.gridCell % 4;
          t.position.set(
            (col - 1.5) * grid4Layout.step,
            grid4Layout.centerY + (1.5 - row) * grid4Layout.step,
            grid4Layout.z,
          );
          t.handle.group.position.copy(t.position);
        } else {
          const minY = nextSphereRadius + (this.scenario.movement === 'parabolic' ? 0.35 : 0.45);
          if (t.position.y < minY) {
            t.position.y = minY;
            t.handle.group.position.y = minY;
          }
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
        if (this.scenario.movement === 'floating' || this.scenario.movement === 'falling') {
          t.velocity.x *= speedRatio;
          t.velocity.y *= speedRatio;
        } else if (this.scenario.movement === 'bounce') {
          t.velocity.x *= speedRatio;
        } else if (this.scenario.movement === 'parabolic') {
          t.velocity.x *= speedRatio;
          t.velocity.y *= sqrtSpeedRatio;
        }
      }
    }

    this.updateLineTraceGuide();
    this.emitHud(true);
  }

  public start(): void {
    if (this.disposed) return;
    if (this.isPreaimCorridorMode() && !this.ensurePreaimRouteReady()) return;
    this.audio.unlock();
    this.beginNewRun(false);
    this.focusCanvas();
    this.requestPointerLock();
    this.emitHud(true);
  }

  public resume(): void {
    if (this.disposed) return;
    if (this.phase !== 'paused') return;
    this.audio.unlock();
    this.clearTransientInputs();
    if (this.clickToStartWaiting || this.countdownRemaining > 0) {
      this.phase = 'countdown';
    } else {
      this.phase = 'running';
    }
    this.focusCanvas();
    this.requestPointerLock();
    this.emitHud(true);
  }

  public requestLockFromUserGesture(): void {
    if (this.disposed) return;
    this.audio.unlock();
    this.focusCanvas();
    this.requestPointerLock();
  }

  public pause(): void {
    if (this.disposed) return;
    if (this.phase !== 'running' && this.phase !== 'countdown') return;
    this.phase = 'paused';
    this.clearTransientInputs();
    this.exitPointerLockSafely();
    this.flushPendingAaRebuild();
    this.emitHud(true);
  }

  public restart(): void {
    if (this.disposed) return;
    if (this.isPreaimCorridorMode() && !this.ensurePreaimRouteReady()) return;
    this.audio.unlock();
    this.beginNewRun(false);
    this.focusCanvas();
    this.requestPointerLock();
    this.emitHud(true);
  }

  public stopToIdle(): void {
    if (this.disposed) return;
    this.heldModifierCodes.clear();
    this.exitPointerLockSafely();
    this.enterIdlePreview();
  }

  public getAudio(): AudioSynth {
    return this.audio;
  }

  public setScatterCloudVisible(visible: boolean): void {
    if (this.disposed) return;
    this.effects.setScatterVisible(visible);
    if (this.phase === 'idle' || this.phase === 'finished') {
      const showing = this.effects.isScatterVisible();
      this.targetsGroup.visible = !showing;
      if (this.phase === 'idle') {
        this.resetPlayerTransform(!showing);
        this.applyCameraTransform(showing ? 0 : this.idleTimeSec);
      }
    } else {
      this.targetsGroup.visible = true;
    }
    this.emitHud(true);
  }

  public toggleScatterCloud(): boolean {
    const next = !this.effects.isScatterVisible();
    this.setScatterCloudVisible(next);
    return this.effects.isScatterVisible();
  }

  public dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.pressedKeys.clear();
    this.heldModifierCodes.clear();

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
    this.container.removeEventListener('mousedown', this.boundContainerMouseDown);
    this.container.removeEventListener('wheel', this.boundContainerWheel);
    this.container.removeEventListener('contextmenu', this.boundContextMenu);
    window.removeEventListener('mouseup', this.boundMouseUp);
    window.removeEventListener('keydown', this.boundKeyDown);
    window.removeEventListener('keyup', this.boundKeyUp);
    window.removeEventListener('blur', this.boundWindowBlur);
    window.removeEventListener('resize', this.boundWindowResize);

    if (this.resizeObserver) {
      this.resizeObserver.disconnect();
      this.resizeObserver = null;
    }

    this.clearClickToStartOrb();
    this.clearTargets();
    this.clearActiveFlash();
    this.scene.remove(this.lineTraceMesh);
    this.lineTraceGeo.dispose();
    this.lineTraceMat.dispose();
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
    dom.tabIndex = -1;
    dom.style.outline = 'none';
    dom.style.display = 'block';
    dom.style.position = 'absolute';
    dom.style.left = '50%';
    dom.style.top = '50%';
    dom.style.transform = 'translate(-50%, -50%)';
    dom.style.userSelect = 'none';
    dom.style.touchAction = 'none';
    return renderer;
  }

  private focusCanvas(): void {
    if (this.disposed) return;
    if (typeof this.canvas.focus === 'function') {
      try {
        this.canvas.focus({ preventScroll: true });
      } catch {
        this.canvas.focus();
      }
    }
    if (typeof document !== 'undefined') {
      const active = document.activeElement as HTMLElement | null;
      if (
        active &&
        active !== this.canvas &&
        active !== document.body &&
        typeof active.blur === 'function'
      ) {
        active.blur();
      }
    }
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
    this.lastViewportW = 0;
    this.lastViewportH = 0;
    this.lastPixelRatio = 0;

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

  private isPlayerMoveAllowed(): boolean {
    if (this.isPreaimCorridorMode() && this.preaimRecorderDraft?.active) {
      return true;
    }
    return Boolean(this.scenario.allowPlayerMove || this.quickTweak.forceCounterStrafe);
  }

  private isCrouched(): boolean {
    const binds = this.settings.controls.keybinds;
    return this.settings.controls.crouchMode === 'toggle'
      ? this.crouchToggled
      : this.pressedKeys.has(binds.crouch);
  }

  private isFlashEnabled(): boolean {
    if (this.flashEnabledOverride !== null) return this.flashEnabledOverride;
    return Boolean(this.settings.flash.enabled);
  }

  private isCounterStrafeRequired(): boolean {
    return Boolean(this.scenario.requireCounterStrafe || this.quickTweak.forceCounterStrafe);
  }

  private reseedTargetRng(): void {
    const clean = normalizeSeedCode(this.quickTweak.seedCode);
    if (clean) {
      this.activeSeedCode = clean;
      this.targetRng = createSeededRng(`${clean}::${this.scenario.id}`);
    } else {
      this.activeSeedCode = null;
      this.targetRng = Math.random;
    }
  }

  private targetRandom(forIdlePreview = false): number {
    return forIdlePreview ? Math.random() : this.targetRng();
  }

  private targetRandRange(min: number, max: number, forIdlePreview = false): number {
    return seededRange(forIdlePreview ? Math.random : this.targetRng, min, max);
  }

  private shouldUseClickToStart(): boolean {
    if (!this.settings.training.clickToStart) return false;
    if (this.scenario.arena !== 'range') return false;
    if (this.scenario.detectionMode) return false;
    const mode = this.scenario.scoringMode;
    return mode === 'clicking' || mode === 'reaction' || mode === 'switching';
  }

  private spawnClickToStartOrb(): void {
    this.clearClickToStartOrb();
    const distMin = Math.max(6, this.scenario.distanceMin);
    const distMax = Math.max(distMin, this.scenario.distanceMax);
    const anchorDist = clamp((distMin + distMax) * 0.5, 8, 22);
    const sizeMult = clamp(this.quickTweak.sizeMultiplier || 1, QUICK_MULT_MIN, QUICK_MULT_MAX);
    const rawRadius =
      this.scenario.targetShape === 'sphere' ? this.scenario.targetRadius * sizeMult : 0.34;
    const orbRadius = clamp(rawRadius, 0.24, 0.52);

    const group = new THREE.Group();
    group.name = 'click-to-start-anchor';
    group.position.set(
      this.playerPos.x,
      this.playerPos.y + STAND_EYE_Y,
      this.playerPos.z - anchorDist,
    );

    const coreGeo = new THREE.SphereGeometry(orbRadius, 28, 20);
    const coreMat = new THREE.MeshStandardMaterial({
      color: '#00F5D4',
      roughness: 0.25,
      metalness: 0.12,
      emissive: '#00D4C0',
      emissiveIntensity: 0.58,
    });
    const coreMesh = new THREE.Mesh(coreGeo, coreMat);
    group.add(coreMesh);

    const haloGeo = new THREE.SphereGeometry(orbRadius * 1.24, 22, 16);
    const haloMat = new THREE.MeshBasicMaterial({
      color: '#67E8F9',
      transparent: true,
      opacity: 0.28,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const haloMesh = new THREE.Mesh(haloGeo, haloMat);
    group.add(haloMesh);

    const ringGeo = new THREE.RingGeometry(orbRadius * 1.44, orbRadius * 1.56, 36);
    const ringMat = new THREE.MeshBasicMaterial({
      color: '#5EEAD4',
      transparent: true,
      opacity: 0.72,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const ringMesh = new THREE.Mesh(ringGeo, ringMat);
    group.add(ringMesh);

    this.scene.add(group);
    group.updateMatrixWorld();

    this.anchorOrbGroup = group;
    this.anchorOrbHitMesh = coreMesh;
    this.anchorOrbHaloMesh = haloMesh;
    this.anchorOrbRingMesh = ringMesh;
    this.anchorOrbGeos = [coreGeo, haloGeo, ringGeo];
    this.anchorOrbMats = [coreMat, haloMat, ringMat];
    this.anchorPulseSec = 0;
    this.clickToStartWaiting = true;
  }

  private clearClickToStartOrb(): void {
    this.clickToStartWaiting = false;
    if (this.anchorOrbGroup) {
      this.scene.remove(this.anchorOrbGroup);
      this.anchorOrbGroup = null;
    }
    this.anchorOrbHitMesh = null;
    this.anchorOrbHaloMesh = null;
    this.anchorOrbRingMesh = null;
    for (const g of this.anchorOrbGeos) g.dispose();
    for (const m of this.anchorOrbMats) m.dispose();
    this.anchorOrbGeos = [];
    this.anchorOrbMats = [];
  }

  private tryShootClickToStartOrb(): void {
    if (!this.clickToStartWaiting || !this.anchorOrbHitMesh || !this.anchorOrbGroup) return;
    const now = performance.now();
    const weapon = this.getActiveWeapon();
    if (now - this.lastFireMs < Math.min(90, weapon.fireRateMs)) return;
    this.lastFireMs = now;

    this.applyCameraTransform(0);
    this.camera.updateMatrixWorld();

    const eye = this.getEyePosition(this.tmpEye);
    const shotDir = this.computeShotDirection(0, this.tmpShotDir);
    const muzzleWorld = this.viewmodel.getMuzzleWorldPosition(this.camera, this.tmpMuzzle);

    this.audio.playGunshot(weapon.soundProfile);
    this.viewmodel.triggerRecoil(weapon.recoilKick * 0.65, false);

    this.raycaster.set(eye, shotDir);
    this.raycaster.near = 0.05;
    this.raycaster.far = 90;
    const hits = this.raycaster.intersectObject(this.anchorOrbHitMesh, false);

    if (hits.length > 0) {
      const hitPt = hits[0].point;
      if (this.settings.training.showTracers) {
        this.effects.spawnTracer(muzzleWorld, hitPt, '#67E8F9');
      }
      if (this.settings.training.showKillParticles) {
        this.effects.spawnKillBurst(this.anchorOrbGroup.position, '#00F5D4', 14, true);
      }
      this.audio.playHit(true, false, { pan: 0, comboStreak: 1 });
      this.audio.playKill(1, { pan: 0, comboStreak: 1 });
      this.clearClickToStartOrb();
      this.resetRecoil();
      this.fireErrorNorm = 0;
      this.enterRunningPhase();
      return;
    }

    // Missed anchor orb: render tracer/decal feedback without starting clock or penalizing run shots
    const tracerEnd = this.tmpTracerEnd.copy(eye).addScaledVector(shotDir, 45);
    const envHits = this.raycaster.intersectObjects(this.sceneBuilder.getEnvironmentMeshes(), false);
    if (envHits.length > 0) {
      tracerEnd.copy(envHits[0].point);
      const normal = this.getIntersectionWorldNormal(envHits[0], shotDir, this.tmpHitNormal);
      this.effects.spawnDecal(envHits[0].point, normal, this.settings.display.missDecal);
    }
    if (this.settings.training.showTracers) {
      this.effects.spawnTracer(muzzleWorld, tracerEnd);
    }
  }

  private getEffectiveSpawnStyle(): SpawnStyle {
    const s = this.scenario.spawnStyle;
    if (s && s !== 'default') return s;
    if (this.scenario.arena === 'preaim_corridor') return 'preaim_corridor';
    if (this.scenario.arena === 'five_windows') return 'five_windows';
    if (this.scenario.arena === 'head_glitch') return 'head_glitch';
    if (this.scenario.arena === 'slope_ramp') return 'slope_ramp';
    return 'default';
  }

  private getRing360CenterZ(): number {
    // Center player inside the 48x42m range floor (z in [-29, +11]) so full 360 rings up to 18m never clip rear wall
    return this.scenario.arena === 'range' ? -9.0 : 0;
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

  private isPreaimCorridorMode(): boolean {
    return this.scenario.arena === 'preaim_corridor';
  }

  /** Geometry being played; null while the selected route's map pack is not loaded. */
  private getActivePreaimRoute(): PreaimMapRoute | null {
    return this.sceneBuilder.getActivePreaimRoute();
  }

  private getEffectivePreaimRouteId(): PreaimRouteId {
    return this.preaimRouteIdOverride ?? this.settings.training.preaimRouteId;
  }

  private getEffectivePreaimSpawnMode(): PreaimSpawnMode {
    const mode = this.preaimSpawnModeOverride ?? this.settings.training.preaimSpawnMode;
    return mode === 'random' ? 'random' : 'full';
  }

  private getEffectivePreaimThreatLevel(): PreaimThreatLevel {
    const level = this.preaimThreatLevelOverride ?? this.settings.training.preaimThreatLevel;
    if (level === 'normal' || level === 'hard' || level === 'radiant') return level;
    return 'off';
  }

  private buildEffectivePreaimRoute(): PreaimMapRoute | null {
    return resolveEffectiveLoadedPreaimRoute(
      this.getEffectivePreaimRouteId(),
      this.customPreaimAngles,
    );
  }

  /** Load progress describes one route, so it must not outlive a switch to another. */
  private clearPreaimLoadStateOnRouteChange(previousRouteId: PreaimRouteId): void {
    if (this.getEffectivePreaimRouteId() === previousRouteId) return;
    this.preaimRouteLoading = false;
    this.preaimRouteLoadError = null;
  }

  /**
   * Returns false while the selected route is not loaded. Builds its map when the pack arrived after
   * the waiting shell was shown, including through a background prefetch that nobody announced.
   */
  private ensurePreaimRouteReady(): boolean {
    const routeId = this.getEffectivePreaimRouteId();
    if (getLoadedPreaimRoute(routeId) === null) return false;
    if (this.getActivePreaimRoute()?.id !== routeId) {
      this.refreshPreaimRouteAndTargets(
        this.phase === 'idle',
        this.preaimRecorderDraft?.active ?? false,
      );
    }
    return true;
  }

  private refreshPreaimRouteAndTargets(forIdle: boolean, preservePlayer: boolean): void {
    const previousRouteId = this.getActivePreaimRoute()?.id;
    const nextRoute = this.buildEffectivePreaimRoute();
    this.preaimActiveAngles = [];
    this.preaimClearedAngleIds.clear();
    this.preaimActiveWaypointIdx = 0;
    this.preaimReachedWaypointIdx = 0;
    this.preaimLastSplitError = null;
    this.preaimOverPeekHoldSec = 0;
    this.preaimOverPeekFlagged = false;
    this.preaimOverPeekCount = 0;
    this.preaimOverPeekSoundPlayed = false;
    this.preaimOverPeekAngleIds = [];
    this.preaimMaxThreatRatio = 0;
    this.sceneBuilder.setPreaimRoute(
      nextRoute,
      this.renderScene,
      nextRoute ? this.buildPreaimTeachingOptions(nextRoute) : undefined,
    );
    this.updateSkyColor();
    if (!nextRoute && this.phase !== 'idle' && this.phase !== 'finished') {
      // A run cannot continue, or be scored, without the geometry of its route
      this.stopToIdle();
      return;
    }
    // A pose is only meaningful on the map it was taken on
    const keepPlayer = preservePlayer && nextRoute !== null && nextRoute.id === previousRouteId;
    if (!keepPlayer) {
      this.resetPlayerTransform(forIdle);
    }
    this.spawnPreaimRouteTargets(forIdle, keepPlayer);
    this.applyCameraTransform(forIdle && !this.preaimRecorderDraft.active ? this.idleTimeSec : 0);
  }

  private teleportPlayerToAngleSafePos(route: PreaimMapRoute, angle: PreaimDefenderAngle): void {
    const [sx, sy, sz] = angle.safePos;
    const floorY = getFloorElevationAt(route, sx, sz, sy);
    this.playerPos.set(sx, floorY, sz);
    let dx = angle.position[0] - angle.peekPos[0];
    let dz = angle.position[2] - angle.peekPos[2];
    if (Math.hypot(dx, dz) < 0.05) {
      dx = angle.peekPos[0] - sx;
      dz = angle.peekPos[2] - sz;
    }
    if (Math.hypot(dx, dz) > 0.01) {
      this.yawRad = Math.atan2(-dx, -dz);
    }
    this.pitchRad = 0;
    this.playerVel.set(0, 0, 0);
    this.playerGrounded = true;
    this.currentEyeY = STAND_EYE_Y;
  }

  private ensurePreaimRunAngleStat(angle: PreaimDefenderAngle): PreaimAngleRunStat {
    let stat = this.preaimRunAngleStats.get(angle.id);
    if (!stat) {
      stat = {
        angle,
        cleared: false,
        errorSumDeg: 0,
        yawErrorSumDeg: 0,
        pitchErrorSumDeg: 0,
        errorSamples: 0,
        exposureMsSum: 0,
        exposureSamples: 0,
        liveExposedSec: 0,
        overPeeked: false,
        counterFired: 0,
      };
      this.preaimRunAngleStats.set(angle.id, stat);
    } else {
      stat.angle = angle;
    }
    return stat;
  }

  private buildPreaimAnglesTelemetry(): PreaimAngleTelemetry[] {
    const entries = Array.from(this.preaimRunAngleStats.values()).sort(
      (a, b) => a.angle.order - b.angle.order,
    );
    return entries.map((st) => ({
      angleId: st.angle.id,
      order: st.angle.order,
      calloutZh: st.angle.calloutZh,
      calloutEn: st.angle.calloutEn,
      cleared: st.cleared,
      errorDeg: st.errorSamples > 0 ? round1(st.errorSumDeg / st.errorSamples) : null,
      yawErrorDeg: st.errorSamples > 0 ? round1(st.yawErrorSumDeg / st.errorSamples) : null,
      pitchErrorDeg: st.errorSamples > 0 ? round1(st.pitchErrorSumDeg / st.errorSamples) : null,
      exposureMs:
        st.exposureSamples > 0
          ? Math.round(st.exposureMsSum / st.exposureSamples)
          : st.liveExposedSec > 0
            ? Math.round(st.liveExposedSec * 1000)
            : null,
      overPeeked: st.overPeeked,
      counterFired: st.counterFired,
    }));
  }

  private getActivePreaimAngles(
    route: PreaimMapRoute | null = this.getActivePreaimRoute(),
  ): readonly PreaimDefenderAngle[] {
    if (!route) return [];
    if (
      this.preaimActiveAngles.length > 0 &&
      route.angles.some((a) => a.id === this.preaimActiveAngles[0].id)
    ) {
      return this.preaimActiveAngles;
    }
    return route.angles;
  }

  private buildPreaimTeachingOptions(route: PreaimMapRoute): {
    teachingMode: boolean;
    activeWaypointIdx: number;
    nextAngleId: string | null;
    activeAngleIds: string[];
    clearedAngleIds: ReadonlySet<string>;
    language: AppSettings['display']['language'];
  } {
    const activeAngles = this.getActivePreaimAngles(route);
    const nextAngle = activeAngles.find((a) => !this.preaimClearedAngleIds.has(a.id)) ?? null;
    const wpIdx = nextAngle
      ? Math.max(this.preaimActiveWaypointIdx, nextAngle.waypointIndex)
      : Math.max(0, route.waypoints.length - 1);
    return {
      teachingMode: Boolean(this.settings.training.preaimTeachingMode),
      activeWaypointIdx: wpIdx,
      nextAngleId: nextAngle ? nextAngle.id : null,
      activeAngleIds: activeAngles.map((a) => a.id),
      clearedAngleIds: this.preaimClearedAngleIds,
      language: this.settings.display.language,
    };
  }

  private syncPreaimTeachingState(): void {
    const route = this.isPreaimCorridorMode() ? this.getActivePreaimRoute() : null;
    if (!route) return;
    this.sceneBuilder.updatePreaimTeachingState(this.buildPreaimTeachingOptions(route));
  }

  private recordPreaimDecomposition(
    eye: THREE.Vector3,
    yawRad: number,
    pitchRad: number,
    targetHeadPos: { x: number; y: number; z: number },
    now?: number,
    angle?: PreaimDefenderAngle,
  ): void {
    const decomp = decomposePreaimError(eye, yawRad, pitchRad, targetHeadPos);
    const totalRounded = Math.round(decomp.totalDeg * 10) / 10;
    this.preaimLastSplitError = {
      totalDeg: totalRounded,
      horizDeg: Math.round(decomp.horizDeg * 10) / 10,
      vertDeg: Math.round(decomp.vertDeg * 10) / 10,
    };
    this.preaimLastErrorDeg = totalRounded;
    this.preaimErrorTimerSec = PREAIM_BADGE_DURATION_SEC;
    this.tracker.recordPreaimError(decomp.totalDeg);
    if (angle && this.phase === 'running') {
      const stat = this.ensurePreaimRunAngleStat(angle);
      stat.errorSumDeg += decomp.totalDeg;
      stat.yawErrorSumDeg += decomp.horizDeg;
      stat.pitchErrorSumDeg += decomp.vertDeg;
      stat.errorSamples += 1;
    }
    this.emitHud(true, now);
  }

  private applyArenaAndSky(): void {
    if (this.isPreaimCorridorMode()) {
      const route = this.buildEffectivePreaimRoute();
      this.preaimActiveAngles = [];
      this.preaimClearedAngleIds.clear();
      this.preaimActiveWaypointIdx = 0;
      this.preaimReachedWaypointIdx = 0;
      this.sceneBuilder.configurePreaimRoute(
        route,
        route ? this.buildPreaimTeachingOptions(route) : undefined,
      );
    }
    this.sceneBuilder.setArena(
      this.scenario.arena,
      this.renderScene,
      this.scenario.combatMechanic,
    );
    this.updateIsoShieldForIdle();
    this.updateSkyColor();
  }

  private updateSkyColor(): void {
    // Mutate in place: a new Fog object makes three.js re-resolve the program of every fogged material
    this.skyColor.set(this.sceneBuilder.getSkyColorHex(this.renderScene));
    // Subtle distance fog adds spatial depth without reducing target contrast
    const route = this.isPreaimCorridorMode() ? this.getActivePreaimRoute() : null;
    const biome = route ? PREAIM_BIOMES[route.mapId] : null;
    this.skyFog.color.set(biome?.fogHex ?? this.skyColor);
    this.skyFog.near = biome?.fogNear ?? 26;
    this.skyFog.far = biome?.fogFar ?? (this.scenario.arena === 'iso_duel' ? 62 : 76);
  }

  private applySceneStyleToTargets(): void {
    const hitColor = this.getEffectiveHitColor();
    for (const t of this.targets) {
      t.handle.updateSceneStyle(this.renderScene);
      if (t.colorOverrideHex !== null) {
        t.handle.setColorOverride?.(t.colorOverrideHex);
      } else if (t.hitFlash > 0) {
        t.handle.setHitFlash(t.hitFlash, hitColor, this.renderScene.targetColor);
      }
    }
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
    const spawnStyle = this.getEffectiveSpawnStyle();
    const route = this.isPreaimCorridorMode() ? this.getActivePreaimRoute() : null;
    if (route) {
      const [sx, sy, sz, syawRad] = route.playerSpawn;
      const floorY = getFloorElevationAt(route, sx, sz, sy);
      this.playerPos.set(sx, floorY, sz);
      this.yawRad = syawRad;
      this.pitchRad = 0;
    } else if (spawnStyle === 'ring_360') {
      this.playerPos.set(0, 0, this.getRing360CenterZ());
      this.yawRad = 0;
      this.pitchRad = 0;
    } else if (forIdlePreview && this.scenario.arena === 'peek_corner') {
      this.playerPos.set(0, 0, 0);
      this.yawRad = -0.04;
      this.pitchRad = 0;
    } else {
      this.playerPos.set(0, 0, 0);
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
    this.preaimLastSplitError = null;
    this.preaimClearedAngleIds.clear();
    this.preaimActiveWaypointIdx = 0;
    this.preaimReachedWaypointIdx = 0;
    this.preaimRepsCompleted = 0;
    this.preaimOverPeekHoldSec = 0;
    this.preaimOverPeekFlagged = false;
    this.preaimOverPeekCount = 0;
    this.preaimOverPeekSoundPlayed = false;
    this.preaimOverPeekAngleIds = [];
    this.preaimMaxThreatRatio = 0;
    this.preaimCounterFireCount = 0;
    this.preaimCounterFireSeq = 0;
    this.preaimCounterFireAngle = null;
    this.preaimRunAngleStats.clear();
    this.lastSprayTransferKillMs = null;
    this.earlyFireByMs = null;
    this.earlyFireTimerSec = 0;
    this.adaptiveScale = ADAPTIVE_SCALE_DEFAULT;
    this.smoothAdaptiveScale = ADAPTIVE_SCALE_DEFAULT;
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
    this.lastKilledGridCell = -1;
    this.lastWindowIndex = -1;
    this.lastKilledPos = null;
    this.decisionPhase = 'cue';
    this.decisionCueColor = DECISION_COLOR_RED;
    this.lineTraceAnchor.set(0, this.scenario.spawnCenterY, -Math.max(6, this.scenario.distanceMin));
    this.lineTraceMesh.visible = false;
    this.hitMarker = { kind: 'none', seq: this.hitMarker.seq };
    this.resetRecoil();

    this.clearActiveFlash();
    this.blindAlpha = 0;
    this.blindHoldSec = 0;
    this.lastBlindTintHex = this.settings.flash.darkFlash ? '#090C10' : '#FFFFFF';
    this.flashWarningDir = null;
    this.flashWarningLabel = null;
    this.flashWarningColorHex = null;
    this.flashFeedbackText = null;
    this.flashFeedbackTimerSec = 0;
    this.flashesDodged = 0;
    this.flashesTotal = 0;
    this.lastFlashSide = 1;
    this.chaosForcedSide = null;
    this.lastFlashWasChaosDouble = false;
    this.scheduleNextFlash(true);

    this.tracker.reset(this.getEffectiveYawDeg(), this.getEffectivePitchDeg());
  }

  private enterIdlePreview(): void {
    this.phase = 'idle';
    this.countdownRemaining = 0;
    this.lastCountdownInt = 0;
    this.clearClickToStartOrb();
    this.clearTransientInputs();
    this.effects.clear();
    this.clearTargets();
    const inspectingScatter = this.effects.isScatterVisible();
    this.resetPlayerTransform(!inspectingScatter);
    this.resetCounters();
    this.zoomLevel = 1;
    this.smoothZoom = 1;
    this.recomputeMouseScale();
    this.updateIsoShieldForIdle();
    this.updateCameraProjection();
    this.flushPendingAaRebuild();

    // Populate attractive live idle preview targets for the selected scenario
    this.spawnIdlePreviewTargets();
    this.targetsGroup.visible = !inspectingScatter;
    this.applyCameraTransform(0);
    this.emitHud(true);
  }

  private beginNewRun(emitHudNow = true): void {
    this.clearClickToStartOrb();
    this.clearTransientInputs();
    this.effects.clear();
    this.effects.clearScatter();
    this.targetsGroup.visible = true;
    this.clearTargets();
    this.activeSlot = 'primary';
    this.lastSlot = 'melee';
    this.zoomLevel = 1;
    this.smoothZoom = 1;
    this.syncWeaponViewmodel();
    this.recomputeMouseScale();
    this.resetPlayerTransform(false);
    this.resetCounters();
    this.reseedTargetRng();
    if (this.isPreaimCorridorMode()) {
      this.syncPreaimTeachingState();
    }

    const cd = Math.max(0, Math.round(this.settings.training.countdownSec));
    if (this.scenario.arena === 'iso_duel') {
      // Raise player shield during countdown in attack mode, keep lowered in stationary defense
      this.setIsoPlayerShield(!this.scenario.allowPlayerMove, this.scenario.allowPlayerMove);
    }

    if (this.shouldUseClickToStart()) {
      this.phase = 'countdown';
      this.countdownRemaining = 0;
      this.lastCountdownInt = 0;
      this.spawnClickToStartOrb();
    } else if (cd > 0) {
      this.phase = 'countdown';
      this.countdownRemaining = cd;
      this.lastCountdownInt = cd;
      this.audio.playCountdown(false);
      // Pre-populate static preview targets softly for Schulte/static clicking so player sees layout
      if (
        this.scenario.scoringMode === 'clicking' &&
        this.scenario.spawnDelayMaxMs === 0 &&
        !this.scenario.growAndPop &&
        !this.scenario.detectionMode &&
        !this.scenario.decisionMode
      ) {
        this.spawnInitialRunTargets(false);
      }
    } else {
      this.enterRunningPhase(emitHudNow);
    }

    this.updateCameraProjection();
    this.applyCameraTransform(0);
    if (emitHudNow) {
      this.emitHud(true);
    }
  }

  private enterRunningPhase(emitHudNow = true): void {
    this.clearClickToStartOrb();
    this.phase = 'running';
    this.countdownRemaining = 0;
    this.lastCountdownInt = 0;
    this.elapsedSec = 0;
    if (
      this.settings.controls.adsMode === 'hold' &&
      this.rmbDown &&
      this.activeSlot === 'primary'
    ) {
      const activeWeapon = this.getActiveWeapon();
      if (activeWeapon.adsZoom > 1 && this.zoomLevel <= 1.01) {
        this.zoomLevel = activeWeapon.adsZoom;
        this.recomputeMouseScale();
      }
    }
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
    if (emitHudNow) {
      this.emitHud(true);
    }
  }

  private finishRun(earlyClearBonus = 0): void {
    if (this.phase === 'finished') return;
    this.phase = 'finished';
    this.score = Math.max(0, this.score + earlyClearBonus);
    this.clearTransientInputs();
    this.resetRecoil();
    this.clearActiveFlash();
    this.lineTraceMesh.visible = false;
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
    this.rmbDown = false;
    const nextZoom = resolveScopeReleaseZoom(this.zoomLevel, this.settings.controls.adsMode);
    if (nextZoom !== this.zoomLevel) {
      this.zoomLevel = nextZoom;
      this.recomputeMouseScale();
    }
  }

  // =========================================================================
  // Pointer Lock & High-Polling-Rate Input Handlers
  // =========================================================================

  private clearPointerLockWatchdog(): void {
    if (this.pointerLockWatchdogTimer !== null) {
      clearTimeout(this.pointerLockWatchdogTimer);
      this.pointerLockWatchdogTimer = null;
    }
  }

  private armPointerLockWatchdog(reqId: number): void {
    this.clearPointerLockWatchdog();
    if (this.disposed || isAutomatedBrowser()) return;
    this.pointerLockWatchdogTimer = setTimeout(() => {
      this.pointerLockWatchdogTimer = null;
      if (this.disposed || reqId !== this.pointerLockRequestId) return;
      if (this.pointerLockStatus !== 'pending') return;
      if (typeof document !== 'undefined' && document.pointerLockElement === this.canvas) {
        this.markPointerLocked(this.pointerLockPendingRaw);
        return;
      }
      this.handleUnfulfilledPointerLock(reqId);
    }, POINTER_LOCK_WATCHDOG_MS);
  }

  private handleUnfulfilledPointerLock(reqId: number): void {
    if (this.disposed || reqId !== this.pointerLockRequestId) return;
    if (typeof document !== 'undefined' && document.pointerLockElement === this.canvas) return;
    this.clearPointerLockWatchdog();
    this.rawInputActive = false;
    this.pointerLockPendingRaw = false;
    this.pointerLockRawIsPromise = false;
    this.pointerLockPlainIsPromise = false;
    this.pointerLocked = false;
    this.pointerLockStatus = isAutomatedBrowser() ? 'pending' : 'unlocked';
    this.emitHud(true);
  }

  private requestPointerLock(): void {
    if (this.disposed || typeof document === 'undefined') return;
    if (document.pointerLockElement === this.canvas) {
      this.clearPointerLockWatchdog();
      this.pointerLocked = true;
      this.pointerLockStatus = this.rawInputActive ? 'locked_raw' : 'locked_browser';
      return;
    }

    const reqId = ++this.pointerLockRequestId;
    this.clearPointerLockWatchdog();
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
    this.armPointerLockWatchdog(reqId);

    if (this.settings.game.useRawInput && !this.rawInputUnsupported) {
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
              } else if (!isAutomatedBrowser()) {
                this.handleUnfulfilledPointerLock(reqId);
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
              if (
                errName === 'SecurityError' ||
                errName === 'NotAllowedError' ||
                errName === 'AbortError'
              ) {
                this.handleExplicitPointerLockReject(reqId);
                return;
              }
              if (errName === 'NotSupportedError' || errName === 'TypeError') {
                // Remember unsupported raw input so subsequent clicks invoke plain lock synchronously in the user gesture
                this.rawInputUnsupported = true;
              }
              // Fall back to standard browser pointer lock (e.g., NotSupportedError on macOS/RDP/mouse filter drivers)
              this.requestPlainPointerLock(reqId);
            });
        }
      } catch {
        this.rawInputUnsupported = true;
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
            } else if (!isAutomatedBrowser()) {
              this.handleUnfulfilledPointerLock(reqId);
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
    this.clearPointerLockWatchdog();
    const wasLocked = this.pointerLocked;
    this.pointerLocked = true;
    this.rawInputActive = isRaw;
    this.pointerLockStatus = isRaw ? 'locked_raw' : 'locked_browser';
    if (!wasLocked) {
      // Always arm initial 45ms spike protection regardless of Promise vs pointerlockchange ordering
      this.lockAcquiredAtMs = performance.now();
      this.lastPointerRawTs = -Infinity;
    }
    this.emitHud(true);
  }

  private handleExplicitPointerLockReject(reqId: number): void {
    if (this.disposed || reqId !== this.pointerLockRequestId) return;
    if (document.pointerLockElement === this.canvas) return;
    this.clearPointerLockWatchdog();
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
      this.clearTransientInputs();
    }
    this.emitHud(true);
  }

  private exitPointerLockSafely(): void {
    this.pointerLockRequestId += 1;
    this.clearPointerLockWatchdog();
    this.pointerLockPendingRaw = false;
    this.pointerLockRawIsPromise = false;
    this.pointerLockPlainIsPromise = false;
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
      this.clearPointerLockWatchdog();
      this.rawInputActive = false;
      this.pointerLockPendingRaw = false;
      this.pointerLockRawIsPromise = false;
      this.pointerLockPlainIsPromise = false;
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
    const recorderFreeRoam =
      this.phase === 'idle' && this.isPreaimCorridorMode() && this.preaimRecorderDraft.active;
    if (this.phase !== 'running' && this.phase !== 'countdown' && !recorderFreeRoam) return;
    const pe = e as PointerEvent;
    if (pe.pointerType && pe.pointerType !== 'mouse') return;

    const now = performance.now();
    this.lastPointerRawTs = now;
    this.consumeMouseEvent(pe, now);
  }

  private handleMouseMove(e: MouseEvent): void {
    if (this.disposed || !this.pointerLocked) return;
    const recorderFreeRoam =
      this.phase === 'idle' && this.isPreaimCorridorMode() && this.preaimRecorderDraft.active;
    if (this.phase !== 'running' && this.phase !== 'countdown' && !recorderFreeRoam) return;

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

    if (
      this.phase === 'idle' &&
      this.isPreaimCorridorMode() &&
      this.preaimRecorderDraft.active
    ) {
      this.audio.unlock();
      if (!this.pointerLocked && e.button === 0) {
        this.requestPointerLock();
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
      if (this.phase === 'countdown' && this.clickToStartWaiting) {
        this.tryShootClickToStartOrb();
        return;
      }
      if (this.phase === 'running' && (this.scenario.scoringMode !== 'tracking' || this.activeSlot === 'melee')) {
        this.tryFire(true);
      }
    } else if (e.button === 2) {
      e.preventDefault();
      this.rmbDown = true;
      if (this.phase === 'running' || (this.phase === 'countdown' && this.clickToStartWaiting)) {
        this.handleAdsPress();
      }
    }
  }

  private handleMouseUp(e: MouseEvent): void {
    if (this.disposed) return;
    if (e.button === 0) {
      this.lmbDown = false;
    } else if (e.button === 2) {
      this.rmbDown = false;
      const nextZoom = resolveScopeReleaseZoom(this.zoomLevel, this.settings.controls.adsMode);
      if (nextZoom !== this.zoomLevel) {
        this.zoomLevel = nextZoom;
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

  private trackHeldModifiers(e: KeyboardEvent): void {
    // A key released while another window had the focus never reports its keyup here.
    for (const [family, held] of [
      ['Control', e.ctrlKey],
      ['Alt', e.altKey],
      ['Meta', e.metaKey],
    ] as const) {
      if (held) continue;
      this.heldModifierCodes.delete(`${family}Left`);
      this.heldModifierCodes.delete(`${family}Right`);
    }
    if (/^(?:Control|Alt|Meta)(?:Left|Right)$/.test(e.code)) this.heldModifierCodes.add(e.code);
  }

  private handleKeyDown(e: KeyboardEvent): void {
    if (this.disposed) return;
    this.trackHeldModifiers(e);
    if (isEditableTarget(e.target)) return;

    const binds = this.settings.controls.keybinds;
    const code = e.code;
    const dialogOpen =
      typeof document !== 'undefined' && Boolean(document.querySelector('[role="dialog"]'));

    const recorderFreeRoam =
      this.phase === 'idle' && this.isPreaimCorridorMode() && this.preaimRecorderDraft.active;
    const inLiveInputPhase =
      this.phase === 'running' || this.phase === 'countdown' || recorderFreeRoam;

    // Ctrl is the default crouch key, so Ctrl+R in a live run must never reload the page: neither
    // while it auto-repeats nor when Restart is bound to another key.
    if (
      (this.phase === 'running' || this.phase === 'countdown') &&
      code === 'KeyR' &&
      (e.ctrlKey || e.metaKey)
    ) {
      e.preventDefault();
    }

    // Ctrl/Cmd/Alt chords belong to the shell and the browser. A held modifier is gameplay input only
    // when it is the pressed bind itself or, while the player can move, one of the movement binds.
    // Only that exact physical key counts: crouching with the left Ctrl does not free the right one.
    const movementBinds = inLiveInputPhase
      ? [binds.forward, binds.backward, binds.left, binds.right, binds.walk, binds.crouch, binds.jump]
      : [];
    const isExternalChord = (bind = ''): boolean => {
      const isExternal = (held: boolean, modifier: 'Control' | 'Meta' | 'Alt'): boolean => {
        if (!held) return false;
        const codes = [`${modifier}Left`, `${modifier}Right`].filter((c) =>
          this.heldModifierCodes.has(c),
        );
        // No known key: it went down while the engine was not listening, so it is not crouching either.
        return codes.length === 0 || codes.some((c) => c !== bind && !movementBinds.includes(c));
      };
      return (
        isExternal(e.ctrlKey, 'Control') ||
        isExternal(e.metaKey, 'Meta') ||
        isExternal(e.altKey, 'Alt')
      );
    };

    // Quick restart shortcut (R)
    if (code === binds.restart && !e.repeat && !isExternalChord(binds.restart)) {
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

    // Custom Pre-Aim Recorder shortcuts ([B] bot -> [N] safe -> [M] peek) in idle / paused / running
    if (
      this.isPreaimCorridorMode() &&
      !this.customPreaimRecorderDisabled &&
      !isExternalChord() &&
      !e.repeat &&
      !dialogOpen &&
      (this.phase === 'idle' || this.phase === 'paused' || this.phase === 'running')
    ) {
      if (code === 'KeyB') {
        e.preventDefault();
        this.recordCustomPreaimStep('bot');
        return;
      }
      if (code === 'KeyN') {
        e.preventDefault();
        this.recordCustomPreaimStep('safe');
        return;
      }
      if (code === 'KeyM') {
        e.preventDefault();
        this.recordCustomPreaimStep('peek');
        return;
      }
    }

    if (
      (code === 'Escape' || e.key === 'Escape') &&
      !e.repeat &&
      !dialogOpen &&
      (this.phase === 'running' || this.phase === 'countdown') &&
      !this.pointerLocked
    ) {
      e.preventDefault();
      this.pause();
      return;
    }

    if (!inLiveInputPhase) return;

    if (!dialogOpen && (code === 'Enter' || code === 'NumpadEnter' || code === 'Space')) {
      e.preventDefault();
    }

    if (
      this.phase === 'countdown' &&
      this.clickToStartWaiting &&
      (this.pointerLocked || isAutomatedBrowser()) &&
      code === 'Space' &&
      !e.repeat &&
      !isExternalChord('Space')
    ) {
      e.preventDefault();
      this.clearClickToStartOrb();
      this.enterRunningPhase();
      return;
    }

    if (code === binds.jump) {
      e.preventDefault();
      if (
        (this.phase === 'running' || recorderFreeRoam) &&
        this.isPlayerMoveAllowed() &&
        this.playerGrounded &&
        !e.repeat
      ) {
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

      if (this.phase === 'running' && !isExternalChord(code)) {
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
    this.heldModifierCodes.delete(e.code);
    this.pressedKeys.delete(e.code);
  }

  private handleWindowBlur(): void {
    this.heldModifierCodes.clear();
    this.clearTransientInputs();
    if (
      !isAutomatedBrowser() &&
      this.pointerLocked &&
      typeof document !== 'undefined' &&
      document.pointerLockElement !== this.canvas
    ) {
      this.handlePointerLockChange();
    }
  }

  private handleAdsPress(): void {
    if (this.activeSlot !== 'primary') return;
    const weapon = this.getActiveWeapon();
    if (weapon.adsZoom <= 1) return;

    const nextZoom = resolveScopePressZoom(
      this.zoomLevel,
      this.settings.controls.adsMode,
      weapon.adsZoom,
      weapon.secondaryZoom,
    );
    if (nextZoom !== this.zoomLevel) {
      this.zoomLevel = nextZoom;
      this.recomputeMouseScale();
      this.emitHud(true);
    }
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
    this.audio.playWeaponSwitch(this.settings.display.meleeStyle);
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
      // Both setters reallocate and clear the drawing buffer, so skip them when nothing changed
      const targetPixelRatio = dpr * renderScale;
      if (Math.abs(targetPixelRatio - this.lastPixelRatio) > 1e-4) {
        this.renderer.setPixelRatio(targetPixelRatio);
        this.lastPixelRatio = targetPixelRatio;
      }
      const w = stretched ? Math.max(1, Math.round(cssH * targetAspect)) : cssW;
      const h = cssH;
      if (w !== this.lastViewportW || h !== this.lastViewportH) {
        this.renderer.setSize(w, h, false);
        this.lastViewportW = w;
        this.lastViewportH = h;
      }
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
    } else {
      this.scene.updateMatrixWorld();
    }

    if (now - this.lastHudEmitTs >= HUD_EMIT_INTERVAL_MS) {
      this.emitHud(false, now);
    }
  };

  private stepSimulation(dt: number, wallDt: number, now: number): void {
    this.idleTimeSec += dt;
    this.sceneBuilder.update(dt, this.idleTimeSec);
    this.effects.update(dt);

    // Smooth live quick-tweak & adaptive target rescaling across all phases (idle/running/paused)
    const targetAdaptive = this.quickTweak.adaptiveSize ? this.adaptiveScale : ADAPTIVE_SCALE_DEFAULT;
    this.smoothAdaptiveScale += (targetAdaptive - this.smoothAdaptiveScale) * (1 - Math.exp(-12 * dt));
    if (Math.abs(targetAdaptive - this.smoothAdaptiveScale) < 0.0005) {
      this.smoothAdaptiveScale = targetAdaptive;
    }

    const scaleLerp = 1 - Math.exp(-18 * dt);
    for (let i = 0; i < this.targets.length; i++) {
      const t = this.targets[i];
      const diff = t.targetGroupScale - t.smoothQuickScale;
      if (Math.abs(diff) > 0.001) {
        t.smoothQuickScale += diff * scaleLerp;
      } else if (t.smoothQuickScale !== t.targetGroupScale) {
        t.smoothQuickScale = t.targetGroupScale;
      }
      const effAdaptive =
        t.handle.shape === 'grid_number' || t.preaimAngle !== undefined
          ? 1
          : this.smoothAdaptiveScale;
      const combined = Math.max(0.05, t.smoothQuickScale * t.dynamicScaleFactor * effAdaptive);
      if (Math.abs(t.handle.group.scale.x - combined) > 0.0005) {
        t.handle.group.scale.setScalar(combined);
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
      if (this.isPreaimCorridorMode() && this.preaimRecorderDraft.active) {
        const strafeSign = this.updatePlayerMovement(dt);
        const horizSpeed = Math.hypot(this.playerVel.x, this.playerVel.z);
        this.applyCameraTransform(0);
        this.viewmodel.update(dt, {
          speedNorm: clamp(horizSpeed / 5.4, 0, 1),
          strafeSign,
          grounded: this.playerGrounded,
          isAds: false,
          isScopedSniper: false,
          showViewmodel: this.settings.display.showViewmodel,
          leftHanded: this.settings.display.leftHanded,
        });
        return;
      }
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

    if (
      !isAutomatedBrowser() &&
      this.pointerLocked &&
      typeof document !== 'undefined' &&
      document.pointerLockElement !== this.canvas
    ) {
      this.handlePointerLockChange();
    }

    if (this.phase === 'countdown') {
      if (this.clickToStartWaiting) {
        this.anchorPulseSec += dt;
        const pulse = 1 + 0.09 * Math.sin(this.anchorPulseSec * 4.2);
        if (this.anchorOrbHaloMesh) {
          this.anchorOrbHaloMesh.scale.setScalar(pulse);
        }
        if (this.anchorOrbRingMesh) {
          this.anchorOrbRingMesh.scale.setScalar(1 + 0.05 * Math.cos(this.anchorPulseSec * 3.1));
        }
      } else if (this.pointerLocked || isAutomatedBrowser()) {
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
      const isCountdownScoped = this.activeSlot === 'primary' && this.zoomLevel > 1.01;
      this.viewmodel.update(dt, {
        speedNorm: 0,
        strafeSign: 0,
        grounded: true,
        isAds: isCountdownScoped,
        isScopedSniper: isCountdownScoped && activeWeapon.isSniper,
        showViewmodel: this.settings.display.showViewmodel,
        leftHanded: this.settings.display.leftHanded,
      });
      return;
    }

    if (this.phase !== 'running') {
      this.applyCameraTransform(0);
      return;
    }

    if (!this.pointerLocked && !isAutomatedBrowser()) {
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

    // Auto-clear counter-strafe early-fire micro-hint
    if (this.earlyFireTimerSec > 0) {
      this.earlyFireTimerSec -= wallDt;
      if (this.earlyFireTimerSec <= 0) {
        this.earlyFireTimerSec = 0;
        this.earlyFireByMs = null;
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
        const [spawnReq] = this.pendingSpawns.splice(i, 1);
        this.fulfillPendingSpawn(spawnReq);
      }
    }

    // Update target movement, multi-probe peek occlusion, preaim measurement, and despawn timers
    this.updateActiveTargets(dt, now);
    if (this.isPreaimCorridorMode()) {
      this.updatePreaimCorridorFrame(dt, now);
    }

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
    if (this.phase === 'idle' && !this.effects.isScatterVisible()) {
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

    const moveAllowed = this.isPlayerMoveAllowed();
    const crouched =
      moveAllowed &&
      (this.settings.controls.crouchMode === 'toggle'
        ? this.crouchToggled
        : this.pressedKeys.has(binds.crouch));

    const targetEyeY = crouched ? CROUCH_EYE_Y : STAND_EYE_Y;
    this.currentEyeY += (targetEyeY - this.currentEyeY) * (1 - Math.exp(-15 * dt));

    const preaimRoute = this.isPreaimCorridorMode() ? this.getActivePreaimRoute() : null;
    if (!moveAllowed) {
      this.playerVel.set(0, 0, 0);
      this.playerPos.y = preaimRoute
        ? getFloorElevationAt(preaimRoute, this.playerPos.x, this.playerPos.z, this.playerPos.y)
        : 0;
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
      let airAccel = 12;
      if (!this.playerGrounded && Math.hypot(this.playerVel.x, this.playerVel.z) < 2.2 && this.isPreaimCorridorMode()) {
        const probeX = this.playerPos.x + wishX * 0.28;
        const probeZ = this.playerPos.z + wishZ * 0.28;
        const coverBoxes = this.sceneBuilder.getCoverBoxes(false);
        for (let i = 0; i < coverBoxes.length; i++) {
          const cb = coverBoxes[i];
          if (
            cb.walkableTop &&
            cb.max.y > this.playerPos.y - 0.05 &&
            cb.max.y <= this.playerPos.y + 1.45 &&
            coverFootprintDistance(cb, probeX, probeZ) < PLAYER_RADIUS + 0.18
          ) {
            airAccel = 26;
            break;
          }
        }
      }
      // Snappier acceleration when counter-strafing on ground, plus responsive crate-ledge step-in near walkable crate rims
      const accel = this.playerGrounded ? (dot < -0.2 ? 68 : 42) : airAccel;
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

    if (preaimRoute && this.playerPos.y < minWalkableFloorY(preaimRoute) - 2.5) {
      const [x, y, z] = preaimRoute.waypoints[this.preaimReachedWaypointIdx]?.position ?? preaimRoute.playerSpawn;
      this.playerPos.set(x, y, z);
      this.playerVel.set(0, 0, 0);
      this.playerGrounded = true;
    }
    const previousX = this.playerPos.x, previousZ = this.playerPos.z;
    this.playerPos.x += this.playerVel.x * dt;
    this.playerPos.z += this.playerVel.z * dt;

    // Arena boundary clamp keeping player inside the tactical engagement zone
    const isRing360 = this.getEffectiveSpawnStyle() === 'ring_360';
    let xMin = -11.5;
    let xMax = 11.5;
    let zMin = -6.2;
    let zMax = 4.6;
    if (preaimRoute) {
      xMin = preaimRoute.arenaBounds.xMin + PLAYER_RADIUS;
      xMax = preaimRoute.arenaBounds.xMax - PLAYER_RADIUS;
      zMin = preaimRoute.arenaBounds.zMin + PLAYER_RADIUS;
      zMax = preaimRoute.arenaBounds.zMax - PLAYER_RADIUS;
    } else if (isRing360) {
      const centerZ = this.getRing360CenterZ();
      const maxOffset = clamp(this.scenario.distanceMin - 4.5, 2.0, 5.5);
      xMin = -maxOffset;
      xMax = maxOffset;
      zMin = centerZ - maxOffset;
      zMax = centerZ + maxOffset;
    }

    if (this.playerPos.x < xMin) {
      this.playerPos.x = xMin;
      this.playerVel.x = Math.max(0, this.playerVel.x);
    } else if (this.playerPos.x > xMax) {
      this.playerPos.x = xMax;
      this.playerVel.x = Math.min(0, this.playerVel.x);
    }
    if (this.playerPos.z < zMin) {
      this.playerPos.z = zMin;
      this.playerVel.z = Math.max(0, this.playerVel.z);
    } else if (this.playerPos.z > zMax) {
      this.playerPos.z = zMax;
      this.playerVel.z = Math.min(0, this.playerVel.z);
    }

    // Resolve side contacts at the current foot height before sweeping the head upward.
    const currentFootY = this.playerPos.y;
    const barriers = preaimRoute ? getPreaimVoidBarriers(preaimRoute) : [];
    const stepUpHeight = PREAIM_STEP_UP_HEIGHT;
    const playerHeadClearance = 1.72;
    const activeHeadClearance = crouched ? 1.22 : playerHeadClearance;
    const airCrateClimb = crouched ? stepUpHeight + 0.04 : stepUpHeight;
    const boxes = this.sceneBuilder.getCoverBoxes(false);
    const previousFloorY = preaimRoute
      ? getPreaimSupportElevationAt(
          preaimRoute,
          previousX,
          previousZ,
          currentFootY,
          activeHeadClearance - 0.04,
          stepUpHeight + 0.04,
          boxes,
        )
      : 0;
    for (let pass = 0; pass < (preaimRoute ? 3 : 1); pass++) {
      for (let i = 0; i < boxes.length + barriers.length; i++) {
        const barrier = i >= boxes.length ? barriers[i - boxes.length] : undefined;
        const box = barrier ?? boxes[i];
        if (barrier?.ramp) {
          const rimY = rampEdgeHeightAt(barrier.ramp, this.playerPos.x, this.playerPos.z);
          if (currentFootY >= rimY + 2.55 || currentFootY + activeHeadClearance <= rimY - 0.25) continue;
        }
        const boxStepAllowance = box.walkableTop && !this.playerGrounded ? airCrateClimb : stepUpHeight;
        if (
          preaimRoute &&
          (box.max.y <= currentFootY + boxStepAllowance ||
            box.min.y >= currentFootY + activeHeadClearance - 1e-8 ||
            (box.min.y > currentFootY && box.min.y >= previousFloorY + activeHeadClearance &&
              coverFootprintDistance(box, previousX, previousZ) < PLAYER_RADIUS - 1e-8))
        ) {
          continue;
        }
        const dist = coverFootprintDistance(box, this.playerPos.x, this.playerPos.z, this.footprintNormal);
        if (dist >= PLAYER_RADIUS) continue;
        const { x: nx, z: nz } = this.footprintNormal;
        this.playerPos.x += nx * (PLAYER_RADIUS - dist);
        this.playerPos.z += nz * (PLAYER_RADIUS - dist);
        const vn = this.playerVel.x * nx + this.playerVel.z * nz;
        if (vn < 0) {
          this.playerVel.x -= vn * nx;
          this.playerVel.z -= vn * nz;
        }
      }
    }

    // Continuous floor elevation across 3D ramps/platforms/pits + walkable crate tops + gravity & jump integration
    let targetFloorY = preaimRoute
      ? getFloorElevationAt(preaimRoute, this.playerPos.x, this.playerPos.z, currentFootY)
      : 0;
    let onWalkableCrateTop = false;
    if (preaimRoute) {
      const prevSurface = getPreaimFloorSurface(preaimRoute, previousX, previousZ, currentFootY);
      // Feet interpolate toward support. At a ramp seam, probe relative to both heights
      // so the floor resolver can still see the next surface within the continuity allowance.
      const seamRefY = previousFloorY + 0.42 - stepUpHeight - 0.04;
      const nextRefY = this.playerGrounded ? Math.max(currentFootY, seamRefY) : currentFootY;
      const nextSurface = getPreaimFloorSurface(preaimRoute, this.playerPos.x, this.playerPos.z, nextRefY);
      const touchesRamp = (nextSurface && 'slopeAxis' in nextSurface) || (prevSurface && 'slopeAxis' in prevSurface);
      if (this.playerGrounded && touchesRamp && nextSurface && nextRefY > currentFootY) {
        targetFloorY = getFloorElevationAt(preaimRoute, this.playerPos.x, this.playerPos.z, nextRefY);
      }
      const supportWithCrates = getPreaimSupportElevationAt(
        preaimRoute,
        this.playerPos.x,
        this.playerPos.z,
        currentFootY,
        activeHeadClearance - 0.04,
        this.playerGrounded ? stepUpHeight + 0.02 : airCrateClimb,
        boxes,
      );
      if (supportWithCrates > targetFloorY + 0.01) {
        targetFloorY = supportWithCrates;
        onWalkableCrateTop = true;
      }
      const canClimb = this.playerGrounded && touchesRamp && targetFloorY - previousFloorY <= 0.42 + 1e-8;
      if (
        !onWalkableCrateTop &&
        targetFloorY > currentFootY + (this.playerGrounded ? stepUpHeight + 0.02 : 0.12) &&
        !canClimb
      ) {
        this.playerPos.x = previousX;
        this.playerPos.z = previousZ;
        this.playerVel.x = this.playerVel.z = 0;
        targetFloorY = previousFloorY;
      }
    }
    if (!this.playerGrounded || this.playerVel.y > 0) {
      this.playerVel.y -= 16.8 * dt;
      this.playerPos.y += this.playerVel.y * dt;
      if (preaimRoute) {
        let ceilingMinY = Infinity;
        for (const box of boxes) {
          if (box.min.y <= targetFloorY + 0.5 || box.min.y <= currentFootY ||
              box.max.y <= currentFootY + stepUpHeight || box.min.y >= this.playerPos.y + activeHeadClearance) continue;
          if (coverFootprintDistance(box, this.playerPos.x, this.playerPos.z) < PLAYER_RADIUS - 1e-8) {
            ceilingMinY = Math.min(ceilingMinY, box.min.y);
          }
        }
        if (this.playerPos.y + activeHeadClearance > ceilingMinY) {
          this.playerPos.y = ceilingMinY - activeHeadClearance;
          this.playerVel.y = Math.min(0, this.playerVel.y);
        }
      }
      const landAllowance = onWalkableCrateTop ? airCrateClimb + 0.02 : 0.12;
      const canLandOnSupport =
        (!onWalkableCrateTop || this.playerVel.y <= 0.4) &&
        this.playerPos.y <= targetFloorY &&
        (!preaimRoute || targetFloorY <= currentFootY + landAllowance);
      if (canLandOnSupport) {
        this.playerPos.y = targetFloorY;
        this.playerVel.y = 0;
        this.playerGrounded = true;
      }
    } else if (preaimRoute) {
      if (this.playerPos.y - targetFloorY > stepUpHeight + 0.04) {
        this.playerGrounded = false;
        this.playerVel.y = -0.35;
      } else {
        const followRate = 1 - Math.exp(-36 * dt);
        this.playerPos.y += (targetFloorY - this.playerPos.y) * followRate;
        if (Math.abs(targetFloorY - this.playerPos.y) < 0.001) {
          this.playerPos.y = targetFloorY;
        }
      }
    } else {
      this.playerPos.y = 0;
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
      this.audio.playWeaponSwitch(this.settings.display.meleeStyle);
      return;
    }

    const weapon = this.getActiveWeapon();
    if (this.scenario.detectionMode) {
      if (!isInitialClick) return;
      if (now - this.lastFireMs < weapon.fireRateMs) return;
      this.lastFireMs = now;
      this.handleDetectionClick(weapon, now);
      return;
    }

    if (!isInitialClick && !weapon.automatic) return;
    if (now - this.lastFireMs < weapon.fireRateMs) return;
    this.lastFireMs = now;

    // Sync camera immediately so mouse deltas received since the previous rAF take effect with zero 1-frame lag
    this.applyCameraTransform(this.idleTimeSec);
    this.camera.updateMatrixWorld();

    // Capture exact effective aiming pose matching camera center crosshair BEFORE adding this shot's recoil kick
    const shotYawDeg = this.getEffectiveYawDeg();
    const shotPitchDeg = this.getEffectivePitchDeg();

    // Counter-strafe evaluation & early-shot feedback estimation
    const horizSpeed = Math.hypot(this.playerVel.x, this.playerVel.z);
    const cleanShot = horizSpeed <= COUNTER_STRAFE_THRESHOLD && this.playerGrounded;
    const requireCounterStrafe = this.isCounterStrafeRequired();
    const liveMoveErr = clamp(
      Math.max(0, horizSpeed - COUNTER_STRAFE_THRESHOLD) / 4.65 + (this.playerGrounded ? 0 : 0.65),
      0,
      1,
    );
    this.moveErrorNorm = liveMoveErr;
    if (requireCounterStrafe) {
      this.csTotalShots += 1;
      if (cleanShot) this.csCleanShots += 1;
      if (liveMoveErr > 0.18) {
        const excessHoriz = Math.max(0, horizSpeed - COUNTER_STRAFE_THRESHOLD);
        const horizMs = (excessHoriz / 56) * 1000;
        const preaimRoute = this.isPreaimCorridorMode() ? this.getActivePreaimRoute() : null;
        const supportFloorY = preaimRoute
          ? getPreaimSupportElevationAt(
              preaimRoute,
              this.playerPos.x,
              this.playerPos.z,
              this.playerPos.y,
              1.18,
              PREAIM_STEP_UP_HEIGHT + 0.04,
              this.sceneBuilder.getCoverBoxes(false),
            )
          : 0;
        const airMs = this.playerGrounded
          ? 0
          : clamp(
              ((this.playerVel.y +
                Math.sqrt(
                  this.playerVel.y * this.playerVel.y + 2 * 16.8 * Math.max(0, this.playerPos.y - supportFloorY),
                )) /
                16.8) *
                1000,
              35,
              380,
            );
        this.earlyFireByMs = Math.max(8, Math.min(450, Math.round(horizMs + airMs)));
        this.earlyFireTimerSec = 1.15;
        this.earlyFireSeq += 1;
      }
    }

    // Compute shot spread angle (degrees)
    let spreadDeg = 0;
    if (requireCounterStrafe && !cleanShot) {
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
    const shotRange = this.isPreaimCorridorMode() ? 180 : 90;
    let coverHit = this.raycastCoverBoxes(eye, shotDir, shotRange, true);
    if (this.isPreaimCorridorMode()) {
      // Sloped terrain and decorative masonry can intercept a ray before the nearest solid box.
      this.raycaster.set(eye, shotDir);
      this.raycaster.near = 0.01;
      this.raycaster.far = coverHit?.dist ?? shotRange;
      const [surface] = this.raycaster.intersectObjects(this.sceneBuilder.getEnvironmentMeshes(), false);
      if (surface) {
        this.tmpCoverHit.point.copy(surface.point);
        this.getIntersectionWorldNormal(surface, shotDir, this.tmpCoverHit.normal);
        this.tmpCoverHit.dist = surface.distance;
        coverHit = this.tmpCoverHit;
      }
    }
    const maxTargetDist = coverHit ? coverHit.dist : shotRange;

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
          cleanShot,
        );
        resolvedTargetHit = true;
      }
    }

    if (!resolvedTargetHit) {
      // Shot missed targets (either hit cover wall, room environment, or sky)
      const refTarget = this.findClosestTargetForTrajectory();
      if (coverHit) {
        tracerEnd.copy(coverHit.point);
        this.effects.spawnDecal(coverHit.point, coverHit.normal, this.settings.display.missDecal);
        this.effects.recordScatterPoint(coverHit.point, false, coverHit.normal, false);
      } else {
        this.raycaster.set(eye, shotDir);
        this.raycaster.near = 0.1;
        this.raycaster.far = shotRange;
        const envHits = this.raycaster.intersectObjects(
          this.sceneBuilder.getEnvironmentMeshes(),
          false,
        );
        if (envHits.length > 0) {
          const eh = envHits[0];
          tracerEnd.copy(eh.point);
          const normal = this.getIntersectionWorldNormal(eh, shotDir, this.tmpHitNormal);
          this.effects.spawnDecal(eh.point, normal, this.settings.display.missDecal);
          this.effects.recordScatterPoint(eh.point, false, normal, false);
        } else {
          const skyDist = refTarget
            ? Math.max(6, eye.distanceTo(refTarget.position))
            : Math.max(10, this.scenario.distanceMin);
          this.effects.recordScatterPoint(
            this.tmpAuxPt.copy(eye).addScaledVector(shotDir, skyDist),
            false,
            null,
            false,
          );
        }
      }

      if (this.settings.training.showTracers) {
        this.effects.spawnTracer(muzzleWorld, tracerEnd);
      }

      this.streak = 0;
      if (this.quickTweak.adaptiveSize) {
        this.adaptiveScale = stepAdaptiveTargetScale(this.adaptiveScale, 'miss');
      }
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
          moving: !cleanShot,
        });
      }
    }

    // Apply this shot's recoil kick & post-shot sniper chamber zoom transition AFTER hit evaluation
    if (this.phase === 'running') {
      this.applyShotRecoilKick(weapon);
      const postShotZoom = resolvePostShotScopeZoom(
        this.zoomLevel,
        this.settings.controls.adsMode,
        weapon.isSniper,
        this.rmbDown,
        true,
      );
      if (postShotZoom !== this.zoomLevel) {
        this.zoomLevel = postShotZoom;
        this.recomputeMouseScale();
      }
    }

    this.emitHud(true, now);
  }

  private handleDetectionClick(weapon: WeaponSpec, now: number): void {
    const horizSpeed = Math.hypot(this.playerVel.x, this.playerVel.z);
    const cleanShot = horizSpeed <= COUNTER_STRAFE_THRESHOLD && this.playerGrounded;
    if (this.isCounterStrafeRequired()) {
      this.csTotalShots += 1;
      if (cleanShot) this.csCleanShots += 1;
    }

    // False start: clicked while waiting for center orb to appear
    if (this.targets.length === 0) {
      this.audio.playError();
      this.shots += 1;
      this.streak = 0;
      this.killStreak = 0;
      this.score = Math.max(0, this.score - 25);
      if (this.quickTweak.adaptiveSize) {
        this.adaptiveScale = stepAdaptiveTargetScale(this.adaptiveScale, 'miss');
      }
      const minMs = Math.max(250, this.scenario.spawnDelayMinMs || 800);
      const maxMs = Math.max(minMs, this.scenario.spawnDelayMaxMs || 2600);
      this.pendingSpawns = [{ delaySec: (this.targetRandRange(minMs, maxMs) + 600) / 1000 }];
      this.emitHud(true, now);
      return;
    }

    // Pure visual reaction benchmark: any LMB click while orb is visible counts as a clean hit
    const target = this.targets[0];
    this.applyCameraTransform(this.idleTimeSec);
    this.camera.updateMatrixWorld();
    const shotYawDeg = this.getEffectiveYawDeg();
    const shotPitchDeg = this.getEffectivePitchDeg();
    const eye = this.getEyePosition(this.tmpEye);
    const muzzleWorld = this.viewmodel.getMuzzleWorldPosition(this.camera, this.tmpMuzzle);

    this.audio.playGunshot(weapon.soundProfile);
    this.viewmodel.triggerRecoil(weapon.recoilKick, false);
    this.fireErrorNorm = Math.min(1, this.fireErrorNorm + 0.35 + weapon.recoilKick * 0.45);
    if (this.settings.training.showTracers) {
      this.effects.spawnTracer(muzzleWorld, target.position);
    }

    const rtMs = Math.max(1, this.runClockMs - target.spawnedAtMs);
    this.shots += 1;
    this.hits += 1;
    this.kills += 1;
    this.streak += 1;
    this.killStreak += 1;
    this.maxStreak = Math.max(this.maxStreak, this.streak);
    if (this.quickTweak.adaptiveSize) {
      this.adaptiveScale = stepAdaptiveTargetScale(this.adaptiveScale, 'hit', {
        streak: this.streak,
        reactionMs: rtMs,
      });
    }
    this.effects.recordScatterPoint(target.position, true, null, false);

    this.tracker.recordReaction(rtMs);
    this.tracker.recordTtk(rtMs);

    const aimPt = target.handle.getAimPointWorld(this.tmpAimPt, false);
    worldPointToYawPitchDegInto(eye, aimPt, this.tmpAngles);
    const dist = Math.max(1, eye.distanceTo(aimPt));
    this.tracker.recordShot({
      yawDeg: shotYawDeg,
      pitchDeg: shotPitchDeg,
      targetYawDeg: this.tmpAngles.yawDeg,
      targetPitchDeg: this.tmpAngles.pitchDeg,
      hit: true,
      headshot: false,
      isKill: true,
      targetRadiusDeg: this.computeTargetRadiusDeg(target, false, dist),
      moving: !cleanShot,
    });

    const speedBonus = Math.round(clamp((650 - rtMs) / 4, 0, 120));
    this.score += 140 + speedBonus;
    this.triggerHitMarker('kill');
    const pan = computeStereoPan(eye, this.yawRad, target.position);
    this.audio.playHit(true, false, { pan, comboStreak: this.killStreak });
    this.audio.playKill(this.killStreak, { pan, comboStreak: this.killStreak });

    if (this.settings.training.showKillParticles) {
      this.effects.spawnKillBurst(target.position, this.getEffectiveHitColor(), 14, true);
    }

    this.removeTarget(target);

    if (this.goalKillsOverride !== null && this.kills >= this.goalKillsOverride) {
      this.finishRun(0);
      return;
    }

    if (
      !this.isFreeplayActive() &&
      this.scenario.totalTargetsLimit &&
      this.kills >= this.scenario.totalTargetsLimit
    ) {
      this.finishRun(0);
      return;
    }

    const minMs = Math.max(250, this.scenario.spawnDelayMinMs || 800);
    const maxMs = Math.max(minMs, this.scenario.spawnDelayMaxMs || 2600);
    this.pendingSpawns = [{ delaySec: this.targetRandRange(minMs, maxMs) / 1000 }];

    if (this.phase === 'running') {
      this.applyShotRecoilKick(weapon);
    }
    this.emitHud(true, now);
  }

  private computeTargetRadiusDeg(target: ActiveTarget, isHeadAim: boolean, dist: number): number {
    const safeDist = Math.max(1, dist);
    const effAdaptive = target.handle.shape === 'grid_number' ? 1 : this.smoothAdaptiveScale;
    const dynScale = Math.max(0.1, target.dynamicScaleFactor * effAdaptive);
    if (target.handle.shape === 'bot') {
      const botScale = clamp(this.scenario.targetRadius * this.quickTweak.sizeMultiplier, 0.45, 2.2);
      const radiusM = (isHeadAim ? 0.15 : 0.24) * botScale * dynScale;
      return Math.atan2(radiusM, safeDist) * RAD_TO_DEG;
    }
    return Math.atan2(target.baseRadius * dynScale, safeDist) * RAD_TO_DEG;
  }

  private processTargetShotHit(
    target: ActiveTarget,
    isHeadZone: boolean,
    hitPoint: THREE.Vector3,
    hitNormal: THREE.Vector3,
    shotYawDeg: number,
    shotPitchDeg: number,
    cleanShot = true,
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
        this.audio.playHit(isFinalTile, false, { pan, comboStreak: this.streak });
        if (isFinalTile) {
          this.audio.playKill(Math.max(1, this.streak), { pan, comboStreak: this.streak });
        }
        this.effects.spawnDecal(hitPoint, hitNormal, this.settings.display.hitDecal);
        this.effects.recordScatterPoint(hitPoint, true, hitNormal, false);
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
          moving: !cleanShot,
        });

        if (this.goalKillsOverride !== null && this.kills >= this.goalKillsOverride) {
          this.finishRun(0);
          return;
        }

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
        this.effects.recordScatterPoint(hitPoint, false, hitNormal, false);
      }
      return;
    }

    // Dual-color Decisionshot handling (cue -> 2-target match/decoy choice)
    if (this.scenario.decisionMode && target.decisionRole !== 'none') {
      const aimPt = target.handle.getAimPointWorld(this.tmpAimPt, false);
      worldPointToYawPitchDegInto(eye, aimPt, this.tmpAngles);
      const dist = Math.max(1, eye.distanceTo(aimPt));

      if (target.decisionRole === 'cue') {
        this.hits += 1;
        this.score += 40;
        this.triggerHitMarker('body');
        this.audio.playHit(false, false, { pan, comboStreak: Math.max(1, this.streak) });
        this.effects.spawnDecal(hitPoint, hitNormal, this.settings.display.hitDecal);
        this.effects.recordScatterPoint(hitPoint, true, hitNormal, false);
        if (this.settings.training.showKillParticles) {
          this.effects.spawnKillBurst(target.position, this.decisionCueColor, 8, false);
        }
        this.tracker.recordShot({
          yawDeg: shotYawDeg,
          pitchDeg: shotPitchDeg,
          targetYawDeg: this.tmpAngles.yawDeg,
          targetPitchDeg: this.tmpAngles.pitchDeg,
          hit: true,
          headshot: false,
          isKill: false,
          targetRadiusDeg: this.computeTargetRadiusDeg(target, false, dist),
          moving: !cleanShot,
        });
        this.clearTargets();
        this.spawnDecisionChoice(false);
        return;
      }

      if (target.decisionRole === 'match') {
        this.hits += 1;
        this.kills += 1;
        this.streak += 1;
        this.killStreak += 1;
        this.maxStreak = Math.max(this.maxStreak, this.streak);
        const rtMs = Math.max(0, runNow - (target.visibleAtMs ?? target.spawnedAtMs));
        if (this.quickTweak.adaptiveSize) {
          this.adaptiveScale = stepAdaptiveTargetScale(this.adaptiveScale, 'hit', {
            streak: this.streak,
            reactionMs: rtMs,
          });
        }
        this.tracker.recordReaction(rtMs);
        this.tracker.recordTtk(rtMs);
        this.score += 180 + Math.min(60, this.streak * 6);
        this.triggerHitMarker('kill');
        this.audio.playHit(false, false, { pan, comboStreak: this.killStreak });
        this.audio.playKill(this.killStreak, { pan, comboStreak: this.killStreak });
        this.effects.spawnDecal(hitPoint, hitNormal, this.settings.display.hitDecal);
        this.effects.recordScatterPoint(hitPoint, true, hitNormal, false);
        if (this.settings.training.showKillParticles) {
          this.effects.spawnKillBurst(target.position, this.decisionCueColor, 14, false);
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
          moving: !cleanShot,
        });
        this.clearTargets();
        if (this.goalKillsOverride !== null && this.kills >= this.goalKillsOverride) {
          this.finishRun(0);
          return;
        }
        if (
          !this.isFreeplayActive() &&
          this.scenario.totalTargetsLimit &&
          this.kills >= this.scenario.totalTargetsLimit
        ) {
          this.finishRun(0);
          return;
        }
        this.spawnDecisionCue(false);
        return;
      }

      // Wrong decoy color clicked
      this.audio.playError();
      this.score = Math.max(0, this.score - 100);
      this.streak = 0;
      this.killStreak = 0;
      if (this.quickTweak.adaptiveSize) {
        this.adaptiveScale = stepAdaptiveTargetScale(this.adaptiveScale, 'miss');
      }
      this.effects.spawnDecal(hitPoint, hitNormal, this.settings.display.missDecal);
      this.effects.recordScatterPoint(hitPoint, false, hitNormal, false);
      const matchTarget = this.targets.find((t) => t.decisionRole === 'match');
      if (matchTarget) {
        const matchPt = matchTarget.handle.getAimPointWorld(this.tmpAimPt, false);
        worldPointToYawPitchDegInto(eye, matchPt, this.tmpAngles);
        const matchDist = Math.max(1, eye.distanceTo(matchPt));
        this.tracker.recordShot({
          yawDeg: shotYawDeg,
          pitchDeg: shotPitchDeg,
          targetYawDeg: this.tmpAngles.yawDeg,
          targetPitchDeg: this.tmpAngles.pitchDeg,
          hit: false,
          headshot: false,
          isKill: false,
          targetRadiusDeg: this.computeTargetRadiusDeg(matchTarget, false, matchDist),
          moving: !cleanShot,
        });
      }
      this.clearTargets();
      this.spawnDecisionCue(false);
      return;
    }

    // Headshot-only override check (applies strictly to humanoid bot targets)
    const headshotOnly =
      target.handle.shape === 'bot' &&
      (this.scenario.headshotOnly || this.settings.training.headshotOnlyOverride);

    if (headshotOnly && !isHeadZone) {
      this.streak = 0;
      if (this.quickTweak.adaptiveSize) {
        this.adaptiveScale = stepAdaptiveTargetScale(this.adaptiveScale, 'miss');
      }
      this.effects.spawnDecal(hitPoint, hitNormal, this.settings.display.missDecal);
      this.effects.recordScatterPoint(hitPoint, false, hitNormal, false);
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
        moving: !cleanShot,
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
    const hitRtMs = Math.max(0, runNow - reactionBaseMs);
    if (target.firstHitAtMs === null) {
      target.firstHitAtMs = runNow;
      this.tracker.recordReaction(hitRtMs);
    }
    if (this.quickTweak.adaptiveSize) {
      this.adaptiveScale = stepAdaptiveTargetScale(this.adaptiveScale, 'hit', {
        streak: this.streak,
        reactionMs: hitRtMs,
      });
    }

    target.hp = Math.max(0, target.hp - damage);
    target.hitFlash = 1.0;
    target.handle.setHpRatio(target.hp / Math.max(1, target.maxHp));

    const isKill = target.hp <= 0;
    const hitColor = this.getEffectiveHitColor();
    this.effects.spawnDecal(hitPoint, hitNormal, this.settings.display.hitDecal);
    this.effects.recordScatterPoint(hitPoint, true, hitNormal, isHead);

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
      moving: !cleanShot,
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
      let mechanicBonus = 0;
      if (this.scenario.combatMechanic === 'spray_transfer') {
        if (this.lastSprayTransferKillMs !== null && runNow - this.lastSprayTransferKillMs <= 750) {
          mechanicBonus += 35;
        }
        this.lastSprayTransferKillMs = runNow;
      } else if (
        this.scenario.combatMechanic === 'double_swing' &&
        target.isPrimaryThreat &&
        this.targets.length >= 2
      ) {
        // Primary threat eliminated first before trade partner
        mechanicBonus += 45;
      }
      this.score += basePts + headBonus + speedBonus + mechanicBonus;

      this.triggerHitMarker('kill');
      this.audio.playHit(isHead, false, { pan, comboStreak: this.killStreak });
      this.audio.playKill(this.killStreak, { pan, comboStreak: this.killStreak });

      if (this.settings.training.showKillParticles) {
        const burstPos = target.handle.shape === 'bot' ? hitPoint : target.position;
        this.effects.spawnKillBurst(
          burstPos,
          isHead ? '#FFE066' : hitColor,
          isHead ? 16 : 12,
          isHead,
        );
      }

      if (this.scenario.lineTraceGuide) {
        this.lineTraceAnchor.copy(target.position);
      }

      if (target.preaimAngle && this.isPreaimCorridorMode()) {
        if (!target.preaimMeasured) {
          target.preaimMeasured = true;
          const headPos = getDefenderHeadPosition(target.preaimAngle);
          this.recordPreaimDecomposition(
            eye,
            shotYawDeg * DEG_TO_RAD,
            shotPitchDeg * DEG_TO_RAD,
            headPos,
            undefined,
            target.preaimAngle,
          );
        }
        const stat = this.ensurePreaimRunAngleStat(target.preaimAngle);
        stat.cleared = true;
        const exposedMs = Math.round((target.exposedAccumSec ?? 0) * 1000);
        stat.exposureMsSum += exposedMs;
        stat.exposureSamples += 1;
        stat.liveExposedSec = 0;
        if (this.preaimOverPeekAngleIds.includes(target.preaimAngle.id)) {
          stat.overPeeked = true;
        }

        this.preaimClearedAngleIds.add(target.preaimAngle.id);
        this.removeTarget(target);

        if (this.goalKillsOverride !== null && this.kills >= this.goalKillsOverride) {
          this.finishRun(0);
          return;
        }

        if (
          !this.isFreeplayActive() &&
          this.scenario.totalTargetsLimit &&
          this.kills >= this.scenario.totalTargetsLimit
        ) {
          this.finishRun(0);
          return;
        }

        const activeAngles = this.getActivePreaimAngles();
        if (this.targets.length === 0 || this.preaimClearedAngleIds.size >= activeAngles.length) {
          this.preaimRepsCompleted += 1;
          this.score += 150;
          if (
            this.goalRepsOverride !== null &&
            this.preaimRepsCompleted >= this.goalRepsOverride
          ) {
            this.finishRun(0);
            return;
          }
          this.resetPlayerTransform(false);
          this.spawnPreaimRouteTargets(false);
          this.applyCameraTransform(0);
        } else {
          const nextAngle = activeAngles.find((a) => !this.preaimClearedAngleIds.has(a.id));
          if (nextAngle) {
            this.preaimActiveWaypointIdx = Math.max(
              this.preaimActiveWaypointIdx,
              nextAngle.waypointIndex,
            );
          }
          this.syncPreaimTeachingState();
        }
        return;
      }

      const killedSmokeLane = target.smokeLane;
      this.removeTarget(target);

      if (this.goalKillsOverride !== null && this.kills >= this.goalKillsOverride) {
        this.finishRun(0);
        return;
      }

      // Check finite target kill limit (bypassed only in active freeplay mode without session override)
      if (
        !this.isFreeplayActive() &&
        this.scenario.totalTargetsLimit &&
        this.kills >= this.scenario.totalTargetsLimit
      ) {
        this.finishRun(0);
        return;
      }

      this.scheduleReplacementSpawn(killedSmokeLane);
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
          this.effects.recordScatterPoint(hitInfo.point, true, null, hitInfo.isHead);
          if (this.settings.training.showTracers) {
            const muzzle = this.viewmodel.getMuzzleWorldPosition(this.camera, this.tmpMuzzle);
            this.effects.spawnTracer(muzzle, hitInfo.point, '#80FFEA');
          }
        } else {
          const fwd = this.computeShotDirection(0, this.tmpShotDir);
          const missDist = Math.max(6, eye.distanceTo(target.position));
          const missPt = this.tmpTracerEnd.copy(eye).addScaledVector(fwd, missDist);
          this.effects.recordScatterPoint(missPt, false, null, false);
          if (this.settings.training.showTracers) {
            const muzzle = this.viewmodel.getMuzzleWorldPosition(this.camera, this.tmpMuzzle);
            this.effects.spawnTracer(muzzle, missPt);
          }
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

    let bestDist = maxDist;
    let bestBox: THREE.Box3 | null = null;

    for (let i = 0; i < boxes.length; i++) {
      const box = boxes[i];
      const d = coverIntersectionParameter(origin, dir.x, dir.y, dir.z, box);
      if (d !== null && d > 0.01 && d < bestDist) {
        bestDist = d;
        this.tmpCoverBestPt.copy(origin).addScaledVector(dir, d);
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
  private isTargetOccludedFromEye(
    eye: THREE.Vector3,
    handle: TargetHandle,
    crouched = false,
  ): boolean {
    if (handle.shape === 'bot') {
      const yOffset = crouched ? -0.48 : 0;
      handle.group.updateMatrixWorld();
      for (let i = 0; i < BOT_OCCLUSION_PROBES.length; i++) {
        const probe = BOT_OCCLUSION_PROBES[i];
        this.tmpLocalProbe.set(probe[0], probe[1] + yOffset, probe[2]);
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
  // Target Spawning & 13 Movement Patterns
  // =========================================================================

  private spawnIdlePreviewTargets(): void {
    this.clearTargets();
    if (this.isPreaimCorridorMode()) {
      this.spawnPreaimRouteTargets(true);
      return;
    }
    if (this.scenario.scoringMode === 'schulte') {
      this.spawnSchulteGrid(true);
      return;
    }
    if (this.scenario.decisionMode) {
      this.spawnDecisionCue(true);
      this.spawnDecisionChoice(true);
      this.decisionPhase = 'cue';
      return;
    }
    if (this.scenario.combatMechanic === 'spray_transfer') {
      this.spawnSprayTransferPair(true);
      return;
    }
    if (this.scenario.combatMechanic === 'double_swing') {
      this.spawnDoubleSwingPair(true);
      return;
    }
    if (this.scenario.combatMechanic === 'audio_hold') {
      this.spawnAudioHoldTarget(true);
      return;
    }
    if (this.scenario.combatMechanic === 'smoke_edge') {
      this.spawnSmokeEdgeTarget('grounded', true);
      this.spawnSmokeEdgeTarget('oneway', true);
      return;
    }
    if (this.scenario.lineTraceGuide) {
      this.lineTraceAnchor.set(
        -2.6,
        this.scenario.spawnCenterY,
        -Math.max(6, this.scenario.distanceMin),
      );
    }
    const count = Math.max(1, Math.min(this.scenario.targetCount, 8));
    for (let i = 0; i < count; i++) {
      this.spawnSingleTarget(true);
    }
    this.updateLineTraceGuide();
  }

  private spawnInitialRunTargets(allowDelays: boolean): void {
    this.clearTargets();
    if (this.isPreaimCorridorMode()) {
      this.spawnPreaimRouteTargets(false);
      return;
    }
    if (this.scenario.scoringMode === 'schulte') {
      this.spawnSchulteGrid(false);
      return;
    }
    if (this.scenario.decisionMode) {
      this.spawnDecisionCue(false);
      return;
    }
    if (this.scenario.detectionMode) {
      const minMs = Math.max(250, this.scenario.spawnDelayMinMs || 800);
      const maxMs = Math.max(minMs, this.scenario.spawnDelayMaxMs || 2600);
      this.pendingSpawns.push({ delaySec: this.targetRandRange(minMs, maxMs) / 1000 });
      return;
    }
    if (this.scenario.combatMechanic === 'spray_transfer') {
      this.spawnSprayTransferPair(false);
      return;
    }
    if (this.scenario.combatMechanic === 'double_swing') {
      if (allowDelays && this.scenario.spawnDelayMaxMs > 0) {
        const delayMs = this.targetRandRange(
          Math.min(240, this.scenario.spawnDelayMinMs),
          Math.min(520, this.scenario.spawnDelayMaxMs),
        );
        this.pendingSpawns.push({ delaySec: delayMs / 1000, doubleSwingPair: true });
      } else {
        this.spawnDoubleSwingPair(false);
      }
      return;
    }
    if (this.scenario.combatMechanic === 'audio_hold') {
      if (allowDelays && this.scenario.spawnDelayMaxMs > 0) {
        const delayMs = this.targetRandRange(
          Math.min(260, this.scenario.spawnDelayMinMs),
          Math.min(620, this.scenario.spawnDelayMaxMs),
        );
        this.pendingSpawns.push({ delaySec: delayMs / 1000 });
      } else {
        this.spawnAudioHoldTarget(false);
      }
      return;
    }
    if (this.scenario.combatMechanic === 'smoke_edge') {
      this.spawnSmokeEdgeTarget('grounded', false);
      this.spawnSmokeEdgeTarget('oneway', false);
      return;
    }

    const count = Math.max(1, this.scenario.targetCount);
    if (allowDelays && this.scenario.growAndPop && count > 1) {
      // Stagger wave timers so Multishot spheres arrive continuously rather than popping in sync
      this.spawnSingleTarget(false);
      const lifeSec = this.scenario.targetLifetimeSec > 0 ? this.scenario.targetLifetimeSec : 2.2;
      const baseStep = clamp(lifeSec / (count + 0.8), 0.18, 0.55);
      const minStep = this.scenario.spawnDelayMinMs > 0
        ? Math.min(baseStep, this.scenario.spawnDelayMinMs / 1000)
        : baseStep * 0.72;
      const maxStep = this.scenario.spawnDelayMaxMs > 0
        ? Math.max(minStep + 0.06, Math.min(baseStep * 1.35, this.scenario.spawnDelayMaxMs / 1000))
        : baseStep * 1.18;
      let accumDelaySec = 0;
      for (let i = 1; i < count; i++) {
        accumDelaySec += this.targetRandRange(minStep, maxStep);
        this.pendingSpawns.push({ delaySec: accumDelaySec });
      }
      return;
    }

    for (let i = 0; i < count; i++) {
      if (allowDelays && this.scenario.spawnDelayMaxMs > 0) {
        const delayMs =
          this.scenario.movement === 'peek' || this.scenario.movement === 'iso_peek'
            ? this.targetRandRange(
                Math.min(350, this.scenario.spawnDelayMinMs),
                Math.min(900, this.scenario.spawnDelayMaxMs),
              )
            : this.targetRandRange(this.scenario.spawnDelayMinMs, this.scenario.spawnDelayMaxMs);
        this.pendingSpawns.push({ delaySec: delayMs / 1000 });
      } else {
        this.spawnSingleTarget(false);
      }
    }
  }

  private fulfillPendingSpawn(req: PendingSpawn): void {
    if (req.smokeLane) {
      this.spawnSmokeEdgeTarget(req.smokeLane, false);
      return;
    }
    if (req.doubleSwingPair || this.scenario.combatMechanic === 'double_swing') {
      this.spawnDoubleSwingPair(false);
      return;
    }
    if (this.scenario.combatMechanic === 'spray_transfer') {
      if (this.targets.length === 0) {
        this.spawnSprayTransferPair(false);
      }
      return;
    }
    if (this.scenario.combatMechanic === 'audio_hold') {
      this.spawnAudioHoldTarget(false);
      return;
    }
    this.spawnSingleTarget(false);
  }

  private scheduleReplacementSpawn(smokeLane?: 'grounded' | 'oneway'): void {
    if (this.scenario.arena === 'iso_duel' && this.scenario.allowPlayerMove) {
      // Briefly pulse up the player-side hex barrier between attack rounds
      this.setIsoPlayerShield(false, true);
    }
    if (this.scenario.combatMechanic === 'spray_transfer') {
      // Wait until both bots of the simultaneous spray-transfer pair are cleared
      if (this.targets.length === 0 && this.pendingSpawns.length === 0) {
        this.pendingSpawns.push({ delaySec: 0.14 });
      }
      return;
    }
    if (this.scenario.combatMechanic === 'double_swing') {
      // Spawn next coordinated 2-man corner swing once both swingers are cleared/retreated
      if (this.targets.length === 0 && this.pendingSpawns.length === 0) {
        const delayMs =
          this.scenario.spawnDelayMaxMs > 0
            ? this.targetRandRange(this.scenario.spawnDelayMinMs, this.scenario.spawnDelayMaxMs)
            : 360;
        this.pendingSpawns.push({ delaySec: delayMs / 1000, doubleSwingPair: true });
      }
      return;
    }
    if (this.scenario.combatMechanic === 'smoke_edge') {
      const laneToSpawn: 'grounded' | 'oneway' =
        smokeLane ??
        (this.targets.some((t) => t.smokeLane === 'grounded') ? 'oneway' : 'grounded');
      const delayMs =
        this.scenario.spawnDelayMaxMs > 0
          ? this.targetRandRange(this.scenario.spawnDelayMinMs, this.scenario.spawnDelayMaxMs)
          : 180;
      this.pendingSpawns.push({ delaySec: delayMs / 1000, smokeLane: laneToSpawn });
      return;
    }
    if (this.scenario.combatMechanic === 'audio_hold') {
      const delayMs =
        this.scenario.spawnDelayMaxMs > 0
          ? this.targetRandRange(this.scenario.spawnDelayMinMs, this.scenario.spawnDelayMaxMs)
          : 420;
      this.pendingSpawns.push({ delaySec: delayMs / 1000 });
      return;
    }
    if (this.scenario.detectionMode) {
      const minMs = Math.max(250, this.scenario.spawnDelayMinMs || 800);
      const maxMs = Math.max(minMs, this.scenario.spawnDelayMaxMs || 2600);
      this.pendingSpawns.push({ delaySec: this.targetRandRange(minMs, maxMs) / 1000 });
      return;
    }
    if (this.scenario.spawnDelayMaxMs > 0) {
      const delayMs = this.targetRandRange(
        this.scenario.spawnDelayMinMs,
        this.scenario.spawnDelayMaxMs,
      );
      this.pendingSpawns.push({ delaySec: delayMs / 1000 });
    } else {
      this.spawnSingleTarget(false);
    }
  }

  private spawnSprayTransferPair(forIdlePreview: boolean): void {
    const sizeMult = clamp(this.quickTweak.sizeMultiplier || 1, QUICK_MULT_MIN, QUICK_MULT_MAX);
    const speedMult = clamp(this.quickTweak.speedMultiplier || 1, QUICK_MULT_MIN, QUICK_MULT_MAX);
    const effRadius = this.scenario.targetRadius * sizeMult;
    const botScale = clamp(effRadius, 0.45, 2.2);
    const maxHp = Math.max(1, this.scenario.targetHp);
    const distMin = Math.max(8, this.scenario.distanceMin);
    const distMax = Math.max(distMin, this.scenario.distanceMax);
    const midZ = -this.targetRandRange(distMin, distMax, forIdlePreview);
    // Practical 8°–22° spray-transfer angular separation
    const sepDeg = forIdlePreview ? 13.5 : this.targetRandRange(8.5, 21.5, false);
    const sepMeters = clamp(
      2 * Math.abs(midZ) * Math.tan(sepDeg * 0.5 * DEG_TO_RAD),
      Math.max(1.85, this.scenario.minSpacing),
      6.2,
    );
    const halfW = Math.max(2.6, this.scenario.spawnWidth * 0.5);
    const maxOffset = Math.max(0, halfW - sepMeters * 0.5);
    const centerX = forIdlePreview ? 0 : this.targetRandRange(-maxOffset, maxOffset, false);
    const xs = [centerX - sepMeters * 0.5, centerX + sepMeters * 0.5];
    const eye = this.getEyePosition(this.tmpEye);
    const runNow = this.runClockMs;

    for (let k = 0; k < 2; k++) {
      const id = `t-${++this.targetSeq}`;
      const x = xs[k];
      const z = clamp(
        midZ + (forIdlePreview ? (k === 0 ? -0.3 : 0.3) : this.targetRandRange(-0.55, 0.55, false)),
        -distMax - 0.5,
        -distMin + 0.5,
      );
      const handle = createTarget({
        targetId: id,
        shape: 'bot',
        radius: effRadius,
        maxHp,
        sceneSettings: this.renderScene,
        tacticalArmor: true,
      });
      const initialGroupScale = handle.group.scale.x || 1;
      handle.group.position.set(x, 0, z);
      handle.group.scale.setScalar(initialGroupScale * this.smoothAdaptiveScale);
      handle.group.rotation.y = Math.atan2(this.playerPos.x - x, this.playerPos.z - z);
      this.targetsGroup.add(handle.group);
      handle.group.updateMatrixWorld();
      handle.updateOutlineDistance?.(eye.distanceTo(handle.group.position));

      const speed =
        this.targetRandRange(this.scenario.speedMin, this.scenario.speedMax, forIdlePreview) *
        speedMult;
      const strafeDir = k === 0 ? -1 : 1;

      this.targets.push({
        id,
        handle,
        position: new THREE.Vector3(x, 0, z),
        velocity: new THREE.Vector3(),
        hp: maxHp,
        maxHp,
        baseRadius: 0.22 * botScale,
        initialGroupScale,
        targetGroupScale: initialGroupScale,
        smoothQuickScale: initialGroupScale,
        dynamicScaleFactor: 1,
        spawnSizeMult: sizeMult,
        hitFlash: 0,
        spawnedAtMs: runNow,
        visibleAtMs: runNow,
        firstHitAtMs: null,
        initialLifetimeSec: 0,
        lifetimeRemainingSec: 0,
        hasLifetime: false,
        strafeDir,
        strafeSpeed: speed,
        strafeTimer: this.targetRandRange(0.45, 0.95, forIdlePreview),
        pauseTimer: 0,
        stridePhase: this.targetRandom(forIdlePreview) * Math.PI * 2,
        smoothLeanRad: 0,
        footstepAccumDist: 0,
        verticalVel: 0,
        jumpTimer: 99,
        orbitPhase: 0,
        orbitFreqX: 1,
        orbitFreqY: 1,
        orbitFreqZ: 1,
        orbitCenterZ: z,
        isStaticAnchor: false,
        gridCell: -1,
        windowIndex: -1,
        isRing360: false,
        ringAngle: 0,
        ringRadius: Math.abs(z),
        decisionRole: 'none',
        colorOverrideHex: null,
        popWarningActive: false,
        peekStage: 'holding',
        peekSide: 1,
        peekHideX: x - 0.85,
        peekTargetX: x + 0.85,
        peekHoldTimer: 0,
        gridNumber: -1,
        gridRow: -1,
        gridCol: -1,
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

  private spawnDoubleSwingPair(forIdlePreview: boolean): void {
    const sizeMult = clamp(this.quickTweak.sizeMultiplier || 1, QUICK_MULT_MIN, QUICK_MULT_MAX);
    const speedMult = clamp(this.quickTweak.speedMultiplier || 1, QUICK_MULT_MIN, QUICK_MULT_MAX);
    const effRadius = this.scenario.targetRadius * sizeMult;
    const botScale = clamp(effRadius, 0.45, 2.2);
    const maxHp = Math.max(1, this.scenario.targetHp);
    const eye = this.getEyePosition(this.tmpEye);
    const runNow = this.runClockMs;

    const staggerSec = forIdlePreview ? 0 : this.targetRandRange(0, 0.14, false);
    const wideLeads = forIdlePreview ? true : this.targetRandom(false) < 0.5;
    const primaryIsWide = forIdlePreview ? true : this.targetRandom(false) < 0.5;

    const configs = [
      {
        isWide: true,
        hideX: -2.45,
        targetX: forIdlePreview ? 2.25 : this.targetRandRange(2.05, 3.25, false),
        z: -16.45,
        speed: 5.4 * speedMult,
        leadSec: wideLeads ? 0 : staggerSec,
        isPrimary: primaryIsWide,
      },
      {
        isWide: false,
        hideX: -1.98,
        targetX: forIdlePreview ? 0.38 : this.targetRandRange(0.24, 0.66, false),
        z: -15.65,
        speed: 4.6 * speedMult,
        leadSec: wideLeads ? staggerSec : 0,
        isPrimary: !primaryIsWide,
      },
    ];

    for (const cfg of configs) {
      const id = `t-${++this.targetSeq}`;
      const handle = createTarget({
        targetId: id,
        shape: 'bot',
        radius: effRadius,
        maxHp,
        sceneSettings: this.renderScene,
        tacticalArmor: true,
      });
      const initialGroupScale = handle.group.scale.x || 1;
      const startX = forIdlePreview ? cfg.targetX : cfg.hideX;
      const stage: PeekStage = forIdlePreview
        ? 'holding'
        : cfg.leadSec > 0.002
          ? 'hidden'
          : 'peeking_out';

      const colorHex = cfg.isPrimary ? '#FF2E4C' : null;
      if (colorHex) {
        handle.setColorOverride?.(colorHex);
        handle.setHitFlash(0.32, colorHex, colorHex);
      }

      handle.group.position.set(startX, 0, cfg.z);
      handle.group.scale.setScalar(initialGroupScale * this.smoothAdaptiveScale);
      handle.group.rotation.y = Math.atan2(this.playerPos.x - startX, this.playerPos.z - cfg.z);
      this.targetsGroup.add(handle.group);
      handle.group.updateMatrixWorld();
      handle.updateOutlineDistance?.(eye.distanceTo(handle.group.position));

      const occluded = this.isTargetOccludedFromEye(eye, handle);
      this.targets.push({
        id,
        handle,
        position: new THREE.Vector3(startX, 0, cfg.z),
        velocity: new THREE.Vector3(),
        hp: maxHp,
        maxHp,
        baseRadius: 0.22 * botScale,
        initialGroupScale,
        targetGroupScale: initialGroupScale,
        smoothQuickScale: initialGroupScale,
        dynamicScaleFactor: 1,
        spawnSizeMult: sizeMult,
        hitFlash: 0,
        spawnedAtMs: runNow,
        visibleAtMs: occluded ? null : runNow,
        firstHitAtMs: null,
        initialLifetimeSec: this.scenario.targetLifetimeSec,
        lifetimeRemainingSec: this.scenario.targetLifetimeSec,
        hasLifetime: false,
        strafeDir: 1,
        strafeSpeed: cfg.speed,
        strafeTimer: 0.6,
        pauseTimer: 0,
        stridePhase: this.targetRandom(forIdlePreview) * Math.PI * 2,
        smoothLeanRad: 0,
        footstepAccumDist: 0.7,
        verticalVel: 0,
        jumpTimer: 99,
        orbitPhase: 0,
        orbitFreqX: 1,
        orbitFreqY: 1,
        orbitFreqZ: 1,
        orbitCenterZ: cfg.z,
        isStaticAnchor: false,
        gridCell: -1,
        windowIndex: -1,
        isRing360: false,
        ringAngle: 0,
        ringRadius: Math.abs(cfg.z),
        decisionRole: 'none',
        colorOverrideHex: colorHex,
        popWarningActive: false,
        peekStage: stage,
        peekSide: 1,
        peekHideX: cfg.hideX,
        peekTargetX: cfg.targetX,
        peekHoldTimer: Math.max(1.15, (this.scenario.targetLifetimeSec || 2.0) * 0.72),
        peekLeadTimer: cfg.leadSec,
        isPrimaryThreat: cfg.isPrimary,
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
    }
  }

  private spawnAudioHoldTarget(forIdlePreview: boolean): void {
    const id = `t-${++this.targetSeq}`;
    const sizeMult = clamp(this.quickTweak.sizeMultiplier || 1, QUICK_MULT_MIN, QUICK_MULT_MAX);
    const speedMult = clamp(this.quickTweak.speedMultiplier || 1, QUICK_MULT_MIN, QUICK_MULT_MAX);
    const effRadius = this.scenario.targetRadius * sizeMult;
    const botScale = clamp(effRadius, 0.45, 2.2);
    const maxHp = Math.max(1, this.scenario.targetHp);
    const eye = this.getEyePosition(this.tmpEye);
    const runNow = this.runClockMs;

    const side: -1 | 1 = forIdlePreview ? -1 : this.targetRandom(false) < 0.5 ? -1 : 1;
    const isWideSprint = forIdlePreview ? true : this.targetRandom(false) < 0.5;
    const z = -16.0;
    const sightCornerX = side * (AUDIO_HOLD_CORNER_EDGE_X * (16.0 / 14.5));
    const peekHideX = side * 3.75;
    const peekOffset = isWideSprint ? 1.55 : 0.42;
    const peekTargetX = sightCornerX - side * peekOffset;
    const speed = (isWideSprint ? 5.4 : 3.6) * speedMult;

    const handle = createTarget({
      targetId: id,
      shape: 'bot',
      radius: effRadius,
      maxHp,
      sceneSettings: this.renderScene,
      tacticalArmor: true,
    });
    const initialGroupScale = handle.group.scale.x || 1;
    const startX = forIdlePreview ? peekTargetX : peekHideX;
    const stage: PeekStage = forIdlePreview ? 'holding' : 'hidden';

    handle.group.position.set(startX, 0, z);
    handle.group.scale.setScalar(initialGroupScale * this.smoothAdaptiveScale);
    handle.group.rotation.y = Math.atan2(this.playerPos.x - startX, this.playerPos.z - z);
    this.targetsGroup.add(handle.group);
    handle.group.updateMatrixWorld();
    handle.updateOutlineDistance?.(eye.distanceTo(handle.group.position));

    if (!forIdlePreview && this.phase === 'running') {
      const cuePan = computeStereoPan(
        eye,
        this.yawRad,
        this.tmpAuxPt.set(side * 3.25, 1.2, -15.0),
      );
      this.audio.playAudioHoldCue(isWideSprint ? 'wide_sprint' : 'tight_slice', {
        pan: cuePan,
        distanceAtten: 0.92,
      });
    }

    const occluded = this.isTargetOccludedFromEye(eye, handle);
    this.targets.push({
      id,
      handle,
      position: new THREE.Vector3(startX, 0, z),
      velocity: new THREE.Vector3(),
      hp: maxHp,
      maxHp,
      baseRadius: 0.22 * botScale,
      initialGroupScale,
      targetGroupScale: initialGroupScale,
      smoothQuickScale: initialGroupScale,
      dynamicScaleFactor: 1,
      spawnSizeMult: sizeMult,
      hitFlash: 0,
      spawnedAtMs: runNow,
      visibleAtMs: occluded ? null : runNow,
      firstHitAtMs: null,
      initialLifetimeSec: this.scenario.targetLifetimeSec,
      lifetimeRemainingSec: this.scenario.targetLifetimeSec,
      hasLifetime: false,
      strafeDir: -side,
      strafeSpeed: speed,
      strafeTimer: 0.6,
      pauseTimer: 0,
      stridePhase: this.targetRandom(forIdlePreview) * Math.PI * 2,
      smoothLeanRad: 0,
      footstepAccumDist: isWideSprint ? 0.85 : 0,
      verticalVel: 0,
      jumpTimer: 99,
      orbitPhase: 0,
      orbitFreqX: 1,
      orbitFreqY: 1,
      orbitFreqZ: 1,
      orbitCenterZ: z,
      isStaticAnchor: false,
      gridCell: -1,
      windowIndex: -1,
      isRing360: false,
      ringAngle: 0,
      ringRadius: Math.abs(z),
      decisionRole: 'none',
      colorOverrideHex: null,
      popWarningActive: false,
      peekStage: stage,
      peekSide: side,
      peekHideX,
      peekTargetX,
      peekHoldTimer: isWideSprint ? 1.15 : 1.35,
      peekLeadTimer: forIdlePreview ? 0 : 0.45,
      silentTightPeek: !isWideSprint,
      gridNumber: -1,
      gridRow: -1,
      gridCol: -1,
      gridCleared: false,
      gridErrorTimer: 0,
      wasOccluded: occluded,
      preaimMeasured: forIdlePreview ? true : !occluded,
      prevYawDeg: 0,
      prevPitchDeg: 0,
      hasPrevAngles: false,
    });
  }

  private spawnSmokeEdgeTarget(lane: 'grounded' | 'oneway', forIdlePreview: boolean): void {
    const id = `t-${++this.targetSeq}`;
    const sizeMult = clamp(this.quickTweak.sizeMultiplier || 1, QUICK_MULT_MIN, QUICK_MULT_MAX);
    const speedMult = clamp(this.quickTweak.speedMultiplier || 1, QUICK_MULT_MIN, QUICK_MULT_MAX);
    const effRadius = this.scenario.targetRadius * sizeMult;
    const botScale = clamp(effRadius, 0.45, 2.2);
    const maxHp = Math.max(1, this.scenario.targetHp);
    const eye = this.getEyePosition(this.tmpEye);
    const runNow = this.runClockMs;

    const isCrouch =
      lane === 'oneway' && !forIdlePreview ? this.targetRandom(false) < 0.28 : false;

    let x = 0;
    let z = -15.5;
    let peekHideX = 0;
    let peekTargetX = 0;
    let strafeDir = 1;

    if (lane === 'grounded') {
      z = SMOKE_GROUNDED_SPEC.z - 0.16;
      const outSide = forIdlePreview ? 1 : this.targetRandom(false) < 0.5 ? -1 : 1;
      peekHideX = SMOKE_GROUNDED_SPEC.x + outSide * 0.42;
      peekTargetX =
        SMOKE_GROUNDED_SPEC.x +
        outSide * (SMOKE_GROUNDED_SPEC.radius + this.targetRandRange(0.02, 0.34, forIdlePreview));
      x = forIdlePreview ? SMOKE_GROUNDED_SPEC.x + SMOKE_GROUNDED_SPEC.radius + 0.12 : peekHideX;
      strafeDir = outSide;
    } else {
      z = SMOKE_ONEWAY_SPEC.z - 0.55;
      peekHideX = SMOKE_ONEWAY_SPEC.x - 1.32;
      peekTargetX = SMOKE_ONEWAY_SPEC.x + 1.32;
      x = forIdlePreview
        ? SMOKE_ONEWAY_SPEC.x
        : this.targetRandRange(peekHideX + 0.15, peekTargetX - 0.15, false);
      strafeDir = this.targetRandom(forIdlePreview) < 0.5 ? -1 : 1;
    }

    const handle = createTarget({
      targetId: id,
      shape: 'bot',
      radius: effRadius,
      maxHp,
      sceneSettings: this.renderScene,
      crouched: isCrouch,
      tacticalArmor: true,
    });
    const initialGroupScale = handle.group.scale.x || 1;
    handle.group.position.set(x, 0, z);
    handle.group.scale.setScalar(initialGroupScale * this.smoothAdaptiveScale);
    handle.group.rotation.y = Math.atan2(this.playerPos.x - x, this.playerPos.z - z);
    this.targetsGroup.add(handle.group);
    handle.group.updateMatrixWorld();
    handle.updateOutlineDistance?.(eye.distanceTo(handle.group.position));

    const speed =
      this.targetRandRange(this.scenario.speedMin, this.scenario.speedMax, forIdlePreview) *
      speedMult;

    this.targets.push({
      id,
      handle,
      position: new THREE.Vector3(x, 0, z),
      velocity: new THREE.Vector3(),
      hp: maxHp,
      maxHp,
      baseRadius: 0.22 * botScale,
      initialGroupScale,
      targetGroupScale: initialGroupScale,
      smoothQuickScale: initialGroupScale,
      dynamicScaleFactor: 1,
      spawnSizeMult: sizeMult,
      hitFlash: 0,
      spawnedAtMs: runNow,
      visibleAtMs: runNow,
      firstHitAtMs: null,
      initialLifetimeSec: 0,
      lifetimeRemainingSec: 0,
      hasLifetime: false,
      strafeDir,
      strafeSpeed: speed,
      strafeTimer: this.targetRandRange(0.55, 1.15, forIdlePreview),
      pauseTimer: 0,
      stridePhase: this.targetRandom(forIdlePreview) * Math.PI * 2,
      smoothLeanRad: 0,
      footstepAccumDist: 0,
      verticalVel: 0,
      jumpTimer: 99,
      orbitPhase: 0,
      orbitFreqX: 1,
      orbitFreqY: 1,
      orbitFreqZ: 1,
      orbitCenterZ: z,
      isStaticAnchor: false,
      gridCell: -1,
      windowIndex: -1,
      isRing360: false,
      ringAngle: 0,
      ringRadius: Math.abs(z),
      decisionRole: 'none',
      colorOverrideHex: null,
      popWarningActive: false,
      peekStage: lane === 'grounded' && !forIdlePreview ? 'peeking_out' : 'holding',
      peekSide: strafeDir < 0 ? -1 : 1,
      peekHideX,
      peekTargetX,
      peekHoldTimer: this.targetRandRange(0.85, 1.35, forIdlePreview),
      smokeLane: lane,
      crouched: isCrouch,
      gridNumber: -1,
      gridRow: -1,
      gridCol: -1,
      gridCleared: false,
      gridErrorTimer: 0,
      wasOccluded: false,
      preaimMeasured: true,
      prevYawDeg: 0,
      prevPitchDeg: 0,
      hasPrevAngles: false,
    });
  }

  private spawnPreaimRouteTargets(forIdlePreview: boolean, preservePlayer = false): void {
    this.clearTargets();
    const route = this.getActivePreaimRoute();
    this.preaimClearedAngleIds.clear();
    this.preaimActiveWaypointIdx = 0;
    this.preaimReachedWaypointIdx = 0;
    this.preaimOverPeekHoldSec = 0;
    this.preaimOverPeekFlagged = false;
    this.preaimOverPeekCount = 0;
    this.preaimOverPeekSoundPlayed = false;
    this.preaimOverPeekAngleIds = [];
    this.preaimMaxThreatRatio = 0;
    if (!route) {
      this.preaimActiveAngles = [];
      return;
    }

    const orderedAngles = [...route.angles].sort((a, b) => a.order - b.order);
    let selectedAngles = orderedAngles;
    if (this.preaimFocusAngleIds && this.preaimFocusAngleIds.length > 0) {
      const byId = new Map(orderedAngles.map((a) => [a.id, a]));
      const focused: PreaimDefenderAngle[] = [];
      for (const id of this.preaimFocusAngleIds) {
        const match = byId.get(id);
        if (match && !focused.some((x) => x.id === match.id)) {
          focused.push(match);
        }
      }
      if (focused.length > 0) {
        selectedAngles = focused;
      }
    } else if (this.getEffectivePreaimSpawnMode() === 'random' && orderedAngles.length > 6) {
      const targetCount = getPreaimRandomSlotCount(orderedAngles.length);
      const pool = [...orderedAngles];
      for (let i = pool.length - 1; i > 0; i--) {
        const j = Math.floor(this.targetRandom(forIdlePreview) * (i + 1));
        const tmp = pool[i];
        pool[i] = pool[j];
        pool[j] = tmp;
      }
      const picked = pool.slice(0, targetCount);
      // Guarantee at least one elevated or crate-top off-angle is present in random deployment
      const isElevatedHold = (a: PreaimDefenderAngle): boolean => {
        const floorY = getFloorElevationAt(route, a.position[0], a.position[2], a.position[1]);
        return a.position[1] > floorY + 0.2 || a.position[1] > route.baseFloorY + 0.8;
      };
      if (!picked.some(isElevatedHold)) {
        const elevCandidate = pool.slice(targetCount).find(isElevatedHold);
        if (elevCandidate && picked.length > 0) {
          picked[picked.length - 1] = elevCandidate;
        }
      }
      selectedAngles = picked.sort((a, b) => a.order - b.order);
    }

    this.preaimActiveAngles = selectedAngles;

    let startIndex = 0;
    if (this.preaimCheckpointIndex !== null && selectedAngles.length > 0) {
      startIndex = clamp(this.preaimCheckpointIndex, 0, selectedAngles.length - 1);
      this.preaimCheckpointIndex = startIndex;
      for (let k = 0; k < startIndex; k++) {
        this.preaimClearedAngleIds.add(selectedAngles[k].id);
      }
    }

    const startAngle = selectedAngles[startIndex] ?? selectedAngles[0];
    this.preaimActiveWaypointIdx = startAngle?.waypointIndex ?? 0;
    this.preaimReachedWaypointIdx = this.preaimActiveWaypointIdx;

    // Teleport player directly to checkpoint/focus safePos before evaluating initial LOS occlusion
    const shouldTeleportToAnchor =
      !preservePlayer &&
      startAngle !== undefined &&
      (this.preaimCheckpointIndex !== null ||
        (this.preaimFocusAngleIds !== null && this.preaimFocusAngleIds.length > 0));
    if (shouldTeleportToAnchor && startAngle) {
      this.teleportPlayerToAngleSafePos(route, startAngle);
    }

    if (!forIdlePreview) {
      for (let i = startIndex; i < selectedAngles.length; i++) {
        this.ensurePreaimRunAngleStat(selectedAngles[i]);
      }
    }

    const maxHp = Math.max(1, this.scenario.targetHp);
    const eye = this.getEyePosition(this.tmpEye);
    const runNow = this.runClockMs;

    for (let i = startIndex; i < selectedAngles.length; i++) {
      const angle = selectedAngles[i];
      const id = `t-${++this.targetSeq}`;
      const isCrouch = angle.stance === 'crouch';
      const handle = createTarget({
        targetId: id,
        shape: 'bot',
        radius: 1.0,
        maxHp,
        sceneSettings: this.renderScene,
        crouched: isCrouch,
        tacticalArmor: true,
      });

      const [ax, ay, az] = angle.position;
      handle.group.position.set(ax, ay, az);
      handle.group.rotation.y = angle.facingYawRad;
      this.targetsGroup.add(handle.group);
      handle.group.updateMatrixWorld();
      handle.updateOutlineDistance?.(eye.distanceTo(handle.group.position));

      const initialGroupScale = handle.group.scale.x || 1;
      const headPos = getDefenderHeadPosition(angle);
      const occluded = !hasLineOfSight(eye, headPos, this.sceneBuilder.getCoverBoxes(true));

      this.targets.push({
        id,
        handle,
        position: new THREE.Vector3(ax, ay, az),
        velocity: new THREE.Vector3(),
        hp: maxHp,
        maxHp,
        baseRadius: 0.22,
        initialGroupScale,
        targetGroupScale: initialGroupScale,
        smoothQuickScale: initialGroupScale,
        dynamicScaleFactor: 1,
        spawnSizeMult: 1,
        hitFlash: 0,
        spawnedAtMs: runNow,
        visibleAtMs: occluded ? null : runNow,
        firstHitAtMs: null,
        initialLifetimeSec: 0,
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
        orbitCenterZ: az,
        isStaticAnchor: true,
        gridCell: -1,
        windowIndex: -1,
        isRing360: false,
        ringAngle: 0,
        ringRadius: Math.hypot(ax, az),
        decisionRole: 'none',
        colorOverrideHex: null,
        popWarningActive: false,
        peekStage: 'holding',
        peekSide: 1,
        peekHideX: ax,
        peekTargetX: ax,
        peekHoldTimer: 0,
        gridNumber: -1,
        gridRow: -1,
        gridCol: -1,
        gridCleared: false,
        gridErrorTimer: 0,
        wasOccluded: occluded,
        preaimMeasured: forIdlePreview ? true : !occluded,
        preaimAngle: angle,
        crouched: isCrouch,
        exposedAccumSec: 0,
        threatExposureSec: 0,
        prevYawDeg: 0,
        prevPitchDeg: 0,
        hasPrevAngles: false,
      });
    }

    this.syncPreaimTeachingState();
  }

  private updatePreaimCorridorFrame(dt: number, now: number): void {
    const route = this.getActivePreaimRoute();
    if (!route) return;

    // Advance active floor waypoint chevron as player moves through staging circles or clears angles
    let nextWpIdx = this.preaimActiveWaypointIdx;
    for (let i = 0; i < route.waypoints.length; i++) {
      const wp = route.waypoints[i];
      const dist = Math.hypot(this.playerPos.x - wp.position[0], this.playerPos.z - wp.position[2]);
      if (dist <= wp.radius + 0.35 && Math.abs(this.playerPos.y - wp.position[1]) <= 1.35) {
        this.preaimReachedWaypointIdx = Math.max(this.preaimReachedWaypointIdx, wp.index);
        nextWpIdx = Math.max(nextWpIdx, wp.index);
      }
    }
    const activeAngles = this.getActivePreaimAngles(route);
    const nextAngle = activeAngles.find((a) => !this.preaimClearedAngleIds.has(a.id));
    if (
      nextAngle &&
      route.waypoints[nextAngle.waypointIndex] &&
      Math.abs(this.playerPos.y - route.waypoints[nextAngle.waypointIndex].position[1]) <= 1.35
    ) {
      nextWpIdx = Math.max(nextWpIdx, nextAngle.waypointIndex);
    }
    if (nextWpIdx !== this.preaimActiveWaypointIdx) {
      this.preaimActiveWaypointIdx = nextWpIdx;
      this.syncPreaimTeachingState();
    }

    const eye = this.getEyePosition(this.tmpEye);
    const threatLevel = this.getEffectivePreaimThreatLevel();
    const windowSec =
      threatLevel !== 'off' ? PREAIM_THREAT_REACTION_MS[threatLevel] / 1000 : Infinity;

    const exposedIds: string[] = [];
    let maxRatio = 0;
    let triggeredCounterFire = false;

    for (let i = 0; i < this.targets.length; i++) {
      const t = this.targets[i];
      const angle = t.preaimAngle;
      if (!angle) continue;

      const headPos = getDefenderHeadPosition(angle);
      this.tmpOccDir.set(headPos.x - eye.x, headPos.y - eye.y, headPos.z - eye.z);
      const dist = this.tmpOccDir.length();
      let unobstructed = true;
      if (dist >= 0.2) {
        this.tmpOccDir.divideScalar(dist);
        unobstructed = !this.raycastCoverBoxes(eye, this.tmpOccDir, dist - 0.05, true);
      }

      const stat = this.ensurePreaimRunAngleStat(angle);

      if (unobstructed) {
        exposedIds.push(angle.id);
        t.exposedAccumSec = (t.exposedAccumSec ?? 0) + dt;
        stat.liveExposedSec = t.exposedAccumSec;

        if (threatLevel !== 'off') {
          t.threatExposureSec = (t.threatExposureSec ?? 0) + dt;
          const desiredYaw = Math.atan2(
            this.playerPos.x - t.position.x,
            this.playerPos.z - t.position.z,
          );
          t.handle.group.rotation.y +=
            wrapRad(desiredYaw - t.handle.group.rotation.y) * Math.min(1, dt * 10);
          t.stridePhase += dt * 5.2;
          t.handle.setStride(t.stridePhase, 0.22, Math.sin(t.stridePhase * 1.35) * 0.055);

          if (t.threatExposureSec >= windowSec) {
            const pan = computeStereoPan(eye, this.yawRad, t.position);
            const distanceAtten = clamp(18 / Math.max(6, dist), 0.38, 1.0);
            this.audio.playEnemyCounterFire?.({ pan, distanceAtten });
            if (this.settings.training.showTracers) {
              this.effects.spawnTracer(
                this.tmpWorldProbe.set(headPos.x, headPos.y - 0.14, headPos.z),
                this.tmpAuxPt.set(eye.x + 0.15, eye.y - 0.18, eye.z),
                '#FF3B52',
              );
            }
            this.preaimCounterFireCount += 1;
            this.preaimCounterFireSeq += 1;
            this.preaimCounterFireAngle = angle;
            stat.counterFired += 1;
            this.score = Math.max(0, this.score - 25);
            t.threatExposureSec = windowSec * 0.35;
            triggeredCounterFire = true;
          }
          maxRatio = Math.max(maxRatio, clamp(t.threatExposureSec / windowSec, 0, 1));
        }
      } else {
        t.threatExposureSec = Math.max(0, (t.threatExposureSec ?? 0) - dt * 2.2);
        if (threatLevel !== 'off' && t.threatExposureSec > 0) {
          maxRatio = Math.max(maxRatio, clamp(t.threatExposureSec / windowSec, 0, 1));
        }
        t.handle.setStride(t.stridePhase, 0, 0);
      }
    }

    this.preaimMaxThreatRatio = threatLevel === 'off' ? 0 : maxRatio;
    this.preaimOverPeekAngleIds = exposedIds.length >= 2 ? exposedIds : [];

    // Evaluate simultaneous Over-Peek exposure (>= 2 uncleared living angles for > 220ms)
    this.tmpLivingPreaimAngles.length = 0;
    for (let i = 0; i < this.targets.length; i++) {
      const angle = this.targets[i].preaimAngle;
      if (angle) {
        this.tmpLivingPreaimAngles.push(angle);
      }
    }

    const exposure = evaluateOverPeekExposure(
      eye,
      this.tmpLivingPreaimAngles,
      this.sceneBuilder.getCoverBoxes(true),
    );
    if (exposure.isOverPeek) {
      this.preaimOverPeekHoldSec += dt;
      this.preaimOverPeekCount = exposure.count;
      if (this.preaimOverPeekHoldSec >= 0.12) {
        for (const expId of exposedIds) {
          const st = this.preaimRunAngleStats.get(expId);
          if (st) st.overPeeked = true;
        }
      }
      if (this.preaimOverPeekHoldSec >= 0.22) {
        const newlyFlagged = !this.preaimOverPeekFlagged || !this.preaimOverPeekSoundPlayed;
        this.preaimOverPeekFlagged = true;
        if (!this.preaimOverPeekSoundPlayed) {
          this.preaimOverPeekSoundPlayed = true;
          this.audio.playError();
        }
        if (newlyFlagged || triggeredCounterFire) {
          this.emitHud(true, now);
          return;
        }
      }
    } else {
      this.preaimOverPeekHoldSec = 0;
      this.preaimOverPeekSoundPlayed = false;
      if (this.preaimOverPeekFlagged) {
        this.preaimOverPeekFlagged = false;
        this.preaimOverPeekCount = 0;
        this.emitHud(true, now);
        return;
      }
    }

    if (triggeredCounterFire) {
      this.emitHud(true, now);
    }
  }

  private spawnDecisionCue(forIdlePreview: boolean): void {
    this.decisionPhase = 'cue';
    this.decisionCueColor =
      this.targetRandom(forIdlePreview) < 0.5 ? DECISION_COLOR_RED : DECISION_COLOR_TEAL;
    const z = -Math.max(6, this.scenario.distanceMin);
    this.spawnDecisionSphere(0, this.scenario.spawnCenterY, z, this.decisionCueColor, 'cue', forIdlePreview);
    if (!forIdlePreview && this.phase === 'running') {
      this.tracker.setAnchor(this.getEffectiveYawDeg(), this.getEffectivePitchDeg());
    }
  }

  private spawnDecisionChoice(forIdlePreview: boolean): void {
    this.decisionPhase = 'choice';
    const decoyColor =
      this.decisionCueColor === DECISION_COLOR_RED ? DECISION_COLOR_TEAL : DECISION_COLOR_RED;
    const matchOnLeft = forIdlePreview ? true : this.targetRandom(false) < 0.5;
    const z = -Math.max(6, this.scenario.distanceMin);
    const sizeMult = clamp(this.quickTweak.sizeMultiplier || 1, QUICK_MULT_MIN, QUICK_MULT_MAX);
    const effRadius = Math.max(SPHERE_RADIUS_MIN, this.scenario.targetRadius * sizeMult);
    const minY = effRadius + 0.45;
    const maxY = 9.0;
    const halfH = Math.min(1.15, Math.max(0, this.scenario.spawnHeight * 0.35));

    const leftX = forIdlePreview ? -3.3 : -this.targetRandRange(2.0, 5.5);
    const rightX = forIdlePreview ? 3.3 : this.targetRandRange(2.0, 5.5);
    const leftY = forIdlePreview
      ? this.scenario.spawnCenterY
      : clamp(this.scenario.spawnCenterY + this.targetRandRange(-halfH, halfH), minY, maxY);
    const rightY = forIdlePreview
      ? this.scenario.spawnCenterY
      : clamp(this.scenario.spawnCenterY + this.targetRandRange(-halfH, halfH), minY, maxY);

    this.spawnDecisionSphere(
      leftX,
      leftY,
      z,
      matchOnLeft ? this.decisionCueColor : decoyColor,
      matchOnLeft ? 'match' : 'decoy',
      forIdlePreview,
    );
    this.spawnDecisionSphere(
      rightX,
      rightY,
      z,
      matchOnLeft ? decoyColor : this.decisionCueColor,
      matchOnLeft ? 'decoy' : 'match',
      forIdlePreview,
    );

    if (!forIdlePreview && this.phase === 'running') {
      this.tracker.setAnchor(this.getEffectiveYawDeg(), this.getEffectivePitchDeg());
    }
  }

  private spawnDecisionSphere(
    x: number,
    y: number,
    z: number,
    colorHex: '#FF4655' | '#00D4C0',
    role: 'cue' | 'match' | 'decoy',
    forIdlePreview: boolean,
  ): void {
    const id = `t-${++this.targetSeq}`;
    const sizeMult = clamp(this.quickTweak.sizeMultiplier || 1, QUICK_MULT_MIN, QUICK_MULT_MAX);
    const effRadius = Math.max(SPHERE_RADIUS_MIN, this.scenario.targetRadius * sizeMult);

    const handle = createTarget({
      targetId: id,
      shape: 'sphere',
      radius: effRadius,
      maxHp: 1,
      sceneSettings: this.renderScene,
    });
    handle.setColorOverride?.(colorHex);
    handle.group.position.set(x, y, z);
    this.targetsGroup.add(handle.group);
    handle.group.updateMatrixWorld();

    const initialGroupScale = handle.group.scale.x || 1;
    handle.group.scale.setScalar(initialGroupScale * this.smoothAdaptiveScale);
    const runNow = this.runClockMs;
    const hasLifetime = !forIdlePreview && role !== 'cue' && this.scenario.targetLifetimeSec > 0;

    this.targets.push({
      id,
      handle,
      position: new THREE.Vector3(x, y, z),
      velocity: new THREE.Vector3(),
      hp: 1,
      maxHp: 1,
      baseRadius: effRadius,
      initialGroupScale,
      targetGroupScale: initialGroupScale,
      smoothQuickScale: initialGroupScale,
      dynamicScaleFactor: 1,
      spawnSizeMult: sizeMult,
      hitFlash: 0,
      spawnedAtMs: runNow,
      visibleAtMs: runNow,
      firstHitAtMs: null,
      initialLifetimeSec: this.scenario.targetLifetimeSec,
      lifetimeRemainingSec: this.scenario.targetLifetimeSec,
      hasLifetime,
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
      isStaticAnchor: role === 'cue',
      gridCell: -1,
      windowIndex: -1,
      isRing360: false,
      ringAngle: 0,
      ringRadius: Math.abs(z),
      decisionRole: role,
      colorOverrideHex: colorHex,
      popWarningActive: false,
      peekStage: 'holding',
      peekSide: 1,
      peekHideX: x,
      peekTargetX: x,
      peekHoldTimer: 0,
      gridNumber: -1,
      gridRow: -1,
      gridCol: -1,
      gridCleared: false,
      gridErrorTimer: 0,
      wasOccluded: false,
      preaimMeasured: true,
      prevYawDeg: 0,
      prevPitchDeg: 0,
      hasPrevAngles: false,
    });
  }

  private spawnSchulteGrid(forIdlePreview = false): void {
    const numbers = Array.from({ length: 16 }, (_, i) => i);
    for (let i = numbers.length - 1; i > 0; i--) {
      const j = Math.floor(this.targetRandom(forIdlePreview) * (i + 1));
      const tmp = numbers[i];
      numbers[i] = numbers[j];
      numbers[j] = tmp;
    }

    const sizeMult = clamp(this.quickTweak.sizeMultiplier || 1, QUICK_MULT_MIN, QUICK_MULT_MAX);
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
        sceneSettings: this.renderScene,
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
        smoothQuickScale: initialGroupScale,
        dynamicScaleFactor: 1,
        spawnSizeMult: sizeMult,
        hitFlash: 0,
        spawnedAtMs: runNow,
        visibleAtMs: runNow,
        firstHitAtMs: null,
        initialLifetimeSec: 0,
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
        isStaticAnchor: false,
        gridCell: -1,
        windowIndex: -1,
        isRing360: false,
        ringAngle: 0,
        ringRadius: Math.abs(z),
        decisionRole: 'none',
        colorOverrideHex: null,
        popWarningActive: false,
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
    const sizeMult = clamp(this.quickTweak.sizeMultiplier || 1, QUICK_MULT_MIN, QUICK_MULT_MAX);
    const isBot = this.scenario.targetShape === 'bot';
    const effRadius =
      this.scenario.targetShape === 'sphere'
        ? Math.max(SPHERE_RADIUS_MIN, this.scenario.targetRadius * sizeMult)
        : this.scenario.targetRadius * sizeMult;
    const maxHp = Math.max(1, this.scenario.targetHp);
    const speedMult = clamp(this.quickTweak.speedMultiplier || 1, QUICK_MULT_MIN, QUICK_MULT_MAX);

    const handle = createTarget({
      targetId: id,
      shape: this.scenario.targetShape,
      radius: effRadius,
      maxHp,
      sceneSettings: this.renderScene,
    });
    const initialGroupScale = handle.group.scale.x || 1;

    const distMin = Math.max(6, this.scenario.distanceMin);
    const distMax = Math.max(distMin, this.scenario.distanceMax);
    const baseZ = -this.targetRandRange(distMin, distMax, forIdlePreview);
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
    let isStaticAnchor = false;
    let gridCell = -1;
    let windowIndex = -1;
    let isRing360 = false;
    let ringAngle = 0;
    let ringRadius = (distMin + distMax) * 0.5;

    const move = this.scenario.movement;
    const spawnStyle = this.getEffectiveSpawnStyle();

    if (move === 'peek') {
      // angle-hold / jiggle-peek: emerges from behind peek_corner wall (x in [-11.6, -0.6], z = -14.5)
      z = -16.0;
      peekHideX = -2.15;
      const roll = this.targetRandom(forIdlePreview);
      if (roll < 0.34) {
        peekTargetX = this.targetRandRange(0.35, 1.0, forIdlePreview); // tight shoulder peek
      } else if (roll < 0.68) {
        peekTargetX = this.targetRandRange(1.05, 1.85, forIdlePreview); // standard peek
      } else {
        peekTargetX = this.targetRandRange(2.15, 3.45, forIdlePreview); // wide swing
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
      z = -this.targetRandRange(Math.max(15.8, distMin), Math.max(16.6, distMax), forIdlePreview);
      peekSide = this.targetRandom(forIdlePreview) < 0.5 ? -1 : 1;
      peekHideX = peekSide * 2.8;
      const peekInward = this.targetRandom(forIdlePreview) < 0.52;
      peekTargetX = peekInward
        ? peekSide * this.targetRandRange(0.15, 0.55, forIdlePreview)
        : peekSide * this.targetRandRange(4.95, Math.min(6.2, halfW + 0.4), forIdlePreview);
      if (forIdlePreview) {
        x = 0.0;
        peekStage = 'holding';
      } else {
        x = peekHideX;
        peekStage = 'peeking_out';
      }
      peekHoldTimer = Math.max(0.55, this.scenario.targetLifetimeSec * 0.75 || 1.3);
    } else if (spawnStyle === 'preaim_corridor') {
      const eye = this.getEyePosition(this.tmpEye);
      const spot = this.pickPreaimSpot(eye, forIdlePreview);
      x = spot.x;
      z = spot.z;
      y = 0;
    } else if (spawnStyle === 'grid_4x4') {
      const layout = this.computeGrid4x4Layout(effRadius);
      gridCell = this.pickGrid4x4Cell(forIdlePreview);
      const row = Math.floor(gridCell / 4);
      const col = gridCell % 4;
      x = (col - 1.5) * layout.step;
      y = layout.centerY + (1.5 - row) * layout.step;
      z = layout.z;
    } else if (spawnStyle === 'ring_360') {
      isRing360 = true;
      const centerZ = this.getRing360CenterZ();
      const maxSafeRadius = this.scenario.arena === 'range' ? 18.5 : 9.5;
      ringRadius = clamp(this.targetRandRange(distMin, distMax, forIdlePreview), 6, maxSafeRadius);
      if (forIdlePreview) {
        const idx = this.targets.length;
        const previewOffsets = [0, -0.45, 0.45, -0.85, 0.85];
        ringAngle = previewOffsets[idx % previewOffsets.length];
      } else {
        ringAngle = this.pickRing360Angle(ringRadius, isBot ? 1.5 : effRadius * 3);
      }
      x = -Math.sin(ringAngle) * ringRadius;
      z = centerZ - Math.cos(ringAngle) * ringRadius;
      y = isBot ? 0 : this.scenario.spawnCenterY;
    } else if (spawnStyle === 'five_windows') {
      windowIndex = this.pickFiveWindowIndex(forIdlePreview);
      x = FIVE_WINDOW_XS[windowIndex];
      z = -20.0;
      y = isBot ? 0 : clamp(this.scenario.spawnCenterY, 1.15, 1.95);
    } else if (spawnStyle === 'head_glitch') {
      const hgHalfW = Math.min(halfW, 6.8);
      const picked = this.pickSpacedHorizontalX(hgHalfW, isBot, effRadius, forIdlePreview);
      x = picked;
      z = -17.0;
      y = isBot ? 0 : Math.max(HEAD_GLITCH_WALL_Y + effRadius * 0.45, this.scenario.spawnCenterY);
    } else if (spawnStyle === 'slope_ramp') {
      const slopeHalfW = Math.min(halfW, 7.3);
      const picked = this.pickSpacedSlopePosition(slopeHalfW, isBot, effRadius, forIdlePreview);
      x = picked.x;
      z = picked.z;
      const rampY = getSlopeRampHeightAt(x);
      y = isBot ? rampY : rampY + Math.max(effRadius + 0.45, 1.35);
    } else if (move === 'center_return' || move === 'motion_return') {
      z = -((distMin + distMax) * 0.5);
      if (this.nextIsCenter || forIdlePreview) {
        x = 0;
        y = isBot ? 0 : this.scenario.spawnCenterY;
        isStaticAnchor = true;
      } else {
        const picked = this.pickSpacedPosition(
          halfW,
          halfH,
          isBot,
          effRadius,
          distMin,
          distMax,
          true,
          null,
          forIdlePreview,
        );
        x = picked.x;
        y = picked.y;
        z = picked.z;
        isStaticAnchor = move === 'center_return';
      }
      if (!forIdlePreview) this.nextIsCenter = !this.nextIsCenter;
    } else if (move === 'orbit') {
      x = 0;
      y = isBot ? 0 : this.scenario.spawnCenterY;
      z = -((distMin + distMax) * 0.5);
    } else if (move === 'falling') {
      x = forIdlePreview ? 0 : this.targetRandRange(-halfW * 0.85, halfW * 0.85, false);
      y = forIdlePreview
        ? this.targetRandRange(3.6, 4.8, true)
        : this.targetRandRange(5.8, 6.8, false);
      z = -this.targetRandRange(distMin, distMax, forIdlePreview);
    } else if (this.scenario.lineTraceGuide && forIdlePreview) {
      x = 2.6;
      y = this.scenario.spawnCenterY + 0.55;
      z = -distMin;
    } else {
      const picked = this.pickSpacedPosition(
        halfW,
        halfH,
        isBot,
        effRadius,
        distMin,
        distMax,
        false,
        this.scenario.lineTraceGuide ? this.lineTraceAnchor : null,
        forIdlePreview,
      );
      x = picked.x;
      y = move === 'parabolic'
        ? clamp(picked.y, effRadius + 0.35, forIdlePreview ? 4.6 : 4.2)
        : picked.y;
      z = picked.z;
    }

    const hasLifetime =
      !forIdlePreview &&
      this.scenario.targetLifetimeSec > 0 &&
      move !== 'peek' &&
      move !== 'iso_peek';
    const startDynScale = hasLifetime && this.scenario.growAndPop ? 0.42 : 1;

    handle.group.position.set(x, y, z);
    handle.group.scale.setScalar(initialGroupScale * startDynScale * this.smoothAdaptiveScale);
    if (isBot) {
      handle.group.rotation.y = Math.atan2(this.playerPos.x - x, this.playerPos.z - z);
    }
    this.targetsGroup.add(handle.group);
    handle.group.updateMatrixWorld();

    const eye = this.getEyePosition(this.tmpEye);
    if (isBot) {
      handle.updateOutlineDistance?.(eye.distanceTo(handle.group.position));
    }

    // Play subtle stereo spawn footstep cue for 360 surround & five-window sniper peeks
    if (!forIdlePreview && this.phase === 'running' && (isRing360 || spawnStyle === 'five_windows')) {
      const spawnPan = computeStereoPan(eye, this.yawRad, handle.group.position);
      this.audio.playBotFootstep({ pan: spawnPan, distanceAtten: isRing360 ? 0.85 : 0.6 });
    }

    const speed = isStaticAnchor
      ? 0
      : this.targetRandRange(this.scenario.speedMin, this.scenario.speedMax, forIdlePreview) *
        speedMult;
    const strafeDir =
      (move === 'falling' || (move === 'motion_return' && !isStaticAnchor)) && Math.abs(x) > 0.4
        ? x > 0
          ? -1
          : 1
        : this.targetRandom(forIdlePreview) < 0.5
          ? -1
          : 1;
    const velocity = new THREE.Vector3();
    if (move === 'floating' || move === 'bounce') {
      const angle = this.targetRandom(forIdlePreview) * Math.PI * 2;
      velocity.set(
        Math.cos(angle) * speed,
        move === 'bounce'
          ? this.targetRandRange(1.2, 3.0, forIdlePreview)
          : Math.sin(angle) * speed * 0.65,
        0,
      );
    } else if (move === 'parabolic') {
      velocity.set(
        strafeDir * speed,
        this.targetRandRange(5.5, 9.2, forIdlePreview) * Math.sqrt(speedMult),
        0,
      );
    } else if (move === 'falling') {
      velocity.set(strafeDir * speed, -0.6 * speedMult, 0);
    } else if (move === 'motion_return' && !isStaticAnchor) {
      velocity.set(strafeDir * speed, 0, 0);
    }

    const occluded = this.isTargetOccludedFromEye(eye, handle);
    const runNow = this.runClockMs;
    const isEntryDash = this.scenario.combatMechanic === 'entry_dash';
    let dashStyle: 'jet_dash' | 'satchel_hop' | 'neon_slide' | undefined;
    if (isEntryDash) {
      const r = this.targetRandom(forIdlePreview);
      dashStyle = r < 0.38 ? 'jet_dash' : r < 0.72 ? 'satchel_hop' : 'neon_slide';
      if (!forIdlePreview && this.phase === 'running') {
        const pan = computeStereoPan(eye, this.yawRad, handle.group.position);
        this.audio.playEntryDashCue(dashStyle, { pan, distanceAtten: 0.8 });
      }
    }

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
      smoothQuickScale: initialGroupScale,
      dynamicScaleFactor: startDynScale,
      spawnSizeMult: sizeMult,
      hitFlash: 0,
      spawnedAtMs: runNow,
      visibleAtMs: occluded ? null : runNow,
      firstHitAtMs: null,
      initialLifetimeSec: this.scenario.targetLifetimeSec,
      lifetimeRemainingSec: this.scenario.targetLifetimeSec,
      hasLifetime,
      strafeDir,
      strafeSpeed: speed,
      strafeTimer: this.targetRandRange(
        Math.max(0.15, this.scenario.strafeIntervalMin),
        Math.max(0.25, this.scenario.strafeIntervalMax),
        forIdlePreview,
      ),
      pauseTimer: 0,
      stridePhase: this.targetRandom(forIdlePreview) * Math.PI * 2,
      smoothLeanRad: 0,
      footstepAccumDist: peekStage === 'peeking_out' ? 0.75 : 0,
      verticalVel: 0,
      jumpTimer: this.targetRandRange(1.6, 3.4, forIdlePreview),
      orbitPhase: this.targetRandom(forIdlePreview) * Math.PI * 2,
      orbitFreqX: this.targetRandRange(0.75, 1.05, forIdlePreview),
      orbitFreqY: this.targetRandRange(1.15, 1.55, forIdlePreview),
      orbitFreqZ: this.targetRandRange(0.45, 0.7, forIdlePreview),
      orbitCenterZ: -((distMin + distMax) * 0.5),
      isStaticAnchor,
      gridCell,
      windowIndex,
      isRing360,
      ringAngle,
      ringRadius,
      decisionRole: 'none',
      colorOverrideHex: null,
      popWarningActive: false,
      peekStage,
      peekSide,
      peekHideX,
      peekTargetX,
      peekHoldTimer,
      ...(isEntryDash
        ? {
            dashPhase: 'windup' as const,
            dashTimer: 0.18,
            dashStyle,
            dashVelX: 0,
            dashVelZ: 0,
          }
        : {}),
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

    this.updateLineTraceGuide();

    // For single-target scenarios, anchor the flick segment right when the lone target spawns visibly
    if (!forIdlePreview && this.phase === 'running' && this.targets.length === 1 && !occluded) {
      this.tracker.setAnchor(this.getEffectiveYawDeg(), this.getEffectivePitchDeg());
    }
  }

  private computeGrid4x4Layout(effRadius: number): { step: number; centerY: number; z: number } {
    const step = effRadius > 0.38 ? Math.max(1.05, effRadius * 2.76) : 1.05;
    const minCenterY = effRadius + 0.45 + 1.5 * step;
    const centerY = Math.max(minCenterY, this.scenario.spawnCenterY);
    const z = -Math.max(6, this.scenario.distanceMin);
    return { step, centerY, z };
  }

  private pickGrid4x4Cell(forIdlePreview = false): number {
    const occupied = new Set<number>();
    for (let i = 0; i < this.targets.length; i++) {
      if (this.targets[i].gridCell >= 0) occupied.add(this.targets[i].gridCell);
    }
    const fresh: number[] = [];
    const fallback: number[] = [];
    for (let c = 0; c < 16; c++) {
      if (occupied.has(c)) continue;
      fallback.push(c);
      if (c !== this.lastKilledGridCell) fresh.push(c);
    }
    const pool = fresh.length > 0 ? fresh : fallback;
    if (pool.length === 0) return Math.floor(this.targetRandom(forIdlePreview) * 16);
    return pool[Math.floor(this.targetRandom(forIdlePreview) * pool.length)];
  }

  private pickRing360Angle(radius: number, minArcSpace: number): number {
    const minAngleDiff = Math.max(0.28, minArcSpace / Math.max(2, radius));
    let bestAngle =
      this.yawRad +
      (this.targetRandom() < 0.5 ? -1 : 1) * this.targetRandRange(45, 175) * DEG_TO_RAD;
    let bestClearance = -1;

    for (let attempt = 0; attempt < 20; attempt++) {
      const sign = this.targetRandom() < 0.5 ? -1 : 1;
      const offsetRad = this.targetRandRange(45, 175) * DEG_TO_RAD;
      const candidate = this.yawRad + sign * offsetRad;
      let clearance = Math.PI;
      for (let i = 0; i < this.targets.length; i++) {
        const other = this.targets[i];
        if (!other.isRing360) continue;
        const diff = Math.abs(wrapDeg((candidate - other.ringAngle) * RAD_TO_DEG)) * DEG_TO_RAD;
        if (diff < clearance) clearance = diff;
      }
      if (clearance >= minAngleDiff) return candidate;
      if (clearance > bestClearance) {
        bestClearance = clearance;
        bestAngle = candidate;
      }
    }
    return bestAngle;
  }

  private pickFiveWindowIndex(forIdlePreview: boolean): number {
    if (forIdlePreview) {
      const order = [2, 1, 3, 0, 4];
      return order[this.targets.length % order.length];
    }
    const occupied = new Set<number>();
    for (let i = 0; i < this.targets.length; i++) {
      if (this.targets[i].windowIndex >= 0) occupied.add(this.targets[i].windowIndex);
    }
    const fresh: number[] = [];
    const fallback: number[] = [];
    for (let i = 0; i < FIVE_WINDOW_XS.length; i++) {
      if (occupied.has(i)) continue;
      fallback.push(i);
      if (i !== this.lastWindowIndex) fresh.push(i);
    }
    const pool = fresh.length > 0 ? fresh : fallback;
    const chosen =
      pool.length > 0
        ? pool[Math.floor(this.targetRandom() * pool.length)]
        : Math.floor(this.targetRandom() * FIVE_WINDOW_XS.length);
    this.lastWindowIndex = chosen;
    return chosen;
  }

  private pickSpacedHorizontalX(
    halfW: number,
    isBot: boolean,
    effRadius: number,
    forIdlePreview = false,
  ): number {
    const minSpace = Math.max(this.scenario.minSpacing, isBot ? 1.15 * effRadius : effRadius * 2.4);
    const existingXs = new Array<number>(this.targets.length);
    for (let i = 0; i < this.targets.length; i++) {
      existingXs[i] = this.targets[i].position.x;
    }
    const rng = forIdlePreview ? Math.random : () => this.targetRng();
    return pickAntiSqueeze1DX({
      halfWidth: halfW,
      minSpacing: minSpace,
      existingXs,
      lastKilledX: forIdlePreview ? null : (this.lastKilledPos?.x ?? null),
      rng,
    });
  }

  private pickSpacedSlopePosition(
    halfW: number,
    isBot: boolean,
    effRadius: number,
    forIdlePreview = false,
  ): { x: number; z: number } {
    const minSpace = Math.max(this.scenario.minSpacing, isBot ? 1.2 * effRadius : effRadius * 2.4);
    const existingXs = new Array<number>(this.targets.length);
    for (let i = 0; i < this.targets.length; i++) {
      existingXs[i] = this.targets[i].position.x;
    }
    const rng = forIdlePreview ? Math.random : () => this.targetRng();
    const x = pickAntiSqueeze1DX({
      halfWidth: halfW,
      minSpacing: minSpace,
      existingXs,
      lastKilledX: forIdlePreview ? null : (this.lastKilledPos?.x ?? null),
      rng,
    });
    const z = this.targetRandRange(-17.8, -15.4, forIdlePreview);
    return { x, z };
  }

  private updateLineTraceGuide(): void {
    if (!this.scenario.lineTraceGuide || this.targets.length === 0 || this.phase === 'finished') {
      this.lineTraceMesh.visible = false;
      return;
    }
    const target = this.targets[0];
    this.tmpLineDir.subVectors(target.position, this.lineTraceAnchor);
    const len = this.tmpLineDir.length();
    if (len < 0.05) {
      this.lineTraceMesh.visible = false;
      return;
    }
    this.tmpLineMid.addVectors(this.lineTraceAnchor, target.position).multiplyScalar(0.5);
    this.tmpLineDir.divideScalar(len);
    this.lineTraceMesh.position.copy(this.tmpLineMid);
    this.lineTraceMesh.scale.set(1, len, 1);
    this.lineTraceMesh.quaternion.setFromUnitVectors(UP_AXIS, this.tmpLineDir);
    this.lineTraceMesh.visible = true;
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
    const chosen = candidates[Math.floor(this.targetRandom(forIdlePreview) * candidates.length)];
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
    avoidPoint: THREE.Vector3 | null = null,
    forIdlePreview = false,
  ): THREE.Vector3 {
    const minSpace = Math.max(this.scenario.minSpacing, isBot ? 1.15 * effRadius : effRadius * 2.4);
    const centerY = isBot ? 0 : this.scenario.spawnCenterY;
    const minY = isBot ? 0 : Math.max(effRadius + 0.45, this.scenario.spawnCenterY - halfH);
    const maxY = isBot ? 0 : Math.min(9.5, Math.max(minY, this.scenario.spawnCenterY + halfH));
    const existingPositions = new Array<{ x: number; y: number; z: number }>(this.targets.length);
    for (let i = 0; i < this.targets.length; i++) {
      existingPositions[i] = this.targets[i].position;
    }
    const rng = forIdlePreview ? Math.random : () => this.targetRng();
    const lastKillRef = forIdlePreview
      ? null
      : avoidPoint
        ? { x: avoidPoint.x, y: avoidPoint.y, z: avoidPoint.z }
        : this.lastKilledPos;

    const picked = pickAntiSqueeze2D({
      halfWidth: halfW,
      halfHeight: halfH,
      centerY,
      minY,
      maxY,
      distMin,
      distMax,
      minSpacing: minSpace,
      existingPositions,
      lastKilledPos: lastKillRef,
      avoidCenter,
      rng,
    });
    return new THREE.Vector3(picked.x, picked.y, picked.z);
  }

  private updateIdleTargets(dt: number): void {
    const move = this.scenario.movement;
    const spawnStyle = this.getEffectiveSpawnStyle();
    const isHeadGlitch = spawnStyle === 'head_glitch';
    const isSlopeRamp = spawnStyle === 'slope_ramp';
    const eye = this.getEyePosition(this.tmpEye);
    for (let i = 0; i < this.targets.length; i++) {
      const t = this.targets[i];
      if (
        t.handle.shape === 'sphere' &&
        move !== 'static' &&
        move !== 'center_return' &&
        !this.scenario.decisionMode
      ) {
        t.orbitPhase += dt * 0.9;
        t.handle.group.position.x = t.position.x + Math.sin(t.orbitPhase + i) * 0.55;
        t.handle.group.position.y = Math.max(
          t.baseRadius + 0.35,
          t.position.y + Math.cos(t.orbitPhase * 1.3 + i) * (move === 'parabolic' || move === 'falling' ? 0.45 : 0.25),
        );
      } else if (t.handle.shape === 'bot') {
        t.stridePhase += dt * 1.6;
        if (move === 'strafe' || move === 'erratic' || move === 'kinetic') {
          if (t.isRing360) {
            const angOff = Math.sin(this.idleTimeSec * 0.85 + i * 1.7) * 0.1;
            const angVel = Math.cos(this.idleTimeSec * 0.85 + i * 1.7) * 0.085 * t.ringRadius;
            const a = t.ringAngle + angOff;
            t.handle.group.position.x = -Math.sin(a) * t.ringRadius;
            t.handle.group.position.z = this.getRing360CenterZ() - Math.cos(a) * t.ringRadius;
            t.handle.group.rotation.y = Math.atan2(
              this.playerPos.x - t.handle.group.position.x,
              this.playerPos.z - t.handle.group.position.z,
            );
            t.handle.setStride(this.idleTimeSec * 4.2 + i, 0.35, clamp(-angVel * 0.04, -0.1, 0.1));
          } else {
            const offset = Math.sin(this.idleTimeSec * 0.85 + i * 1.7) * 1.1;
            const vel = Math.cos(this.idleTimeSec * 0.85 + i * 1.7) * 0.85 * 1.1;
            let nextX = t.position.x + offset;
            if (isHeadGlitch) nextX = clamp(nextX, -6.8, 6.8);
            else if (isSlopeRamp) nextX = clamp(nextX, -7.3, 7.3);
            t.handle.group.position.x = nextX;
            if (isSlopeRamp) {
              t.handle.group.position.y = getSlopeRampHeightAt(nextX);
            }
            t.handle.setStride(this.idleTimeSec * 4.2 + i, 0.35, clamp(-vel * 0.04, -0.1, 0.1));
          }
        } else {
          t.handle.setStride(t.stridePhase, 0.04, 0);
        }
        t.handle.updateOutlineDistance?.(eye.distanceTo(t.handle.group.position));
      }
    }
  }

  private updateActiveTargets(dt: number, now: number): void {
    const move = this.scenario.movement;
    const spawnStyle = this.getEffectiveSpawnStyle();
    const isHeadGlitch = spawnStyle === 'head_glitch';
    const isSlopeRamp = spawnStyle === 'slope_ramp';
    const halfW = Math.max(1.0, this.scenario.spawnWidth * 0.5);
    const latHalfW = isHeadGlitch
      ? Math.min(halfW, 6.8)
      : isSlopeRamp
        ? Math.min(halfW, 7.3)
        : halfW;
    const halfH = Math.max(0.2, this.scenario.spawnHeight * 0.5);
    const speedMult = clamp(this.quickTweak.speedMultiplier || 1, QUICK_MULT_MIN, QUICK_MULT_MAX);
    const hitColor = this.getEffectiveHitColor();
    const baseColor = this.renderScene.targetColor;
    const eye = this.getEyePosition(this.tmpEye);
    const runNow = this.runClockMs;
    const botCounterStrafePause = Boolean(this.scenario.botCounterStrafePause);
    const measurePreaim = Boolean(this.scenario.measurePreaim);
    const leanLerp = 1 - Math.exp(-14 * dt);

    for (let i = this.targets.length - 1; i >= 0; i--) {
      const t = this.targets[i];
      const isBot = t.handle.shape === 'bot';

      // Decay hit flash tint smoothly (preserving crimson primary-threat highlight in double_swing)
      if (t.hitFlash > 0) {
        t.hitFlash = Math.max(0, t.hitFlash - dt * (this.scenario.scoringMode === 'tracking' ? 6.5 : 5.2));
        if (t.isPrimaryThreat && t.colorOverrideHex) {
          t.handle.setHitFlash(
            Math.max(0.32, t.hitFlash),
            t.hitFlash > 0.05 ? hitColor : t.colorOverrideHex,
            t.colorOverrideHex,
          );
        } else {
          t.handle.setHitFlash(t.hitFlash, hitColor, t.colorOverrideHex ?? baseColor);
        }
      } else if (t.isPrimaryThreat && t.colorOverrideHex) {
        t.handle.setHitFlash(0.32, t.colorOverrideHex, t.colorOverrideHex);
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

      if (this.scenario.combatMechanic === 'entry_dash') {
        this.stepEntryDashTarget(t, dt, latHalfW, speedMult, eye);
      } else if (this.scenario.combatMechanic === 'smoke_edge' && t.smokeLane) {
        this.stepSmokeEdgeTarget(t, dt, speedMult);
      } else if (this.scenario.combatMechanic === 'spray_transfer') {
        t.strafeTimer -= dt;
        if (t.strafeTimer <= 0) {
          t.strafeDir *= -1;
          t.strafeTimer = this.targetRandRange(0.55, 1.15);
        }
        t.position.x += t.strafeDir * t.strafeSpeed * dt;
        if (t.position.x > t.peekTargetX) {
          t.position.x = t.peekTargetX;
          t.strafeDir = -1;
        } else if (t.position.x < t.peekHideX) {
          t.position.x = t.peekHideX;
          t.strafeDir = 1;
        }
      } else switch (move) {
        case 'static':
        case 'center_return':
          break;

        case 'motion_return': {
          if (t.isStaticAnchor) break;
          t.strafeTimer -= dt;
          if (t.strafeTimer <= 0) {
            t.strafeDir *= -1;
            t.strafeSpeed = this.targetRandRange(this.scenario.speedMin, this.scenario.speedMax) * speedMult;
            t.strafeTimer = this.targetRandRange(
              Math.max(0.45, this.scenario.strafeIntervalMin),
              Math.max(0.85, this.scenario.strafeIntervalMax),
            );
          }
          t.position.x += t.strafeDir * t.strafeSpeed * dt;
          if (t.position.x > latHalfW) {
            t.position.x = latHalfW;
            t.strafeDir = -1;
          } else if (t.position.x < -latHalfW) {
            t.position.x = -latHalfW;
            t.strafeDir = 1;
          }
          break;
        }

        case 'strafe': {
          if (t.pauseTimer > 0) {
            t.pauseTimer -= dt;
            break;
          }
          t.strafeTimer -= dt;
          if (t.strafeTimer <= 0) {
            t.strafeDir *= -1;
            t.strafeSpeed = this.targetRandRange(this.scenario.speedMin, this.scenario.speedMax) * speedMult;
            t.strafeTimer = this.targetRandRange(
              Math.max(0.2, this.scenario.strafeIntervalMin),
              Math.max(0.35, this.scenario.strafeIntervalMax),
            );
            // Realistic occasional counter-strafe micro-pause when enabled declaratively on scenario
            if (botCounterStrafePause && this.targetRandom() < 0.48) {
              t.pauseTimer = this.targetRandRange(0.12, 0.24);
            }
          }
          if (t.isRing360) {
            const angularSpeed = t.strafeSpeed / Math.max(2, t.ringRadius);
            t.ringAngle += t.strafeDir * angularSpeed * dt;
            t.position.x = -Math.sin(t.ringAngle) * t.ringRadius;
            t.position.z = this.getRing360CenterZ() - Math.cos(t.ringAngle) * t.ringRadius;
          } else {
            t.position.x += t.strafeDir * t.strafeSpeed * dt;
            if (t.position.x > latHalfW) {
              t.position.x = latHalfW;
              t.strafeDir = -1;
            } else if (t.position.x < -latHalfW) {
              t.position.x = -latHalfW;
              t.strafeDir = 1;
            }
          }
          break;
        }

        case 'erratic': {
          // High-frequency snappy ADAD direction reversals
          t.strafeTimer -= dt;
          if (t.strafeTimer <= 0) {
            t.strafeDir = this.targetRandom() < 0.82 ? -t.strafeDir : t.strafeDir;
            t.strafeSpeed = this.targetRandRange(this.scenario.speedMin, this.scenario.speedMax) * speedMult;
            t.strafeTimer = this.targetRandRange(
              Math.max(0.14, this.scenario.strafeIntervalMin),
              Math.max(0.26, this.scenario.strafeIntervalMax),
            );
          }
          const targetVx = t.strafeDir * t.strafeSpeed;
          t.velocity.x = moveToward(t.velocity.x, targetVx, 58 * dt);
          if (t.isRing360) {
            t.ringAngle += (t.velocity.x / Math.max(2, t.ringRadius)) * dt;
            t.position.x = -Math.sin(t.ringAngle) * t.ringRadius;
            t.position.z = this.getRing360CenterZ() - Math.cos(t.ringAngle) * t.ringRadius;
          } else {
            t.position.x += t.velocity.x * dt;
            if (t.position.x > latHalfW) {
              t.position.x = latHalfW;
              t.strafeDir = -1;
              t.velocity.x = -Math.abs(t.velocity.x);
            } else if (t.position.x < -latHalfW) {
              t.position.x = -latHalfW;
              t.strafeDir = 1;
              t.velocity.x = Math.abs(t.velocity.x);
            }
          }
          break;
        }

        case 'kinetic': {
          // Variable sinusoidal speed surge + subtle depth weave + occasional ballistic hop
          t.orbitPhase += dt * (1.2 + speedMult * 0.45);
          t.strafeTimer -= dt;
          if (t.strafeTimer <= 0) {
            t.strafeDir *= -1;
            t.strafeTimer = this.targetRandRange(
              Math.max(0.35, this.scenario.strafeIntervalMin),
              Math.max(0.65, this.scenario.strafeIntervalMax),
            );
          }
          const minS = this.scenario.speedMin * speedMult;
          const maxS = this.scenario.speedMax * speedMult;
          const wave = 0.5 + 0.5 * Math.sin(t.orbitPhase * 1.35);
          const surgeSpeed = minS + (maxS - minS) * wave;
          t.position.x += t.strafeDir * surgeSpeed * dt;
          if (t.position.x > latHalfW) {
            t.position.x = latHalfW;
            t.strafeDir = -1;
          } else if (t.position.x < -latHalfW) {
            t.position.x = -latHalfW;
            t.strafeDir = 1;
          }

          if (!isHeadGlitch && !isSlopeRamp) {
            const depthSpan = Math.max(0, (this.scenario.distanceMax - this.scenario.distanceMin) * 0.45);
            if (depthSpan > 0.05) {
              t.position.z = t.orbitCenterZ + Math.sin(t.orbitPhase * 0.65) * depthSpan;
            }
          }

          // Occasional jump arc relative to active ground height (supports slope ramp)
          const baseGroundY = isSlopeRamp ? getSlopeRampHeightAt(t.position.x) : 0;
          t.jumpTimer -= dt;
          if (t.jumpTimer <= 0 && t.position.y <= baseGroundY + 0.001) {
            t.verticalVel = this.targetRandRange(4.8, 6.2);
            t.jumpTimer = this.targetRandRange(1.8, 3.6);
          }
          if (t.position.y > baseGroundY || t.verticalVel > 0) {
            t.verticalVel -= 15.5 * dt;
            t.position.y += t.verticalVel * dt;
            if (t.position.y < baseGroundY) {
              t.position.y = baseGroundY;
              t.verticalVel = 0;
            }
          } else {
            t.position.y = baseGroundY;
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
            const nudge = this.targetRandRange(-0.9, 0.9);
            const curAngle = Math.atan2(t.velocity.y, t.velocity.x) + nudge;
            const spd = this.targetRandRange(this.scenario.speedMin, this.scenario.speedMax) * speedMult;
            t.velocity.x = Math.cos(curAngle) * spd;
            t.velocity.y = Math.sin(curAngle) * spd * 0.68;
            t.strafeTimer = this.targetRandRange(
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
            t.velocity.y = this.targetRandRange(2.8, 4.6) * Math.max(0.75, Math.sqrt(speedMult));
          } else if (t.position.y >= maxY) {
            t.position.y = maxY;
            t.velocity.y = -Math.abs(t.velocity.y) * 0.7;
          }
          break;
        }

        case 'parabolic': {
          // Aimlabs Popcorn: energetic gravity arcs bouncing cleanly off floor & lateral walls
          const minY = t.baseRadius + 0.35;
          const maxY = 10.8;
          t.velocity.y -= 11.2 * speedMult * dt;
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
            t.velocity.y = this.targetRandRange(6.2, 9.6) * Math.sqrt(speedMult);
          } else if (t.position.y >= maxY) {
            t.position.y = maxY;
            t.velocity.y = -Math.abs(t.velocity.y) * 0.55;
          }
          break;
        }

        case 'falling': {
          // High-altitude gravity drop-track with smooth capped terminal speed & high re-drop
          const floorY = Math.max(0.65, t.baseRadius + 0.35);
          const maxFallSpeed = 7.2 * speedMult;
          t.velocity.y = Math.max(-maxFallSpeed, t.velocity.y - 4.8 * speedMult * dt);
          t.position.x += t.velocity.x * dt;
          t.position.y += t.velocity.y * dt;

          if (t.position.x > halfW) {
            t.position.x = halfW;
            t.velocity.x = -Math.abs(t.velocity.x);
          } else if (t.position.x < -halfW) {
            t.position.x = -halfW;
            t.velocity.x = Math.abs(t.velocity.x);
          }
          if (t.position.y <= floorY) {
            const distMin = Math.max(6, this.scenario.distanceMin);
            const distMax = Math.max(distMin, this.scenario.distanceMax);
            t.position.x = this.targetRandRange(-halfW * 0.85, halfW * 0.85);
            t.position.y = 6.2;
            t.position.z = -this.targetRandRange(distMin, distMax);
            const nextSpeed =
              this.targetRandRange(this.scenario.speedMin, this.scenario.speedMax) * speedMult;
            const nextDir =
              Math.abs(t.position.x) > 0.4
                ? t.position.x > 0
                  ? -1
                  : 1
                : this.targetRandom() < 0.5
                  ? -1
                  : 1;
            t.strafeDir = nextDir;
            t.velocity.set(nextDir * nextSpeed, -0.6 * speedMult, 0);
            t.hasPrevAngles = false;
            const pan = computeStereoPan(eye, this.yawRad, t.position);
            this.audio.playBotFootstep({ pan, distanceAtten: 0.42 });
          }
          break;
        }

        case 'peek':
        case 'iso_peek': {
          const step = Math.max(1.2, t.strafeSpeed) * dt;
          if (t.peekStage === 'hidden') {
            t.peekLeadTimer = (t.peekLeadTimer ?? 0) - dt;
            if ((t.peekLeadTimer ?? 0) <= 0) {
              t.peekLeadTimer = 0;
              t.peekStage = 'peeking_out';
            }
          } else if (t.peekStage === 'peeking_out') {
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
              if (this.quickTweak.adaptiveSize) {
                this.adaptiveScale = stepAdaptiveTargetScale(this.adaptiveScale, 'timeout');
              }
              this.removeTarget(t);
              this.scheduleReplacementSpawn();
              continue;
            }
          }
          break;
        }
      }

      // Keep bots moving on slope_ramp flush with the inclined deck
      if (isSlopeRamp && isBot && move !== 'kinetic') {
        t.position.y = getSlopeRampHeightAt(t.position.x);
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
        const groundY = isSlopeRamp ? getSlopeRampHeightAt(t.position.x) : 0;
        const botGrounded = t.position.y <= groundY + 0.05;

        // Compute horizontal strafe lean relative to bot's facing right axis
        const fwdLen = Math.max(1e-4, Math.hypot(toPlayerX, toPlayerZ));
        const botRightX = toPlayerZ / fwdLen;
        const botRightZ = -toPlayerX / fwdLen;
        const latVel = dt > 1e-4 ? (moveDx * botRightX + moveDz * botRightZ) / dt : 0;
        const targetLean =
          instSpeed > 0.25 && botGrounded
            ? clamp((-latVel / 5.4) * 0.11, -0.14, 0.14)
            : 0;
        t.smoothLeanRad += (targetLean - t.smoothLeanRad) * leanLerp;

        if (instSpeed > 0.25 && botGrounded) {
          t.stridePhase += dt * (4.5 + instSpeed * 1.65);
          t.handle.setStride(t.stridePhase, clamp(instSpeed / 5.4, 0, 1), t.smoothLeanRad);

          if (
            (move === 'peek' || move === 'iso_peek') &&
            t.peekStage === 'peeking_out' &&
            !t.silentTightPeek
          ) {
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
      const nowOccluded = t.preaimAngle
        ? !hasLineOfSight(eye, getDefenderHeadPosition(t.preaimAngle), this.sceneBuilder.getCoverBoxes(true))
        : this.isTargetOccludedFromEye(eye, t.handle, Boolean(t.crouched));
      if (t.visibleAtMs === null && !nowOccluded) {
        t.visibleAtMs = runNow;
        if (this.targets.length === 1 || t.preaimAngle !== undefined) {
          this.tracker.setAnchor(this.getEffectiveYawDeg(), this.getEffectivePitchDeg());
        }
      }

      if (t.preaimAngle && !t.preaimMeasured && t.wasOccluded && !nowOccluded) {
        t.preaimMeasured = true;
        const headPos = getDefenderHeadPosition(t.preaimAngle);
        this.recordPreaimDecomposition(
          eye,
          this.getEffectiveYawRad(),
          this.getEffectivePitchRad(),
          headPos,
          now,
          t.preaimAngle,
        );
      } else if (measurePreaim && !t.preaimMeasured && t.wasOccluded && !nowOccluded) {
        t.preaimMeasured = true;
        const aimPt = t.handle.getAimPointWorld(this.tmpAimPt, isBot);
        this.recordPreaimDecomposition(
          eye,
          this.getEffectiveYawRad(),
          this.getEffectivePitchRad(),
          aimPt,
          now,
        );
      }
      t.wasOccluded = nowOccluded;

      // Finite despawn lifetime + declarative shrink/grow-and-pop modulation
      if (t.hasLifetime) {
        t.lifetimeRemainingSec -= dt;
        if (t.lifetimeRemainingSec <= 0) {
          this.streak = 0;
          if (this.quickTweak.adaptiveSize) {
            this.adaptiveScale = stepAdaptiveTargetScale(this.adaptiveScale, 'timeout');
          }
          if (this.scenario.decisionMode && t.decisionRole !== 'none') {
            this.audio.playError();
            this.clearTargets();
            this.spawnDecisionCue(false);
            break;
          }
          if (this.scenario.growAndPop) {
            this.audio.playError();
          }
          this.removeTarget(t);
          this.scheduleReplacementSpawn();
          continue;
        }

        if (t.initialLifetimeSec > 0) {
          const ageSec = Math.max(0, t.initialLifetimeSec - t.lifetimeRemainingSec);
          const lifeFrac = clamp(ageSec / t.initialLifetimeSec, 0, 1);

          if (this.scenario.growAndPop) {
            if (lifeFrac <= 0.75) {
              t.dynamicScaleFactor = 0.42 + (1.12 - 0.42) * (lifeFrac / 0.75);
            } else {
              const tail = (lifeFrac - 0.75) / 0.25;
              t.dynamicScaleFactor = 1.12 + Math.sin(tail * Math.PI * 3) * 0.045;
            }
            t.handle.group.scale.setScalar(
              Math.max(0.05, t.smoothQuickScale * t.dynamicScaleFactor * this.smoothAdaptiveScale),
            );

            if (lifeFrac >= 0.85) {
              const pulse = 0.5 + 0.5 * Math.sin(ageSec * 36);
              const warnHex = pulse > 0.35 ? '#FF2E3B' : null;
              t.colorOverrideHex = warnHex;
              t.handle.setColorOverride?.(warnHex);
              t.handle.setHitFlash(pulse * 0.45, '#FF2E3B', baseColor);
              t.popWarningActive = true;
            } else if (t.popWarningActive) {
              t.colorOverrideHex = null;
              t.handle.setColorOverride?.(null);
              t.handle.setHitFlash(0, hitColor, baseColor);
              t.popWarningActive = false;
            }
          } else if (this.scenario.shrinkOverLifetime) {
            t.dynamicScaleFactor = 1.0 - lifeFrac * 0.56; // 1.0x -> 0.44x
            t.handle.group.scale.setScalar(
              Math.max(0.05, t.smoothQuickScale * t.dynamicScaleFactor * this.smoothAdaptiveScale),
            );
          }
        }
      }
    }

    if (this.scenario.lineTraceGuide) {
      this.updateLineTraceGuide();
    }
  }

  private stepEntryDashTarget(
    t: ActiveTarget,
    dt: number,
    latHalfW: number,
    speedMult: number,
    eye: THREE.Vector3,
  ): void {
    const minZ = -Math.max(this.scenario.distanceMin + 1, this.scenario.distanceMax) - 0.6;
    const maxZ = -Math.max(7.5, this.scenario.distanceMin - 0.6);
    const midZ = (minZ + maxZ) * 0.5;

    t.dashTimer = (t.dashTimer ?? 0.18) - dt;

    if (t.dashPhase === 'windup' || !t.dashPhase) {
      t.dashPhase = 'windup';
      t.position.x = clamp(
        t.position.x - t.strafeDir * 0.85 * speedMult * dt,
        -latHalfW,
        latHalfW,
      );
      t.smoothLeanRad += (-t.strafeDir * 0.135 - t.smoothLeanRad) * (1 - Math.exp(-20 * dt));

      if (t.dashTimer <= 0) {
        if (t.position.x > latHalfW * 0.42) t.strafeDir = -1;
        else if (t.position.x < -latHalfW * 0.42) t.strafeDir = 1;

        const zSign =
          t.position.z < midZ - 1.1
            ? 1
            : t.position.z > midZ + 1.1
              ? -1
              : this.targetRandom() < 0.5
                ? -1
                : 1;
        // Explosive 13.2 m/s lateral/diagonal dash burst for 0.28s
        t.dashVelX = t.strafeDir * 12.6 * speedMult;
        t.dashVelZ = zSign * 3.94 * speedMult;
        if (t.dashStyle === 'satchel_hop') {
          t.verticalVel = 5.85 * Math.sqrt(speedMult);
        } else if (t.dashStyle === 'jet_dash' && this.targetRandom() < 0.45) {
          t.verticalVel = 2.6 * Math.sqrt(speedMult);
        } else {
          t.verticalVel = 0;
        }
        t.dashPhase = 'burst';
        t.dashTimer = 0.28;
      }
    } else if (t.dashPhase === 'burst') {
      t.position.x += (t.dashVelX ?? 0) * dt;
      t.position.z = clamp(t.position.z + (t.dashVelZ ?? 0) * dt, minZ, maxZ);
      if (t.position.x >= latHalfW || t.position.x <= -latHalfW) {
        t.position.x = clamp(t.position.x, -latHalfW, latHalfW);
        t.strafeDir *= -1;
        t.dashVelX = -(t.dashVelX ?? 0) * 0.35;
        t.dashTimer = 0;
      }
      if (t.dashTimer <= 0) {
        t.dashPhase = 'settle';
        t.dashTimer = 1.1;
        t.strafeTimer = 0.54;
      }
    } else {
      // Settle: rapid friction deceleration into 2.4 m/s tactical micro-strafe for 1.1s
      t.strafeTimer -= dt;
      if (t.strafeTimer <= 0) {
        t.strafeDir *= -1;
        t.strafeTimer = 0.56;
      }
      const microSpeed = 2.4 * speedMult;
      t.dashVelX = moveToward(t.dashVelX ?? 0, t.strafeDir * microSpeed, 52 * speedMult * dt);
      t.dashVelZ = moveToward(t.dashVelZ ?? 0, 0, 44 * speedMult * dt);
      t.position.x = clamp(t.position.x + t.dashVelX * dt, -latHalfW, latHalfW);
      t.position.z = clamp(t.position.z + t.dashVelZ * dt, minZ, maxZ);

      if (t.dashTimer <= 0 && t.position.y <= 0.02) {
        const r = this.targetRandom();
        t.dashStyle = r < 0.38 ? 'jet_dash' : r < 0.72 ? 'satchel_hop' : 'neon_slide';
        t.strafeDir =
          t.position.x > latHalfW * 0.4
            ? -1
            : t.position.x < -latHalfW * 0.4
              ? 1
              : this.targetRandom() < 0.5
                ? -1
                : 1;
        t.dashPhase = 'windup';
        t.dashTimer = 0.18;
        const pan = computeStereoPan(eye, this.yawRad, t.position);
        this.audio.playEntryDashCue(t.dashStyle, { pan, distanceAtten: 0.8 });
      }
    }

    if (t.position.y > 0 || t.verticalVel > 0) {
      t.verticalVel -= 16.5 * dt;
      t.position.y += t.verticalVel * dt;
      if (t.position.y < 0) {
        t.position.y = 0;
        t.verticalVel = 0;
      }
    } else {
      t.position.y = 0;
    }
  }

  private stepSmokeEdgeTarget(t: ActiveTarget, dt: number, speedMult: number): void {
    if (t.smokeLane === 'grounded') {
      const step = Math.max(1.5, t.strafeSpeed) * dt;
      if (t.peekStage === 'peeking_out') {
        t.position.x = moveToward(t.position.x, t.peekTargetX, step);
        if (Math.abs(t.position.x - t.peekTargetX) < 0.02) {
          t.peekStage = 'holding';
          t.peekHoldTimer = this.targetRandRange(0.8, 1.3);
        }
      } else if (t.peekStage === 'holding') {
        t.peekHoldTimer -= dt;
        if (t.peekHoldTimer <= 0) {
          t.peekStage = 'retreating';
        }
      } else {
        t.position.x = moveToward(t.position.x, t.peekHideX, step * 0.95);
        if (Math.abs(t.position.x - t.peekHideX) < 0.03) {
          const outSide = this.targetRandom() < 0.5 ? -1 : 1;
          t.peekHideX = SMOKE_GROUNDED_SPEC.x + outSide * 0.38;
          t.peekTargetX =
            SMOKE_GROUNDED_SPEC.x +
            outSide * (SMOKE_GROUNDED_SPEC.radius + this.targetRandRange(0.02, 0.34));
          t.strafeSpeed =
            this.targetRandRange(this.scenario.speedMin, this.scenario.speedMax) * speedMult;
          t.peekStage = 'peeking_out';
        }
      }
      return;
    }

    // One-Way Smoke lane: strafe & counter-strafe pause behind the 0.95m lower gap
    if (t.pauseTimer > 0) {
      t.pauseTimer -= dt;
      return;
    }
    t.strafeTimer -= dt;
    if (t.strafeTimer <= 0) {
      t.strafeDir *= -1;
      t.strafeSpeed =
        this.targetRandRange(this.scenario.speedMin, this.scenario.speedMax) * speedMult;
      t.strafeTimer = this.targetRandRange(0.55, 1.25);
      if (this.targetRandom() < 0.55) {
        t.pauseTimer = this.targetRandRange(0.2, 0.45);
      }
    }
    t.position.x += t.strafeDir * t.strafeSpeed * dt;
    if (t.position.x > t.peekTargetX) {
      t.position.x = t.peekTargetX;
      t.strafeDir = -1;
    } else if (t.position.x < t.peekHideX) {
      t.position.x = t.peekHideX;
      t.strafeDir = 1;
    }
  }

  private removeTarget(target: ActiveTarget): void {
    this.lastKilledPos = {
      x: target.position.x,
      y: target.position.y,
      z: target.position.z,
    };
    if (target.gridCell >= 0) {
      this.lastKilledGridCell = target.gridCell;
    }
    const idx = this.targets.indexOf(target);
    if (idx !== -1) this.targets.splice(idx, 1);
    this.targetsGroup.remove(target.handle.group);
    target.handle.dispose();
    if (this.scenario.lineTraceGuide && this.targets.length === 0) {
      this.lineTraceMesh.visible = false;
    }
  }

  private clearTargets(): void {
    for (const t of this.targets) {
      this.targetsGroup.remove(t.handle.group);
      t.handle.dispose();
    }
    this.targets = [];
    this.pendingSpawns = [];
    this.lastKilledGridCell = -1;
    this.lastWindowIndex = -1;
    this.lastKilledPos = null;
    this.lineTraceMesh.visible = false;
  }

  private findClosestTargetForTrajectory(): ActiveTarget | null {
    if (this.targets.length === 0) return null;

    if (this.scenario.scoringMode === 'schulte') {
      return this.targets.find((t) => t.gridNumber === this.schulteNext && !t.gridCleared) ?? null;
    }

    if (this.scenario.decisionMode && this.decisionPhase === 'choice') {
      const match = this.targets.find((t) => t.decisionRole === 'match');
      if (match) return match;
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
  // 6-Agent Flash-Dodge Subsystem + Chaos Mode (背闪模式 / 耍起模式)
  // =========================================================================

  private scheduleNextFlash(isFirst: boolean): void {
    if (this.settings.flash.chaosMode) {
      if (isFirst) {
        this.chaosForcedSide = null;
        this.lastFlashWasChaosDouble = false;
        this.nextFlashTimerSec = randRange(1.1, 1.7);
        return;
      }
      // Occasional rapid 0.85s follow-up double flash from the opposite side
      if (!this.lastFlashWasChaosDouble && Math.random() < 0.32) {
        this.chaosForcedSide = this.lastFlashSide === -1 ? 1 : -1;
        this.nextFlashTimerSec = 0.85;
        return;
      }
      this.chaosForcedSide = null;
      this.nextFlashTimerSec = randRange(1.3, 2.9);
      return;
    }

    this.chaosForcedSide = null;
    this.lastFlashWasChaosDouble = false;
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

    if (!this.isFlashEnabled()) {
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
    const eye = this.getEyePosition(this.tmpEye);

    // Distinctive per-agent 3D flight trajectory
    switch (orb.spawnKind) {
      case 'curve_side': {
        // Phoenix: rapid horizontal curved snap along quadratic Bezier
        const s = 1 - Math.pow(1 - u, 2.35);
        const inv = 1 - s;
        orb.group.position.set(
          inv * inv * orb.startPos.x + 2 * inv * s * orb.midPos.x + s * s * orb.endPos.x,
          inv * inv * orb.startPos.y + 2 * inv * s * orb.midPos.y + s * s * orb.endPos.y,
          inv * inv * orb.startPos.z + 2 * inv * s * orb.midPos.z + s * s * orb.endPos.z,
        );
        break;
      }

      case 'wall_charge': {
        // Breach: fixed pulsing seismic charge on wall ahead/side with tight jitter before pop
        const jitter = Math.sin(orb.elapsed * 58) * 0.035 * u;
        orb.group.position.set(
          orb.endPos.x + jitter,
          orb.endPos.y + Math.cos(orb.elapsed * 46) * 0.025 * u,
          orb.endPos.z,
        );
        break;
      }

      case 'bounce_orb': {
        // Yoru: drops and bounces once at t ~= 0.35 with crystalline bounce cue
        const bounceU = 0.35;
        if (u < bounceU) {
          const seg = u / bounceU;
          orb.group.position.lerpVectors(orb.startPos, orb.midPos, seg);
          orb.group.position.y += Math.sin(seg * Math.PI) * 0.35;
        } else {
          if (!orb.bouncePlayed) {
            orb.bouncePlayed = true;
            const bouncePan = computeStereoPan(eye, this.yawRad, orb.midPos);
            this.audio.playFlashBounce({ pan: bouncePan }, 'yoru');
          }
          const seg = (u - bounceU) / (1 - bounceU);
          const eased = 1 - Math.pow(1 - seg, 1.75);
          orb.group.position.lerpVectors(orb.midPos, orb.endPos, eased);
          orb.group.position.y += Math.sin(seg * Math.PI) * orb.arcHeight;
        }
        break;
      }

      case 'sky_hawk': {
        // Skye: emerald hawk gliding forward & downward from upper left/right sky
        const inv = 1 - u;
        orb.group.position.set(
          inv * inv * orb.startPos.x + 2 * inv * u * orb.midPos.x + u * u * orb.endPos.x,
          inv * inv * orb.startPos.y +
            2 * inv * u * orb.midPos.y +
            u * u * orb.endPos.y +
            Math.sin(u * Math.PI * 3) * 0.16 * (1 - u),
          inv * inv * orb.startPos.z + 2 * inv * u * orb.midPos.z + u * u * orb.endPos.z,
        );
        break;
      }

      case 'high_pop': {
        // KAY/O: parabolic high lob slowing cleanly near apex
        const s = 1 - Math.pow(1 - u, 2.3);
        orb.group.position.lerpVectors(orb.startPos, orb.endPos, s);
        orb.group.position.y += Math.sin(u * Math.PI) * orb.arcHeight;
        break;
      }

      case 'cs2_lob': {
        // CS2: high lob with crisp metallic mid-air/floor bounce ping at t ~= 0.42
        const bounceU = 0.42;
        if (u < bounceU) {
          const seg = u / bounceU;
          orb.group.position.lerpVectors(orb.startPos, orb.midPos, seg);
          orb.group.position.y += Math.sin(seg * Math.PI) * 1.35;
        } else {
          if (!orb.bouncePlayed) {
            orb.bouncePlayed = true;
            const bouncePan = computeStereoPan(eye, this.yawRad, orb.midPos);
            this.audio.playFlashBounce({ pan: bouncePan }, 'cs2');
          }
          const seg = (u - bounceU) / (1 - bounceU);
          const eased = 1 - Math.pow(1 - seg, 1.95);
          orb.group.position.lerpVectors(orb.midPos, orb.endPos, eased);
          orb.group.position.y += Math.sin(seg * Math.PI) * orb.arcHeight;
        }
        break;
      }
    }

    // Rapid bright charging pulse right before detonation (extra expanding ring feel for wall_charge)
    const pulse =
      orb.spawnKind === 'wall_charge'
        ? 0.72 + u * 2.15 + Math.sin(orb.elapsed * (24 + u * 34)) * 0.24
        : 1 + Math.sin(orb.elapsed * (18 + u * 28)) * 0.25 + u * 0.6;
    orb.haloMesh.scale.setScalar(pulse);
    orb.haloMat.opacity = 0.45 + u * 0.5;

    // Update directional warning indicator relative to current camera heading
    this.flashWarningDir = this.computeFlashWarningDir(orb.group.position);

    if (orb.elapsed >= orb.fuseSec) {
      this.detonateFlashOrb(orb);
      this.clearActiveFlash();
      this.flashWarningDir = null;
      this.scheduleNextFlash(false);
      this.emitHud(true);
    }
  }

  private spawnFlashOrb(): void {
    const enabledAgents = getEnabledFlashAgents(this.settings.flash);
    const agent = enabledAgents[Math.floor(Math.random() * enabledAgents.length)];
    const spec = FLASH_AGENT_SPECS[agent];

    const side: -1 | 1 =
      this.chaosForcedSide !== null
        ? this.chaosForcedSide
        : this.scenario.arena === 'peek_corner' && Math.random() < 0.6
          ? -1
          : Math.random() < 0.5
            ? -1
            : 1;
    this.lastFlashWasChaosDouble = this.chaosForcedSide !== null;
    this.chaosForcedSide = null;
    this.lastFlashSide = side;

    const px = this.playerPos.x;
    const pz = this.playerPos.z;
    const useHeadingBasis = this.getEffectiveSpawnStyle() === 'ring_360';
    const fwdX = useHeadingBasis ? -Math.sin(this.yawRad) : 0;
    const fwdZ = useHeadingBasis ? -Math.cos(this.yawRad) : -1;
    const rightX = useHeadingBasis ? Math.cos(this.yawRad) : 1;
    const rightZ = useHeadingBasis ? -Math.sin(this.yawRad) : 0;

    const placeRel = (lateral: number, height: number, forwardDist: number, out: THREE.Vector3) =>
      out.set(
        px + rightX * lateral + fwdX * forwardDist,
        height,
        pz + rightZ * lateral + fwdZ * forwardDist,
      );

    const startPos = new THREE.Vector3();
    const midPos = new THREE.Vector3();
    const endPos = new THREE.Vector3();
    let arcHeight = 0.9;

    switch (spec.spawnKind) {
      case 'curve_side':
        placeRel(side * 10.4, randRange(1.6, 2.1), randRange(10.5, 13.0), startPos);
        placeRel(side * 8.4, randRange(2.1, 2.6), randRange(6.8, 8.6), midPos);
        placeRel(side * randRange(2.3, 4.6), randRange(2.0, 2.8), randRange(7.4, 9.6), endPos);
        arcHeight = 0;
        break;

      case 'wall_charge': {
        const wallLat = side * randRange(2.6, 6.2);
        const wallDist = this.scenario.arena === 'peek_corner' ? 13.9 : randRange(11.5, 14.2);
        const wallY = randRange(2.0, 3.0);
        placeRel(wallLat, wallY, wallDist, startPos);
        midPos.copy(startPos);
        endPos.copy(startPos);
        arcHeight = 0;
        break;
      }

      case 'bounce_orb':
        placeRel(side * 9.8, randRange(2.6, 3.4), randRange(12.8, 14.8), startPos);
        placeRel(side * randRange(6.2, 8.0), 0.38, randRange(9.6, 11.6), midPos);
        placeRel(side * randRange(2.8, 5.2), randRange(2.2, 3.1), randRange(8.0, 10.2), endPos);
        arcHeight = 0.85;
        break;

      case 'sky_hawk':
        placeRel(side * randRange(7.4, 10.4), randRange(6.2, 7.6), randRange(15.5, 18.0), startPos);
        placeRel(side * randRange(4.0, 6.2), randRange(4.8, 5.7), randRange(11.8, 13.8), midPos);
        placeRel(side * randRange(1.4, 3.8), randRange(3.1, 4.2), randRange(8.4, 10.5), endPos);
        arcHeight = 0;
        break;

      case 'high_pop':
        placeRel(side * randRange(3.2, 5.8), 1.9, randRange(14.8, 17.2), startPos);
        placeRel(side * randRange(0.8, 3.4), randRange(5.2, 6.6), randRange(9.2, 11.6), endPos);
        midPos.addVectors(startPos, endPos).multiplyScalar(0.5);
        arcHeight = 2.35;
        break;

      case 'cs2_lob':
        placeRel(side * randRange(6.8, 9.4), 2.3, randRange(15.0, 17.5), startPos);
        placeRel(side * randRange(4.4, 6.5), 0.35, randRange(11.4, 13.4), midPos);
        placeRel(side * randRange(1.8, 4.4), randRange(4.0, 5.4), randRange(8.6, 10.8), endPos);
        arcHeight = 1.15;
        break;
    }

    const userFuse = clamp(this.settings.flash.fuseTimeSec || 0.72, 0.3, 2.5);
    const fuseSec =
      this.settings.flash.frequencyPreset === 'custom'
        ? clamp(spec.defaultFuseSec * (userFuse / 0.72), 0.32, 2.5)
        : spec.defaultFuseSec;

    const group = new THREE.Group();
    group.position.copy(startPos);

    const coreMat = new THREE.MeshBasicMaterial({ color: spec.orbColorHex });
    const coreMesh = new THREE.Mesh(this.flashOrbGeo, coreMat);

    const haloMat = new THREE.MeshBasicMaterial({
      color: spec.haloColorHex,
      transparent: true,
      opacity: 0.58,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const haloMesh = new THREE.Mesh(this.flashHaloGeo, haloMat);

    group.add(coreMesh, haloMesh);
    this.flashGroup.add(group);

    const warningLabel =
      this.settings.display.language === 'en-US' ? FLASH_SHORT_NAME_EN[agent] : spec.shortName;
    this.activeFlash = {
      agent,
      spawnKind: spec.spawnKind,
      side,
      group,
      coreMat,
      haloMesh,
      haloMat,
      startPos,
      midPos,
      endPos,
      arcHeight,
      elapsed: 0,
      fuseSec,
      bouncePlayed: false,
      warningLabel,
      warningColorHex: spec.orbColorHex,
      blindTintHex: spec.blindTintHex,
    };

    this.flashWarningDir = this.computeFlashWarningDir(endPos);
    this.flashWarningLabel = warningLabel;
    this.flashWarningColorHex = spec.orbColorHex;
    const eye = this.getEyePosition(this.tmpEye);
    const throwPan = computeStereoPan(eye, this.yawRad, startPos);
    this.audio.playFlashThrow({ pan: throwPan }, agent, this.settings.audio.flashSoundStyle);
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

  private detonateFlashOrb(orb: ActiveFlashOrb): void {
    const orbPos = orb.group.position;
    const eye = this.getEyePosition(this.tmpEye);
    const occluded = this.isPointOccludedFromEye(eye, orbPos, true);
    const evaluation = evaluateFlashDetonation({
      eyePos: eye,
      camYawRad: this.yawRad,
      orbPos,
      occluded,
    });

    this.flashesTotal += 1;
    this.lastBlindTintHex = this.settings.flash.darkFlash ? '#090C10' : orb.blindTintHex;

    const isEn = this.settings.display.language === 'en-US';
    switch (evaluation.outcome) {
      case 'occluded':
        this.flashesDodged += 1;
        this.flashFeedbackText = isEn ? 'Cover blocked flash!' : '掩体遮挡免盲！';
        this.flashFeedbackTimerSec = 1.35;
        this.audio.playFlashDodge();
        break;

      case 'dodged':
        this.flashesDodged += 1;
        this.blindAlpha = Math.max(this.blindAlpha, evaluation.blindRatio);
        this.flashFeedbackText = isEn ? 'Flash dodged!' : '成功背闪！';
        this.flashFeedbackTimerSec = 1.35;
        this.audio.playFlashDodge();
        break;

      case 'partial':
        this.blindAlpha = Math.max(this.blindAlpha, evaluation.blindRatio);
        this.blindHoldSec = Math.max(this.blindHoldSec, evaluation.holdSec);
        this.flashFeedbackText = isEn ? 'Partially blinded' : '部分致盲';
        this.flashFeedbackTimerSec = 1.35;
        this.audio.playFlashPop(evaluation.blindRatio, { pan: evaluation.pan }, orb.agent);
        break;

      case 'blind':
        this.blindAlpha = Math.max(this.blindAlpha, evaluation.blindRatio);
        this.blindHoldSec = Math.max(this.blindHoldSec, evaluation.holdSec);
        this.flashFeedbackText = isEn ? 'Full blind!' : '全白致盲！';
        this.flashFeedbackTimerSec = 1.45;
        this.audio.playFlashPop(evaluation.blindRatio, { pan: evaluation.pan }, orb.agent);
        break;
    }
  }

  private clearActiveFlash(): void {
    this.flashWarningLabel = null;
    this.flashWarningColorHex = null;
    if (!this.activeFlash) return;
    this.flashGroup.remove(this.activeFlash.group);
    this.activeFlash.coreMat.dispose();
    this.activeFlash.haloMat.dispose();
    this.activeFlash = null;
  }

  private computeRing360OffscreenDir(): 'left' | 'right' | 'behind' | null {
    if (this.phase !== 'running' || this.targets.length === 0) return null;
    const eye = this.getEyePosition(this.tmpEye);
    const curYawDeg = this.getEffectiveYawDeg();
    const halfFovDeg = Math.max(10, this.actualHfovDeg * 0.5);

    let closestRelDeg: number | null = null;
    let closestAbsDeg = Infinity;
    for (let i = 0; i < this.targets.length; i++) {
      const t = this.targets[i];
      if (!t.handle.group.visible) continue;
      const aimPt = t.handle.getAimPointWorld(this.tmpAuxPt, t.handle.shape === 'bot');
      worldPointToYawPitchDegInto(eye, aimPt, this.tmpClosestAngles);
      const relDeg = wrapDeg(this.tmpClosestAngles.yawDeg - curYawDeg);
      const absDeg = Math.abs(relDeg);
      if (absDeg < closestAbsDeg) {
        closestAbsDeg = absDeg;
        closestRelDeg = relDeg;
      }
    }

    if (closestRelDeg === null) return null;
    if (closestAbsDeg > 125) return 'behind';
    if (closestRelDeg > halfFovDeg) return 'left';
    if (closestRelDeg < -halfFovDeg) return 'right';
    return null;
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
    return this.renderScene.autoComplementaryHit
      ? computeComplementaryHex(this.renderScene.targetColor)
      : this.renderScene.targetHitColor;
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

    const scatterStats = this.effects.getScatterStats();
    const cleanSeed = normalizeSeedCode(this.quickTweak.seedCode) || null;
    const preaimRoute = this.isPreaimCorridorMode() ? this.getActivePreaimRoute() : null;
    const preaimActiveAngles = preaimRoute ? this.getActivePreaimAngles(preaimRoute) : [];
    const nextUnclearIdx = preaimRoute
      ? preaimActiveAngles.findIndex((a) => !this.preaimClearedAngleIds.has(a.id))
      : -1;
    const preaimState = preaimRoute
      ? {
          routeId: preaimRoute.id,
          spawnMode: this.getEffectivePreaimSpawnMode(),
          threatLevel: this.getEffectivePreaimThreatLevel(),
          maxThreatRatio: Math.round(this.preaimMaxThreatRatio * 1000) / 1000,
          counterFireCount: this.preaimCounterFireCount,
          counterFireSeq: this.preaimCounterFireSeq,
          counterFireCallout: this.preaimCounterFireAngle
            ? this.settings.display.language === 'en-US'
              ? this.preaimCounterFireAngle.calloutEn
              : this.preaimCounterFireAngle.calloutZh
            : null,
          checkpointIndex: this.preaimCheckpointIndex,
          focusAngleIds: this.preaimFocusAngleIds ? [...this.preaimFocusAngleIds] : null,
          customAngleCount: this.customPreaimAngles ? this.customPreaimAngles.length : 0,
          recorderDraft: {
            active: this.preaimRecorderDraft.active,
            stance: this.preaimRecorderDraft.stance,
            botPos: this.preaimRecorderDraft.botPos ?? null,
            safePos: this.preaimRecorderDraft.safePos ?? null,
          },
          activeAngleIds: preaimActiveAngles.map((a) => a.id),
          overPeekAngleIds: [...this.preaimOverPeekAngleIds],
          playerX: this.playerPos.x,
          playerY: this.playerPos.y,
          playerZ: this.playerPos.z,
          playerYawRad: this.camera.rotation.y,
          clearedAngleIds: Array.from(this.preaimClearedAngleIds),
          teachingMode: Boolean(this.settings.training.preaimTeachingMode),
          currentAngleIndex:
            nextUnclearIdx >= 0 ? nextUnclearIdx : Math.max(0, preaimActiveAngles.length - 1),
          clearedCount: this.preaimClearedAngleIds.size,
          totalAngles: preaimActiveAngles.length,
          repsCompleted: this.preaimRepsCompleted,
          activeWaypointIndex: this.preaimActiveWaypointIdx,
          lastError: this.preaimLastSplitError,
          isOverPeek: this.preaimOverPeekFlagged,
          overPeekCount: this.preaimOverPeekFlagged ? Math.max(2, this.preaimOverPeekCount) : 0,
        }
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
        blindTintHex: this.settings.flash.darkFlash ? '#090C10' : this.lastBlindTintHex,
        warningDir: this.flashWarningDir,
        warningLabel: this.flashWarningLabel,
        warningColorHex: this.flashWarningColorHex,
        feedbackText: this.flashFeedbackText,
        dodged: this.flashesDodged,
        total: this.flashesTotal,
      },
      hitMarker: { ...this.hitMarker },
      schulteNext: this.scenario.scoringMode === 'schulte' ? this.schulteNext : undefined,
      preaimLastErrorDeg:
        this.scenario.measurePreaim || preaimRoute !== null ? this.preaimLastErrorDeg : undefined,
      preaimState,
      preaimRouteLoading:
        this.preaimRouteLoading ||
        (this.isPreaimCorridorMode() && preaimRoute === null && this.preaimRouteLoadError === null),
      preaimRouteLoadError: this.preaimRouteLoadError,
      offscreenDir:
        this.getEffectiveSpawnStyle() === 'ring_360' ? this.computeRing360OffscreenDir() : null,
      decisionCueHex:
        this.scenario.decisionMode && this.phase === 'running' ? this.decisionCueColor : null,
      detectionWaiting: this.scenario.detectionMode
        ? this.phase === 'running' && this.targets.length === 0
        : false,
      moveErrorNorm: this.moveErrorNorm,
      fireErrorNorm: this.fireErrorNorm,
      seedCode: cleanSeed,
      clickToStartWaiting: this.phase === 'countdown' && this.clickToStartWaiting,
      earlyFireByMs: this.earlyFireByMs,
      earlyFireSeq: this.earlyFireSeq,
      adaptiveScalePct: this.quickTweak.adaptiveSize ? Math.round(this.adaptiveScale * 100) : null,
      scatterPointCount: scatterStats.total,
      scatterHitCount: scatterStats.hits,
      scatterMissCount: scatterStats.misses,
      scatterCloudVisible: scatterStats.visible,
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
      (this.isCounterStrafeRequired() || this.csTotalShots > 0) && this.csTotalShots > 0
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
      replayFrames: summary.replayFrames,
      pathSampleCount: summary.pathSampleCount,
      trackingSampleSec: summary.trackingSampleSec,
      metricsVersion: 2,
      diagnosis,
      peripheralTag,
      ...(this.activeSeedCode ? { seedCode: this.activeSeedCode } : {}),
      ...(this.quickTweak.adaptiveSize
        ? { adaptiveScalePct: Math.round(this.adaptiveScale * 100) }
        : {}),
      ...(this.isPreaimCorridorMode()
        ? {
            preaimRouteId: this.getEffectivePreaimRouteId(),
            preaimCounterFired: this.preaimCounterFireCount,
            preaimAngles: this.buildPreaimAnglesTelemetry(),
          }
        : {}),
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
  box: AabbLike,
  pt: THREE.Vector3,
  out: THREE.Vector3,
): THREE.Vector3 {
  if (box.yawRad && box.center && box.halfSize) {
    const c = Math.cos(box.yawRad), s = Math.sin(box.yawRad);
    const dx = pt.x - box.center.x, dz = pt.z - box.center.z;
    out.set(dx * c - dz * s, pt.y - box.center.y, dx * s + dz * c);
    computeBoxHitNormalInto(localCoverBounds(box.halfSize, box.octagonalCut), out, out);
    return out.set(out.x * c + out.z * s, out.y, -out.x * s + out.z * c);
  }
  const dMinX = Math.abs(pt.x - box.min.x);
  const dMaxX = Math.abs(pt.x - box.max.x);
  const dMinY = Math.abs(pt.y - box.min.y);
  const dMaxY = Math.abs(pt.y - box.max.y);
  const dMinZ = Math.abs(pt.z - box.min.z);
  const dMaxZ = Math.abs(pt.z - box.max.z);
  const minD = Math.min(dMinX, dMaxX, dMinY, dMaxY, dMinZ, dMaxZ);
  if (box.octagonalCut) {
    const bevelDistance = Math.abs(Math.min(dMinX, dMaxX) + Math.min(dMinZ, dMaxZ) - box.octagonalCut) * Math.SQRT1_2;
    if (bevelDistance < minD) return out.set(dMinX < dMaxX ? -Math.SQRT1_2 : Math.SQRT1_2,
      0, dMinZ < dMaxZ ? -Math.SQRT1_2 : Math.SQRT1_2);
  }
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

function normalizeQuickTweak(qt: QuickTweak): QuickTweak {
  const cleanSeed = normalizeSeedCode(qt.seedCode);
  return {
    sizeMultiplier: clamp(qt.sizeMultiplier || 1, QUICK_MULT_MIN, QUICK_MULT_MAX),
    speedMultiplier: clamp(qt.speedMultiplier || 1, QUICK_MULT_MIN, QUICK_MULT_MAX),
    durationSec: qt.durationSec,
    forceCounterStrafe: Boolean(qt.forceCounterStrafe),
    adaptiveSize: Boolean(qt.adaptiveSize),
    seedCode: cleanSeed || undefined,
  };
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function round1(v: number): number {
  return Math.round(v * 10) / 10;
}

function round2(v: number): number {
  return Math.round(v * 100) / 100;
}

function wrapRad(rad: number): number {
  let a = ((rad + Math.PI) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2) - Math.PI;
  if (a === -Math.PI) a = Math.PI;
  return a;
}

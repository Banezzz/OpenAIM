import type {
  CustomPreaimAngleInput,
  PreaimAngleTelemetry,
  PreaimErrorDecomposition,
  PreaimRouteId,
  PreaimSpawnMode,
  PreaimThreatLevel,
} from './preaimTypes';
import type { ScopeInputMode } from './sniperScope';
import type { UiThemeId } from './themes';

export type GameId = 'valorant' | 'cs2' | 'apex' | 'delta' | 'ow2' | 'custom';

export type WeaponId =
  | 'vandal'
  | 'phantom'
  | 'guardian'
  | 'stinger'
  | 'sheriff'
  | 'marshal'
  | 'operator'
  | 'odin';

export type AspectRatioId = '16:9' | '16:10' | '4:3' | '5:4' | '1.45:1';

export type ScenarioTag =
  | '定位'
  | '跟枪'
  | '微调'
  | '反应'
  | '动态'
  | '急停'
  | '架枪'
  | '狙击'
  | '专注'
  | '360°'
  | 'AimLab'
  | '自定义';

export type TargetShape = 'sphere' | 'bot' | 'grid_number';

export type MovementPattern =
  | 'static'
  | 'strafe'
  | 'erratic'
  | 'kinetic'
  | 'orbit'
  | 'floating'
  | 'peek'
  | 'center_return'
  | 'motion_return'
  | 'iso_peek'
  | 'bounce'
  | 'parabolic'
  | 'falling';

export type ArenaLayout =
  | 'range'
  | 'peek_corner'
  | 'iso_duel'
  | 'preaim_corridor'
  | 'five_windows'
  | 'head_glitch'
  | 'slope_ramp';

export type ScoringMode = 'clicking' | 'tracking' | 'switching' | 'reaction' | 'schulte' | 'duel';

export interface GamePreset {
  id: GameId;
  name: string;
  shortName: string;
  yawDegPerCount: number;
  baseHfov: number;
  fovBaseAspect: number; // 16/9 for Valorant, 4/3 for CS2/Source
  defaultSens: number;
  badge?: string;
}

export interface WeaponSpec {
  id: WeaponId;
  name: string;
  category: 'rifle' | 'smg' | 'pistol' | 'sniper' | 'lmg';
  fireRateMs: number;
  automatic: boolean;
  adsZoom: number;
  secondaryZoom?: number;
  isSniper: boolean;
  bodyDamage: number;
  headDamage: number;
  recoilKick: number;
  moveSpreadDeg: number;
  soundProfile: 'vandal' | 'phantom' | 'smg' | 'sheriff' | 'guardian' | 'marshal' | 'operator' | 'odin';
}

export interface CrosshairLines {
  show: boolean;
  opacity: number;
  lengthH: number;
  lengthV: number;
  independentV: boolean;
  thickness: number;
  offset: number;
  movementError: boolean;
  firingError: boolean;
}

export interface CrosshairProfile {
  color: string;
  colorPreset: string;
  outline: boolean;
  outlineOpacity: number;
  outlineThickness: number;
  centerDot: boolean;
  centerDotOpacity: number;
  centerDotThickness: number;
  fadeTopOnError: boolean;
  overrideFiringOffset: boolean;
  inner: CrosshairLines;
  outer: CrosshairLines;
}

export interface SniperDotProfile {
  show: boolean;
  color: string;
  opacity: number;
  thickness: number;
  outline: boolean;
  scopeLinesOpacity: number;
}

export interface CrosshairSettings {
  scaleWithResolution: boolean;
  primary: CrosshairProfile;
  ads: CrosshairProfile;
  sniper: SniperDotProfile;
}

export interface Keybinds {
  forward: string;
  backward: string;
  left: string;
  right: string;
  walk: string;
  crouch: string;
  jump: string;
  primary: string;
  secondary: string;
  melee: string;
  lastWeapon: string;
  inspect: string;
  reload: string;
  restart: string;
}

export interface ControlSettings {
  invertX: boolean;
  invertY: boolean;
  adsMode: ScopeInputMode;
  crouchMode: 'hold' | 'toggle';
  walkMode: 'hold' | 'toggle';
  keybinds: Keybinds;
}

export interface TrainingSettings {
  defaultDurationSec: number;
  countdownSec: number;
  clickToStart: boolean;
  showTracers: boolean;
  showHitFeedback: boolean;
  showKillParticles: boolean;
  headshotOnlyOverride: boolean;
  freeplayMode: boolean;
  metronomeEnabled: boolean;
  metronomeBpm: number;
  trackingAudioFeedback: boolean;
  showPbGhost: boolean;
  tacticalRecoilMode: boolean;
  preaimRouteId: PreaimRouteId;
  preaimTeachingMode: boolean;
  preaimSpawnMode?: PreaimSpawnMode;
  preaimThreatLevel?: PreaimThreatLevel;
}

export interface SceneSettings {
  floorColor: string;
  wallColor: string;
  skyColor: string;
  targetColor: string;
  targetHitColor: string;
  autoComplementaryHit: boolean;
  gridColor: string;
  showGrid: boolean;
  crossLineColor: string;
  showCrossLine: boolean;
  botOutline: boolean;
  botOutlineColor: string;
  botOutlineThickness: number;
}

export interface DecalConfig {
  enabled: boolean;
  size: number;
  durationSec: number;
  color: string;
}

export type AppLanguage = 'zh-CN' | 'en-US';

export interface DisplaySettings {
  language: AppLanguage;
  uiTheme: UiThemeId;
  /** Render the range with the active theme's palette instead of `AppSettings.scene`. */
  syncSceneWithTheme: boolean;
  /** Hide the surrounding shell so the range fills the window. */
  immersionMode: boolean;
  /** Version of the theme fields above; drives the one-time v6 -> v7 settings migration. */
  themeSchemaVersion: number;
  leftHanded: boolean;
  showViewmodel: boolean;
  weaponStyle: WeaponVisualStyle;
  meleeStyle: MeleeWeaponStyle;
  largeFont: boolean;
  aspectRatio: AspectRatioId;
  stretched: boolean;
  strictAspectRatio: boolean;
  renderScale: number; // 0.5 | 0.75 | 1 | 1.25 | 1.5
  antiAliasing: boolean;
  fpsCap: number; // 0 = unlimited
  showPerfHud: boolean;
  hitDecal: DecalConfig;
  missDecal: DecalConfig;
}

export type HitSoundPreset =
  | 'crisp'
  | 'bell'
  | 'valorant'
  | 'soft'
  | 'pop'
  | 'woodblock'
  | 'glass'
  | 'bubble'
  | 'wood';

export type GunSoundStyle = 'classic' | 'reaver' | 'prime' | 'gaia' | 'chaos' | 'cs2';

export type FlashSoundStyle = 'agent' | 'tactical' | 'cs2' | 'soft';

export type WeaponVisualStyle = 'tactical' | 'compact' | 'cyber' | 'classic_wood';

export type MeleeWeaponStyle = 'karambit' | 'butterfly' | 'katana' | 'kunai';

export type CustomAudioSlot = 'gunshot' | 'hit' | 'headshot' | 'kill' | 'flash';

export type FlashAgentType = 'phoenix' | 'breach' | 'yoru' | 'skye' | 'kayo' | 'cs2';

export type FlashFrequencyPreset = 'easy' | 'medium' | 'expert' | 'custom';

export interface CustomAudioMap {
  gunshot?: string; // base64 data URL (<= 512KB)
  hit?: string;
  headshot?: string;
  kill?: string;
  flash?: string;
}

export interface AudioSettings {
  master: number;
  gunshot: number;
  hitKill: number;
  weaponSwitch: number;
  footsteps: number;
  uiCues: number;
  flash: number;
  hitSoundPreset: HitSoundPreset;
  gunSoundStyle: GunSoundStyle;
  flashSoundStyle: FlashSoundStyle;
  spatialAudio: boolean;
}

export interface AudioSpatialOptions {
  pan?: number; // -1 (left) to +1 (right)
  distanceAtten?: number; // 0..1 gain multiplier
  comboStreak?: number; // 1..5+ for Valorant-style ascending kill chime
}

export interface FlashModeSettings {
  enabled: boolean;
  frequencyPreset: FlashFrequencyPreset;
  intervalMinSec: number;
  intervalMaxSec: number;
  fuseTimeSec: number;
  chaosMode: boolean; // rapid double-flash / hectic dodge warm-up (耍起模式)
  flashTypes: {
    popLeftRight: boolean;
    highSky: boolean;
    peekCorner: boolean;
  };
  agentFlashes: Record<FlashAgentType, boolean>;
  darkFlash: boolean; // eye-safe black blind instead of bright white
}

export interface GameConfig {
  activeGame: GameId;
  sensByGame: Record<GameId, number>;
  separateXY: boolean;
  sensYRatio: number; // sensY = sensX * sensYRatio
  customYaw: number;
  customHfov: number;
  dpi: number;
  weapon: WeaponId;
  adsMultiplier: number;
  sniperMultiplier: number;
  useRawInput: boolean;
}

export interface PeripheralProfile {
  mouse: string;
  mousepad: string;
  keyboard: string;
  monitorHz: number;
}

export interface AppSettings {
  game: GameConfig;
  controls: ControlSettings;
  training: TrainingSettings;
  scene: SceneSettings;
  crosshair: CrosshairSettings;
  display: DisplaySettings;
  audio: AudioSettings;
  flash: FlashModeSettings;
  peripherals: PeripheralProfile;
  onboardingDone: boolean;
}

export type SpawnStyle =
  | 'default'
  | 'preaim_corridor'
  | 'peek_corner'
  | 'iso_duel'
  | 'grid_4x4'
  | 'ring_360'
  | 'five_windows'
  | 'head_glitch'
  | 'slope_ramp';

export type CombatScenarioMechanic =
  | 'entry_dash'
  | 'spray_transfer'
  | 'double_swing'
  | 'audio_hold'
  | 'smoke_edge';

export interface ScenarioConfig {
  id: string;
  name: string;
  subtitle: string;
  description: string;
  icon: string;
  tags: ScenarioTag[];
  builtIn: boolean;
  isNew?: boolean;
  scoringMode: ScoringMode;
  arena: ArenaLayout;
  spawnStyle?: SpawnStyle;
  measurePreaim?: boolean;
  botCounterStrafePause?: boolean;
  enableRecoilPattern?: boolean;
  shrinkOverLifetime?: boolean;
  growAndPop?: boolean;
  decisionMode?: boolean;
  detectionMode?: boolean;
  lineTraceGuide?: boolean;
  combatMechanic?: CombatScenarioMechanic;
  recommendedBpm?: number;
  targetShape: TargetShape;
  targetCount: number;
  targetRadius: number; // sphere radius or bot scale factor (1.0 = standard 1.75m Valorant agent)
  targetHp: number;
  headshotOnly: boolean;
  distanceMin: number;
  distanceMax: number;
  spawnWidth: number;
  spawnHeight: number;
  spawnCenterY: number;
  minSpacing: number;
  movement: MovementPattern;
  speedMin: number;
  speedMax: number;
  strafeIntervalMin: number;
  strafeIntervalMax: number;
  spawnDelayMinMs: number;
  spawnDelayMaxMs: number;
  targetLifetimeSec: number; // 0 = never despawns
  allowPlayerMove: boolean;
  requireCounterStrafe: boolean;
  forcedWeapon?: WeaponId;
  requireScope?: boolean;
  defaultDurationSec: number;
  totalTargetsLimit?: number; // e.g., 16 for schulte, 20 for duels
}

export interface QuickTweak {
  sizeMultiplier: number; // 0.5 - 2.0
  speedMultiplier: number; // 0.5 - 2.0
  durationSec: number;
  forceCounterStrafe?: boolean;
  adaptiveSize?: boolean;
  seedCode?: string;
}

export interface MissOffset {
  dxDeg: number;
  dyDeg: number;
  hit: boolean;
  headshot?: boolean;
  moving?: boolean;
}

/**
 * Compact angular-coordinate replay sample (~25Hz + shot event frames).
 * Short keys keep localStorage snapshots lightweight (~10-14KB per run).
 */
export interface ReplayFrame {
  /** Elapsed run time in seconds (rounded to 0.01s). */
  t: number;
  /** Cursor yaw in degrees relative to range center. */
  y: number;
  /** Cursor pitch in degrees. */
  p: number;
  /** Target yaw in degrees (optional). */
  ty?: number;
  /** Target pitch in degrees (optional). */
  tp?: number;
  /** Shot outcome occurring at this exact sample. */
  ev?: 'hit' | 'head' | 'kill' | 'miss';
}

export interface SensitivityDiagnosis {
  verdict: 'optimal' | 'too_fast' | 'too_slow' | 'insufficient_data';
  headline: string;
  detail: string;
  suggestedMultiplier: number; // e.g., 0.94 or 1.06
  suggestedSens: number;
  confidence: number; // 0 - 1
}

export interface RunTelemetry {
  id: string;
  timestamp: number;
  scenarioId: string;
  scenarioName: string;
  scoringMode: ScoringMode;
  gameId: GameId;
  sensitivity: number;
  dpi: number;
  edpi: number;
  cm360: number;
  durationSec: number;
  score: number;
  hits: number;
  shots: number;
  kills: number;
  headshots: number;
  accuracyPct: number;
  headshotPct: number;
  avgReactionMs: number;
  avgTtkMs: number;
  bestReactionMs: number;
  trackingPct: number;
  onTargetSec: number;
  overshootRate: number; // 0 - 1
  undershootRate: number; // 0 - 1
  pathEfficiency: number; // 0 - 1
  counterStrafeRate: number; // 0 - 1
  avgPreaimErrorDeg: number;
  flashesDodged: number;
  flashesTotal: number;
  maxStreak: number;
  missOffsets: MissOffset[];
  velocitySamples: number[]; // deg/s sampled periodically
  replayFrames?: ReplayFrame[];
  samplesCompacted?: boolean;
  replayCompacted?: boolean;
  pathSampleCount?: number;
  trackingSampleSec?: number;
  metricsVersion?: number;
  diagnosis: SensitivityDiagnosis;
  peripheralTag?: string;
  seedCode?: string;
  adaptiveScalePct?: number;
  preaimRouteId?: PreaimRouteId;
  preaimAngles?: PreaimAngleTelemetry[];
  preaimCounterFired?: number;
}

export type PointerLockStatus =
  | 'unlocked'
  | 'pending'
  | 'locked_raw'
  | 'locked_browser'
  | 'error';

export interface EngineRunOverrides {
  baseSens?: number | null;
  sniperMult?: number | null;
  forcedWeapon?: WeaponId | null;
  requireScope?: boolean;
  disableFreeplay?: boolean;
  pbTargetScore?: number | null;
  preaimRouteId?: PreaimRouteId | null;
  preaimSpawnMode?: PreaimSpawnMode | null;
  preaimThreatLevel?: PreaimThreatLevel | null;
  preaimCheckpointIndex?: number | null;
  preaimFocusAngleIds?: readonly string[] | null;
  customPreaimAngles?: readonly CustomPreaimAngleInput[] | null;
  flashEnabledOverride?: boolean | null;
  goalReps?: number | null;
  goalKills?: number | null;
  /**
   * Blocks the custom angle recorder while the run plays the official angles: its list would start
   * empty and replace the angles the player saved for the route.
   */
  disableCustomPreaimRecorder?: boolean;
}

export interface PreaimRecorderDraftState {
  active: boolean;
  botPos?: [number, number, number] | null;
  stance: 'standing' | 'crouch';
  safePos?: [number, number, number] | null;
}

export interface LivePreaimHudState {
  playerX?: number;
  playerY?: number;
  playerZ?: number;
  playerYawRad?: number;
  clearedAngleIds?: readonly string[];
  activeAngleIds?: readonly string[];
  overPeekAngleIds?: readonly string[];
  spawnMode?: PreaimSpawnMode;
  threatLevel?: PreaimThreatLevel;
  maxThreatRatio?: number;
  counterFireCount?: number;
  counterFireSeq?: number;
  counterFireCallout?: string | null;
  checkpointIndex?: number | null;
  focusAngleIds?: readonly string[] | null;
  customAngleCount?: number;
  recorderDraft?: PreaimRecorderDraftState | null;
  routeId: PreaimRouteId;
  teachingMode: boolean;
  currentAngleIndex: number;
  clearedCount: number;
  totalAngles: number;
  repsCompleted: number;
  activeWaypointIndex: number;
  lastError: PreaimErrorDecomposition | null;
  isOverPeek: boolean;
  overPeekCount: number;
}

export interface LiveHudSnapshot {
  phase: 'idle' | 'countdown' | 'running' | 'paused' | 'finished';
  countdownValue: number;
  timeRemainingSec: number;
  elapsedSec: number;
  score: number;
  hits: number;
  shots: number;
  kills: number;
  headshots: number;
  accuracyPct: number;
  streak: number;
  trackingPct: number;
  avgReactionMs: number;
  fps: number;
  frameTimeMs: number;
  rawInputActive: boolean;
  pointerLocked: boolean;
  pointerLockStatus: PointerLockStatus;
  actualHfovDeg: number;
  actualVfovDeg: number;
  pbTargetScore: number | null;
  pbPaceDelta: number | null;
  metronomeBeatSeq: number;
  playerSpeed: number; // m/s horizontal
  counterStrafeClean: boolean;
  isScoped: boolean;
  zoomLevel: number;
  activeSlot: 'primary' | 'secondary' | 'melee';
  flashState: {
    blindAlpha: number;
    blindTintHex?: string;
    warningDir: 'left' | 'right' | 'center' | null;
    warningLabel?: string | null;
    warningColorHex?: string | null;
    feedbackText: string | null;
    dodged: number;
    total: number;
  };
  hitMarker: {
    kind: 'none' | 'body' | 'head' | 'kill';
    seq: number;
  };
  schulteNext?: number;
  preaimLastErrorDeg?: number | null;
  preaimState?: LivePreaimHudState | null;
  /** True while the selected route's map pack is being imported. */
  preaimRouteLoading?: boolean;
  preaimRouteLoadError?: string | null;
  offscreenDir?: 'left' | 'right' | 'behind' | null;
  decisionCueHex?: string | null;
  detectionWaiting?: boolean;
  moveErrorNorm: number; // 0..1 for dynamic crosshair
  fireErrorNorm: number; // 0..1 for dynamic crosshair
  seedCode?: string | null;
  clickToStartWaiting?: boolean;
  earlyFireByMs?: number | null;
  earlyFireSeq?: number;
  adaptiveScalePct?: number | null;
  scatterPointCount?: number;
  scatterHitCount?: number;
  scatterMissCount?: number;
  scatterCloudVisible?: boolean;
}

export interface PlaylistItem {
  scenarioId: string;
  durationSec: number;
  reps: number;
  preaimRouteId?: PreaimRouteId;
  preaimSpawnMode?: PreaimSpawnMode;
  preaimThreatLevel?: PreaimThreatLevel;
  weaponOverride?: WeaponId;
  flashEnabledOverride?: boolean;
  goalReps?: number;
  goalKills?: number;
  noteZh?: string;
  noteEn?: string;
}

export type PlaylistTier = 'beginner' | 'intermediate' | 'advanced' | 'aimlab' | 'specialty';

export interface TrainingPlaylist {
  id: string;
  name: string;
  subtitle: string;
  description: string;
  tier?: PlaylistTier;
  rankHint?: string;
  illustration:
    | 'comprehensive'
    | 'numbers'
    | 'warmup'
    | 'precision'
    | 'switching'
    | 'reaction'
    | 'strafe'
    | 'tracking'
    | 'sniper'
    | 'headshot'
    | 'iso';
  builtIn: boolean;
  items: PlaylistItem[];
}

export type TunerMode = 'basic' | 'sniper' | 'micro';

export interface TunerRoundRecord {
  round: number;
  scenarioId: string;
  sensA: number;
  sensB: number;
  runA: RunTelemetry;
  runB: RunTelemetry;
  chosen: 'A' | 'B';
  centerAfter: number;
  lowBound: number;
  highBound: number;
}

export interface TunerSessionState {
  mode: TunerMode;
  totalRounds: number;
  currentRound: number; // 1-based
  stage: 'setup' | 'trial_a' | 'trial_b' | 'choose' | 'done';
  baseSens: number;
  currentCenter: number;
  stepFactor: number;
  sensA: number;
  sensB: number;
  swappedDisplay: boolean; // randomizes whether lower or higher is A
  scenarioId: string;
  trialDurationSec: number;
  runA: RunTelemetry | null;
  runB: RunTelemetry | null;
  history: TunerRoundRecord[];
  recommendedValue: number;
}

export interface ComprehensiveSessionState {
  active: boolean;
  scenarioIds: string[];
  currentIndex: number;
  loadedScenarioId?: string;
  pendingAdvance?: boolean;
  runs: RunTelemetry[];
  completed: boolean;
}

export interface ActivePlaylistStep {
  scenarioId: string;
  durationSec: number;
  label: string;
  preaimRouteId?: PreaimRouteId;
  preaimSpawnMode?: PreaimSpawnMode;
  preaimThreatLevel?: PreaimThreatLevel;
  weaponOverride?: WeaponId;
  flashEnabledOverride?: boolean;
  goalReps?: number;
  goalKills?: number;
  noteZh?: string;
  noteEn?: string;
}

export interface ActivePlaylistRun {
  playlist: TrainingPlaylist;
  expandedQueue: ActivePlaylistStep[];
  currentIndex: number;
  loadedScenarioId?: string;
  pendingAdvance?: boolean;
  runs: RunTelemetry[];
  completed: boolean;
}

export type ActiveModal =
  | null
  | 'onboarding'
  | 'settings'
  | 'library'
  | 'editor'
  | 'tuner'
  | 'playlists'
  | 'flash'
  | 'history'
  | 'metrics_info'
  | 'converter'
  | 'trend'
  | 'rank_card'
  | 'run_result'
  | 'comprehensive_result'
  | 'playlist_result'
  | 'command_palette'
  | 'theme_studio';

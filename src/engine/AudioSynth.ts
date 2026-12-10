import type {
  AudioSettings,
  AudioSpatialOptions,
  CustomAudioMap,
  CustomAudioSlot,
  FlashAgentType,
  FlashSoundStyle,
  GunSoundStyle,
  HitSoundPreset,
  MeleeWeaponStyle,
  WeaponSpec,
} from '../core/types';

type GunshotProfile = WeaponSpec['soundProfile'];
export type ExtendedHitSoundPreset =
  | HitSoundPreset
  | 'crisp'
  | 'bell'
  | 'valorant'
  | 'soft'
  | 'pop'
  | 'woodblock'
  | 'glass';
type InternalHitSoundPreset = ExtendedHitSoundPreset | 'bubble' | 'wood';

export type TestSoundKind = 'gunshot' | 'hit' | 'headshot' | 'kill' | 'flash' | 'dodge' | 'switch';

export interface TestSoundOptions {
  gunStyle?: GunSoundStyle;
  flashAgent?: FlashAgentType;
  flashStyle?: FlashSoundStyle;
  meleeStyle?: MeleeWeaponStyle;
  comboStreak?: number;
}

export const RANGE_IR_DEFAULT_DURATION_SEC = 0.082;
export const GUNSHOT_REVERB_WET_STANDARD = 0.18;
export const GUNSHOT_REVERB_WET_SNIPER = 0.23;

const CUSTOM_AUDIO_SLOTS: readonly CustomAudioSlot[] = ['gunshot', 'hit', 'headshot', 'kill', 'flash'];

/**
 * Builds a symmetric, bounded [-1, 1] nonlinear soft-clipping transfer curve
 * using normalized hyperbolic tangent saturation.
 */
export function buildSoftClipCurve(drive = 2.15, samples = 1025): Float32Array<ArrayBuffer> {
  const count = Math.max(3, Math.floor(samples));
  const k = Math.max(0.25, Number.isFinite(drive) ? drive : 2.15);
  const norm = Math.tanh(k) || 1;
  const curve = new Float32Array(count);
  const half = (count - 1) / 2;
  const limit = Math.floor(count / 2);

  for (let i = 0; i < limit; i++) {
    const x = (i - half) / half; // strictly negative in [-1, 0)
    const y = clamp(Math.tanh(x * k) / norm, -1, 1);
    curve[i] = y;
    curve[count - 1 - i] = -y;
  }
  if (count % 2 === 1) {
    curve[(count - 1) >> 1] = 0;
  }
  return curve;
}

/**
 * Deterministically populates a stereo shooting-range early-reflection impulse response
 * (~65-95ms) combining decorrelated concrete/baffle multi-tap reflections with an
 * exponentially decaying, air-damped high-frequency tail.
 */
export function populateRangeImpulseResponse(
  left: Float32Array,
  right: Float32Array,
  sampleRate: number,
): void {
  const len = Math.min(left.length, right.length);
  if (len <= 0) return;
  const sr = Math.max(8000, Number.isFinite(sampleRate) ? sampleRate : 48000);
  left.fill(0);
  right.fill(0);

  // Discrete indoor/semi-open tactical range early reflections [delaySec, gain]
  const leftTaps: ReadonlyArray<readonly [number, number]> = [
    [0.0042, 0.48], // Booth table / concrete floor bounce
    [0.0089, -0.35], // Left lane acoustic baffle
    [0.0146, 0.28], // Overhead ceiling baffle
    [0.0214, -0.22], // Side wall secondary reflection
    [0.0298, 0.16], // Rear booth reflection
    [0.0415, -0.11], // Mid-range pillar slap
    [0.0552, 0.075], // Downrange backstop reflection
  ];
  const rightTaps: ReadonlyArray<readonly [number, number]> = [
    [0.0048, 0.46],
    [0.0098, -0.33],
    [0.0138, 0.29],
    [0.0227, -0.21],
    [0.0312, 0.155],
    [0.0431, -0.105],
    [0.0568, 0.072],
  ];

  const stampTaps = (channel: Float32Array, taps: ReadonlyArray<readonly [number, number]>) => {
    for (const [delaySec, amp] of taps) {
      const idx = Math.round(delaySec * sr);
      if (idx >= 1 && idx < len - 1) {
        channel[idx - 1] += amp * 0.24;
        channel[idx] += amp;
        channel[idx + 1] += amp * 0.34;
      } else if (idx >= 0 && idx < len) {
        channel[idx] += amp;
      }
    }
  };

  stampTaps(left, leftTaps);
  stampTaps(right, rightTaps);

  // Deterministic Mulberry32 PRNG for reproducible stereo diffuse air tail
  let seed = 0x52414e47; // "RANG"
  const nextRand = (): number => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };

  let lpL = 0;
  let lpR = 0;
  let subL = 0;
  let subR = 0;
  const preDelaySec = 0.0028;
  const decayTauSec = 0.021;

  for (let i = 0; i < len; i++) {
    const t = i / sr;
    const progress = i / len;
    const onset = t < preDelaySec ? t / preDelaySec : 1;
    const env = onset * Math.exp(-t / decayTauSec) * 0.34;

    const rawL = nextRand() * 2 - 1;
    const rawR = nextRand() * 2 - 1;

    // Progressive air-absorption lowpass (damps harsh highs faster over time)
    const lpAlpha = 0.54 - progress * 0.36;
    lpL += lpAlpha * (rawL - lpL);
    lpR += lpAlpha * (rawR - lpR);

    // Gentle highpass (~150Hz) to prevent low-end mud during rapid rifle fire
    subL += 0.022 * (lpL - subL);
    subR += 0.022 * (lpR - subR);

    left[i] += (lpL - subL) * env;
    right[i] += (lpR - subR) * env;
  }

  // Deterministic peak normalization to a conservative 0.68 ceiling
  let peak = 0;
  for (let i = 0; i < len; i++) {
    const aL = Math.abs(left[i]);
    const aR = Math.abs(right[i]);
    if (aL > peak) peak = aL;
    if (aR > peak) peak = aR;
  }
  if (peak > 1e-6) {
    const scale = 0.68 / peak;
    for (let i = 0; i < len; i++) {
      left[i] *= scale;
      right[i] *= scale;
    }
  }
}

/**
 * Allocates and fills a 2-channel shooting-range early-reflection AudioBuffer (clamped to 65-95ms).
 */
export function buildRangeImpulseBuffer(
  ctx: Pick<BaseAudioContext, 'sampleRate' | 'createBuffer'>,
  durationSec = RANGE_IR_DEFAULT_DURATION_SEC,
): AudioBuffer {
  const clampedDur = clamp(
    Number.isFinite(durationSec) ? durationSec : RANGE_IR_DEFAULT_DURATION_SEC,
    0.065,
    0.095,
  );
  const sr = Math.max(8000, ctx.sampleRate || 48000);
  const length = Math.max(64, Math.round(sr * clampedDur));
  const buffer = ctx.createBuffer(2, length, sr);
  populateRangeImpulseResponse(buffer.getChannelData(0), buffer.getChannelData(1), sr);
  return buffer;
}

interface WebkitWindow extends Window {
  webkitAudioContext?: typeof AudioContext;
}

/**
 * Web Audio API procedural sound engine with optional custom per-slot audio decoding.
 * Lazily unlocks AudioContext on the first user gesture and falls back seamlessly to
 * procedural synthesis whenever custom slots are empty or still decoding.
 */
export class AudioSynth {
  private settings: AudioSettings;
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private compressor: DynamicsCompressorNode | null = null;
  private gunBus: AudioNode | null = null;
  private gunSniperBus: AudioNode | null = null;
  private gunSaturator: WaveShaperNode | null = null;
  private rangeConvolver: ConvolverNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private killPreviewStreak = 0;
  private readonly spatialRefCounts = new WeakMap<AudioNode, number>();
  private readonly customDataUrls = new Map<CustomAudioSlot, string>();
  private readonly customBuffers = new Map<CustomAudioSlot, AudioBuffer>();
  private readonly customDecodingUrls = new Map<CustomAudioSlot, string>();
  private readonly customFailedUrls = new Map<CustomAudioSlot, string>();
  private disposed = false;

  constructor(settings: AudioSettings) {
    this.settings = { ...settings };
  }

  public updateSettings(settings: AudioSettings): void {
    this.settings = { ...settings };
    if (this.ctx && this.masterGain) {
      const now = this.ctx.currentTime;
      const target = clamp01(this.settings.master);
      this.masterGain.gain.cancelScheduledValues(now);
      this.masterGain.gain.setTargetAtTime(target, now, 0.015);
    }
  }

  public unlock(): void {
    if (this.disposed) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    if (ctx.state === 'suspended') {
      void ctx.resume().catch(() => {
        // Ignore browser autoplay rejection until the next gesture
      });
    }
    this.schedulePendingCustomDecodes(ctx);
  }

  public loadCustomAudioMap(map: CustomAudioMap): void {
    if (this.disposed) return;
    for (const slot of CUSTOM_AUDIO_SLOTS) {
      const raw = map?.[slot];
      const trimmed = typeof raw === 'string' ? raw.trim() : '';
      const nextUrl = trimmed.startsWith('data:audio/') ? trimmed : undefined;
      const prevUrl = this.customDataUrls.get(slot);
      if (nextUrl === prevUrl) continue;

      this.customBuffers.delete(slot);
      this.customDecodingUrls.delete(slot);
      this.customFailedUrls.delete(slot);
      if (nextUrl) {
        this.customDataUrls.set(slot, nextUrl);
      } else {
        this.customDataUrls.delete(slot);
      }
    }
    if (this.ctx) {
      this.schedulePendingCustomDecodes(this.ctx);
    }
  }

  public playGunshot(profile: GunshotProfile, styleOverride?: GunSoundStyle): void {
    const vol = this.channelGain(this.settings.gunshot);
    if (vol <= 0.0005) return;
    const ctx = this.getReadyContext();
    if (!ctx || !this.masterGain) return;

    if (this.tryPlayCustomSlot('gunshot', ctx, vol, this.masterGain)) {
      return;
    }

    const now = ctx.currentTime;
    const pitchJitter = 0.97 + Math.random() * 0.06;
    const style: GunSoundStyle = styleOverride ?? this.settings.gunSoundStyle ?? 'classic';
    const isHeavyRangeTail =
      profile === 'operator' || profile === 'marshal' || profile === 'sheriff';
    const gunDest = (isHeavyRangeTail ? this.gunSniperBus : this.gunBus) ?? this.masterGain;
    const w = getGunProfileWeight(profile);

    // Crisp 3-7ms mechanical hammer/chamber striker transient driving soft-clip saturation
    this.playGunMechanicalTransient(ctx, now, style, w, vol, pitchJitter, gunDest);

    if (style === 'classic') {
      this.playClassicGunshot(ctx, now, profile, vol, pitchJitter, gunDest);
      return;
    }

    const v = vol * w.gainScale;
    const d = w.durScale;
    const p = w.pitchScale * pitchJitter;

    switch (style) {
      case 'reaver': {
        // Dark propellant blast + heavy sub-pressure punch + ominous resonant bell harmonic tail
        this.playNoiseBurst(ctx, now, {
          duration: 0.145 * d,
          filterType: 'bandpass',
          freqStart: (w.isSuppressed ? 1850 : 2650) * p,
          freqEnd: 280,
          q: 0.85,
          gain: v * (w.isSuppressed ? 0.38 : 0.58),
          attack: 0.0005,
          decay: 0.095 * d,
          destination: gunDest,
        });
        this.playTone(ctx, now, {
          type: 'sine',
          freqStart: 156 * p,
          freqEnd: 34,
          duration: 0.155 * d,
          gain: v * 0.74,
          attack: 0.0006,
          pitchDecay: 0.042 * d,
          destination: gunDest,
        });
        // Signature ominous Reaver dark metallic bell undertone (290 -> 145 Hz + fifth overtone)
        this.playTone(ctx, now + 0.004, {
          type: 'triangle',
          freqStart: 290 * p,
          freqEnd: 145 * p,
          duration: 0.26 * d,
          gain: v * 0.28,
          attack: 0.003,
          pitchDecay: 0.19 * d,
          lowpassHz: 1180,
          lowpassEndHz: 320,
          destination: gunDest,
        });
        this.playTone(ctx, now + 0.008, {
          type: 'sine',
          freqStart: 438 * p,
          freqEnd: 218 * p,
          duration: 0.29 * d,
          gain: v * 0.13,
          attack: 0.006,
          pitchDecay: 0.22 * d,
          destination: gunDest,
        });
        break;
      }

      case 'prime': {
        // Focused high-energy plasma rifle crack + tight gunpowder chest punch
        this.playNoiseBurst(ctx, now, {
          duration: 0.068 * d,
          filterType: 'bandpass',
          freqStart: (w.isSuppressed ? 2800 : 3500) * p,
          freqEnd: 780,
          q: 1.05,
          gain: v * (w.isSuppressed ? 0.3 : 0.44),
          attack: 0.0004,
          decay: 0.045 * d,
          destination: gunDest,
        });
        this.playFmTone(ctx, now, {
          carrierType: 'triangle',
          modType: 'sine',
          freqStart: (w.isSuppressed ? 2850 : 3250) * p,
          freqEnd: (w.isSuppressed ? 760 : 860) * p,
          modFreq: 720 * p,
          modDepth: w.isSuppressed ? 380 : 680,
          duration: 0.058 * Math.min(1.4, d),
          pitchDecay: 0.028 * Math.min(1.4, d),
          gain: v * (w.isSuppressed ? 0.28 : 0.38),
          destination: gunDest,
        });
        this.playTone(ctx, now, {
          type: 'sine',
          freqStart: 196 * p,
          freqEnd: 52,
          duration: 0.082 * d,
          gain: v * 0.58,
          attack: 0.0005,
          pitchDecay: 0.026 * d,
          destination: gunDest,
        });
        break;
      }

      case 'gaia': {
        // Crisp organic rifle crack + crystalline dual-quartz shimmer (2200 + 3300 Hz)
        this.playNoiseBurst(ctx, now, {
          duration: 0.092 * d,
          filterType: 'bandpass',
          freqStart: 2850 * p,
          freqEnd: 860,
          q: 1.0,
          gain: v * (w.isSuppressed ? 0.32 : 0.48),
          attack: 0.00045,
          decay: 0.058 * d,
          destination: gunDest,
        });
        this.playTone(ctx, now, {
          type: 'triangle',
          freqStart: 222 * p,
          freqEnd: 58,
          duration: 0.082 * d,
          gain: v * 0.52,
          attack: 0.0006,
          pitchDecay: 0.028 * d,
          lowpassHz: 820,
          destination: gunDest,
        });
        this.playTone(ctx, now + 0.002, {
          type: 'sine',
          freqStart: 2200 * p,
          freqEnd: 2145 * p,
          duration: 0.185 * d,
          gain: v * 0.17,
          attack: 0.0015,
          bandpassHz: 2250 * p,
          filterQ: 2.4,
          destination: gunDest,
        });
        this.playTone(ctx, now + 0.004, {
          type: 'sine',
          freqStart: 3300 * p,
          freqEnd: 3230 * p,
          duration: 0.15 * d,
          gain: v * 0.125,
          attack: 0.002,
          bandpassHz: 3350 * p,
          filterQ: 2.8,
          destination: gunDest,
        });
        break;
      }

      case 'chaos': {
        // Aggressive saturated heavy breech blast + industrial low-mid bark
        this.playNoiseBurst(ctx, now, {
          duration: 0.125 * d,
          filterType: 'bandpass',
          freqStart: 1950 * p,
          freqEnd: 380,
          q: 0.78,
          gain: v * (w.isSuppressed ? 0.4 : 0.64),
          attack: 0.0004,
          decay: 0.075 * d,
          destination: gunDest,
        });
        this.playTone(ctx, now, {
          type: 'sawtooth',
          freqStart: 176 * p,
          freqEnd: 38,
          duration: 0.135 * d,
          gain: v * 0.44,
          attack: 0.0005,
          pitchDecay: 0.042 * d,
          lowpassHz: (w.isSuppressed ? 1450 : 2350) * p,
          lowpassEndHz: 190,
          filterQ: 2.2,
          destination: gunDest,
        });
        this.playTone(ctx, now, {
          type: 'sine',
          freqStart: 142 * p,
          freqEnd: 32,
          duration: 0.14 * d,
          gain: v * 0.66,
          attack: 0.0005,
          pitchDecay: 0.045 * d,
          destination: gunDest,
        });
        break;
      }

      case 'cs2': {
        // Ultra-crisp military propellant crack + brass bolt clink + dry chest punch
        this.playNoiseBurst(ctx, now, {
          duration: 0.018 * Math.min(1.35, d),
          filterType: 'highpass',
          freqStart: 3300 * p,
          freqEnd: 1750,
          q: 0.75,
          gain: v * (w.isSuppressed ? 0.32 : 0.62),
          attack: 0.00035,
          decay: 0.012 * Math.min(1.35, d),
          destination: gunDest,
        });
        this.playNoiseBurst(ctx, now, {
          duration: 0.086 * d,
          filterType: 'bandpass',
          freqStart: (w.isSuppressed ? 2450 : 1920) * p,
          freqEnd: 480,
          q: 0.68,
          gain: v * (w.isSuppressed ? 0.4 : 0.7),
          attack: 0.00045,
          decay: 0.05 * d,
          destination: gunDest,
        });
        this.playTone(ctx, now, {
          type: 'triangle',
          freqStart: 198 * p,
          freqEnd: 54,
          duration: 0.054 * d,
          gain: v * 0.56,
          attack: 0.0005,
          pitchDecay: 0.02 * d,
          destination: gunDest,
        });
        break;
      }
    }

    // Preserve subtle signature weapon identity on marshal/operator across all styles
    if (profile === 'marshal') {
      this.playTone(ctx, now + 0.155, {
        type: 'sine',
        freqStart: style === 'prime' ? 2350 : 1950,
        freqEnd: style === 'prime' ? 1620 : 1220,
        duration: 0.032,
        gain: vol * 0.075,
        pitchDecay: 0.02,
        destination: gunDest,
      });
    } else if (profile === 'operator') {
      this.playNoiseBurst(ctx, now + 0.014, {
        duration: 0.38,
        filterType: 'lowpass',
        freqStart: 1250,
        freqEnd: 170,
        q: 0.65,
        gain: vol * 0.34,
        attack: 0.002,
        decay: 0.26,
        destination: gunDest,
      });
    }
  }

  /**
   * Synthesizes an initial 3-7ms mechanical hammer/striker & chamber pressure transient
   * before the main muzzle blast so procedural shots have realistic acoustic attack punch.
   */
  private playGunMechanicalTransient(
    ctx: AudioContext,
    now: number,
    style: GunSoundStyle,
    w: GunProfileWeight,
    vol: number,
    pitchJitter: number,
    destination: AudioNode,
  ): void {
    const p = w.pitchScale * pitchJitter;
    const transientDur = clamp(0.0046 * Math.sqrt(w.durScale), 0.0034, 0.0068); // strictly 3.4-6.8ms
    const clickStartHz =
      style === 'prime'
        ? 3150
        : style === 'gaia'
          ? 2750
          : style === 'cs2'
            ? 2550
            : style === 'reaver'
              ? 1720
              : style === 'chaos'
                ? 1580
                : 2320;
    const clickEndHz = clickStartHz * 0.38;

    // 1. Sub-millisecond wavefront crack impulse (3.4-6.8ms)
    this.playNoiseBurst(ctx, now, {
      duration: transientDur,
      filterType: w.isSuppressed ? 'bandpass' : 'highpass',
      freqStart: (w.isSuppressed ? 2400 : 3100) * p,
      freqEnd: (w.isSuppressed ? 1400 : 1850) * p,
      q: w.isSuppressed ? 1.4 : 0.9,
      gain: vol * w.gainScale * (w.isSuppressed ? 0.32 : 0.48),
      attack: 0.00035,
      decay: transientDur * 0.8,
      destination,
    });

    // 2. Mechanical hammer / bolt-face chamber strike (4.0-6.6ms)
    const mechDur = clamp(transientDur * 0.96, 0.0036, 0.0066);
    this.playTone(ctx, now, {
      type: style === 'chaos' || style === 'cs2' ? 'square' : 'triangle',
      freqStart: clickStartHz * p,
      freqEnd: Math.max(220, clickEndHz * p),
      duration: mechDur,
      gain: vol * w.gainScale * (w.isSuppressed ? 0.18 : 0.26),
      attack: 0.0003,
      pitchDecay: mechDur * 0.72,
      lowpassHz: w.isSuppressed ? 3200 : 5400,
      destination,
    });
  }

  private playClassicGunshot(
    ctx: AudioContext,
    now: number,
    profile: GunshotProfile,
    vol: number,
    pitchJitter: number,
    gunDest: AudioNode,
  ): void {
    switch (profile) {
      case 'vandal': {
        this.playNoiseBurst(ctx, now, {
          duration: 0.138,
          filterType: 'bandpass',
          freqStart: 2050 * pitchJitter,
          freqEnd: 440,
          q: 0.74,
          gain: vol * 0.6,
          attack: 0.00045,
          decay: 0.088,
          destination: gunDest,
        });
        this.playNoiseBurst(ctx, now, {
          duration: 0.026,
          filterType: 'highpass',
          freqStart: 3000,
          freqEnd: 1800,
          q: 0.82,
          gain: vol * 0.36,
          attack: 0.00035,
          decay: 0.018,
          destination: gunDest,
        });
        this.playTone(ctx, now, {
          type: 'triangle',
          freqStart: 210 * pitchJitter,
          freqEnd: 48,
          duration: 0.082,
          gain: vol * 0.6,
          attack: 0.0005,
          pitchDecay: 0.03,
          destination: gunDest,
        });
        // Subtle bolt carrier lock click
        this.playNoiseBurst(ctx, now + 0.018, {
          duration: 0.012,
          filterType: 'bandpass',
          freqStart: 2900 * pitchJitter,
          freqEnd: 1700,
          q: 2.4,
          gain: vol * 0.12,
          attack: 0.0004,
          decay: 0.009,
          destination: gunDest,
        });
        break;
      }

      case 'phantom': {
        // Suppressed rifle thwip: tight baffle gas snap + controlled chamber thump
        this.playNoiseBurst(ctx, now, {
          duration: 0.088,
          filterType: 'bandpass',
          freqStart: 2650 * pitchJitter,
          freqEnd: 880,
          q: 1.18,
          gain: vol * 0.4,
          attack: 0.0004,
          decay: 0.048,
          destination: gunDest,
        });
        this.playTone(ctx, now, {
          type: 'sine',
          freqStart: 182 * pitchJitter,
          freqEnd: 60,
          duration: 0.062,
          gain: vol * 0.46,
          attack: 0.0005,
          pitchDecay: 0.024,
          destination: gunDest,
        });
        this.playTone(ctx, now + 0.012, {
          type: 'triangle',
          freqStart: 1120 * pitchJitter,
          freqEnd: 460,
          duration: 0.014,
          gain: vol * 0.1,
          attack: 0.0004,
          pitchDecay: 0.01,
          destination: gunDest,
        });
        break;
      }

      case 'smg': {
        this.playNoiseBurst(ctx, now, {
          duration: 0.068,
          filterType: 'bandpass',
          freqStart: 2550 * pitchJitter,
          freqEnd: 780,
          q: 0.95,
          gain: vol * 0.42,
          attack: 0.0004,
          decay: 0.04,
          destination: gunDest,
        });
        this.playTone(ctx, now, {
          type: 'triangle',
          freqStart: 265 * pitchJitter,
          freqEnd: 84,
          duration: 0.048,
          gain: vol * 0.38,
          attack: 0.0005,
          pitchDecay: 0.02,
          destination: gunDest,
        });
        break;
      }

      case 'sheriff': {
        // Heavy hand cannon: sharp magnum crack + saturated cylinder punch
        this.playNoiseBurst(ctx, now, {
          duration: 0.21,
          filterType: 'bandpass',
          freqStart: 2350 * pitchJitter,
          freqEnd: 350,
          q: 0.62,
          gain: vol * 0.72,
          attack: 0.0004,
          decay: 0.13,
          destination: gunDest,
        });
        this.playTone(ctx, now, {
          type: 'sawtooth',
          freqStart: 192 * pitchJitter,
          freqEnd: 38,
          duration: 0.125,
          gain: vol * 0.36,
          attack: 0.0005,
          pitchDecay: 0.038,
          lowpassHz: 580,
          destination: gunDest,
        });
        this.playTone(ctx, now, {
          type: 'sine',
          freqStart: 156 * pitchJitter,
          freqEnd: 40,
          duration: 0.14,
          gain: vol * 0.66,
          attack: 0.0005,
          pitchDecay: 0.045,
          destination: gunDest,
        });
        break;
      }

      case 'guardian': {
        // High-velocity semi-auto DMR crack + crisp gas-piston ping
        this.playNoiseBurst(ctx, now, {
          duration: 0.16,
          filterType: 'bandpass',
          freqStart: 2450 * pitchJitter,
          freqEnd: 500,
          q: 0.82,
          gain: vol * 0.64,
          attack: 0.0004,
          decay: 0.092,
          destination: gunDest,
        });
        this.playTone(ctx, now, {
          type: 'triangle',
          freqStart: 178 * pitchJitter,
          freqEnd: 46,
          duration: 0.098,
          gain: vol * 0.58,
          attack: 0.0005,
          pitchDecay: 0.034,
          destination: gunDest,
        });
        this.playTone(ctx, now + 0.015, {
          type: 'sine',
          freqStart: 1620 * pitchJitter,
          freqEnd: 740,
          duration: 0.026,
          gain: vol * 0.14,
          attack: 0.0004,
          pitchDecay: 0.016,
          destination: gunDest,
        });
        break;
      }

      case 'marshal': {
        // Crisp lever-action sniper whip
        this.playNoiseBurst(ctx, now, {
          duration: 0.26,
          filterType: 'bandpass',
          freqStart: 2500 * pitchJitter,
          freqEnd: 340,
          q: 0.6,
          gain: vol * 0.72,
          attack: 0.0004,
          decay: 0.16,
          destination: gunDest,
        });
        this.playTone(ctx, now, {
          type: 'triangle',
          freqStart: 178 * pitchJitter,
          freqEnd: 36,
          duration: 0.16,
          gain: vol * 0.66,
          attack: 0.0005,
          pitchDecay: 0.05,
          destination: gunDest,
        });
        // Subtle metallic lever click tail
        this.playTone(ctx, now + 0.16, {
          type: 'sine',
          freqStart: 1950,
          freqEnd: 1220,
          duration: 0.035,
          gain: vol * 0.085,
          pitchDecay: 0.02,
          destination: gunDest,
        });
        break;
      }

      case 'operator': {
        // Thunderous heavy anti-materiel sniper boom + saturated muzzle shockwave
        this.playNoiseBurst(ctx, now, {
          duration: 0.48,
          filterType: 'lowpass',
          freqStart: 4400 * pitchJitter,
          freqEnd: 230,
          q: 0.72,
          gain: vol * 0.82,
          attack: 0.0004,
          decay: 0.26,
          destination: gunDest,
        });
        this.playNoiseBurst(ctx, now, {
          duration: 0.048,
          filterType: 'highpass',
          freqStart: 2400,
          freqEnd: 950,
          q: 0.85,
          gain: vol * 0.48,
          attack: 0.00035,
          decay: 0.032,
          destination: gunDest,
        });
        this.playTone(ctx, now, {
          type: 'sine',
          freqStart: 142 * pitchJitter,
          freqEnd: 26,
          duration: 0.31,
          gain: vol * 0.86,
          attack: 0.0005,
          pitchDecay: 0.075,
          destination: gunDest,
        });
        this.playTone(ctx, now, {
          type: 'sawtooth',
          freqStart: 104 * pitchJitter,
          freqEnd: 28,
          duration: 0.2,
          gain: vol * 0.3,
          attack: 0.0005,
          pitchDecay: 0.065,
          lowpassHz: 360,
          destination: gunDest,
        });
        break;
      }

      case 'odin': {
        // Weighty rapid LMG chug + reciprocating bolt clack
        this.playNoiseBurst(ctx, now, {
          duration: 0.108,
          filterType: 'bandpass',
          freqStart: 1680 * pitchJitter,
          freqEnd: 380,
          q: 0.78,
          gain: vol * 0.54,
          attack: 0.0004,
          decay: 0.068,
          destination: gunDest,
        });
        this.playTone(ctx, now, {
          type: 'sawtooth',
          freqStart: 152 * pitchJitter,
          freqEnd: 46,
          duration: 0.076,
          gain: vol * 0.28,
          attack: 0.0005,
          pitchDecay: 0.028,
          lowpassHz: 480,
          destination: gunDest,
        });
        this.playTone(ctx, now + 0.014, {
          type: 'square',
          freqStart: 760 * pitchJitter,
          freqEnd: 260,
          duration: 0.016,
          gain: vol * 0.1,
          attack: 0.0004,
          pitchDecay: 0.011,
          lowpassHz: 2400,
          destination: gunDest,
        });
        break;
      }
    }
  }

  public playHit(isHead: boolean, isKill: boolean, opts?: AudioSpatialOptions): void {
    if (isHead) {
      this.playHeadshot(isKill, opts);
      return;
    }
    this.playHitWithPreset(false, isKill, this.settings.hitSoundPreset, false, opts);
  }

  /**
   * Dedicated dual-band headshot feedback: distinctly separated in frequency from body `playHit`
   * by combining a kevlar/helmet metallic strike (~2.5-3.7 kHz) with a bright upper harmonic (~4.2-5.3 kHz).
   */
  public playHeadshot(
    isKill = false,
    opts?: AudioSpatialOptions,
    presetOverride?: ExtendedHitSoundPreset,
  ): void {
    const preset = presetOverride ?? this.settings.hitSoundPreset;
    this.playHitWithPreset(true, isKill, preset, false, opts);
  }

  /**
   * Plays the Valorant-style 1K-5K+ rising minor/fifth sub-bass & resonant kill banner finisher
   * (culminating in a crisp 5K Ace harmonic resolve on `streak >= 5`).
   */
  public playKill(streak = 1, opts?: AudioSpatialOptions): void {
    const vol = this.channelGain(this.settings.hitKill) * this.resolveDistanceAtten(opts);
    if (vol <= 0.0005) return;
    const ctx = this.getReadyContext();
    if (!ctx || !this.masterGain) return;

    const destination = this.createSpatialDestination(ctx, opts);
    if (this.tryPlayCustomSlot('kill', ctx, vol, destination)) {
      return;
    }

    const resolvedStreak = resolveKillStreak(streak, opts?.comboStreak);
    this.synthesizeKillBannerChord(ctx, ctx.currentTime, vol, resolvedStreak, false, destination);
    this.releaseUnusedSpatial(destination);
  }

  public playTrackingTick(isHead = false, opts?: AudioSpatialOptions): void {
    const vol = this.channelGain(this.settings.hitKill) * 0.22 * this.resolveDistanceAtten(opts);
    if (vol <= 0.0005) return;
    const ctx = this.getReadyContext();
    if (!ctx || !this.masterGain) return;

    const now = ctx.currentTime;
    const jitter = 0.985 + Math.random() * 0.03;
    const destination = this.createSpatialDestination(ctx, opts);

    // Gentle muted pulse designed to stay ear-friendly during prolonged tracking
    this.playTone(ctx, now, {
      type: 'sine',
      freqStart: (isHead ? 980 : 620) * jitter,
      freqEnd: (isHead ? 880 : 540) * jitter,
      duration: 0.038,
      gain: vol * 0.62,
      attack: 0.004,
      pitchDecay: 0.03,
      lowpassHz: isHead ? 2600 : 1500,
      destination,
    });
    if (isHead) {
      this.playTone(ctx, now + 0.002, {
        type: 'sine',
        freqStart: 1960 * jitter,
        freqEnd: 1760 * jitter,
        duration: 0.042,
        gain: vol * 0.24,
        attack: 0.004,
        pitchDecay: 0.032,
        destination,
      });
    }
    this.releaseUnusedSpatial(destination);
  }

  public playIsoShield(lowering: boolean): void {
    const vol = this.channelGain(this.settings.uiCues);
    if (vol <= 0.0005) return;
    const ctx = this.getReadyContext();
    if (!ctx || !this.masterGain) return;

    const now = ctx.currentTime;
    if (lowering) {
      // Sleek sci-fi violet energy hum sweep dropping down
      this.playTone(ctx, now, {
        type: 'triangle',
        freqStart: 420,
        freqEnd: 118,
        duration: 0.34,
        gain: vol * 0.24,
        attack: 0.01,
        pitchDecay: 0.28,
        lowpassHz: 1100,
      });
      this.playTone(ctx, now, {
        type: 'sine',
        freqStart: 630,
        freqEnd: 177,
        duration: 0.26,
        gain: vol * 0.14,
        attack: 0.008,
        pitchDecay: 0.22,
      });
      this.playNoiseBurst(ctx, now, {
        duration: 0.24,
        filterType: 'bandpass',
        freqStart: 1800,
        freqEnd: 420,
        q: 2.8,
        gain: vol * 0.1,
        decay: 0.2,
      });
    } else {
      // Subtle upward energy charge sweep when raising
      this.playTone(ctx, now, {
        type: 'triangle',
        freqStart: 140,
        freqEnd: 390,
        duration: 0.3,
        gain: vol * 0.2,
        attack: 0.016,
        pitchDecay: 0.24,
        lowpassHz: 1200,
      });
      this.playTone(ctx, now, {
        type: 'sine',
        freqStart: 280,
        freqEnd: 585,
        duration: 0.28,
        gain: vol * 0.12,
        attack: 0.02,
        pitchDecay: 0.22,
      });
      this.playTone(ctx, now + 0.22, {
        type: 'sine',
        freqStart: 780,
        freqEnd: 780,
        duration: 0.09,
        gain: vol * 0.1,
        attack: 0.006,
      });
    }
  }

  public playBotFootstep(opts?: AudioSpatialOptions): void {
    const vol = this.channelGain(this.settings.footsteps) * this.resolveDistanceAtten(opts);
    if (vol <= 0.0005) return;
    const ctx = this.getReadyContext();
    if (!ctx || !this.masterGain) return;

    const now = ctx.currentTime;
    const jitter = 0.88 + Math.random() * 0.24;
    const destination = this.createSpatialDestination(ctx, opts);

    // Soft spatialized concrete boot scuff for audible peeks behind cover
    this.playNoiseBurst(ctx, now, {
      duration: 0.062,
      filterType: 'bandpass',
      freqStart: 980 * jitter,
      freqEnd: 380,
      q: 1.45,
      gain: vol * 0.22,
      decay: 0.042,
      destination,
    });
    this.playTone(ctx, now, {
      type: 'sine',
      freqStart: 135 * jitter,
      freqEnd: 54,
      duration: 0.048,
      gain: vol * 0.14,
      pitchDecay: 0.028,
      destination,
    });
    this.playNoiseBurst(ctx, now + 0.008, {
      duration: 0.03,
      filterType: 'highpass',
      freqStart: 1600,
      freqEnd: 1100,
      q: 0.9,
      gain: vol * 0.055,
      decay: 0.022,
      destination,
    });
    this.releaseUnusedSpatial(destination);
  }

  public playEnemyCounterFire(opts?: AudioSpatialOptions): void {
    const baseChan = Math.max(this.settings.gunshot, this.settings.uiCues);
    const vol = this.channelGain(baseChan) * this.resolveDistanceAtten(opts);
    if (vol <= 0.0005) return;
    const ctx = this.getReadyContext();
    if (!ctx || !this.masterGain) return;

    const now = ctx.currentTime;
    const jitter = 0.96 + Math.random() * 0.08;
    const destination = this.createSpatialDestination(ctx, opts);

    // Supersonic incoming bullet snap + enemy rifle crack
    this.playNoiseBurst(ctx, now, {
      duration: 0.052,
      filterType: 'bandpass',
      freqStart: 3650 * jitter,
      freqEnd: 1050,
      q: 2.1,
      gain: vol * 0.42,
      attack: 0.0004,
      decay: 0.038,
      destination,
    });
    this.playFmTone(ctx, now + 0.003, {
      carrierType: 'triangle',
      modType: 'sine',
      freqStart: 1920 * jitter,
      freqEnd: 620,
      modFreq: 430 * jitter,
      modDepth: 290,
      duration: 0.068,
      pitchDecay: 0.042,
      gain: vol * 0.28,
      destination,
    });
    this.playTone(ctx, now, {
      type: 'sine',
      freqStart: 195 * jitter,
      freqEnd: 54,
      duration: 0.095,
      gain: vol * 0.36,
      attack: 0.0008,
      pitchDecay: 0.045,
      destination,
    });
    this.releaseUnusedSpatial(destination);
  }

  public playRecorderStep(step: 'bot' | 'safe' | 'peek' | 'toggle'): void {
    const vol = this.channelGain(this.settings.uiCues);
    if (vol <= 0.0005) return;
    const ctx = this.getReadyContext();
    if (!ctx || !this.masterGain) return;

    const now = ctx.currentTime;
    if (step === 'peek') {
      const notes = [659.25, 880, 1174.66];
      notes.forEach((freq, idx) => {
        this.playTone(ctx, now + idx * 0.042, {
          type: idx === 2 ? 'triangle' : 'sine',
          freqStart: freq,
          freqEnd: freq,
          duration: idx === 2 ? 0.18 : 0.1,
          gain: vol * (idx === 2 ? 0.28 : 0.22),
          attack: 0.002,
        });
      });
      return;
    }

    const freqA = step === 'bot' ? 740 : step === 'safe' ? 587.33 : 520;
    const freqB = step === 'bot' ? 987.77 : step === 'safe' ? 783.99 : 660;
    this.playTone(ctx, now, {
      type: 'triangle',
      freqStart: freqA,
      freqEnd: freqB,
      duration: 0.095,
      gain: vol * 0.24,
      attack: 0.002,
      pitchDecay: 0.055,
      lowpassHz: 2800,
    });
  }

  public playAudioHoldCue(
    kind: 'wide_sprint' | 'tight_slice',
    opts?: AudioSpatialOptions,
  ): void {
    const baseChan = Math.max(this.settings.footsteps, this.settings.uiCues * 0.85);
    const vol = this.channelGain(baseChan) * this.resolveDistanceAtten(opts);
    if (vol <= 0.0005) return;
    const ctx = this.getReadyContext();
    if (!ctx || !this.masterGain) return;

    const now = ctx.currentTime;
    const destination = this.createSpatialDestination(ctx, opts);

    if (kind === 'wide_sprint') {
      // 3 rapid accelerating concrete sprint footsteps telegraphing a wide 5.4 m/s swing
      const offsets = [0, 0.13, 0.255];
      offsets.forEach((off, idx) => {
        const t = now + off;
        const stepGain = 0.78 + idx * 0.16;
        const jitter = 0.94 + idx * 0.05;
        this.playNoiseBurst(ctx, t, {
          duration: 0.068,
          filterType: 'bandpass',
          freqStart: 1240 * jitter,
          freqEnd: 420,
          q: 1.35,
          gain: vol * 0.34 * stepGain,
          decay: 0.048,
          destination,
        });
        this.playTone(ctx, t, {
          type: 'sine',
          freqStart: 152 * jitter,
          freqEnd: 56,
          duration: 0.055,
          gain: vol * 0.24 * stepGain,
          pitchDecay: 0.032,
          destination,
        });
        this.playNoiseBurst(ctx, t + 0.006, {
          duration: 0.034,
          filterType: 'highpass',
          freqStart: 1850,
          freqEnd: 1180,
          q: 0.95,
          gain: vol * 0.1 * stepGain,
          decay: 0.024,
          destination,
        });
      });
    } else {
      // Subtle cushioned landing thud / single muted shift-tap telegraphing a tight 0.42m slice
      this.playTone(ctx, now + 0.06, {
        type: 'sine',
        freqStart: 108,
        freqEnd: 42,
        duration: 0.065,
        gain: vol * 0.18,
        pitchDecay: 0.038,
        destination,
      });
      this.playNoiseBurst(ctx, now + 0.062, {
        duration: 0.042,
        filterType: 'bandpass',
        freqStart: 690,
        freqEnd: 260,
        q: 1.6,
        gain: vol * 0.11,
        decay: 0.03,
        destination,
      });
    }

    this.releaseUnusedSpatial(destination);
  }

  public playEntryDashCue(
    style: 'jet_dash' | 'satchel_hop' | 'neon_slide',
    opts?: AudioSpatialOptions,
  ): void {
    const baseChan = Math.max(this.settings.footsteps, this.settings.uiCues * 0.75);
    const vol = this.channelGain(baseChan) * this.resolveDistanceAtten(opts);
    if (vol <= 0.0005) return;
    const ctx = this.getReadyContext();
    if (!ctx || !this.masterGain) return;

    const now = ctx.currentTime;
    const destination = this.createSpatialDestination(ctx, opts);

    if (style === 'satchel_hop') {
      this.playTone(ctx, now, {
        type: 'sine',
        freqStart: 178,
        freqEnd: 44,
        duration: 0.14,
        gain: vol * 0.34,
        pitchDecay: 0.075,
        destination,
      });
      this.playNoiseBurst(ctx, now, {
        duration: 0.12,
        filterType: 'bandpass',
        freqStart: 1480,
        freqEnd: 420,
        q: 1.2,
        gain: vol * 0.28,
        decay: 0.09,
        destination,
      });
    } else if (style === 'neon_slide') {
      this.playTone(ctx, now, {
        type: 'triangle',
        freqStart: 640,
        freqEnd: 1520,
        duration: 0.13,
        gain: vol * 0.2,
        pitchDecay: 0.1,
        lowpassHz: 2600,
        destination,
      });
      this.playNoiseBurst(ctx, now + 0.02, {
        duration: 0.16,
        filterType: 'bandpass',
        freqStart: 2450,
        freqEnd: 780,
        q: 1.7,
        gain: vol * 0.24,
        decay: 0.13,
        destination,
      });
    } else {
      // Tailwind windup gust whoosh
      this.playNoiseBurst(ctx, now, {
        duration: 0.17,
        filterType: 'bandpass',
        freqStart: 880,
        freqEnd: 2950,
        q: 1.8,
        gain: vol * 0.28,
        attack: 0.015,
        decay: 0.14,
        destination,
      });
      this.playTone(ctx, now + 0.01, {
        type: 'sine',
        freqStart: 420,
        freqEnd: 960,
        duration: 0.14,
        gain: vol * 0.14,
        attack: 0.015,
        pitchDecay: 0.12,
        destination,
      });
    }

    this.releaseUnusedSpatial(destination);
  }

  public playMetronomeTick(accent = false): void {
    const vol = this.channelGain(this.settings.uiCues);
    if (vol <= 0.0005) return;
    const ctx = this.getReadyContext();
    if (!ctx || !this.masterGain) return;

    const now = ctx.currentTime;
    const freq = accent ? 1280 : 920;

    // Crisp dry woodblock click (~22ms decay)
    this.playTone(ctx, now, {
      type: 'triangle',
      freqStart: freq,
      freqEnd: freq * 0.92,
      duration: 0.024,
      gain: vol * (accent ? 0.34 : 0.24),
      attack: 0.0012,
      pitchDecay: 0.014,
      lowpassHz: accent ? 3400 : 2400,
    });
    this.playNoiseBurst(ctx, now, {
      duration: 0.014,
      filterType: 'bandpass',
      freqStart: accent ? 2900 : 2100,
      freqEnd: accent ? 1600 : 1200,
      q: 3.2,
      gain: vol * (accent ? 0.18 : 0.11),
      decay: 0.01,
    });
  }

  public playWeaponSwitch(meleeStyle?: MeleeWeaponStyle): void {
    const vol = this.channelGain(this.settings.weaponSwitch);
    if (vol <= 0.0005) return;
    const ctx = this.getReadyContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    switch (meleeStyle) {
      case 'butterfly': {
        // Rapid double latch click + airy flip snap
        this.playNoiseBurst(ctx, now, {
          duration: 0.022,
          filterType: 'highpass',
          freqStart: 3200,
          freqEnd: 2200,
          q: 2.0,
          gain: vol * 0.22,
          decay: 0.015,
        });
        this.playTone(ctx, now, {
          type: 'square',
          freqStart: 1840,
          freqEnd: 1120,
          duration: 0.016,
          gain: vol * 0.14,
          pitchDecay: 0.01,
          lowpassHz: 3600,
        });
        this.playTone(ctx, now + 0.042, {
          type: 'triangle',
          freqStart: 2280,
          freqEnd: 1460,
          duration: 0.018,
          gain: vol * 0.18,
          pitchDecay: 0.012,
        });
        this.playNoiseBurst(ctx, now + 0.072, {
          duration: 0.036,
          filterType: 'bandpass',
          freqStart: 1900,
          freqEnd: 4100,
          q: 2.6,
          gain: vol * 0.16,
          decay: 0.025,
        });
        this.playTone(ctx, now + 0.095, {
          type: 'triangle',
          freqStart: 1580,
          freqEnd: 880,
          duration: 0.024,
          gain: vol * 0.2,
          pitchDecay: 0.015,
        });
        break;
      }

      case 'katana': {
        // Sleek metallic shimmer slide draw out of scabbard
        this.playNoiseBurst(ctx, now, {
          duration: 0.155,
          filterType: 'bandpass',
          freqStart: 2100,
          freqEnd: 4800,
          q: 5.2,
          gain: vol * 0.2,
          decay: 0.125,
        });
        this.playTone(ctx, now + 0.01, {
          type: 'sine',
          freqStart: 1860,
          freqEnd: 2480,
          duration: 0.16,
          gain: vol * 0.14,
          attack: 0.012,
          pitchDecay: 0.11,
        });
        this.playTone(ctx, now + 0.022, {
          type: 'sine',
          freqStart: 3720,
          freqEnd: 3560,
          duration: 0.14,
          gain: vol * 0.075,
          attack: 0.014,
          pitchDecay: 0.1,
        });
        break;
      }

      case 'kunai': {
        // High zippy spin flick + sharp nimble ring chime
        this.playNoiseBurst(ctx, now, {
          duration: 0.055,
          filterType: 'bandpass',
          freqStart: 2800,
          freqEnd: 5200,
          q: 2.8,
          gain: vol * 0.19,
          decay: 0.038,
        });
        this.playTone(ctx, now + 0.012, {
          type: 'sine',
          freqStart: 2450,
          freqEnd: 1520,
          duration: 0.045,
          gain: vol * 0.16,
          pitchDecay: 0.028,
        });
        this.playTone(ctx, now + 0.054, {
          type: 'sine',
          freqStart: 3180,
          freqEnd: 2680,
          duration: 0.052,
          gain: vol * 0.13,
          pitchDecay: 0.032,
        });
        break;
      }

      case 'karambit': {
        // Classic hollow finger-ring steel clink + curved draw swish
        this.playNoiseBurst(ctx, now, {
          duration: 0.058,
          filterType: 'bandpass',
          freqStart: 1850,
          freqEnd: 3400,
          q: 2.4,
          gain: vol * 0.22,
          decay: 0.04,
        });
        this.playTone(ctx, now + 0.026, {
          type: 'sine',
          freqStart: 1560,
          freqEnd: 1220,
          duration: 0.068,
          gain: vol * 0.19,
          pitchDecay: 0.035,
        });
        this.playTone(ctx, now + 0.062, {
          type: 'triangle',
          freqStart: 2620,
          freqEnd: 2410,
          duration: 0.048,
          gain: vol * 0.12,
          pitchDecay: 0.03,
        });
        break;
      }

      default: {
        // Classic firearm equip foley
        this.playNoiseBurst(ctx, now, {
          duration: 0.045,
          filterType: 'bandpass',
          freqStart: 2200,
          freqEnd: 3800,
          q: 2.2,
          gain: vol * 0.24,
          decay: 0.03,
        });
        this.playTone(ctx, now + 0.038, {
          type: 'triangle',
          freqStart: 980,
          freqEnd: 540,
          duration: 0.032,
          gain: vol * 0.2,
          pitchDecay: 0.02,
        });
        this.playTone(ctx, now + 0.072, {
          type: 'sine',
          freqStart: 1420,
          freqEnd: 1120,
          duration: 0.028,
          gain: vol * 0.14,
          pitchDecay: 0.018,
        });
        break;
      }
    }
  }

  public playFootstep(): void {
    const vol = this.channelGain(this.settings.footsteps);
    if (vol <= 0.0005) return;
    const ctx = this.getReadyContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const jitter = 0.88 + Math.random() * 0.24;
    this.playNoiseBurst(ctx, now, {
      duration: 0.055,
      filterType: 'lowpass',
      freqStart: 560 * jitter,
      freqEnd: 160,
      q: 0.9,
      gain: vol * 0.26,
      decay: 0.036,
    });
    this.playTone(ctx, now, {
      type: 'sine',
      freqStart: 115 * jitter,
      freqEnd: 46,
      duration: 0.045,
      gain: vol * 0.18,
      pitchDecay: 0.025,
    });
  }

  public playCountdown(final = false): void {
    const vol = this.channelGain(this.settings.uiCues);
    if (vol <= 0.0005) return;
    const ctx = this.getReadyContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    if (final) {
      this.playTone(ctx, now, {
        type: 'triangle',
        freqStart: 880,
        freqEnd: 880,
        duration: 0.16,
        gain: vol * 0.34,
      });
      this.playTone(ctx, now + 0.02, {
        type: 'sine',
        freqStart: 1318.5,
        freqEnd: 1318.5,
        duration: 0.24,
        gain: vol * 0.28,
      });
    } else {
      this.playTone(ctx, now, {
        type: 'sine',
        freqStart: 587.3,
        freqEnd: 587.3,
        duration: 0.095,
        gain: vol * 0.26,
      });
    }
  }

  public playFinish(): void {
    const vol = this.channelGain(this.settings.uiCues);
    if (vol <= 0.0005) return;
    const ctx = this.getReadyContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((freq, i) => {
      this.playTone(ctx, now + i * 0.075, {
        type: i === notes.length - 1 ? 'triangle' : 'sine',
        freqStart: freq,
        freqEnd: freq,
        duration: i === notes.length - 1 ? 0.42 : 0.22,
        gain: vol * (i === notes.length - 1 ? 0.32 : 0.22),
      });
    });
  }

  public playFlashThrow(
    opts?: AudioSpatialOptions,
    agent: FlashAgentType = 'phoenix',
    styleOverride?: FlashSoundStyle,
  ): void {
    const vol = this.channelGain(this.settings.flash) * this.resolveDistanceAtten(opts);
    if (vol <= 0.0005) return;
    const ctx = this.getReadyContext();
    if (!ctx || !this.masterGain) return;

    const now = ctx.currentTime;
    const destination = this.createSpatialDestination(ctx, opts);

    if (this.tryPlayCustomSlot('flash', ctx, vol, destination)) {
      return;
    }

    const style: FlashSoundStyle = styleOverride ?? this.settings.flashSoundStyle ?? 'agent';

    switch (style) {
      case 'soft': {
        // Gentle muted two-tone warning chime (ear-friendly)
        this.playTone(ctx, now, {
          type: 'sine',
          freqStart: 587.33,
          freqEnd: 604,
          duration: 0.095,
          gain: vol * 0.22,
          attack: 0.01,
          lowpassHz: 1400,
          destination,
        });
        this.playTone(ctx, now + 0.078, {
          type: 'sine',
          freqStart: 783.99,
          freqEnd: 783.99,
          duration: 0.14,
          gain: vol * 0.24,
          attack: 0.01,
          lowpassHz: 1600,
          destination,
        });
        break;
      }

      case 'tactical': {
        // Crisp sci-fi radar double-beep
        this.playTone(ctx, now, {
          type: 'triangle',
          freqStart: 1480,
          freqEnd: 1480,
          duration: 0.055,
          gain: vol * 0.24,
          attack: 0.002,
          lowpassHz: 3200,
          destination,
        });
        this.playTone(ctx, now + 0.075, {
          type: 'triangle',
          freqStart: 1975,
          freqEnd: 1975,
          duration: 0.072,
          gain: vol * 0.28,
          attack: 0.002,
          lowpassHz: 3600,
          destination,
        });
        this.playNoiseBurst(ctx, now, {
          duration: 0.045,
          filterType: 'bandpass',
          freqStart: 1800,
          freqEnd: 3200,
          q: 3.0,
          gain: vol * 0.09,
          decay: 0.032,
          destination,
        });
        break;
      }

      case 'cs2': {
        // Classic metallic pin pull + spoon release ping
        this.playNoiseBurst(ctx, now, {
          duration: 0.03,
          filterType: 'highpass',
          freqStart: 3600,
          freqEnd: 2400,
          q: 1.8,
          gain: vol * 0.26,
          decay: 0.02,
          destination,
        });
        this.playTone(ctx, now + 0.016, {
          type: 'sine',
          freqStart: 2860,
          freqEnd: 2680,
          duration: 0.085,
          gain: vol * 0.22,
          pitchDecay: 0.045,
          destination,
        });
        this.playTone(ctx, now + 0.095, {
          type: 'sine',
          freqStart: 3420,
          freqEnd: 3280,
          duration: 0.095,
          gain: vol * 0.2,
          pitchDecay: 0.05,
          destination,
        });
        this.playTone(ctx, now + 0.095, {
          type: 'sine',
          freqStart: 4860,
          freqEnd: 4620,
          duration: 0.06,
          gain: vol * 0.1,
          pitchDecay: 0.035,
          destination,
        });
        break;
      }

      case 'agent':
      default: {
        this.playAgentFlashThrow(ctx, now, vol, agent, destination);
        break;
      }
    }

    this.releaseUnusedSpatial(destination);
  }

  private playAgentFlashThrow(
    ctx: AudioContext,
    now: number,
    vol: number,
    agent: FlashAgentType,
    destination: AudioNode,
  ): void {
    switch (agent) {
      case 'phoenix': {
        // Rapid snapping finger-spark + fiery rising whoosh
        this.playNoiseBurst(ctx, now, {
          duration: 0.024,
          filterType: 'highpass',
          freqStart: 3800,
          freqEnd: 2400,
          q: 1.5,
          gain: vol * 0.36,
          decay: 0.016,
          destination,
        });
        this.playTone(ctx, now, {
          type: 'triangle',
          freqStart: 2400,
          freqEnd: 780,
          duration: 0.028,
          gain: vol * 0.28,
          pitchDecay: 0.016,
          destination,
        });
        this.playNoiseBurst(ctx, now + 0.02, {
          duration: 0.24,
          filterType: 'bandpass',
          freqStart: 480,
          freqEnd: 2850,
          q: 1.65,
          gain: vol * 0.34,
          decay: 0.19,
          destination,
        });
        this.playTone(ctx, now + 0.028, {
          type: 'sine',
          freqStart: 620,
          freqEnd: 1920,
          duration: 0.19,
          gain: vol * 0.16,
          attack: 0.015,
          pitchDecay: 0.16,
          destination,
        });
        break;
      }

      case 'breach': {
        // Heavy low seismic drill charge into bright buzz
        this.playTone(ctx, now, {
          type: 'sawtooth',
          freqStart: 88,
          freqEnd: 245,
          duration: 0.28,
          gain: vol * 0.28,
          attack: 0.012,
          pitchDecay: 0.24,
          lowpassHz: 420,
          lowpassEndHz: 1850,
          filterQ: 2.6,
          destination,
        });
        this.playNoiseBurst(ctx, now, {
          duration: 0.18,
          filterType: 'lowpass',
          freqStart: 780,
          freqEnd: 2100,
          q: 1.4,
          gain: vol * 0.24,
          decay: 0.15,
          destination,
        });
        this.playTone(ctx, now + 0.12, {
          type: 'square',
          freqStart: 940,
          freqEnd: 1880,
          duration: 0.16,
          gain: vol * 0.13,
          attack: 0.016,
          pitchDecay: 0.13,
          bandpassHz: 1500,
          filterQ: 2.0,
          destination,
        });
        break;
      }

      case 'yoru': {
        // Hollow dimensional tear hum + crystalline bounce chime
        this.playTone(ctx, now, {
          type: 'triangle',
          freqStart: 210,
          freqEnd: 335,
          duration: 0.22,
          gain: vol * 0.24,
          attack: 0.01,
          pitchDecay: 0.18,
          bandpassHz: 440,
          filterQ: 2.8,
          destination,
        });
        this.playNoiseBurst(ctx, now, {
          duration: 0.19,
          filterType: 'bandpass',
          freqStart: 1150,
          freqEnd: 2650,
          q: 3.4,
          gain: vol * 0.22,
          decay: 0.15,
          destination,
        });
        this.playTone(ctx, now + 0.045, {
          type: 'sine',
          freqStart: 2180,
          freqEnd: 2120,
          duration: 0.18,
          gain: vol * 0.19,
          attack: 0.004,
          destination,
        });
        this.playTone(ctx, now + 0.052, {
          type: 'sine',
          freqStart: 3270,
          freqEnd: 3190,
          duration: 0.14,
          gain: vol * 0.12,
          attack: 0.004,
          destination,
        });
        break;
      }

      case 'skye': {
        // Iconic emerald hawk gliding cry (high pitch-swept bandpass screech/whistle)
        this.playNoiseBurst(ctx, now, {
          duration: 0.22,
          filterType: 'bandpass',
          freqStart: 920,
          freqEnd: 2400,
          q: 2.2,
          gain: vol * 0.18,
          decay: 0.18,
          destination,
        });
        // Rising attack into soaring descending hawk whistle
        this.playTone(ctx, now + 0.015, {
          type: 'sawtooth',
          freqStart: 2450,
          freqEnd: 3580,
          duration: 0.11,
          gain: vol * 0.16,
          attack: 0.018,
          pitchDecay: 0.095,
          bandpassHz: 3100,
          filterQ: 4.5,
          destination,
        });
        this.playTone(ctx, now + 0.105, {
          type: 'triangle',
          freqStart: 3560,
          freqEnd: 1960,
          duration: 0.25,
          gain: vol * 0.22,
          attack: 0.012,
          pitchDecay: 0.21,
          bandpassHz: 2800,
          bandpassEndHz: 1850,
          filterQ: 3.6,
          destination,
        });
        this.playTone(ctx, now + 0.11, {
          type: 'sine',
          freqStart: 1780,
          freqEnd: 980,
          duration: 0.22,
          gain: vol * 0.09,
          attack: 0.015,
          pitchDecay: 0.18,
          destination,
        });
        break;
      }

      case 'kayo': {
        // Metallic grenade clink + rapid electronic double-beep
        this.playNoiseBurst(ctx, now, {
          duration: 0.032,
          filterType: 'bandpass',
          freqStart: 2600,
          freqEnd: 1400,
          q: 3.2,
          gain: vol * 0.24,
          decay: 0.022,
          destination,
        });
        this.playTone(ctx, now, {
          type: 'triangle',
          freqStart: 2980,
          freqEnd: 2150,
          duration: 0.036,
          gain: vol * 0.18,
          pitchDecay: 0.022,
          destination,
        });
        this.playTone(ctx, now + 0.055, {
          type: 'square',
          freqStart: 1620,
          freqEnd: 1620,
          duration: 0.045,
          gain: vol * 0.14,
          lowpassHz: 3400,
          destination,
        });
        this.playTone(ctx, now + 0.12, {
          type: 'square',
          freqStart: 2160,
          freqEnd: 2160,
          duration: 0.058,
          gain: vol * 0.17,
          lowpassHz: 3800,
          destination,
        });
        break;
      }

      case 'cs2': {
        // Sharp tin pin/bounce clink
        this.playNoiseBurst(ctx, now, {
          duration: 0.026,
          filterType: 'highpass',
          freqStart: 3500,
          freqEnd: 2300,
          q: 2.0,
          gain: vol * 0.25,
          decay: 0.018,
          destination,
        });
        this.playTone(ctx, now + 0.01, {
          type: 'sine',
          freqStart: 3120,
          freqEnd: 2940,
          duration: 0.088,
          gain: vol * 0.24,
          pitchDecay: 0.045,
          destination,
        });
        this.playTone(ctx, now + 0.012, {
          type: 'sine',
          freqStart: 4480,
          freqEnd: 4220,
          duration: 0.06,
          gain: vol * 0.12,
          pitchDecay: 0.03,
          destination,
        });
        break;
      }
    }
  }

  public playFlashBounce(opts?: AudioSpatialOptions, agent: FlashAgentType = 'yoru'): void {
    const vol = this.channelGain(this.settings.flash) * this.resolveDistanceAtten(opts);
    if (vol <= 0.0005) return;
    const ctx = this.getReadyContext();
    if (!ctx || !this.masterGain) return;

    const now = ctx.currentTime;
    const destination = this.createSpatialDestination(ctx, opts);

    if (agent === 'yoru') {
      // Glassy dimensional blue ring bounce ping
      this.playTone(ctx, now, {
        type: 'sine',
        freqStart: 1980,
        freqEnd: 1920,
        duration: 0.15,
        gain: vol * 0.26,
        attack: 0.0018,
        destination,
      });
      this.playTone(ctx, now + 0.003, {
        type: 'sine',
        freqStart: 2970,
        freqEnd: 2890,
        duration: 0.12,
        gain: vol * 0.16,
        attack: 0.002,
        destination,
      });
      this.playTone(ctx, now, {
        type: 'triangle',
        freqStart: 640,
        freqEnd: 320,
        duration: 0.04,
        gain: vol * 0.14,
        pitchDecay: 0.025,
        destination,
      });
    } else {
      // Crisp metallic tin grenade clink (cs2 / kayo / fallback)
      this.playNoiseBurst(ctx, now, {
        duration: 0.022,
        filterType: 'highpass',
        freqStart: 3400,
        freqEnd: 2100,
        q: 2.2,
        gain: vol * 0.2,
        decay: 0.014,
        destination,
      });
      this.playTone(ctx, now, {
        type: 'sine',
        freqStart: agent === 'kayo' ? 2480 : 2960,
        freqEnd: agent === 'kayo' ? 2320 : 2760,
        duration: 0.075,
        gain: vol * 0.24,
        attack: 0.0015,
        pitchDecay: 0.04,
        destination,
      });
      this.playTone(ctx, now + 0.002, {
        type: 'sine',
        freqStart: agent === 'kayo' ? 3720 : 4340,
        freqEnd: agent === 'kayo' ? 3480 : 4080,
        duration: 0.052,
        gain: vol * 0.12,
        attack: 0.0015,
        pitchDecay: 0.03,
        destination,
      });
    }

    this.releaseUnusedSpatial(destination);
  }

  public playFlashPop(
    blindRatio: number,
    opts?: AudioSpatialOptions,
    agent: FlashAgentType = 'phoenix',
  ): void {
    const vol = this.channelGain(this.settings.flash) * this.resolveDistanceAtten(opts);
    if (vol <= 0.0005) return;
    const ctx = this.getReadyContext();
    if (!ctx || !this.masterGain) return;

    const now = ctx.currentTime;
    const clamped = clamp01(blindRatio);
    const destination = this.createSpatialDestination(ctx, opts);

    // Subtle per-agent tonal burst tuning while keeping ear-safe gentle high decay
    const burstStartHz =
      agent === 'breach' ? 1950 : agent === 'skye' ? 3400 : agent === 'yoru' ? 2400 : 2800;
    const burstEndHz = agent === 'breach' ? 320 : agent === 'skye' ? 760 : 520;
    const punchStartHz = agent === 'breach' ? 165 : agent === 'phoenix' ? 235 : 210;
    const punchEndHz = agent === 'breach' ? 36 : 52;
    const ringFreqHz =
      agent === 'yoru'
        ? 2340
        : agent === 'skye'
          ? 2620
          : agent === 'breach'
            ? 2120
            : agent === 'kayo'
              ? 2820
              : 2950;

    this.playNoiseBurst(ctx, now, {
      duration: agent === 'breach' ? 0.27 : 0.22,
      filterType: 'bandpass',
      freqStart: burstStartHz,
      freqEnd: burstEndHz,
      q: agent === 'yoru' ? 1.15 : 0.7,
      gain: vol * (0.3 + clamped * 0.38),
      decay: agent === 'breach' ? 0.17 : 0.14,
      destination,
    });
    this.playTone(ctx, now, {
      type: agent === 'breach' ? 'triangle' : 'sine',
      freqStart: punchStartHz,
      freqEnd: punchEndHz,
      duration: agent === 'breach' ? 0.17 : 0.12,
      gain: vol * ((agent === 'breach' ? 0.36 : 0.28) + clamped * 0.26),
      pitchDecay: agent === 'breach' ? 0.085 : 0.06,
      destination,
    });

    if (agent === 'yoru' || agent === 'skye') {
      this.playTone(ctx, now + 0.006, {
        type: 'sine',
        freqStart: agent === 'yoru' ? 1480 : 1760,
        freqEnd: agent === 'yoru' ? 920 : 1320,
        duration: 0.16,
        gain: vol * (0.1 + clamped * 0.08),
        attack: 0.005,
        pitchDecay: 0.12,
        destination,
      });
    } else if (agent === 'phoenix') {
      // Warm brief solar flare shimmer
      this.playTone(ctx, now + 0.004, {
        type: 'triangle',
        freqStart: 680,
        freqEnd: 240,
        duration: 0.15,
        gain: vol * (0.12 + clamped * 0.08),
        pitchDecay: 0.1,
        lowpassHz: 1400,
        destination,
      });
    } else if (agent === 'kayo') {
      // Crisp short electronic pop blip
      this.playTone(ctx, now, {
        type: 'square',
        freqStart: 1320,
        freqEnd: 440,
        duration: 0.065,
        gain: vol * 0.09,
        pitchDecay: 0.045,
        lowpassHz: 2400,
        destination,
      });
    }

    // Gentle high ring only when substantially blinded; kept soft & ear-safe
    if (clamped > 0.28) {
      this.playTone(ctx, now + 0.015, {
        type: 'sine',
        freqStart: ringFreqHz,
        freqEnd: ringFreqHz * 0.94,
        duration: 0.42 + clamped * 0.42,
        gain: vol * clamped * 0.06,
        attack: 0.025,
        destination,
      });
    }
    this.releaseUnusedSpatial(destination);
  }

  public playFlashDodge(): void {
    const vol = this.channelGain(this.settings.flash);
    if (vol <= 0.0005) return;
    const ctx = this.getReadyContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    this.playTone(ctx, now, {
      type: 'sine',
      freqStart: 784,
      freqEnd: 784,
      duration: 0.11,
      gain: vol * 0.28,
    });
    this.playTone(ctx, now + 0.065, {
      type: 'triangle',
      freqStart: 1174.66,
      freqEnd: 1174.66,
      duration: 0.22,
      gain: vol * 0.32,
    });
  }

  public playError(): void {
    const vol = this.channelGain(this.settings.uiCues);
    if (vol <= 0.0005) return;
    const ctx = this.getReadyContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    this.playTone(ctx, now, {
      type: 'sawtooth',
      freqStart: 185,
      freqEnd: 138,
      duration: 0.085,
      gain: vol * 0.18,
      lowpassHz: 480,
    });
    this.playTone(ctx, now + 0.075, {
      type: 'sawtooth',
      freqStart: 148,
      freqEnd: 112,
      duration: 0.11,
      gain: vol * 0.16,
      lowpassHz: 420,
    });
  }

  public testSound(
    kind: TestSoundKind,
    preset?: ExtendedHitSoundPreset,
    opts?: TestSoundOptions,
  ): void {
    this.unlock();
    const activePreset: InternalHitSoundPreset = preset ?? this.settings.hitSoundPreset;
    switch (kind) {
      case 'gunshot':
        this.playGunshot('vandal', opts?.gunStyle);
        break;
      case 'hit':
        this.playHitWithPreset(false, false, activePreset, true);
        break;
      case 'headshot':
        this.playHitWithPreset(true, false, activePreset, true);
        break;
      case 'kill': {
        const previewStreak =
          opts?.comboStreak !== undefined && Number.isFinite(opts.comboStreak)
            ? Math.max(1, Math.floor(opts.comboStreak))
            : ((this.killPreviewStreak++ % 5) + 1);
        this.playHitWithPreset(true, true, activePreset, true, { comboStreak: previewStreak });
        break;
      }
      case 'flash': {
        const agent = opts?.flashAgent ?? 'phoenix';
        const style = opts?.flashStyle;
        this.playFlashThrow(undefined, agent, style);
        globalThis.setTimeout(() => {
          if (!this.disposed) this.playFlashPop(0.65, undefined, agent);
        }, 260);
        break;
      }
      case 'dodge':
        this.playFlashDodge();
        break;
      case 'switch':
        this.playWeaponSwitch(opts?.meleeStyle);
        break;
    }
  }

  public dispose(): void {
    this.disposed = true;
    this.noiseBuffer = null;
    this.masterGain = null;
    this.compressor = null;
    this.gunBus = null;
    this.gunSniperBus = null;
    this.gunSaturator = null;
    this.rangeConvolver = null;
    this.customBuffers.clear();
    this.customDataUrls.clear();
    this.customDecodingUrls.clear();
    this.customFailedUrls.clear();
    if (this.ctx) {
      const ctx = this.ctx;
      this.ctx = null;
      if (ctx.state !== 'closed') {
        void ctx.close().catch(() => {
          // Ignore close errors during teardown
        });
      }
    }
  }

  private schedulePendingCustomDecodes(ctx: AudioContext): void {
    for (const slot of CUSTOM_AUDIO_SLOTS) {
      this.decodeCustomSlot(ctx, slot);
    }
  }

  private decodeCustomSlot(ctx: AudioContext, slot: CustomAudioSlot): void {
    if (this.disposed || this.ctx !== ctx) return;
    const url = this.customDataUrls.get(slot);
    if (!url) return;
    if (this.customBuffers.has(slot)) return;
    if (this.customDecodingUrls.get(slot) === url) return;
    if (this.customFailedUrls.get(slot) === url) return;

    const arrayBuffer = decodeDataUrlToArrayBuffer(url);
    if (!arrayBuffer) {
      this.customFailedUrls.set(slot, url);
      return;
    }

    this.customDecodingUrls.set(slot, url);
    try {
      void ctx
        .decodeAudioData(arrayBuffer)
        .then((decoded) => {
          if (this.customDecodingUrls.get(slot) === url) {
            this.customDecodingUrls.delete(slot);
          }
          if (this.disposed || this.ctx !== ctx || this.customDataUrls.get(slot) !== url) {
            return;
          }
          this.customBuffers.set(slot, decoded);
        })
        .catch(() => {
          if (this.customDecodingUrls.get(slot) === url) {
            this.customDecodingUrls.delete(slot);
          }
          if (this.customDataUrls.get(slot) === url) {
            this.customFailedUrls.set(slot, url);
          }
        });
    } catch {
      if (this.customDecodingUrls.get(slot) === url) {
        this.customDecodingUrls.delete(slot);
      }
      this.customFailedUrls.set(slot, url);
    }
  }

  private tryPlayCustomSlot(
    slot: CustomAudioSlot,
    ctx: AudioContext,
    gain: number,
    destination?: AudioNode,
  ): boolean {
    const dest = destination ?? this.masterGain;
    if (!dest || gain <= 0.0005) return false;
    const buffer = this.customBuffers.get(slot);
    if (!buffer) {
      if (this.customDataUrls.has(slot)) {
        this.decodeCustomSlot(ctx, slot);
      }
      return false;
    }

    try {
      const src = ctx.createBufferSource();
      src.buffer = buffer;
      const amp = ctx.createGain();
      amp.gain.setValueAtTime(gain, ctx.currentTime);
      src.connect(amp);
      amp.connect(dest);
      this.trackSpatialSource(dest, src, amp);
      src.start(ctx.currentTime);
      return true;
    } catch {
      return false;
    }
  }

  private playHitWithPreset(
    isHead: boolean,
    isKill: boolean,
    preset: InternalHitSoundPreset,
    forceMinGain: boolean,
    opts?: AudioSpatialOptions,
  ): void {
    const raw = this.settings.hitKill;
    const vol =
      this.channelGain(forceMinGain ? Math.max(0.25, raw) : raw) * this.resolveDistanceAtten(opts);
    if (vol <= 0.0005) return;
    const ctx = this.getReadyContext();
    if (!ctx || !this.masterGain) return;

    const now = ctx.currentTime;
    const jitter = 0.988 + Math.random() * 0.024;
    const destination = this.createSpatialDestination(ctx, opts);

    // Check custom uploaded audio buffers before falling back to procedural synthesis:
    // kill -> fallback headshot (if head) -> hit; headshot -> headshot; body -> hit
    if (isKill) {
      if (
        this.tryPlayCustomSlot('kill', ctx, vol, destination) ||
        (isHead && this.tryPlayCustomSlot('headshot', ctx, vol, destination)) ||
        this.tryPlayCustomSlot('hit', ctx, vol, destination)
      ) {
        return;
      }
    } else if (isHead) {
      if (this.tryPlayCustomSlot('headshot', ctx, vol, destination)) {
        return;
      }
    } else if (this.tryPlayCustomSlot('hit', ctx, vol, destination)) {
      return;
    }

    if (isHead) {
      this.synthesizeHeadshotDink(ctx, now, vol, preset, jitter, destination);
    } else {
      this.synthesizeBodyHitPreset(ctx, now, vol, preset, jitter, destination);
    }

    // Valorant-inspired ascending 1-5K+ streak harmonic kill banner chord progression
    if (isKill) {
      const streak = resolveKillStreak(opts?.comboStreak, 1);
      this.synthesizeKillBannerChord(ctx, now, vol, streak, isHead, destination);
    }
    this.releaseUnusedSpatial(destination);
  }

  /**
   * Synthesizes low-to-mid band (< ~1.95 kHz) body hit presets with microsecond attack
   * clarity and zero upper-frequency ear fatigue during high-CPS clicking.
   */
  private synthesizeBodyHitPreset(
    ctx: AudioContext,
    now: number,
    vol: number,
    preset: InternalHitSoundPreset,
    jitter: number,
    destination: AudioNode,
  ): void {
    switch (preset) {
      case 'crisp': {
        this.playNoiseBurst(ctx, now, {
          duration: 0.015,
          filterType: 'bandpass',
          freqStart: 1780,
          freqEnd: 1180,
          q: 1.6,
          gain: vol * 0.28,
          attack: 0.0004,
          decay: 0.011,
          destination,
        });
        this.playTone(ctx, now, {
          type: 'triangle',
          freqStart: 1020 * jitter,
          freqEnd: 560 * jitter,
          duration: 0.036,
          gain: vol * 0.36,
          attack: 0.00045,
          pitchDecay: 0.02,
          lowpassHz: 1850,
          destination,
        });
        break;
      }

      case 'pop':
      case 'bubble': {
        // KovaaK / Aim Lab beloved droplet pitch-up micro-pop
        this.playTone(ctx, now, {
          type: 'sine',
          freqStart: 350 * jitter,
          freqEnd: 960 * jitter,
          duration: 0.042,
          gain: vol * 0.44,
          attack: 0.0005,
          pitchDecay: 0.028,
          destination,
        });
        this.playTone(ctx, now + 0.002, {
          type: 'sine',
          freqStart: 680 * jitter,
          freqEnd: 1440 * jitter,
          duration: 0.026,
          gain: vol * 0.16,
          attack: 0.0005,
          pitchDecay: 0.019,
          destination,
        });
        break;
      }

      case 'woodblock':
      case 'wood': {
        // Ultra-tight <25ms resonant woodblock / osu-style percussive click (zero ear fatigue at 6+ hits/s)
        this.playTone(ctx, now, {
          type: 'triangle',
          freqStart: 780 * jitter,
          freqEnd: 690 * jitter,
          duration: 0.019,
          gain: vol * 0.44,
          attack: 0.00035,
          pitchDecay: 0.012,
          lowpassHz: 1680,
          destination,
        });
        this.playTone(ctx, now, {
          type: 'sine',
          freqStart: 1235 * jitter,
          freqEnd: 1110 * jitter,
          duration: 0.012,
          gain: vol * 0.22,
          attack: 0.00035,
          pitchDecay: 0.009,
          destination,
        });
        this.playNoiseBurst(ctx, now, {
          duration: 0.009,
          filterType: 'bandpass',
          freqStart: 1580,
          freqEnd: 980,
          q: 2.8,
          gain: vol * 0.2,
          attack: 0.0003,
          decay: 0.007,
          destination,
        });
        break;
      }

      case 'glass': {
        // Crystalline high-definition glass tick (clean mid-crystal body register)
        const base = 1320 * jitter;
        this.playNoiseBurst(ctx, now, {
          duration: 0.009,
          filterType: 'bandpass',
          freqStart: 2100,
          freqEnd: 1550,
          q: 3.2,
          gain: vol * 0.18,
          attack: 0.00035,
          decay: 0.007,
          destination,
        });
        this.playTone(ctx, now, {
          type: 'sine',
          freqStart: base,
          freqEnd: base * 1.008,
          duration: 0.056,
          gain: vol * 0.33,
          attack: 0.0004,
          destination,
        });
        this.playTone(ctx, now, {
          type: 'sine',
          freqStart: base * 1.49,
          freqEnd: base * 1.48,
          duration: 0.038,
          gain: vol * 0.18,
          attack: 0.0004,
          destination,
        });
        break;
      }

      case 'bell': {
        // Pure resonant mid-register bell tick
        this.playTone(ctx, now, {
          type: 'sine',
          freqStart: 880 * jitter,
          freqEnd: 874 * jitter,
          duration: 0.068,
          gain: vol * 0.34,
          attack: 0.0006,
          destination,
        });
        this.playTone(ctx, now, {
          type: 'triangle',
          freqStart: 1318.5 * jitter,
          freqEnd: 1308 * jitter,
          duration: 0.048,
          gain: vol * 0.18,
          attack: 0.0006,
          lowpassHz: 1950,
          destination,
        });
        break;
      }

      case 'soft': {
        // Warm low-passed felt thock for marathon training sessions
        this.playTone(ctx, now, {
          type: 'sine',
          freqStart: 480 * jitter,
          freqEnd: 285 * jitter,
          duration: 0.038,
          gain: vol * 0.4,
          attack: 0.001,
          pitchDecay: 0.024,
          lowpassHz: 1150,
          destination,
        });
        this.playTone(ctx, now, {
          type: 'triangle',
          freqStart: 720 * jitter,
          freqEnd: 430 * jitter,
          duration: 0.024,
          gain: vol * 0.16,
          attack: 0.0008,
          pitchDecay: 0.016,
          lowpassHz: 1200,
          destination,
        });
        break;
      }

      case 'valorant':
      default: {
        // Tactile kevlar body thud
        this.playNoiseBurst(ctx, now, {
          duration: 0.022,
          filterType: 'bandpass',
          freqStart: 1580,
          freqEnd: 780,
          q: 1.7,
          gain: vol * 0.25,
          attack: 0.00045,
          decay: 0.015,
          destination,
        });
        this.playTone(ctx, now, {
          type: 'sine',
          freqStart: 640 * jitter,
          freqEnd: 340 * jitter,
          duration: 0.046,
          gain: vol * 0.38,
          attack: 0.0005,
          pitchDecay: 0.026,
          destination,
        });
        break;
      }
    }
  }

  /**
   * Synthesizes dual-band headshot feedback strictly above body-hit frequencies (> 2.1 kHz):
   * Band 1 (~2.4-3.7 kHz): metallic helmet/armor strike dink + preset-flavored crisp attack.
   * Band 2 (~4.1-5.4 kHz): bright crystalline upper harmonic shimmer.
   */
  private synthesizeHeadshotDink(
    ctx: AudioContext,
    now: number,
    vol: number,
    preset: InternalHitSoundPreset,
    jitter: number,
    destination: AudioNode,
  ): void {
    const isTight = preset === 'woodblock' || preset === 'wood' || preset === 'crisp';
    const isSoft = preset === 'soft';
    const durScale = isTight ? 0.68 : isSoft ? 0.82 : 1.0;

    // Preset-flavored upper-band transient accent (kept > 2.1 kHz for clear body separation)
    if (preset === 'pop' || preset === 'bubble') {
      this.playTone(ctx, now, {
        type: 'sine',
        freqStart: 2150 * jitter,
        freqEnd: 3280 * jitter,
        duration: 0.036,
        gain: vol * 0.26,
        attack: 0.0004,
        pitchDecay: 0.024,
        destination,
      });
    } else if (preset === 'glass' || preset === 'bell') {
      this.playTone(ctx, now, {
        type: 'sine',
        freqStart: 3136 * jitter,
        freqEnd: 3160 * jitter,
        duration: 0.088,
        gain: vol * 0.24,
        attack: 0.0004,
        destination,
      });
    } else {
      this.playNoiseBurst(ctx, now, {
        duration: 0.014 * durScale,
        filterType: 'bandpass',
        freqStart: 3850,
        freqEnd: 2550,
        q: 2.3,
        gain: vol * (isSoft ? 0.16 : 0.25),
        attack: 0.00035,
        decay: 0.01 * durScale,
        destination,
      });
    }

    // Band 1: Helmet / armor metallic FM dink (~2637 Hz E7)
    this.playFmTone(ctx, now, {
      carrierType: 'sine',
      modType: 'sine',
      freqStart: 2637 * jitter,
      freqEnd: 2489 * jitter,
      modFreq: 3729 * jitter,
      modDepth: isSoft ? 210 : 420,
      duration: 0.076 * durScale,
      pitchDecay: 0.028 * durScale,
      gain: vol * (isSoft ? 0.26 : 0.34),
      destination,
    });

    // Band 2: Bright crystalline upper harmonic (~4186 Hz C8 + ~5274 Hz E8)
    this.playTone(ctx, now + 0.0015, {
      type: 'triangle',
      freqStart: 4186 * jitter,
      freqEnd: 3951 * jitter,
      duration: 0.054 * durScale,
      gain: vol * (isSoft ? 0.12 : 0.18),
      attack: 0.0004,
      pitchDecay: 0.026 * durScale,
      destination,
    });
    if (!isSoft) {
      this.playTone(ctx, now + 0.0025, {
        type: 'sine',
        freqStart: 5274 * jitter,
        freqEnd: 5080 * jitter,
        duration: 0.038 * durScale,
        gain: vol * 0.1,
        attack: 0.00045,
        pitchDecay: 0.022 * durScale,
        destination,
      });
    }
  }

  /**
   * Synthesizes a Valorant-inspired 1K-5K+ rising minor/fifth sub-bass & resonant chord finisher,
   * culminating in a crisp 5K Ace harmonic resolve on `streak >= 5`.
   */
  private synthesizeKillBannerChord(
    ctx: AudioContext,
    now: number,
    vol: number,
    streak: number,
    isHead: boolean,
    destination: AudioNode,
  ): void {
    const safeStreak = Math.max(1, Math.floor(streak));
    const tierIdx = Math.min(safeStreak, KILL_BANNER_TIERS.length) - 1;
    const tier = KILL_BANNER_TIERS[tierIdx];
    const isAce = safeStreak >= 5;
    // Slight whole-step lift for 6K+ multi-kill streaks beyond 5K Ace
    const extraLift = safeStreak > 5 ? Math.pow(2, Math.min(safeStreak - 5, 4) / 12) : 1;
    const headBrightness = isHead ? 1.04 : 1.0;

    // 1. Rising sub-bass & fifth chest-thump foundation
    this.playTone(ctx, now, {
      type: 'sine',
      freqStart: tier.subStartHz * extraLift,
      freqEnd: tier.subEndHz,
      duration: isAce ? 0.25 : 0.14 + tierIdx * 0.016,
      gain: vol * (isAce ? 0.3 : 0.2 + tierIdx * 0.015),
      attack: 0.003,
      pitchDecay: isAce ? 0.12 : 0.068,
      destination,
    });

    // Warm low-mid power-fifth drone undertone starting from 2K upward
    if (safeStreak >= 2) {
      this.playTone(ctx, now + 0.006, {
        type: 'triangle',
        freqStart: tier.rootHz * 0.5 * extraLift,
        freqEnd: tier.rootHz * 0.5 * extraLift,
        duration: isAce ? 0.38 : 0.19 + tierIdx * 0.02,
        gain: vol * (isAce ? 0.19 : 0.12 + tierIdx * 0.012),
        attack: 0.008,
        lowpassHz: isAce ? 1800 : 1200,
        destination,
      });
    }

    // 2. Staggered minor / power-fifth resonant banner chord
    tier.ratios.forEach((ratio, idx) => {
      const freq = tier.rootHz * ratio * extraLift * headBrightness;
      this.playTone(ctx, now + idx * 0.013, {
        type: idx === 0 ? 'triangle' : 'sine',
        freqStart: freq,
        freqEnd: freq,
        duration: tier.durationSec - idx * 0.025,
        gain: vol * Math.max(0.08, (idx === 0 ? 0.26 : 0.18) - idx * 0.024),
        attack: 0.0035,
        lowpassHz: isAce ? 4200 : 3200,
        destination,
      });
    });

    // 3. Crisp 5K Ace harmonic resolve flourish (streak >= 5)
    if (isAce) {
      const aceRoot = tier.rootHz * extraLift;
      const resolveNotes = [aceRoot * 2, aceRoot * 2.25, aceRoot * 3]; // Octave + add9 + shimmering fifth
      resolveNotes.forEach((freq, idx) => {
        this.playTone(ctx, now + 0.028 + idx * 0.016, {
          type: idx === 0 ? 'triangle' : 'sine',
          freqStart: freq,
          freqEnd: freq,
          duration: 0.44 - idx * 0.04,
          gain: vol * (0.16 - idx * 0.028),
          attack: 0.008,
          lowpassHz: 5200,
          destination,
        });
      });
      this.playNoiseBurst(ctx, now + 0.01, {
        duration: 0.16,
        filterType: 'bandpass',
        freqStart: 3400,
        freqEnd: 1900,
        q: 2.6,
        gain: vol * 0.09,
        attack: 0.004,
        decay: 0.13,
        destination,
      });
    }
  }

  private resolveDistanceAtten(opts?: AudioSpatialOptions): number {
    if (!opts || typeof opts.distanceAtten !== 'number' || !Number.isFinite(opts.distanceAtten)) {
      return 1;
    }
    return clamp(opts.distanceAtten, 0.25, 1);
  }

  private createSpatialDestination(ctx: AudioContext, opts?: AudioSpatialOptions): AudioNode {
    const master = this.masterGain;
    if (!master) return ctx.destination;
    if (
      this.settings.spatialAudio &&
      opts &&
      typeof opts.pan === 'number' &&
      Number.isFinite(opts.pan) &&
      Math.abs(opts.pan) > 0.01 &&
      typeof ctx.createStereoPanner === 'function'
    ) {
      const panner = ctx.createStereoPanner();
      panner.pan.setValueAtTime(clamp(opts.pan, -0.95, 0.95), ctx.currentTime);
      panner.connect(master);
      this.spatialRefCounts.set(panner, 0);
      return panner;
    }
    return master;
  }

  private releaseUnusedSpatial(destination: AudioNode): void {
    if (destination === this.masterGain) return;
    if (this.spatialRefCounts.get(destination) === 0) {
      this.spatialRefCounts.delete(destination);
      try {
        destination.disconnect();
      } catch {
        // Ignore already-disconnected panner nodes
      }
    }
  }

  private trackSpatialSource(
    destination: AudioNode,
    source: AudioScheduledSourceNode,
    amp: GainNode,
  ): void {
    const isShortLivedPanner = destination !== this.masterGain && this.spatialRefCounts.has(destination);
    if (isShortLivedPanner) {
      const count = this.spatialRefCounts.get(destination) ?? 0;
      this.spatialRefCounts.set(destination, count + 1);
    }
    source.onended = () => {
      try {
        amp.disconnect();
      } catch {
        // Ignore already-disconnected nodes during teardown
      }
      if (!isShortLivedPanner) return;
      const remaining = (this.spatialRefCounts.get(destination) ?? 1) - 1;
      if (remaining <= 0) {
        this.spatialRefCounts.delete(destination);
        try {
          destination.disconnect();
        } catch {
          // Ignore already-disconnected panner nodes
        }
      } else {
        this.spatialRefCounts.set(destination, remaining);
      }
    };
  }

  private channelGain(channel: number): number {
    if (this.disposed) return 0;
    const master = clamp01(this.settings.master);
    if (master <= 0.0005) return 0;
    return clamp01(channel);
  }

  private ensureContext(): AudioContext | null {
    if (this.disposed || typeof window === 'undefined') return null;
    if (this.ctx) return this.ctx;

    const AudioCtx = window.AudioContext ?? (window as WebkitWindow).webkitAudioContext;
    if (!AudioCtx) return null;

    try {
      const ctx = new AudioCtx();
      const compressor = ctx.createDynamicsCompressor();
      compressor.threshold.setValueAtTime(-10, ctx.currentTime);
      compressor.knee.setValueAtTime(14, ctx.currentTime);
      compressor.ratio.setValueAtTime(6, ctx.currentTime);
      compressor.attack.setValueAtTime(0.002, ctx.currentTime);
      compressor.release.setValueAtTime(0.09, ctx.currentTime);

      const masterGain = ctx.createGain();
      masterGain.gain.setValueAtTime(clamp01(this.settings.master), ctx.currentTime);

      masterGain.connect(compressor);
      compressor.connect(ctx.destination);

      // Gunshot soft-clip saturation bus + parallel stereo range early-reflection reverb send
      let gunBus: AudioNode = masterGain;
      let gunSniperBus: AudioNode = masterGain;
      if (typeof ctx.createWaveShaper === 'function') {
        const satInput = ctx.createGain();
        satInput.gain.setValueAtTime(1.14, ctx.currentTime);

        const saturator = ctx.createWaveShaper();
        saturator.curve = buildSoftClipCurve(2.15, 1025);
        saturator.oversample = '2x';

        const dryOut = ctx.createGain();
        dryOut.gain.setValueAtTime(0.88, ctx.currentTime);

        satInput.connect(saturator);
        saturator.connect(dryOut);
        dryOut.connect(masterGain);

        gunBus = satInput;
        gunSniperBus = satInput;
        this.gunSaturator = saturator;

        if (typeof ctx.createConvolver === 'function') {
          const convolver = ctx.createConvolver();
          convolver.normalize = false;
          convolver.buffer = buildRangeImpulseBuffer(ctx, RANGE_IR_DEFAULT_DURATION_SEC);

          const wetStandard = ctx.createGain();
          wetStandard.gain.setValueAtTime(GUNSHOT_REVERB_WET_STANDARD, ctx.currentTime);
          saturator.connect(wetStandard);
          wetStandard.connect(convolver);

          const sniperIn = ctx.createGain();
          sniperIn.gain.setValueAtTime(1.0, ctx.currentTime);
          const sniperExtraWet = ctx.createGain();
          sniperExtraWet.gain.setValueAtTime(
            GUNSHOT_REVERB_WET_SNIPER - GUNSHOT_REVERB_WET_STANDARD,
            ctx.currentTime,
          );
          sniperIn.connect(satInput);
          sniperIn.connect(sniperExtraWet);
          sniperExtraWet.connect(convolver);

          convolver.connect(masterGain);
          this.rangeConvolver = convolver;
          gunSniperBus = sniperIn;
        }
      }

      this.ctx = ctx;
      this.masterGain = masterGain;
      this.compressor = compressor;
      this.gunBus = gunBus;
      this.gunSniperBus = gunSniperBus;
      this.noiseBuffer = this.buildNoiseBuffer(ctx);
      this.schedulePendingCustomDecodes(ctx);
      return ctx;
    } catch {
      return null;
    }
  }

  private getReadyContext(): AudioContext | null {
    const ctx = this.ensureContext();
    if (!ctx) return null;
    if (ctx.state === 'suspended') {
      void ctx.resume().catch(() => {
        // Ignore until user interacts
      });
    }
    return ctx;
  }

  private buildNoiseBuffer(ctx: AudioContext): AudioBuffer {
    const length = Math.floor(ctx.sampleRate * 1.2);
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    return buffer;
  }

  private playTone(
    ctx: AudioContext,
    startTime: number,
    opts: {
      type: OscillatorType;
      freqStart: number;
      freqEnd: number;
      duration: number;
      gain: number;
      attack?: number;
      pitchDecay?: number;
      lowpassHz?: number;
      lowpassEndHz?: number;
      bandpassHz?: number;
      bandpassEndHz?: number;
      filterQ?: number;
      destination?: AudioNode;
    },
  ): void {
    const destination = opts.destination ?? this.masterGain;
    if (!destination || opts.gain <= 0.0005) return;
    const osc = ctx.createOscillator();
    const amp = ctx.createGain();
    osc.type = opts.type;

    const safeStartFreq = Math.max(20, opts.freqStart);
    const safeEndFreq = Math.max(20, opts.freqEnd);
    osc.frequency.setValueAtTime(safeStartFreq, startTime);
    if (safeEndFreq !== safeStartFreq) {
      const decayTime = Math.max(0.008, opts.pitchDecay ?? opts.duration * 0.6);
      osc.frequency.exponentialRampToValueAtTime(safeEndFreq, startTime + decayTime);
    }

    const attack = opts.attack ?? 0.002;
    amp.gain.setValueAtTime(0.0001, startTime);
    amp.gain.linearRampToValueAtTime(opts.gain, startTime + attack);
    amp.gain.exponentialRampToValueAtTime(0.0001, startTime + opts.duration);

    if (opts.bandpassHz) {
      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.Q.setValueAtTime(opts.filterQ ?? 1.8, startTime);
      filter.frequency.setValueAtTime(Math.max(40, opts.bandpassHz), startTime);
      if (opts.bandpassEndHz && opts.bandpassEndHz !== opts.bandpassHz) {
        filter.frequency.exponentialRampToValueAtTime(
          Math.max(40, opts.bandpassEndHz),
          startTime + opts.duration,
        );
      }
      osc.connect(filter);
      filter.connect(amp);
    } else if (opts.lowpassHz) {
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      if (opts.filterQ !== undefined) {
        filter.Q.setValueAtTime(opts.filterQ, startTime);
      }
      filter.frequency.setValueAtTime(Math.max(40, opts.lowpassHz), startTime);
      if (opts.lowpassEndHz && opts.lowpassEndHz !== opts.lowpassHz) {
        filter.frequency.exponentialRampToValueAtTime(
          Math.max(40, opts.lowpassEndHz),
          startTime + opts.duration,
        );
      }
      osc.connect(filter);
      filter.connect(amp);
    } else {
      osc.connect(amp);
    }

    amp.connect(destination);
    this.trackSpatialSource(destination, osc, amp);
    osc.start(startTime);
    osc.stop(startTime + opts.duration + 0.02);
  }

  private playFmTone(
    ctx: AudioContext,
    startTime: number,
    opts: {
      carrierType: OscillatorType;
      modType: OscillatorType;
      freqStart: number;
      freqEnd: number;
      modFreq: number;
      modDepth: number;
      duration: number;
      pitchDecay: number;
      gain: number;
      destination?: AudioNode;
    },
  ): void {
    const destination = opts.destination ?? this.masterGain;
    if (!destination || opts.gain <= 0.0005) return;

    const carrier = ctx.createOscillator();
    const mod = ctx.createOscillator();
    const modGain = ctx.createGain();
    const amp = ctx.createGain();

    carrier.type = opts.carrierType;
    carrier.frequency.setValueAtTime(Math.max(20, opts.freqStart), startTime);
    carrier.frequency.exponentialRampToValueAtTime(
      Math.max(20, opts.freqEnd),
      startTime + Math.max(0.008, opts.pitchDecay),
    );

    mod.type = opts.modType;
    mod.frequency.setValueAtTime(Math.max(20, opts.modFreq), startTime);
    modGain.gain.setValueAtTime(Math.max(0.01, opts.modDepth), startTime);
    modGain.gain.exponentialRampToValueAtTime(0.01, startTime + opts.duration);

    amp.gain.setValueAtTime(0.0001, startTime);
    amp.gain.linearRampToValueAtTime(opts.gain, startTime + 0.0015);
    amp.gain.exponentialRampToValueAtTime(0.0001, startTime + opts.duration);

    mod.connect(modGain);
    modGain.connect(carrier.frequency);
    carrier.connect(amp);
    amp.connect(destination);

    this.trackSpatialSource(destination, carrier, amp);
    mod.onended = () => {
      try {
        modGain.disconnect();
      } catch {
        // Ignore already-disconnected modulator during teardown
      }
    };

    const stopAt = startTime + opts.duration + 0.02;
    mod.start(startTime);
    carrier.start(startTime);
    mod.stop(stopAt);
    carrier.stop(stopAt);
  }

  private playNoiseBurst(
    ctx: AudioContext,
    startTime: number,
    opts: {
      duration: number;
      filterType: BiquadFilterType;
      freqStart: number;
      freqEnd: number;
      q: number;
      gain: number;
      attack?: number;
      decay: number;
      destination?: AudioNode;
    },
  ): void {
    const destination = opts.destination ?? this.masterGain;
    if (!destination || !this.noiseBuffer || opts.gain <= 0.0005) return;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;

    const filter = ctx.createBiquadFilter();
    filter.type = opts.filterType;
    filter.Q.setValueAtTime(opts.q, startTime);
    filter.frequency.setValueAtTime(Math.max(40, opts.freqStart), startTime);
    filter.frequency.exponentialRampToValueAtTime(Math.max(40, opts.freqEnd), startTime + opts.decay);

    const attack = Math.min(opts.duration * 0.45, opts.attack ?? 0.0016);
    const amp = ctx.createGain();
    amp.gain.setValueAtTime(0.0001, startTime);
    amp.gain.linearRampToValueAtTime(opts.gain, startTime + attack);
    amp.gain.exponentialRampToValueAtTime(0.0001, startTime + opts.duration);

    src.connect(filter);
    filter.connect(amp);
    amp.connect(destination);
    this.trackSpatialSource(destination, src, amp);

    // Randomize buffer start offset slightly so bursts do not sound identical
    const maxOffset = Math.max(0, this.noiseBuffer.duration - opts.duration - 0.05);
    src.start(startTime, Math.random() * maxOffset, opts.duration + 0.02);
  }

  // Keep reference accessor tidy for potential diagnostics
  public isReady(): boolean {
    return (
      this.ctx !== null &&
      this.compressor !== null &&
      (this.gunSaturator !== null || this.masterGain !== null) &&
      (this.rangeConvolver !== null || this.masterGain !== null) &&
      this.ctx.state === 'running'
    );
  }
}

interface KillBannerTier {
  rootHz: number;
  ratios: readonly number[];
  subStartHz: number;
  subEndHz: number;
  durationSec: number;
}

/**
 * Rising minor / power-fifth Valorant-inspired 1K-5K banner progression:
 * 1K: D4 power fifth (tight confirmation)
 * 2K: F4 minor lift (+3 semitones)
 * 3K: G4 stacked fifths (1 : 1.5 : 2.25)
 * 4K: A4 minor tension triad (1 : 1.189 : 1.5 : 2)
 * 5K: D5 Ace open fifth + octave harmonic resolve
 */
const KILL_BANNER_TIERS: readonly KillBannerTier[] = [
  { rootHz: 293.66, ratios: [1, 1.5, 2], subStartHz: 124, subEndHz: 58, durationSec: 0.21 },
  { rootHz: 349.23, ratios: [1, 1.1892, 1.5, 2], subStartHz: 136, subEndHz: 54, durationSec: 0.24 },
  { rootHz: 392.0, ratios: [1, 1.5, 2, 2.25], subStartHz: 148, subEndHz: 50, durationSec: 0.27 },
  { rootHz: 440.0, ratios: [1, 1.1892, 1.5, 2], subStartHz: 162, subEndHz: 46, durationSec: 0.3 },
  { rootHz: 587.33, ratios: [1, 1.5, 2, 2.5], subStartHz: 176, subEndHz: 36.71, durationSec: 0.38 },
];

function resolveKillStreak(primary?: number, fallback?: number): number {
  if (typeof primary === 'number' && Number.isFinite(primary)) {
    return Math.max(1, Math.floor(primary));
  }
  if (typeof fallback === 'number' && Number.isFinite(fallback)) {
    return Math.max(1, Math.floor(fallback));
  }
  return 1;
}

interface GunProfileWeight {
  gainScale: number;
  durScale: number;
  pitchScale: number;
  isSuppressed: boolean;
}

function getGunProfileWeight(profile: GunshotProfile): GunProfileWeight {
  switch (profile) {
    case 'phantom':
      return { gainScale: 0.78, durScale: 0.78, pitchScale: 1.08, isSuppressed: true };
    case 'smg':
      return { gainScale: 0.72, durScale: 0.66, pitchScale: 1.24, isSuppressed: false };
    case 'sheriff':
      return { gainScale: 1.16, durScale: 1.22, pitchScale: 0.88, isSuppressed: false };
    case 'guardian':
      return { gainScale: 1.06, durScale: 1.08, pitchScale: 0.96, isSuppressed: false };
    case 'marshal':
      return { gainScale: 1.18, durScale: 1.38, pitchScale: 0.86, isSuppressed: false };
    case 'operator':
      return { gainScale: 1.32, durScale: 1.75, pitchScale: 0.68, isSuppressed: false };
    case 'odin':
      return { gainScale: 0.92, durScale: 0.84, pitchScale: 0.84, isSuppressed: false };
    case 'vandal':
    default:
      return { gainScale: 1.0, durScale: 1.0, pitchScale: 1.0, isSuppressed: false };
  }
}

function decodeDataUrlToArrayBuffer(dataUrl: string): ArrayBuffer | null {
  const commaIdx = dataUrl.indexOf(',');
  if (commaIdx < 0) return null;
  const header = dataUrl.slice(0, commaIdx);
  if (!header.startsWith('data:audio/')) return null;
  const body = dataUrl.slice(commaIdx + 1);
  if (!body) return null;

  try {
    if (header.includes(';base64')) {
      const binary = atob(body.replace(/\s+/g, ''));
      const bytes = new Uint8Array(binary.length);
      for (let i = 0; i < binary.length; i++) {
        bytes[i] = binary.charCodeAt(i);
      }
      return bytes.buffer;
    }
    const decoded = decodeURIComponent(body);
    const bytes = new Uint8Array(decoded.length);
    for (let i = 0; i < decoded.length; i++) {
      bytes[i] = decoded.charCodeAt(i) & 0xff;
    }
    return bytes.buffer;
  } catch {
    return null;
  }
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function clamp01(v: number): number {
  return clamp(v, 0, 1);
}

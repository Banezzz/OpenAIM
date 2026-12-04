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
export type TestSoundKind = 'gunshot' | 'hit' | 'headshot' | 'kill' | 'flash' | 'dodge' | 'switch';

export interface TestSoundOptions {
  gunStyle?: GunSoundStyle;
  flashAgent?: FlashAgentType;
  flashStyle?: FlashSoundStyle;
  meleeStyle?: MeleeWeaponStyle;
}

const CUSTOM_AUDIO_SLOTS: readonly CustomAudioSlot[] = ['gunshot', 'hit', 'headshot', 'kill', 'flash'];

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
  private noiseBuffer: AudioBuffer | null = null;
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

    if (style === 'classic') {
      this.playClassicGunshot(ctx, now, profile, vol, pitchJitter);
      return;
    }

    const w = getGunProfileWeight(profile);
    const v = vol * w.gainScale;
    const d = w.durScale;
    const p = w.pitchScale * pitchJitter;

    switch (style) {
      case 'reaver': {
        // Dark heavy sub-bass + resonant metallic bell undertone (290 -> 145 Hz eerie harmonic tail)
        this.playNoiseBurst(ctx, now, {
          duration: 0.16 * d,
          filterType: 'lowpass',
          freqStart: (w.isSuppressed ? 1700 : 2400) * p,
          freqEnd: 260,
          q: 0.9,
          gain: v * (w.isSuppressed ? 0.34 : 0.52),
          decay: 0.11 * d,
        });
        this.playTone(ctx, now, {
          type: 'sine',
          freqStart: 138 * p,
          freqEnd: 32,
          duration: 0.17 * d,
          gain: v * 0.72,
          pitchDecay: 0.075 * d,
        });
        // Signature ominous Reaver metallic bell drop (290 -> 145 Hz + ghostly fifth overtone)
        this.playTone(ctx, now + 0.004, {
          type: 'triangle',
          freqStart: 290 * p,
          freqEnd: 145 * p,
          duration: 0.28 * d,
          gain: v * 0.3,
          attack: 0.005,
          pitchDecay: 0.21 * d,
          lowpassHz: 1150,
          lowpassEndHz: 320,
        });
        this.playTone(ctx, now + 0.008, {
          type: 'sine',
          freqStart: 438 * p,
          freqEnd: 218 * p,
          duration: 0.32 * d,
          gain: v * 0.14,
          attack: 0.008,
          pitchDecay: 0.24 * d,
        });
        this.playTone(ctx, now, {
          type: 'sine',
          freqStart: 870 * p,
          freqEnd: 615 * p,
          duration: 0.075 * d,
          gain: v * 0.11,
          pitchDecay: 0.055 * d,
        });
        break;
      }

      case 'prime': {
        // Crisp sci-fi pew/laser transient (3400 -> 900 Hz snappy FM/triangle chirp + tight low punch)
        this.playFmTone(ctx, now, {
          carrierType: 'triangle',
          modType: 'sine',
          freqStart: (w.isSuppressed ? 3050 : 3400) * p,
          freqEnd: (w.isSuppressed ? 820 : 900) * p,
          modFreq: 680 * p,
          modDepth: w.isSuppressed ? 420 : 780,
          duration: 0.072 * Math.min(1.5, d),
          pitchDecay: 0.042 * Math.min(1.5, d),
          gain: v * (w.isSuppressed ? 0.3 : 0.42),
        });
        this.playTone(ctx, now, {
          type: 'sine',
          freqStart: 1950 * p,
          freqEnd: 460 * p,
          duration: 0.09 * d,
          gain: v * 0.24,
          pitchDecay: 0.048 * d,
        });
        // Tight clean low-end energy thump
        this.playTone(ctx, now, {
          type: 'sine',
          freqStart: 190 * p,
          freqEnd: 54,
          duration: 0.088 * d,
          gain: v * 0.56,
          pitchDecay: 0.038 * d,
        });
        this.playNoiseBurst(ctx, now, {
          duration: 0.036 * d,
          filterType: 'highpass',
          freqStart: 3200,
          freqEnd: 1800,
          q: 1.1,
          gain: v * 0.16,
          decay: 0.024 * d,
        });
        break;
      }

      case 'gaia': {
        // Bright crystalline glass shimmer chime (2200 + 3300 Hz delicate bandpass overtone + clean crack)
        this.playNoiseBurst(ctx, now, {
          duration: 0.095 * d,
          filterType: 'bandpass',
          freqStart: 2700 * p,
          freqEnd: 920,
          q: 1.1,
          gain: v * (w.isSuppressed ? 0.28 : 0.44),
          decay: 0.06 * d,
        });
        // Clean woody-organic body punch
        this.playTone(ctx, now, {
          type: 'triangle',
          freqStart: 215 * p,
          freqEnd: 62,
          duration: 0.086 * d,
          gain: v * 0.48,
          pitchDecay: 0.04 * d,
          lowpassHz: 760,
        });
        // Signature crystalline dual glass harmonic overtones (2200 + 3300 Hz)
        this.playTone(ctx, now + 0.002, {
          type: 'sine',
          freqStart: 2200 * p,
          freqEnd: 2145 * p,
          duration: 0.2 * d,
          gain: v * 0.19,
          attack: 0.002,
          bandpassHz: 2250 * p,
          filterQ: 2.2,
        });
        this.playTone(ctx, now + 0.005, {
          type: 'sine',
          freqStart: 3300 * p,
          freqEnd: 3230 * p,
          duration: 0.165 * d,
          gain: v * 0.14,
          attack: 0.003,
          bandpassHz: 3350 * p,
          filterQ: 2.6,
        });
        this.playNoiseBurst(ctx, now + 0.004, {
          duration: 0.13 * d,
          filterType: 'bandpass',
          freqStart: 4200 * p,
          freqEnd: 2900 * p,
          q: 5.5,
          gain: v * 0.12,
          decay: 0.095 * d,
        });
        break;
      }

      case 'chaos': {
        // Chunky heavy industrial synth thump (sawtooth lowpass sweep + dense mid snap)
        this.playTone(ctx, now, {
          type: 'sawtooth',
          freqStart: 165 * p,
          freqEnd: 36,
          duration: 0.16 * d,
          gain: v * 0.46,
          pitchDecay: 0.068 * d,
          lowpassHz: (w.isSuppressed ? 1450 : 2400) * p,
          lowpassEndHz: 180,
          filterQ: 2.8,
        });
        this.playTone(ctx, now, {
          type: 'sawtooth',
          freqStart: 248 * p,
          freqEnd: 74,
          duration: 0.095 * d,
          gain: v * 0.24,
          pitchDecay: 0.044 * d,
          lowpassHz: 1900,
          lowpassEndHz: 340,
          filterQ: 2.0,
        });
        this.playTone(ctx, now, {
          type: 'sine',
          freqStart: 128 * p,
          freqEnd: 30,
          duration: 0.15 * d,
          gain: v * 0.62,
          pitchDecay: 0.062 * d,
        });
        this.playNoiseBurst(ctx, now, {
          duration: 0.11 * d,
          filterType: 'bandpass',
          freqStart: 1650 * p,
          freqEnd: 420,
          q: 0.85,
          gain: v * (w.isSuppressed ? 0.34 : 0.56),
          decay: 0.068 * d,
        });
        break;
      }

      case 'cs2': {
        // Dry, tight, short military gunpowder snap (high transient attack, short sub decay)
        this.playNoiseBurst(ctx, now, {
          duration: 0.022 * Math.min(1.4, d),
          filterType: 'highpass',
          freqStart: 3100 * p,
          freqEnd: 1600,
          q: 0.7,
          gain: v * (w.isSuppressed ? 0.28 : 0.56),
          decay: 0.015 * Math.min(1.4, d),
        });
        this.playNoiseBurst(ctx, now, {
          duration: 0.088 * d,
          filterType: 'bandpass',
          freqStart: (w.isSuppressed ? 2400 : 1850) * p,
          freqEnd: 520,
          q: 0.65,
          gain: v * (w.isSuppressed ? 0.36 : 0.66),
          decay: 0.052 * d,
        });
        this.playTone(ctx, now, {
          type: 'triangle',
          freqStart: 185 * p,
          freqEnd: 58,
          duration: 0.056 * d,
          gain: v * 0.52,
          attack: 0.001,
          pitchDecay: 0.026 * d,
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
      });
    } else if (profile === 'operator') {
      this.playNoiseBurst(ctx, now + 0.015, {
        duration: 0.42,
        filterType: 'lowpass',
        freqStart: 1200,
        freqEnd: 180,
        q: 0.65,
        gain: vol * 0.32,
        decay: 0.28,
      });
    }
  }

  private playClassicGunshot(
    ctx: AudioContext,
    now: number,
    profile: GunshotProfile,
    vol: number,
    pitchJitter: number,
  ): void {

    switch (profile) {
      case 'vandal': {
        this.playNoiseBurst(ctx, now, {
          duration: 0.145,
          filterType: 'bandpass',
          freqStart: 1950 * pitchJitter,
          freqEnd: 460,
          q: 0.72,
          gain: vol * 0.56,
          decay: 0.095,
        });
        this.playNoiseBurst(ctx, now, {
          duration: 0.032,
          filterType: 'highpass',
          freqStart: 2800,
          freqEnd: 1800,
          q: 0.8,
          gain: vol * 0.34,
          decay: 0.022,
        });
        this.playTone(ctx, now, {
          type: 'triangle',
          freqStart: 205 * pitchJitter,
          freqEnd: 48,
          duration: 0.095,
          gain: vol * 0.58,
          pitchDecay: 0.048,
        });
        break;
      }

      case 'phantom': {
        // Suppressed rifle thwip: tight mid-high burst with soft woody body
        this.playNoiseBurst(ctx, now, {
          duration: 0.095,
          filterType: 'bandpass',
          freqStart: 2600 * pitchJitter,
          freqEnd: 880,
          q: 1.15,
          gain: vol * 0.36,
          decay: 0.052,
        });
        this.playTone(ctx, now, {
          type: 'sine',
          freqStart: 175 * pitchJitter,
          freqEnd: 62,
          duration: 0.068,
          gain: vol * 0.42,
          pitchDecay: 0.035,
        });
        this.playTone(ctx, now, {
          type: 'square',
          freqStart: 920 * pitchJitter,
          freqEnd: 320,
          duration: 0.018,
          gain: vol * 0.08,
          pitchDecay: 0.012,
        });
        break;
      }

      case 'smg': {
        this.playNoiseBurst(ctx, now, {
          duration: 0.072,
          filterType: 'bandpass',
          freqStart: 2450 * pitchJitter,
          freqEnd: 780,
          q: 0.95,
          gain: vol * 0.38,
          decay: 0.044,
        });
        this.playTone(ctx, now, {
          type: 'triangle',
          freqStart: 270 * pitchJitter,
          freqEnd: 88,
          duration: 0.055,
          gain: vol * 0.36,
          pitchDecay: 0.028,
        });
        break;
      }

      case 'sheriff': {
        // Heavy hand cannon: bright crack + booming sub-punch + subtle ring
        this.playNoiseBurst(ctx, now, {
          duration: 0.22,
          filterType: 'bandpass',
          freqStart: 2200 * pitchJitter,
          freqEnd: 360,
          q: 0.62,
          gain: vol * 0.68,
          decay: 0.14,
        });
        this.playTone(ctx, now, {
          type: 'sawtooth',
          freqStart: 185 * pitchJitter,
          freqEnd: 38,
          duration: 0.135,
          gain: vol * 0.34,
          pitchDecay: 0.055,
          lowpassHz: 520,
        });
        this.playTone(ctx, now, {
          type: 'sine',
          freqStart: 150 * pitchJitter,
          freqEnd: 42,
          duration: 0.15,
          gain: vol * 0.62,
          pitchDecay: 0.065,
        });
        break;
      }

      case 'guardian': {
        // High-velocity semi-auto snap
        this.playNoiseBurst(ctx, now, {
          duration: 0.165,
          filterType: 'bandpass',
          freqStart: 2350 * pitchJitter,
          freqEnd: 520,
          q: 0.85,
          gain: vol * 0.6,
          decay: 0.095,
        });
        this.playTone(ctx, now, {
          type: 'triangle',
          freqStart: 168 * pitchJitter,
          freqEnd: 46,
          duration: 0.11,
          gain: vol * 0.56,
          pitchDecay: 0.052,
        });
        this.playTone(ctx, now, {
          type: 'sine',
          freqStart: 1480 * pitchJitter,
          freqEnd: 580,
          duration: 0.028,
          gain: vol * 0.16,
          pitchDecay: 0.018,
        });
        break;
      }

      case 'marshal': {
        // Crisp lever-action sniper whip
        this.playNoiseBurst(ctx, now, {
          duration: 0.28,
          filterType: 'bandpass',
          freqStart: 2400 * pitchJitter,
          freqEnd: 340,
          q: 0.6,
          gain: vol * 0.7,
          decay: 0.17,
        });
        this.playTone(ctx, now, {
          type: 'triangle',
          freqStart: 170 * pitchJitter,
          freqEnd: 36,
          duration: 0.18,
          gain: vol * 0.64,
          pitchDecay: 0.075,
        });
        // Subtle metallic lever click tail
        this.playTone(ctx, now + 0.16, {
          type: 'sine',
          freqStart: 1950,
          freqEnd: 1220,
          duration: 0.035,
          gain: vol * 0.08,
          pitchDecay: 0.02,
        });
        break;
      }

      case 'operator': {
        // Thunderous heavy sniper boom + room tail
        this.playNoiseBurst(ctx, now, {
          duration: 0.52,
          filterType: 'lowpass',
          freqStart: 4200 * pitchJitter,
          freqEnd: 240,
          q: 0.7,
          gain: vol * 0.8,
          decay: 0.28,
        });
        this.playNoiseBurst(ctx, now, {
          duration: 0.06,
          filterType: 'highpass',
          freqStart: 2200,
          freqEnd: 900,
          q: 0.8,
          gain: vol * 0.45,
          decay: 0.04,
        });
        this.playTone(ctx, now, {
          type: 'sine',
          freqStart: 132 * pitchJitter,
          freqEnd: 26,
          duration: 0.34,
          gain: vol * 0.85,
          pitchDecay: 0.11,
        });
        this.playTone(ctx, now, {
          type: 'sawtooth',
          freqStart: 98 * pitchJitter,
          freqEnd: 28,
          duration: 0.22,
          gain: vol * 0.28,
          pitchDecay: 0.09,
          lowpassHz: 320,
        });
        break;
      }

      case 'odin': {
        // Weighty rapid LMG chug + mechanical clack
        this.playNoiseBurst(ctx, now, {
          duration: 0.115,
          filterType: 'bandpass',
          freqStart: 1550 * pitchJitter,
          freqEnd: 380,
          q: 0.78,
          gain: vol * 0.5,
          decay: 0.072,
        });
        this.playTone(ctx, now, {
          type: 'sawtooth',
          freqStart: 145 * pitchJitter,
          freqEnd: 46,
          duration: 0.082,
          gain: vol * 0.26,
          pitchDecay: 0.04,
          lowpassHz: 440,
        });
        this.playTone(ctx, now, {
          type: 'square',
          freqStart: 620 * pitchJitter,
          freqEnd: 210,
          duration: 0.022,
          gain: vol * 0.09,
          pitchDecay: 0.015,
        });
        break;
      }
    }
  }

  public playHit(isHead: boolean, isKill: boolean, opts?: AudioSpatialOptions): void {
    this.playHitWithPreset(isHead, isKill, this.settings.hitSoundPreset, false, opts);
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

  public testSound(kind: TestSoundKind, preset?: HitSoundPreset, opts?: TestSoundOptions): void {
    this.unlock();
    const activePreset = preset ?? this.settings.hitSoundPreset;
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
      case 'kill':
        this.playHitWithPreset(true, true, activePreset, true);
        break;
      case 'flash': {
        const agent = opts?.flashAgent ?? 'phoenix';
        const style = opts?.flashStyle;
        this.playFlashThrow(undefined, agent, style);
        window.setTimeout(() => {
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
    preset: HitSoundPreset,
    forceMinGain: boolean,
    opts?: AudioSpatialOptions,
  ): void {
    const raw = this.settings.hitKill;
    const vol = this.channelGain(forceMinGain ? Math.max(0.25, raw) : raw) * this.resolveDistanceAtten(opts);
    if (vol <= 0.0005) return;
    const ctx = this.getReadyContext();
    if (!ctx || !this.masterGain) return;

    const now = ctx.currentTime;
    const jitter = 0.985 + Math.random() * 0.03;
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

    switch (preset) {
      case 'crisp': {
        this.playNoiseBurst(ctx, now, {
          duration: 0.025,
          filterType: 'highpass',
          freqStart: 3600,
          freqEnd: 2800,
          q: 1.4,
          gain: vol * 0.28,
          decay: 0.016,
          destination,
        });
        this.playTone(ctx, now, {
          type: 'triangle',
          freqStart: (isHead ? 1850 : 1120) * jitter,
          freqEnd: (isHead ? 1280 : 620) * jitter,
          duration: isHead ? 0.065 : 0.042,
          gain: vol * 0.34,
          pitchDecay: 0.025,
          destination,
        });
        break;
      }

      case 'valorant': {
        // Tactile crisp thud + signature high dink on head
        this.playNoiseBurst(ctx, now, {
          duration: 0.03,
          filterType: 'bandpass',
          freqStart: isHead ? 4200 : 2100,
          freqEnd: isHead ? 2600 : 900,
          q: 1.8,
          gain: vol * 0.26,
          decay: 0.018,
          destination,
        });
        this.playTone(ctx, now, {
          type: 'sine',
          freqStart: (isHead ? 1568 : 680) * jitter,
          freqEnd: (isHead ? 1396 : 380) * jitter,
          duration: isHead ? 0.08 : 0.048,
          gain: vol * 0.38,
          pitchDecay: 0.03,
          destination,
        });
        break;
      }

      case 'glass': {
        const base = (isHead ? 2640 : 1760) * jitter;
        this.playTone(ctx, now, {
          type: 'sine',
          freqStart: base,
          freqEnd: base * 1.01,
          duration: isHead ? 0.14 : 0.09,
          gain: vol * 0.32,
          destination,
        });
        this.playTone(ctx, now, {
          type: 'sine',
          freqStart: base * 1.505,
          freqEnd: base * 1.5,
          duration: isHead ? 0.11 : 0.065,
          gain: vol * 0.2,
          destination,
        });
        break;
      }

      case 'bubble': {
        this.playTone(ctx, now, {
          type: 'sine',
          freqStart: (isHead ? 540 : 380) * jitter,
          freqEnd: (isHead ? 1480 : 920) * jitter,
          duration: 0.075,
          gain: vol * 0.42,
          pitchDecay: 0.055,
          destination,
        });
        break;
      }

      case 'wood': {
        this.playTone(ctx, now, {
          type: 'triangle',
          freqStart: (isHead ? 920 : 540) * jitter,
          freqEnd: (isHead ? 480 : 260) * jitter,
          duration: 0.055,
          gain: vol * 0.42,
          pitchDecay: 0.024,
          lowpassHz: 1800,
          destination,
        });
        this.playNoiseBurst(ctx, now, {
          duration: 0.024,
          filterType: 'bandpass',
          freqStart: 1350,
          freqEnd: 750,
          q: 2.5,
          gain: vol * 0.22,
          decay: 0.015,
          destination,
        });
        break;
      }
    }

    // Crisp metallic helmet "dink" accent for headshots across all presets
    if (isHead) {
      this.playTone(ctx, now, {
        type: 'sine',
        freqStart: 2793.8 * jitter,
        freqEnd: 2637.0 * jitter,
        duration: 0.095,
        gain: vol * 0.26,
        pitchDecay: 0.04,
        destination,
      });
      this.playTone(ctx, now + 0.004, {
        type: 'triangle',
        freqStart: 4186 * jitter,
        freqEnd: 3520 * jitter,
        duration: 0.055,
        gain: vol * 0.14,
        pitchDecay: 0.028,
        destination,
      });
    }

    // Valorant-inspired ascending 1-5K streak harmonic kill banner flourish
    if (isKill) {
      const hasStreak = opts?.comboStreak !== undefined && Number.isFinite(opts.comboStreak);
      const streak = hasStreak ? Math.max(1, Math.floor(opts.comboStreak as number)) : 1;
      const streakMult = KILL_STREAK_RATIOS[Math.min(streak, KILL_STREAK_RATIOS.length) - 1];
      const isAceMilestone = hasStreak && streak >= 5 && streak % 5 === 0;

      const root = (isHead ? 587.33 : 440) * streakMult;
      const chord = [root, root * 1.5, root * 2];
      chord.forEach((freq, idx) => {
        this.playTone(ctx, now + idx * 0.014, {
          type: idx === 0 ? 'triangle' : 'sine',
          freqStart: freq,
          freqEnd: freq,
          duration: (isAceMilestone ? 0.34 : 0.26) - idx * 0.03,
          gain: vol * (idx === 0 ? 0.28 : 0.19),
          attack: 0.004,
          destination,
        });
      });
      // Subtle low punch on kill confirmation
      this.playTone(ctx, now, {
        type: 'sine',
        freqStart: 140,
        freqEnd: 68,
        duration: 0.12,
        gain: vol * 0.22,
        pitchDecay: 0.06,
        destination,
      });

      // Warm Ace harmonic 5th chord & soft sub-thump on every 5th streak kill
      if (isAceMilestone) {
        const aceChord = [root * 0.5, root * 0.75, root * 1.5];
        aceChord.forEach((freq, idx) => {
          this.playTone(ctx, now + 0.018 + idx * 0.016, {
            type: idx === 0 ? 'triangle' : 'sine',
            freqStart: freq,
            freqEnd: freq,
            duration: 0.46 - idx * 0.04,
            gain: vol * (idx === 0 ? 0.18 : 0.13),
            attack: 0.014,
            lowpassHz: 2800,
            destination,
          });
        });
        this.playTone(ctx, now + 0.006, {
          type: 'sine',
          freqStart: 96,
          freqEnd: 38,
          duration: 0.24,
          gain: vol * 0.28,
          attack: 0.006,
          pitchDecay: 0.12,
          destination,
        });
      }
    }
    this.releaseUnusedSpatial(destination);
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

      this.ctx = ctx;
      this.masterGain = masterGain;
      this.compressor = compressor;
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

    const amp = ctx.createGain();
    amp.gain.setValueAtTime(0.0001, startTime);
    amp.gain.linearRampToValueAtTime(opts.gain, startTime + 0.0018);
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
    return this.ctx !== null && this.compressor !== null && this.ctx.state === 'running';
  }
}

const KILL_STREAK_RATIOS = [1.0, 1.12, 1.26, 1.41, 1.5] as const;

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

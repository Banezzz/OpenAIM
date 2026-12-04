import type { AudioSettings, HitSoundPreset, WeaponSpec } from '../core/types';

type GunshotProfile = WeaponSpec['soundProfile'];
type TestSoundKind = 'gunshot' | 'hit' | 'headshot' | 'kill' | 'flash' | 'dodge';

interface WebkitWindow extends Window {
  webkitAudioContext?: typeof AudioContext;
}

/**
 * Pure Web Audio API procedural sound engine.
 * Zero external audio assets; lazily unlocks AudioContext on the first user gesture.
 */
export class AudioSynth {
  private settings: AudioSettings;
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private compressor: DynamicsCompressorNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;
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
  }

  public playGunshot(profile: GunshotProfile): void {
    const vol = this.channelGain(this.settings.gunshot);
    if (vol <= 0.0005) return;
    const ctx = this.getReadyContext();
    if (!ctx || !this.masterGain) return;

    const now = ctx.currentTime;
    const pitchJitter = 0.97 + Math.random() * 0.06;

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

  public playHit(isHead: boolean, isKill: boolean): void {
    this.playHitWithPreset(isHead, isKill, this.settings.hitSoundPreset, false);
  }

  public playWeaponSwitch(): void {
    const vol = this.channelGain(this.settings.weaponSwitch);
    if (vol <= 0.0005) return;
    const ctx = this.getReadyContext();
    if (!ctx) return;

    const now = ctx.currentTime;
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

  public playFlashThrow(): void {
    const vol = this.channelGain(this.settings.flash);
    if (vol <= 0.0005) return;
    const ctx = this.getReadyContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    // Pin snap + ascending crystalline warn chirp
    this.playTone(ctx, now, {
      type: 'sine',
      freqStart: 1650,
      freqEnd: 2450,
      duration: 0.11,
      gain: vol * 0.24,
      pitchDecay: 0.09,
    });
    this.playNoiseBurst(ctx, now + 0.01, {
      duration: 0.18,
      filterType: 'bandpass',
      freqStart: 900,
      freqEnd: 3200,
      q: 2.0,
      gain: vol * 0.26,
      decay: 0.14,
    });
  }

  public playFlashPop(blindRatio: number): void {
    const vol = this.channelGain(this.settings.flash);
    if (vol <= 0.0005) return;
    const ctx = this.getReadyContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const clamped = clamp01(blindRatio);
    this.playNoiseBurst(ctx, now, {
      duration: 0.22,
      filterType: 'bandpass',
      freqStart: 2800,
      freqEnd: 520,
      q: 0.7,
      gain: vol * (0.3 + clamped * 0.38),
      decay: 0.14,
    });
    this.playTone(ctx, now, {
      type: 'sine',
      freqStart: 210,
      freqEnd: 52,
      duration: 0.12,
      gain: vol * (0.28 + clamped * 0.26),
      pitchDecay: 0.06,
    });

    // Gentle high ring only when substantially blinded; kept soft for ear comfort
    if (clamped > 0.28) {
      this.playTone(ctx, now + 0.015, {
        type: 'sine',
        freqStart: 2950,
        freqEnd: 2780,
        duration: 0.45 + clamped * 0.45,
        gain: vol * clamped * 0.065,
        attack: 0.02,
      });
    }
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

  public testSound(kind: TestSoundKind, preset?: HitSoundPreset): void {
    this.unlock();
    const activePreset = preset ?? this.settings.hitSoundPreset;
    switch (kind) {
      case 'gunshot':
        this.playGunshot('vandal');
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
      case 'flash':
        this.playFlashThrow();
        window.setTimeout(() => {
          if (!this.disposed) this.playFlashPop(0.65);
        }, 240);
        break;
      case 'dodge':
        this.playFlashDodge();
        break;
    }
  }

  public dispose(): void {
    this.disposed = true;
    this.noiseBuffer = null;
    this.masterGain = null;
    this.compressor = null;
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

  private playHitWithPreset(
    isHead: boolean,
    isKill: boolean,
    preset: HitSoundPreset,
    forceMinGain: boolean,
  ): void {
    const raw = this.settings.hitKill;
    const vol = this.channelGain(forceMinGain ? Math.max(0.25, raw) : raw);
    if (vol <= 0.0005) return;
    const ctx = this.getReadyContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const jitter = 0.985 + Math.random() * 0.03;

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
        });
        this.playTone(ctx, now, {
          type: 'triangle',
          freqStart: (isHead ? 1850 : 1120) * jitter,
          freqEnd: (isHead ? 1280 : 620) * jitter,
          duration: isHead ? 0.065 : 0.042,
          gain: vol * 0.34,
          pitchDecay: 0.025,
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
        });
        this.playTone(ctx, now, {
          type: 'sine',
          freqStart: (isHead ? 1568 : 680) * jitter,
          freqEnd: (isHead ? 1396 : 380) * jitter,
          duration: isHead ? 0.08 : 0.048,
          gain: vol * 0.38,
          pitchDecay: 0.03,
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
        });
        this.playTone(ctx, now, {
          type: 'sine',
          freqStart: base * 1.505,
          freqEnd: base * 1.5,
          duration: isHead ? 0.11 : 0.065,
          gain: vol * 0.2,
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
        });
        this.playNoiseBurst(ctx, now, {
          duration: 0.024,
          filterType: 'bandpass',
          freqStart: 1350,
          freqEnd: 750,
          q: 2.5,
          gain: vol * 0.22,
          decay: 0.015,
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
      });
      this.playTone(ctx, now + 0.004, {
        type: 'triangle',
        freqStart: 4186 * jitter,
        freqEnd: 3520 * jitter,
        duration: 0.055,
        gain: vol * 0.14,
        pitchDecay: 0.028,
      });
    }

    // Harmonic kill banner flourish
    if (isKill) {
      const root = isHead ? 587.33 : 440; // D5 on headshot kill, A4 on body kill
      const chord = [root, root * 1.5, root * 2];
      chord.forEach((freq, idx) => {
        this.playTone(ctx, now + idx * 0.014, {
          type: idx === 0 ? 'triangle' : 'sine',
          freqStart: freq,
          freqEnd: freq,
          duration: 0.26 - idx * 0.03,
          gain: vol * (idx === 0 ? 0.28 : 0.19),
          attack: 0.004,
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
      });
    }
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
    },
  ): void {
    if (!this.masterGain || opts.gain <= 0.0005) return;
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

    if (opts.lowpassHz) {
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(opts.lowpassHz, startTime);
      osc.connect(filter);
      filter.connect(amp);
    } else {
      osc.connect(amp);
    }

    amp.connect(this.masterGain);
    osc.start(startTime);
    osc.stop(startTime + opts.duration + 0.02);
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
    },
  ): void {
    if (!this.masterGain || !this.noiseBuffer || opts.gain <= 0.0005) return;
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
    amp.connect(this.masterGain);

    // Randomize buffer start offset slightly so bursts do not sound identical
    const maxOffset = Math.max(0, this.noiseBuffer.duration - opts.duration - 0.05);
    src.start(startTime, Math.random() * maxOffset, opts.duration + 0.02);
  }

  // Keep reference accessor tidy for potential diagnostics
  public isReady(): boolean {
    return this.ctx !== null && this.compressor !== null && this.ctx.state === 'running';
  }
}

function clamp01(v: number): number {
  return Math.max(0, Math.min(1, v));
}

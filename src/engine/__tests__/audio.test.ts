import { afterEach, describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS } from '../../core/defaults';
import type { AudioSettings, GunSoundStyle, WeaponSpec } from '../../core/types';
import { HIT_SOUND_PRESETS } from '../../components/modals/settings/DisplayAudioTabs';
import {
  AudioSynth,
  buildRangeImpulseBuffer,
  buildSoftClipCurve,
  GUNSHOT_REVERB_WET_SNIPER,
  GUNSHOT_REVERB_WET_STANDARD,
  populateRangeImpulseResponse,
  RANGE_IR_DEFAULT_DURATION_SEC,
  type ExtendedHitSoundPreset,
} from '../AudioSynth';

class FakeAudioParam {
  public value = 1;
  public readonly events: Array<{ op: string; value: number; time: number }> = [];

  public setValueAtTime(value: number, time: number): void {
    this.value = value;
    this.events.push({ op: 'setValueAtTime', value, time });
  }

  public linearRampToValueAtTime(value: number, time: number): void {
    this.value = value;
    this.events.push({ op: 'linearRampToValueAtTime', value, time });
  }

  public exponentialRampToValueAtTime(value: number, time: number): void {
    this.value = value;
    this.events.push({ op: 'exponentialRampToValueAtTime', value, time });
  }

  public setTargetAtTime(value: number, time: number): void {
    this.value = value;
    this.events.push({ op: 'setTargetAtTime', value, time });
  }

  public cancelScheduledValues(time: number): void {
    this.events.push({ op: 'cancelScheduledValues', value: this.value, time });
  }
}

class FakeAudioNode {
  public readonly outputs: Array<FakeAudioNode | FakeAudioParam> = [];
  public disconnected = false;

  public connect(target: FakeAudioNode | FakeAudioParam): FakeAudioNode | void {
    this.outputs.push(target);
    if (target instanceof FakeAudioNode) {
      return target;
    }
  }

  public disconnect(): void {
    this.disconnected = true;
    this.outputs.length = 0;
  }
}

class FakeGainNode extends FakeAudioNode {
  public readonly gain = new FakeAudioParam();
}

class FakeWaveShaperNode extends FakeAudioNode {
  public curve: Float32Array | null = null;
  public oversample: OverSampleType = 'none';
}

class FakeConvolverNode extends FakeAudioNode {
  public buffer: AudioBuffer | null = null;
  public normalize = true;
}

class FakeBiquadFilterNode extends FakeAudioNode {
  public type: BiquadFilterType = 'lowpass';
  public readonly frequency = new FakeAudioParam();
  public readonly Q = new FakeAudioParam();
}

class FakeStereoPannerNode extends FakeAudioNode {
  public readonly pan = new FakeAudioParam();
}

class FakeDynamicsCompressorNode extends FakeAudioNode {
  public readonly threshold = new FakeAudioParam();
  public readonly knee = new FakeAudioParam();
  public readonly ratio = new FakeAudioParam();
  public readonly attack = new FakeAudioParam();
  public readonly release = new FakeAudioParam();
}

class FakeOscillatorNode extends FakeAudioNode {
  public type: OscillatorType = 'sine';
  public readonly frequency = new FakeAudioParam();
  public startAt: number | null = null;
  public stopAt: number | null = null;
  public onended: (() => void) | null = null;

  public start(when = 0): void {
    this.startAt = when;
  }

  public stop(when = 0): void {
    this.stopAt = when;
  }
}

class FakeBufferSourceNode extends FakeAudioNode {
  public buffer: FakeAudioBuffer | null = null;
  public startAt: number | null = null;
  public offset = 0;
  public durationArg: number | undefined;
  public onended: (() => void) | null = null;

  public start(when = 0, offset = 0, duration?: number): void {
    this.startAt = when;
    this.offset = offset;
    this.durationArg = duration;
  }

  public stop(): void {
    this.onended?.();
  }
}

class FakeAudioBuffer {
  public readonly numberOfChannels: number;
  public readonly length: number;
  public readonly sampleRate: number;
  public readonly duration: number;
  private readonly channels: Float32Array[];

  constructor(numberOfChannels: number, length: number, sampleRate: number) {
    this.numberOfChannels = numberOfChannels;
    this.length = length;
    this.sampleRate = sampleRate;
    this.duration = length / sampleRate;
    this.channels = Array.from({ length: numberOfChannels }, () => new Float32Array(length));
  }

  public getChannelData(channel: number): Float32Array {
    return this.channels[channel];
  }
}

class FakeAudioContext {
  public static instances: FakeAudioContext[] = [];
  public static decodeHandler: ((ab: ArrayBuffer) => Promise<AudioBuffer>) | null = null;

  public readonly sampleRate = 48000;
  public currentTime = 1.0;
  public state: AudioContextState = 'running';
  public readonly destination = new FakeAudioNode();

  public readonly oscillators: FakeOscillatorNode[] = [];
  public readonly bufferSources: FakeBufferSourceNode[] = [];
  public readonly gains: FakeGainNode[] = [];
  public readonly filters: FakeBiquadFilterNode[] = [];
  public readonly waveShapers: FakeWaveShaperNode[] = [];
  public readonly convolvers: FakeConvolverNode[] = [];
  public readonly panners: FakeStereoPannerNode[] = [];
  public readonly compressors: FakeDynamicsCompressorNode[] = [];

  constructor() {
    FakeAudioContext.instances.push(this);
  }

  public createBuffer(channels: number, length: number, sampleRate: number): AudioBuffer {
    return new FakeAudioBuffer(channels, length, sampleRate) as unknown as AudioBuffer;
  }

  public createOscillator(): OscillatorNode {
    const node = new FakeOscillatorNode();
    this.oscillators.push(node);
    return node as unknown as OscillatorNode;
  }

  public createBufferSource(): AudioBufferSourceNode {
    const node = new FakeBufferSourceNode();
    this.bufferSources.push(node);
    return node as unknown as AudioBufferSourceNode;
  }

  public createGain(): GainNode {
    const node = new FakeGainNode();
    this.gains.push(node);
    return node as unknown as GainNode;
  }

  public createWaveShaper(): WaveShaperNode {
    const node = new FakeWaveShaperNode();
    this.waveShapers.push(node);
    return node as unknown as WaveShaperNode;
  }

  public createConvolver(): ConvolverNode {
    const node = new FakeConvolverNode();
    this.convolvers.push(node);
    return node as unknown as ConvolverNode;
  }

  public createBiquadFilter(): BiquadFilterNode {
    const node = new FakeBiquadFilterNode();
    this.filters.push(node);
    return node as unknown as BiquadFilterNode;
  }

  public createStereoPanner(): StereoPannerNode {
    const node = new FakeStereoPannerNode();
    this.panners.push(node);
    return node as unknown as StereoPannerNode;
  }

  public createDynamicsCompressor(): DynamicsCompressorNode {
    const node = new FakeDynamicsCompressorNode();
    this.compressors.push(node);
    return node as unknown as DynamicsCompressorNode;
  }

  public resume(): Promise<void> {
    this.state = 'running';
    return Promise.resolve();
  }

  public close(): Promise<void> {
    this.state = 'closed';
    return Promise.resolve();
  }

  public decodeAudioData(arrayBuffer: ArrayBuffer): Promise<AudioBuffer> {
    if (FakeAudioContext.decodeHandler) {
      return FakeAudioContext.decodeHandler(arrayBuffer);
    }
    const buf = new FakeAudioBuffer(1, 240, this.sampleRate);
    buf.getChannelData(0)[0] = 0.5;
    return Promise.resolve(buf as unknown as AudioBuffer);
  }
}

function makeAudioSettings(overrides?: Partial<AudioSettings>): AudioSettings {
  return {
    ...DEFAULT_SETTINGS.audio,
    master: 0.9,
    gunshot: 0.85,
    hitKill: 0.9,
    weaponSwitch: 0.7,
    footsteps: 0.6,
    uiCues: 0.7,
    flash: 0.8,
    spatialAudio: true,
    ...overrides,
  };
}

function installFakeWindowAudio(): void {
  FakeAudioContext.instances = [];
  FakeAudioContext.decodeHandler = null;
  (globalThis as unknown as { window: unknown }).window = {
    AudioContext: FakeAudioContext,
  };
}

function removeFakeWindow(): void {
  FakeAudioContext.instances = [];
  FakeAudioContext.decodeHandler = null;
  delete (globalThis as unknown as { window?: unknown }).window;
}

function reachesTargetNode(start: FakeAudioNode, target: FakeAudioNode, visited = new Set<FakeAudioNode>()): boolean {
  if (start === target) return true;
  if (visited.has(start)) return false;
  visited.add(start);
  for (const next of start.outputs) {
    if (next instanceof FakeAudioNode && reachesTargetNode(next, target, visited)) {
      return true;
    }
  }
  return false;
}

const ALL_GUN_STYLES: readonly GunSoundStyle[] = [
  'classic',
  'reaver',
  'prime',
  'gaia',
  'chaos',
  'cs2',
];

const ALL_WEAPON_PROFILES: ReadonlyArray<WeaponSpec['soundProfile']> = [
  'vandal',
  'phantom',
  'smg',
  'sheriff',
  'guardian',
  'marshal',
  'operator',
  'odin',
];

const ALL_HIT_PRESETS: readonly ExtendedHitSoundPreset[] = [
  'valorant',
  'crisp',
  'pop',
  'woodblock',
  'glass',
  'bell',
  'soft',
];

afterEach(() => {
  removeFakeWindow();
});

describe('AudioSynth DSP builders (soft-clip saturation & shooting-range IR)', () => {
  it('generates a strictly bounded, monotonic, odd-symmetric soft-clip curve', () => {
    for (const sampleCount of [1025, 256]) {
      const curve = buildSoftClipCurve(2.2, sampleCount);
      expect(curve.length).toBe(sampleCount);
      expect(curve[0]).toBeCloseTo(-1, 5);
      expect(curve[sampleCount - 1]).toBeCloseTo(1, 5);

      if (sampleCount % 2 === 1) {
        expect(curve[(sampleCount - 1) / 2]).toBe(0);
      }

      for (let i = 0; i < sampleCount; i++) {
        expect(Number.isFinite(curve[i])).toBe(true);
        expect(curve[i]).toBeGreaterThanOrEqual(-1);
        expect(curve[i]).toBeLessThanOrEqual(1);
        // Exact odd symmetry: f(-x) === -f(x)
        expect(curve[i]).toBeCloseTo(-curve[sampleCount - 1 - i], 6);
        if (i > 0) {
          expect(curve[i]).toBeGreaterThanOrEqual(curve[i - 1]);
        }
      }
    }

    // Stronger drive yields stronger mid-level compression
    const gentle = buildSoftClipCurve(1.0, 1025);
    const driven = buildSoftClipCurve(3.6, 1025);
    expect(driven[768]).toBeGreaterThan(gentle[768]);
  });

  it('generates a deterministic 65-95ms stereo shooting-range early-reflection IR with decaying tail', () => {
    const fakeCtx = new FakeAudioContext();
    const irA = buildRangeImpulseBuffer(fakeCtx);
    const irB = buildRangeImpulseBuffer(fakeCtx);

    expect(irA.numberOfChannels).toBe(2);
    expect(irA.duration).toBeGreaterThanOrEqual(0.065);
    expect(irA.duration).toBeLessThanOrEqual(0.095);
    expect(irA.duration).toBeCloseTo(RANGE_IR_DEFAULT_DURATION_SEC, 3);

    const leftA = irA.getChannelData(0);
    const rightA = irA.getChannelData(1);
    const leftB = irB.getChannelData(0);
    const rightB = irB.getChannelData(1);

    // Bit-identical determinism across independent invocations
    expect(Array.from(leftA)).toEqual(Array.from(leftB));
    expect(Array.from(rightA)).toEqual(Array.from(rightB));

    let stereoDiffEnergy = 0;
    let earlyEnergy = 0;
    let earlySamples = 0;
    let lateEnergy = 0;
    let lateSamples = 0;

    for (let i = 0; i < leftA.length; i++) {
      const l = leftA[i];
      const r = rightA[i];
      expect(Number.isFinite(l)).toBe(true);
      expect(Number.isFinite(r)).toBe(true);
      expect(Math.abs(l)).toBeLessThanOrEqual(1);
      expect(Math.abs(r)).toBeLessThanOrEqual(1);

      stereoDiffEnergy += (l - r) * (l - r);
      const tSec = i / irA.sampleRate;
      const e = 0.5 * (l * l + r * r);
      if (tSec >= 0.0035 && tSec <= 0.024) {
        earlyEnergy += e;
        earlySamples++;
      } else if (tSec >= 0.058) {
        lateEnergy += e;
        lateSamples++;
      }
    }

    // Decorrelated L/R taps produce genuine stereo width
    expect(stereoDiffEnergy).toBeGreaterThan(0.05);

    const earlyRms = Math.sqrt(earlyEnergy / Math.max(1, earlySamples));
    const lateRms = Math.sqrt(lateEnergy / Math.max(1, lateSamples));
    expect(earlyRms).toBeGreaterThan(lateRms * 2.5);

    // Out-of-bounds requested durations clamp safely to 65-95ms
    expect(buildRangeImpulseBuffer(fakeCtx, 0.01).duration).toBeCloseTo(0.065, 3);
    expect(buildRangeImpulseBuffer(fakeCtx, 0.4).duration).toBeCloseTo(0.095, 3);

    // Zero-length arrays do not throw
    expect(() =>
      populateRangeImpulseResponse(new Float32Array(0), new Float32Array(0), 48000),
    ).not.toThrow();
  });
});

describe('AudioSynth headless safety & Web Audio synthesis', () => {
  it('operates as a safe no-op in headless environments without window or AudioContext', () => {
    removeFakeWindow();
    const synth = new AudioSynth(makeAudioSettings());
    expect(synth.isReady()).toBe(false);

    expect(() => {
      synth.unlock();
      for (const style of ALL_GUN_STYLES) {
        for (const profile of ALL_WEAPON_PROFILES) {
          synth.playGunshot(profile, style);
        }
      }
      for (const preset of ALL_HIT_PRESETS) {
        synth.testSound('hit', preset);
        synth.testSound('headshot', preset);
      }
      for (let streak = 1; streak <= 6; streak++) {
        synth.playKill(streak, { pan: -0.4, comboStreak: streak });
        synth.playHit(streak % 2 === 0, true, { pan: 0.4, comboStreak: streak });
      }
      synth.playHeadshot(false, { pan: 0.25 });
      synth.loadCustomAudioMap({ hit: 'data:audio/wav;base64,UklGRg==' });
      synth.dispose();
    }).not.toThrow();
  });

  it('routes all 6 gunshot styles through a 3-7ms transient, WaveShaper soft-clipper, and parallel Convolver reverb bus', () => {
    installFakeWindowAudio();
    const synth = new AudioSynth(makeAudioSettings());
    synth.unlock();

    const ctx = FakeAudioContext.instances[0];
    expect(ctx).toBeDefined();
    expect(synth.isReady()).toBe(true);
    expect(ctx.waveShapers.length).toBe(1);
    expect(ctx.convolvers.length).toBe(1);

    const saturator = ctx.waveShapers[0];
    const convolver = ctx.convolvers[0];
    expect(saturator.oversample).toBe('2x');
    expect(saturator.curve).not.toBeNull();
    expect(convolver.buffer).not.toBeNull();
    expect(convolver.normalize).toBe(false);

    // Parallel wet mix sits within the 16-24% shooting-range early-reflection target window
    expect(GUNSHOT_REVERB_WET_STANDARD).toBeGreaterThanOrEqual(0.16);
    expect(GUNSHOT_REVERB_WET_STANDARD).toBeLessThanOrEqual(0.24);
    expect(GUNSHOT_REVERB_WET_SNIPER).toBeGreaterThanOrEqual(0.16);
    expect(GUNSHOT_REVERB_WET_SNIPER).toBeLessThanOrEqual(0.24);

    for (const style of ALL_GUN_STYLES) {
      for (const profile of ['vandal', 'phantom', 'operator'] as const) {
        const oscBefore = ctx.oscillators.length;
        const noiseBefore = ctx.bufferSources.length;

        synth.playGunshot(profile, style);

        const newOscs = ctx.oscillators.slice(oscBefore);
        const newNoises = ctx.bufferSources.slice(noiseBefore);
        expect(newOscs.length).toBeGreaterThanOrEqual(2);
        expect(newNoises.length).toBeGreaterThanOrEqual(2);

        // Verify presence of the 3-7ms initial mechanical hammer/chamber transient
        const hasShortMechanicalOsc = newOscs.some((osc) => {
          const dur = (osc.stopAt ?? 0) - (osc.startAt ?? 0) - 0.02;
          return dur >= 0.003 && dur <= 0.0072;
        });
        expect(hasShortMechanicalOsc).toBe(true);

        // Verify all audio-output oscillators (excluding FM modulator-to-frequency AudioParam nodes)
        // and all noise bursts route through BOTH the WaveShaper saturator and parallel Convolver
        const audioOscs = newOscs.filter((osc) => reachesTargetNode(osc, ctx.destination));
        expect(audioOscs.length).toBeGreaterThanOrEqual(2);
        for (const osc of audioOscs) {
          expect(reachesTargetNode(osc, saturator)).toBe(true);
          expect(reachesTargetNode(osc, convolver)).toBe(true);
        }
        for (const noise of newNoises) {
          expect(reachesTargetNode(noise, saturator)).toBe(true);
          expect(reachesTargetNode(noise, convolver)).toBe(true);
        }
      }
    }

    synth.dispose();
  });

  it('exposes all 7 bilingual hit presets and keeps hit/headshot ticks dry with distinct frequency separation', () => {
    // UI exposes all 7 preset options with bilingual zh-CN and en-US labels
    expect(HIT_SOUND_PRESETS.map((p) => p.id)).toEqual([
      'valorant',
      'crisp',
      'pop',
      'woodblock',
      'glass',
      'bell',
      'soft',
    ]);
    for (const presetMeta of HIT_SOUND_PRESETS) {
      expect(presetMeta.label.length).toBeGreaterThan(0);
      expect(presetMeta.enLabel.length).toBeGreaterThan(0);
      expect(presetMeta.desc.length).toBeGreaterThan(0);
      expect(presetMeta.enDesc.length).toBeGreaterThan(0);
    }

    installFakeWindowAudio();
    const synth = new AudioSynth(makeAudioSettings());
    synth.unlock();
    const ctx = FakeAudioContext.instances[0];
    const convolver = ctx.convolvers[0];

    for (const preset of ALL_HIT_PRESETS) {
      const bodyOscStart = ctx.oscillators.length;
      synth.testSound('hit', preset);
      const bodyOscs = ctx.oscillators.slice(bodyOscStart);
      expect(bodyOscs.length).toBeGreaterThan(0);

      // Hit ticks must bypass the room convolver to stay 100% dry & smear-free
      for (const osc of bodyOscs) {
        expect(reachesTargetNode(osc, convolver)).toBe(false);
      }

      const bodyMaxFreq = Math.max(
        ...bodyOscs.flatMap((o) => o.frequency.events.map((ev) => ev.value)),
      );
      expect(bodyMaxFreq).toBeLessThan(2150);

      if (preset === 'pop') {
        // Droplet micro-pop pitches upward
        const primary = bodyOscs[0];
        const firstHz = primary.frequency.events[0].value;
        const lastHz = primary.frequency.events[primary.frequency.events.length - 1].value;
        expect(lastHz).toBeGreaterThan(firstHz * 2);
      }

      if (preset === 'woodblock') {
        // Woodblock amplitude envelope decays in < 25ms for zero ear fatigue at high CPS
        for (const osc of bodyOscs) {
          const activeDur = (osc.stopAt ?? 0) - (osc.startAt ?? 0) - 0.02;
          expect(activeDur).toBeLessThan(0.025);
        }
      }

      // Headshot dink separates cleanly above body hits with helmet dink (~2.6kHz) + bright upper harmonic (>4kHz)
      const headOscStart = ctx.oscillators.length;
      synth.playHeadshot(false, { pan: 0.35 }, preset);
      const headOscs = ctx.oscillators.slice(headOscStart);
      const headFreqs = headOscs.flatMap((o) => o.frequency.events.map((ev) => ev.value));

      const hasHelmetMetallicBand = headFreqs.some((hz) => hz >= 2400 && hz <= 3850);
      const hasUpperHarmonicBand = headFreqs.some((hz) => hz >= 3900);
      expect(hasHelmetMetallicBand).toBe(true);
      expect(hasUpperHarmonicBand).toBe(true);
      expect(Math.max(...headFreqs)).toBeGreaterThan(bodyMaxFreq * 1.8);
    }

    synth.dispose();
  });

  it('layers rising Valorant-style 1K-5K+ kill banner chords culminating in a 5K Ace harmonic resolve across streaks 1..6', () => {
    installFakeWindowAudio();
    const synth = new AudioSynth(makeAudioSettings());
    synth.unlock();
    const ctx = FakeAudioContext.instances[0];

    const highestChordPitchByStreak: number[] = [];
    const oscCountByStreak: number[] = [];

    for (let streak = 1; streak <= 6; streak++) {
      const startIdx = ctx.oscillators.length;
      synth.playKill(streak, { pan: -0.25 });
      const killOscs = ctx.oscillators.slice(startIdx);
      expect(killOscs.length).toBeGreaterThanOrEqual(4);

      const startFreqs = killOscs.map((o) => o.frequency.events[0]?.value ?? 0);
      // Every kill streak includes a sub-bass impact layer (< 200 Hz)
      expect(startFreqs.some((hz) => hz > 30 && hz < 205)).toBe(true);

      highestChordPitchByStreak.push(Math.max(...startFreqs));
      oscCountByStreak.push(killOscs.length);
    }

    // Chord ceiling rises strictly from 1K -> 2K -> 3K -> 5K Ace -> 6K
    expect(highestChordPitchByStreak[1]).toBeGreaterThan(highestChordPitchByStreak[0]);
    expect(highestChordPitchByStreak[2]).toBeGreaterThan(highestChordPitchByStreak[1]);
    expect(highestChordPitchByStreak[4]).toBeGreaterThan(highestChordPitchByStreak[3]);
    expect(highestChordPitchByStreak[5]).toBeGreaterThan(highestChordPitchByStreak[4]);

    // 5K Ace (index 4) and 6K (index 5) add the expanded Ace harmonic resolve voicing
    expect(oscCountByStreak[4]).toBeGreaterThan(oscCountByStreak[3]);
    expect(oscCountByStreak[5]).toBeGreaterThan(oscCountByStreak[3]);

    synth.dispose();
  });

  it('falls back to procedural synthesis while custom audio decodes or fails, then plays decoded custom buffers', async () => {
    installFakeWindowAudio();

    let resolveHitDecode: (buf: AudioBuffer) => void = () => {};
    FakeAudioContext.decodeHandler = () =>
      new Promise<AudioBuffer>((resolve) => {
        resolveHitDecode = resolve;
      });

    const synth = new AudioSynth(
      makeAudioSettings({ hitSoundPreset: 'pop' as AudioSettings['hitSoundPreset'] }),
    );
    synth.loadCustomAudioMap({
      hit: 'data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YQAAAAA=',
    });
    synth.unlock();

    const ctx = FakeAudioContext.instances[0];

    // 1. While decode is still pending, playHit seamlessly falls back to procedural oscillators
    const oscBeforePending = ctx.oscillators.length;
    synth.playHit(false, false);
    expect(ctx.oscillators.length).toBeGreaterThan(oscBeforePending);

    // 2. Resolve custom buffer decode; subsequent body hit & kill fallback use custom buffer source without oscillators
    const customBuf = ctx.createBuffer(1, 512, ctx.sampleRate);
    resolveHitDecode(customBuf);
    await Promise.resolve();
    await Promise.resolve();

    const oscBeforeCustom = ctx.oscillators.length;
    const bufSrcBeforeCustom = ctx.bufferSources.length;
    synth.playHit(false, false);
    expect(ctx.oscillators.length).toBe(oscBeforeCustom);
    expect(ctx.bufferSources.length).toBe(bufSrcBeforeCustom + 1);
    expect(ctx.bufferSources[ctx.bufferSources.length - 1].buffer).toBe(customBuf);

    // Kill slot empty -> falls back cleanly to custom 'hit' buffer
    synth.playHit(false, true, { comboStreak: 3 });
    expect(ctx.oscillators.length).toBe(oscBeforeCustom);
    expect(ctx.bufferSources.length).toBe(bufSrcBeforeCustom + 2);

    // 3. Failed decode falls back cleanly to procedural synthesis
    FakeAudioContext.decodeHandler = () => Promise.reject(new Error('Corrupt audio payload'));
    synth.loadCustomAudioMap({
      gunshot: 'data:audio/wav;base64,UklGRg==',
    });
    await Promise.resolve();
    await Promise.resolve();

    const oscBeforeFallbackGun = ctx.oscillators.length;
    synth.playGunshot('vandal', 'cs2');
    expect(ctx.oscillators.length).toBeGreaterThan(oscBeforeFallbackGun);

    synth.dispose();
  });
});

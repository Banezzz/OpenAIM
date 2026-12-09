import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { EffectsManager, MAX_SCATTER_POINTS } from '../../engine/EffectsManager';
import { DEFAULT_SETTINGS } from '../defaults';
import { tr, type I18nKey } from '../i18n';
import {
  ADAPTIVE_SCALE_DEFAULT,
  ADAPTIVE_SCALE_MAX,
  ADAPTIVE_SCALE_MIN,
  buildSeedChallengeUrl,
  createSeededRng,
  generateRandomSeedCode,
  getDailyChallengeSeed,
  hashSeedString,
  normalizeSeedCode,
  parseSeedChallengeHash,
  seededRange,
  stepAdaptiveTargetScale,
} from '../prng';

describe('Mulberry32 deterministic PRNG & seed challenge helpers', () => {
  it('reproduces 100% identical sequences across separate RNG instances with the same string or numeric seed', () => {
    const rngA = createSeededRng('DAILY-2026-12-09::four-target');
    const rngB = createSeededRng('  DAILY-2026-12-09::four-target  ');
    const seqA = Array.from({ length: 128 }, () => rngA());
    const seqB = Array.from({ length: 128 }, () => rngB());
    expect(seqA).toEqual(seqB);
    for (const v of seqA) {
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThan(1);
    }

    const numA = createSeededRng(0x1234abcd);
    const numB = createSeededRng(0x1234abcd);
    expect(Array.from({ length: 32 }, () => numA())).toEqual(
      Array.from({ length: 32 }, () => numB()),
    );
  });

  it('diverges immediately on distinct seeds (including adjacent dates and seed 0 vs constant)', () => {
    const day1 = createSeededRng('DAILY-2026-12-09');
    const day2 = createSeededRng('DAILY-2026-12-10');
    const charA = createSeededRng('a');
    const charB = createSeededRng('b');
    const zeroRng = createSeededRng(0);
    const stepConstRng = createSeededRng(0x6d2b79f5);

    expect(hashSeedString('DAILY-2026-12-09')).not.toBe(hashSeedString('DAILY-2026-12-10'));
    expect(hashSeedString('a')).not.toBe(hashSeedString('b'));
    expect(day1()).not.toBe(day2());
    expect(charA()).not.toBe(charB());
    expect(zeroRng()).not.toBe(stepConstRng());
  });

  it('maintains uniform mean and spread over 10,000 Mulberry32 samples and respects seededRange bounds', () => {
    const rng = createSeededRng('OPENAIM-DISTRIBUTION-CHECK');
    let sum = 0;
    const n = 10_000;
    for (let i = 0; i < n; i++) {
      const val = rng();
      expect(val).toBeGreaterThanOrEqual(0);
      expect(val).toBeLessThan(1);
      sum += val;
    }
    expect(sum / n).toBeCloseTo(0.5, 1);

    const boundedRng = createSeededRng('RANGE-TEST');
    for (let i = 0; i < 100; i++) {
      const r = seededRange(boundedRng, -6.5, 6.5);
      expect(r).toBeGreaterThanOrEqual(-6.5);
      expect(r).toBeLessThan(6.5);
    }
    expect(seededRange(boundedRng, 5, 5)).toBe(5);
    expect(seededRange(boundedRng, 8, 3)).toBe(8);
  });

  it('formats getDailyChallengeSeed canonically as DAILY-YYYY-MM-DD in UTC', () => {
    expect(getDailyChallengeSeed(new Date('2026-01-05T00:00:00Z'))).toBe('DAILY-2026-01-05');
    expect(getDailyChallengeSeed(new Date('2026-12-09T23:59:59Z'))).toBe('DAILY-2026-12-09');
    expect(getDailyChallengeSeed()).toMatch(/^DAILY-\d{4}-\d{2}-\d{2}$/);
  });

  it('normalizes seed codes, generates deterministic readable share codes, and round-trips #seed URL hashes', () => {
    expect(normalizeSeedCode('  AIM-99\n\t ')).toBe('AIM-99');
    expect(normalizeSeedCode('x'.repeat(60))).toHaveLength(36);
    expect(normalizeSeedCode(null)).toBe('');

    const codeA = generateRandomSeedCode(createSeededRng(42));
    const codeB = generateRandomSeedCode(createSeededRng(42));
    expect(codeA).toBe(codeB);
    expect(codeA).toMatch(/^AIM-[A-Z2-9]{6}$/);

    const url = buildSeedChallengeUrl('DAILY-2026-12-09', 'four-target', 'https://openaim.dev/');
    expect(url).toBe('https://openaim.dev/#seed=DAILY-2026-12-09&drill=four-target');

    const parsed = parseSeedChallengeHash(url);
    expect(parsed).toEqual({
      seedCode: 'DAILY-2026-12-09',
      scenarioId: 'four-target',
    });
    expect(parseSeedChallengeHash('#seed=CUSTOM_1')).toEqual({ seedCode: 'CUSTOM_1' });
    expect(parseSeedChallengeHash('#scenario=eyJuYW1lIjoiVGVzdCJ9')).toBeNull();
    expect(parseSeedChallengeHash('')).toBeNull();
  });
});

describe('Adaptive target sizing math (0.65x..1.35x)', () => {
  it('shrinks monotonically on consecutive hits (~4% per fast hit) and clamps cleanly at 0.65', () => {
    let scale = ADAPTIVE_SCALE_DEFAULT;
    // First fast hit shrinks ~4% -> 0.96
    const first = stepAdaptiveTargetScale(scale, 'hit', { streak: 1, reactionMs: 280 });
    expect(first).toBeCloseTo(0.96, 3);
    scale = first;

    for (let streak = 2; streak <= 30; streak++) {
      const next = stepAdaptiveTargetScale(scale, 'hit', { streak, reactionMs: 260 });
      expect(next).toBeLessThanOrEqual(scale);
      expect(next).toBeGreaterThanOrEqual(ADAPTIVE_SCALE_MIN);
      scale = next;
    }
    expect(scale).toBe(ADAPTIVE_SCALE_MIN);
    // Once at floor 0.65, further hits remain clamped at 0.65
    expect(stepAdaptiveTargetScale(0.65, 'hit', { streak: 35, reactionMs: 210 })).toBe(0.65);
  });

  it('recovers ~6% on misses and timeouts and clamps cleanly at 1.35', () => {
    let scale = 0.72;
    const afterMiss = stepAdaptiveTargetScale(scale, 'miss');
    expect(afterMiss).toBeCloseTo(0.72 * 1.06, 3);
    expect(afterMiss).toBeGreaterThan(scale);

    const afterTimeout = stepAdaptiveTargetScale(afterMiss, 'timeout');
    expect(afterTimeout).toBeCloseTo(afterMiss * 1.06, 3);
    expect(afterTimeout).toBeGreaterThan(afterMiss);

    scale = afterTimeout;
    for (let i = 0; i < 25; i++) {
      const next = stepAdaptiveTargetScale(scale, i % 2 === 0 ? 'miss' : 'timeout');
      expect(next).toBeGreaterThanOrEqual(scale);
      expect(next).toBeLessThanOrEqual(ADAPTIVE_SCALE_MAX);
      scale = next;
    }
    expect(scale).toBe(ADAPTIVE_SCALE_MAX);
    expect(stepAdaptiveTargetScale(2.5, 'miss')).toBe(ADAPTIVE_SCALE_MAX);
    expect(stepAdaptiveTargetScale(0.1, 'hit')).toBe(ADAPTIVE_SCALE_MIN);
    expect(stepAdaptiveTargetScale(Number.NaN, 'miss')).toBeCloseTo(1.06, 3);
  });
});

describe('3D post-run hit/miss scatter cloud & v5 defaults/i18n', () => {
  it('enables clickToStart by default and localizes all v5 flow keys with zero CJK in en-US', () => {
    expect(DEFAULT_SETTINGS.training.clickToStart).toBe(true);

    const v5Keys: I18nKey[] = [
      'right.adaptiveSize',
      'right.adaptiveSizeSub',
      'right.seedChallenge',
      'right.dailySeed',
      'right.seedPlaceholder',
      'right.randomSeed',
      'right.copySeed',
      'right.seedCopied',
      'right.clearSeed',
      'hud.clickToStartPrompt',
      'hud.clickToStartSkip',
      'hud.earlyFireHint',
      'hud.adaptiveTag',
      'hud.dailySeed',
      'hud.seedActive',
      'hud.inspect3dScatter',
      'hud.hide3dScatter',
      'hud.scatterModeTitle',
      'hud.pauseGunVol',
      'hud.pauseHitVol',
      'hud.nextSavedDrill',
      'hud.nextPlaylistStep',
      'settings.clickToStart',
      'settings.clickToStartDesc',
    ];
    const cjkRegex = /[\u4e00-\u9fff]/;
    for (const key of v5Keys) {
      const zh = tr('zh-CN', key, { ms: 42, pct: 88, code: 'DAILY-2026-12-09' });
      const en = tr('en-US', key, { ms: 42, pct: 88, code: 'DAILY-2026-12-09' });
      expect(zh.length, key).toBeGreaterThan(0);
      expect(en.length, key).toBeGreaterThan(0);
      expect(en, `${key} contains CJK in en-US: ${en}`).not.toMatch(cjkRegex);
    }
  });

  it('records up to 180 3D hit/miss scatter points in ring buffer and preserves them across transient clear()', () => {
    const fx = new EffectsManager();
    expect(MAX_SCATTER_POINTS).toBe(180);
    expect(fx.getScatterStats()).toEqual({ total: 0, hits: 0, misses: 0, visible: false });

    // Record 200 points (first 100 hits, next 100 misses -> ring buffer overwrites oldest 20 hits)
    for (let i = 0; i < 200; i++) {
      const isHit = i < 100;
      fx.recordScatterPoint(
        new THREE.Vector3((i % 10) - 5, 1.6, -16),
        isHit,
        new THREE.Vector3(0, 0, 1),
        i % 5 === 0,
      );
    }

    const stats = fx.getScatterStats();
    expect(stats.total).toBe(180);
    expect(stats.hits).toBe(80);
    expect(stats.misses).toBe(100);
    expect(stats.visible).toBe(false);

    // Transient clear() (called when entering post-run idle) MUST keep scatter points intact!
    fx.clear();
    fx.setScatterVisible(true);
    expect(fx.isScatterVisible()).toBe(true);
    expect(fx.getScatterStats().total).toBe(180);

    // clearScatter() (called on new run / scenario switch) resets scatter pool cleanly
    fx.clearScatter();
    expect(fx.getScatterStats()).toEqual({ total: 0, hits: 0, misses: 0, visible: false });
    fx.dispose();
  });
});

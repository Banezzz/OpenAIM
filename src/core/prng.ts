export const ADAPTIVE_SCALE_MIN = 0.65;
export const ADAPTIVE_SCALE_MAX = 1.35;
export const ADAPTIVE_SCALE_DEFAULT = 1.0;
export const ADAPTIVE_SHRINK_FACTOR = 0.96;
export const ADAPTIVE_RELAX_FACTOR = 1.06;

export type AdaptiveShotOutcome = 'hit' | 'miss' | 'timeout';

export interface AdaptiveStepOptions {
  streak?: number;
  reactionMs?: number;
}

export interface ParsedSeedChallengeHash {
  seedCode: string;
  scenarioId?: string;
}

function clampScale(value: number): number {
  if (!Number.isFinite(value)) return ADAPTIVE_SCALE_DEFAULT;
  return Math.max(ADAPTIVE_SCALE_MIN, Math.min(ADAPTIVE_SCALE_MAX, value));
}

/**
 * Sanitizes a user-entered or URL-decoded seed code into a clean bounded string.
 */
export function normalizeSeedCode(raw: string | null | undefined): string {
  if (typeof raw !== 'string') return '';
  // Strip ASCII control characters and collapse surrounding whitespace
  return raw.replace(/[\u0000-\u001F\u007F]/g, '').trim().slice(0, 36);
}

/**
 * Deterministic 32-bit unsigned string hash (FNV-1a + MurmurHash3 avalanche finalizer).
 * Ensures even adjacent single-character seeds produce completely uncorrelated initial states.
 */
export function hashSeedString(seed: string): number {
  const clean = normalizeSeedCode(seed);
  let h = 0x811c9dc5;
  for (let i = 0; i < clean.length; i++) {
    h ^= clean.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  // MurmurHash3 32-bit finalizer mix
  h ^= h >>> 16;
  h = Math.imul(h, 0x85ebca6b);
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35);
  h ^= h >>> 16;
  return h >>> 0;
}

/**
 * Fast, high-quality deterministic Mulberry32 PRNG returning uniform floats in [0, 1).
 */
export function createSeededRng(seed: string | number): () => number {
  let state = typeof seed === 'number' ? seed >>> 0 : hashSeedString(seed);
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Samples a uniform float in [min, max) from a deterministic or standard RNG.
 */
export function seededRange(rng: () => number, min: number, max: number): number {
  if (max <= min) return min;
  return min + rng() * (max - min);
}

/**
 * Returns the canonical UTC daily challenge seed code: `DAILY-YYYY-MM-DD`.
 */
export function getDailyChallengeSeed(date: Date = new Date()): string {
  const d = Number.isNaN(date.getTime()) ? new Date() : date;
  const yyyy = String(d.getUTCFullYear()).padStart(4, '0');
  const mm = String(d.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(d.getUTCDate()).padStart(2, '0');
  return `DAILY-${yyyy}-${mm}-${dd}`;
}

const SEED_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

/**
 * Generates a short human-readable shareable seed code (e.g. `AIM-7K4P9W`).
 */
export function generateRandomSeedCode(rng: () => number = Math.random): string {
  let token = '';
  for (let i = 0; i < 6; i++) {
    const idx = Math.min(SEED_ALPHABET.length - 1, Math.floor(rng() * SEED_ALPHABET.length));
    token += SEED_ALPHABET[idx];
  }
  return `AIM-${token}`;
}

/**
 * Builds a zero-backend shareable challenge URL with `#seed=<code>&drill=<id>`.
 */
export function buildSeedChallengeUrl(
  seedCode: string,
  scenarioId?: string,
  originHref?: string,
): string {
  const cleanSeed = normalizeSeedCode(seedCode);
  const base =
    originHref ??
    (typeof window !== 'undefined' ? `${window.location.origin}${window.location.pathname}` : '');
  if (!cleanSeed) return base;
  const params = new URLSearchParams();
  params.set('seed', cleanSeed);
  if (scenarioId && scenarioId.trim()) {
    params.set('drill', scenarioId.trim());
  }
  return `${base}#${params.toString()}`;
}

/**
 * Parses a `#seed=<code>&drill=<id>` URL hash if present.
 */
export function parseSeedChallengeHash(hashOrUrl: string): ParsedSeedChallengeHash | null {
  if (typeof hashOrUrl !== 'string' || !hashOrUrl) return null;
  const hashIdx = hashOrUrl.indexOf('#');
  const fragment = (hashIdx >= 0 ? hashOrUrl.slice(hashIdx + 1) : hashOrUrl).trim();
  if (!fragment || fragment.startsWith('scenario=')) return null;
  if (!fragment.includes('seed=')) return null;

  try {
    const params = new URLSearchParams(fragment);
    const seedCode = normalizeSeedCode(params.get('seed'));
    if (!seedCode) return null;
    const rawDrill = params.get('drill')?.trim();
    return {
      seedCode,
      ...(rawDrill ? { scenarioId: rawDrill.slice(0, 64) } : {}),
    };
  } catch {
    return null;
  }
}

/**
 * Steps the Aim Lab-style adaptive target scale factor in [0.65, 1.35]:
 * - Shrinks ~4% on fast/consecutive hits (gentle ~2% shrink on slow isolated hits, always monotonic),
 * - Relaxes ~6% on misses or target timeouts.
 */
export function stepAdaptiveTargetScale(
  currentScale: number,
  outcome: AdaptiveShotOutcome,
  opts?: AdaptiveStepOptions,
): number {
  const base = clampScale(currentScale);

  if (outcome === 'hit') {
    const streak = Math.max(1, opts?.streak ?? 1);
    const rt = opts?.reactionMs;
    let factor = ADAPTIVE_SHRINK_FACTOR; // 0.96 (~4% shrink)
    if (rt !== undefined && Number.isFinite(rt) && rt > 680 && streak <= 1) {
      factor = 0.98;
    } else if (streak >= 4 && (rt === undefined || (Number.isFinite(rt) && rt <= 340))) {
      factor = 0.955;
    }
    return clampScale(Math.round(base * factor * 10000) / 10000);
  }

  // 'miss' or 'timeout' -> relax ~6%
  return clampScale(Math.round(base * ADAPTIVE_RELAX_FACTOR * 10000) / 10000);
}

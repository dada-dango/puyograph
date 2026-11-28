import type { Rng } from './types';

/** 種から同じ並びを再現できる乱数（テスト用）。mulberry32 */
export function seededRng(seed: number): Rng {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** 0 以上 n 未満の整数 */
export function randInt(rng: Rng, n: number): number {
  return Math.floor(rng() * n);
}

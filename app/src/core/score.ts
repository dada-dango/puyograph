/**
 * 点数とおじゃまぷよ（requirements.md 3.3。初代ルール）
 */

export const OJAMA_RATE = 70;

const CHAIN_BONUS = [0, 8, 16, 32, 64, 128, 256, 512];
const COLOR_BONUS = [0, 0, 3, 6, 12];

/** 連鎖ボーナス。chain は 1 始まり。9連鎖以上は 999 */
export function chainBonus(chain: number): number {
  return chain <= CHAIN_BONUS.length ? CHAIN_BONUS[chain - 1] : 999;
}

/** 連結ボーナス（かたまり1つ分） */
export function connectionBonus(size: number): number {
  if (size <= 4) return 0;
  if (size >= 11) return 10;
  return size - 3; // 5→2, 6→3, …, 10→7
}

/** 色数ボーナス */
export function colorBonus(colors: number): number {
  return COLOR_BONUS[colors];
}

/**
 * 連鎖1段分の点数。
 * 点数 = 消したぷよ数 × 10 × 倍率
 * 倍率 = 連鎖ボーナス + 連結ボーナス + 色数ボーナス（0 なら 1、999 を超えたら 999）
 */
export function stepScore(
  chain: number,
  groupSizes: readonly number[],
  colors: number,
): { cleared: number; multiplier: number; points: number } {
  const cleared = groupSizes.reduce((a, b) => a + b, 0);
  let multiplier =
    chainBonus(chain) +
    groupSizes.reduce((a, s) => a + connectionBonus(s), 0) +
    colorBonus(colors);
  if (multiplier === 0) multiplier = 1;
  if (multiplier > 999) multiplier = 999;
  return { cleared, multiplier, points: cleared * 10 * multiplier };
}

/** 累計点数から累計のおじゃまぷよ数（余りは持ち越し） */
export function ojamaFromPoints(totalPoints: number): number {
  return Math.floor(totalPoints / OJAMA_RATE);
}

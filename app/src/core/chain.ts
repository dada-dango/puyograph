/**
 * 消去と連鎖（requirements.md 3.2, FR-16）
 *
 * 連鎖は最後まで先に計算し、途中の盤面を steps に残す。
 * アニメーションは steps を順に見せるだけにする。
 */
import type { Puyo } from './types';
import { applyGravity, CLEARABLE_ROWS, COLS, cellIndex, type Field } from './field';
import { stepScore } from './score';

export interface ClearGroup {
  color: Puyo;
  /** 消えるマスの番号 */
  cells: number[];
}

export interface ChainStep {
  /** 何連鎖目か（1 始まり） */
  chain: number;
  /** 消える直前の盤面 */
  before: Field;
  groups: ClearGroup[];
  multiplier: number;
  points: number;
  /** 消えて、上のぷよが落ちた後の盤面 */
  after: Field;
}

export interface ChainResult {
  steps: ChainStep[];
  /** 連鎖がすべて終わった盤面 */
  final: Field;
  /** 連鎖数（連鎖しなければ 0） */
  chains: number;
  points: number;
}

/** 4個以上つながった同じ色のかたまり。13段目は含めない */
export function findClearGroups(field: Field): ClearGroup[] {
  const seen = new Array<boolean>(field.length).fill(false);
  const groups: ClearGroup[] = [];
  for (let row = 0; row < CLEARABLE_ROWS; row++) {
    for (let col = 0; col < COLS; col++) {
      const start = cellIndex(col, row);
      const color = field[start];
      if (color === null || seen[start]) continue;
      const cells: number[] = [];
      const stack = [start];
      seen[start] = true;
      while (stack.length > 0) {
        const i = stack.pop()!;
        cells.push(i);
        const c = i % COLS;
        const r = Math.floor(i / COLS);
        const neighbors: [number, number][] = [
          [c - 1, r],
          [c + 1, r],
          [c, r - 1],
          [c, r + 1],
        ];
        for (const [nc, nr] of neighbors) {
          if (nc < 0 || nc >= COLS || nr < 0 || nr >= CLEARABLE_ROWS) continue;
          const j = cellIndex(nc, nr);
          if (!seen[j] && field[j] === color) {
            seen[j] = true;
            stack.push(j);
          }
        }
      }
      if (cells.length >= 4) groups.push({ color, cells: cells.sort((a, b) => a - b) });
    }
  }
  return groups;
}

/** 連鎖を最後まで進める */
export function resolveChains(field: Field): ChainResult {
  const steps: ChainStep[] = [];
  let current: Field = field;
  for (;;) {
    const groups = findClearGroups(current);
    if (groups.length === 0) break;
    const chain = steps.length + 1;
    const colors = new Set(groups.map((g) => g.color)).size;
    const { multiplier, points } = stepScore(
      chain,
      groups.map((g) => g.cells.length),
      colors,
    );
    const cleared = [...current];
    for (const g of groups) for (const i of g.cells) cleared[i] = null;
    const after = applyGravity(cleared);
    steps.push({ chain, before: current, groups, multiplier, points, after });
    current = after;
  }
  return {
    steps,
    final: current,
    chains: steps.length,
    points: steps.reduce((a, s) => a + s.points, 0),
  };
}

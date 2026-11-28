/**
 * ツモの操作と設置（requirements.md 3.1, FR-12）
 *
 * ツモは落下せず、フィールドの上で左右移動・回転し、設置でその列に接地させる。
 */
import type { Pair, Puyo } from './types';
import { cellIndex, columnHeight, COLS, ROWS, type Field } from './field';

/** 子ぷよの向き（軸ぷよから見て）。0:上 1:右 2:下 3:左 */
export type Rotation = 0 | 1 | 2 | 3;

export interface TsumoPos {
  /** 軸ぷよの列（0〜5） */
  col: number;
  rot: Rotation;
}

export const ROTATION_NAMES = ['上', '右', '下', '左'] as const;

/** 毎回、左から3列目に、軸ぷよが下・子ぷよが上の縦向きで出てくる */
export const INITIAL_POS: TsumoPos = { col: 2, rot: 0 };

const CHILD_DX = [0, 1, 0, -1] as const;

export function childCol(pos: TsumoPos): number {
  return pos.col + CHILD_DX[pos.rot];
}

function inside(pos: TsumoPos): boolean {
  const c = childCol(pos);
  return pos.col >= 0 && pos.col < COLS && c >= 0 && c < COLS;
}

/** 左右移動。dx は -1（左）か +1（右）。壁で動けなければそのまま */
export function move(pos: TsumoPos, dx: -1 | 1): TsumoPos {
  const next = { col: pos.col + dx, rot: pos.rot };
  return inside(next) ? next : pos;
}

/**
 * 回転。dir は +1（右回転＝時計回り）か -1（左回転）。
 * 子ぷよが壁に埋まるときは、軸ぷよを反対側へ1列ずらす。
 */
export function rotate(pos: TsumoPos, dir: -1 | 1): TsumoPos {
  const rot = ((pos.rot + dir + 4) % 4) as Rotation;
  let col = pos.col;
  const c = col + CHILD_DX[rot];
  if (c < 0) col += 1;
  if (c >= COLS) col -= 1;
  return { col, rot };
}

export interface PlaceResult {
  /** 置いた直後の盤面（連鎖の前） */
  field: Field;
  /** 13段目を超えて消えたぷよの数 */
  vanished: number;
}

/**
 * ツモを置く。13段目を超えた位置のぷよは消える（保存も表示もしない）。
 * 縦向きのときは、下になるぷよから置く。
 */
export function place(field: Field, pair: Pair, pos: TsumoPos): PlaceResult {
  const out = [...field];
  let vanished = 0;
  for (const { col, row, puyo } of landing(field, pair, pos)) {
    if (row >= ROWS) vanished++;
    else out[cellIndex(col, row)] = puyo;
  }
  return { field: out, vanished };
}

export interface Landing {
  col: number;
  /** 接地する段。ROWS 以上なら13段目を超えて消える */
  row: number;
  puyo: Puyo;
}

/** 置いたときにぷよが止まる位置（設置の予告表示にも使う） */
export function landing(field: Field, pair: Pair, pos: TsumoPos): Landing[] {
  const [axis, child] = pair;
  const cc = childCol(pos);
  if (cc === pos.col) {
    const h = columnHeight(field, pos.col);
    const [lower, upper] = pos.rot === 2 ? [child, axis] : [axis, child];
    return [
      { col: pos.col, row: h, puyo: lower },
      { col: pos.col, row: h + 1, puyo: upper },
    ];
  }
  return [
    { col: pos.col, row: columnHeight(field, pos.col), puyo: axis },
    { col: cc, row: columnHeight(field, cc), puyo: child },
  ];
}

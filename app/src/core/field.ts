/**
 * フィールド（6列×13段。requirements.md 3.1）
 *
 * 78マスの配列で持つ。番号 = 段 × 6 + 列。
 * 列は 0〜5（左から）、段は 0〜12（下から。段 12 が13段目）。
 */
import type { Cell, Puyo } from './types';
import { LETTERS } from './haipuyo';

export const COLS = 6;
export const ROWS = 13;
/** 消える判定に含める段数。13段目（段 12）は含めない（3.2） */
export const CLEARABLE_ROWS = 12;

export type Field = readonly Cell[];

export function emptyField(): Cell[] {
  return new Array<Cell>(COLS * ROWS).fill(null);
}

export function cellIndex(col: number, row: number): number {
  return row * COLS + col;
}

export function getCell(field: Field, col: number, row: number): Cell {
  return field[cellIndex(col, row)];
}

/** その列で一番下の空きマスの段。埋まっていれば ROWS */
export function columnHeight(field: Field, col: number): number {
  let row = 0;
  while (row < ROWS && field[cellIndex(col, row)] !== null) row++;
  return row;
}

/** 浮いているぷよを下に落とす */
export function applyGravity(field: Field): Cell[] {
  const out = emptyField();
  for (let col = 0; col < COLS; col++) {
    let to = 0;
    for (let row = 0; row < ROWS; row++) {
      const c = field[cellIndex(col, row)];
      if (c !== null) out[cellIndex(col, to++)] = c;
    }
  }
  return out;
}

export function isEmptyField(field: Field): boolean {
  return field.every((c) => c === null);
}

/**
 * 保存用の文字列（78文字、FR-06）。1段目の左端から右へ、段を上へ進む順。空きは "."
 */
export function fieldToString(field: Field): string {
  return field.map((c) => (c === null ? '.' : LETTERS[c])).join('');
}

export function fieldFromString(s: string): Field | null {
  if (s.length !== COLS * ROWS || !/^[A-D.]*$/.test(s)) return null;
  return [...s].map((ch) => (ch === '.' ? null : (LETTERS.indexOf(ch) as Puyo)));
}

/**
 * 見たままの図から作る（テストや確認用）。上の段から順に、1段6文字。
 * 段数が13より少なければ、下に寄せる。
 */
export function fieldFromRows(rows: readonly string[]): Cell[] {
  if (rows.length > ROWS) throw new Error('13段を超えている');
  const out = emptyField();
  rows.forEach((line, i) => {
    if (line.length !== COLS) throw new Error(`1段は6文字: "${line}"`);
    const row = rows.length - 1 - i;
    [...line].forEach((ch, col) => {
      if (ch !== '.') out[cellIndex(col, row)] = LETTERS.indexOf(ch) as Puyo;
    });
  });
  return out;
}

/** 見たままの図にする（上の段から。空の段は省く） */
export function fieldToRows(field: Field): string[] {
  const rows: string[] = [];
  let top = ROWS - 1;
  while (top >= 0 && [...Array(COLS).keys()].every((c) => getCell(field, c, top) === null)) top--;
  for (let row = top; row >= 0; row--) {
    let line = '';
    for (let col = 0; col < COLS; col++) {
      const c = getCell(field, col, row);
      line += c === null ? '.' : LETTERS[c];
    }
    rows.push(line);
  }
  return rows;
}

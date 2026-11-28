import { describe, expect, it } from 'vitest';
import { INITIAL_POS, landing, move, place, rotate, childCol, type TsumoPos } from './tsumo';
import { emptyField, fieldFromRows, fieldToRows, getCell } from './field';

describe('移動と回転', () => {
  it('最初は3列目、子ぷよが上', () => {
    expect(INITIAL_POS).toEqual({ col: 2, rot: 0 });
  });

  it('壁より外には動かない', () => {
    let p: TsumoPos = INITIAL_POS;
    for (let i = 0; i < 10; i++) p = move(p, 1);
    expect(p.col).toBe(5);
    p = { col: 4, rot: 1 }; // 子ぷよが右（列5）
    expect(move(p, 1)).toEqual(p);
    p = { col: 1, rot: 3 }; // 子ぷよが左（列0）
    expect(move(p, -1)).toEqual(p);
  });

  it('右回転で 上→右→下→左→上', () => {
    let p: TsumoPos = INITIAL_POS;
    const rots: number[] = [];
    for (let i = 0; i < 4; i++) {
      p = rotate(p, 1);
      rots.push(p.rot);
    }
    expect(rots).toEqual([1, 2, 3, 0]);
    expect(p.col).toBe(2);
  });

  it('右の壁際で右回転すると、軸ぷよが左へ1列ずれる', () => {
    const p = rotate({ col: 5, rot: 0 }, 1);
    expect(p).toEqual({ col: 4, rot: 1 });
    expect(childCol(p)).toBe(5);
  });

  it('左の壁際で左回転すると、軸ぷよが右へ1列ずれる', () => {
    const p = rotate({ col: 0, rot: 0 }, -1);
    expect(p).toEqual({ col: 1, rot: 3 });
    expect(childCol(p)).toBe(0);
  });

  it('壁際でも縦向きへの回転ではずれない', () => {
    expect(rotate({ col: 4, rot: 1 }, 1)).toEqual({ col: 4, rot: 2 });
  });
});

describe('設置', () => {
  const A = 0;
  const B = 1;

  it('縦（子ぷよが上）', () => {
    const { field } = place(emptyField(), [A, B], { col: 2, rot: 0 });
    expect(getCell(field, 2, 0)).toBe(A);
    expect(getCell(field, 2, 1)).toBe(B);
  });

  it('縦（子ぷよが下）', () => {
    const { field } = place(emptyField(), [A, B], { col: 2, rot: 2 });
    expect(getCell(field, 2, 0)).toBe(B);
    expect(getCell(field, 2, 1)).toBe(A);
  });

  it('横向きは、それぞれの列に接地する', () => {
    const f = fieldFromRows(['...C..', '...C..']);
    const { field } = place(f, [A, B], { col: 2, rot: 1 });
    expect(fieldToRows(field)).toEqual(['...B..', '...C..', '..AC..']);
  });

  it('13段目を超えたぷよは消える', () => {
    // 列2 に12段積んだ状態
    const rows = Array.from({ length: 12 }, (_, i) => (i % 2 === 0 ? '..A...' : '..B...'));
    const r = place(fieldFromRows(rows), [A, B], { col: 2, rot: 0 });
    expect(r.vanished).toBe(1);
    expect(getCell(r.field, 2, 12)).toBe(A);
  });

  it('止まる位置（予告表示用）', () => {
    const f = fieldFromRows(['...C..', '...C..']);
    expect(landing(f, [A, B], { col: 3, rot: 2 })).toEqual([
      { col: 3, row: 2, puyo: B },
      { col: 3, row: 3, puyo: A },
    ]);
    expect(landing(f, [A, B], { col: 3, rot: 3 })).toEqual([
      { col: 3, row: 2, puyo: A },
      { col: 2, row: 0, puyo: B },
    ]);
  });

  it('13段埋まっている列には何も残らない', () => {
    const rows = Array.from({ length: 13 }, (_, i) => (i % 2 === 0 ? '..A...' : '..B...'));
    const f = fieldFromRows(rows);
    const r = place(f, [A, B], { col: 2, rot: 0 });
    expect(r.vanished).toBe(2);
    expect(r.field).toEqual(f);
  });
});

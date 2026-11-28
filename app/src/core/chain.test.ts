import { describe, expect, it } from 'vitest';
import { resolveChains, findClearGroups } from './chain';
import { fieldFromRows, fieldToRows, fieldFromString, fieldToString, isEmptyField } from './field';
import { chainBonus, connectionBonus, colorBonus, stepScore, ojamaFromPoints } from './score';

describe('点数の表（3.3）', () => {
  it('連鎖ボーナス', () => {
    expect([1, 2, 3, 4, 5, 6, 7, 8, 9, 19].map(chainBonus)).toEqual([
      0, 8, 16, 32, 64, 128, 256, 512, 999, 999,
    ]);
  });
  it('連結ボーナス', () => {
    expect([4, 5, 6, 7, 8, 9, 10, 11, 20].map(connectionBonus)).toEqual([
      0, 2, 3, 4, 5, 6, 7, 10, 10,
    ]);
  });
  it('色数ボーナス', () => {
    expect([1, 2, 3, 4].map(colorBonus)).toEqual([0, 3, 6, 12]);
  });
  it('倍率が 0 なら 1、999 を超えたら 999', () => {
    expect(stepScore(1, [4], 1)).toEqual({ cleared: 4, multiplier: 1, points: 40 });
    expect(stepScore(9, [11, 11], 2).multiplier).toBe(999);
  });
  it('要件の例：40点 + 320点 = 360点、おじゃまぷよ5個（余り10点）', () => {
    const total = stepScore(1, [4], 1).points + stepScore(2, [4], 1).points;
    expect(total).toBe(360);
    expect(ojamaFromPoints(total)).toBe(5);
  });
});

describe('resolveChains', () => {
  it('4個つながると消える', () => {
    const r = resolveChains(fieldFromRows(['A.....', 'A.....', 'A.....', 'A.....']));
    expect(r.chains).toBe(1);
    expect(r.points).toBe(40);
    expect(isEmptyField(r.final)).toBe(true);
  });

  it('3個では消えない', () => {
    const f = fieldFromRows(['A.....', 'A.....', 'AB....']);
    const r = resolveChains(f);
    expect(r.chains).toBe(0);
    expect(r.final).toEqual(f);
  });

  it('2連鎖：360点', () => {
    const r = resolveChains(
      fieldFromRows([
        'B.....', //
        'A.....',
        'A.....',
        'A.....',
        'ABBB..',
      ]),
    );
    expect(r.chains).toBe(2);
    expect(r.steps.map((s) => s.points)).toEqual([40, 320]);
    expect(r.points).toBe(360);
    expect(isEmptyField(r.final)).toBe(true);
  });

  it('3連鎖：1000点、おじゃまぷよ14個', () => {
    const r = resolveChains(
      fieldFromRows([
        'C.....', //
        'C.....',
        'C.....',
        'B.....',
        'B.....',
        'B.....',
        'AC....',
        'AB....',
        'AA....',
      ]),
    );
    expect(r.steps.map((s) => s.points)).toEqual([40, 320, 640]);
    expect(r.points).toBe(1000);
    expect(ojamaFromPoints(r.points)).toBe(14);
    expect(isEmptyField(r.final)).toBe(true);
  });

  it('2色同時消し：80 × 3 = 240点', () => {
    const r = resolveChains(fieldFromRows(['AB....', 'AB....', 'AB....', 'AB....']));
    expect(r.chains).toBe(1);
    expect(r.points).toBe(240);
  });

  it('同じ色が2か所で消えても1色と数える', () => {
    const r = resolveChains(fieldFromRows(['A.A...', 'A.A...', 'A.A...', 'A.A...']));
    expect(r.steps[0].groups).toHaveLength(2);
    expect(r.points).toBe(80); // 80 × (0 + 0 + 0 + 0) → 倍率 1
  });

  it('5個つながり：50 × 2 = 100点', () => {
    const r = resolveChains(fieldFromRows(['A.....', 'A.....', 'A.....', 'AA....']));
    expect(r.points).toBe(100);
  });

  it('消えたあと、上のぷよが落ちる', () => {
    const r = resolveChains(fieldFromRows(['B.....', 'C.....', 'AAAA..']));
    expect(fieldToRows(r.final)).toEqual(['B.....', 'C.....']);
  });
});

describe('13段目（3.2）', () => {
  // 列0：1〜9段目は消えない並び、10〜13段目が C
  const rows13 = [
    'C.....', // 13段目
    'C.....',
    'C.....',
    'C.....', // 10段目
    'A.....',
    'B.....',
    'A.....',
    'B.....',
    'A.....',
    'B.....',
    'A.....',
    'B.....',
    'A.....', // 1段目
  ];

  it('13段目のぷよはつながりに含めない', () => {
    const f = fieldFromRows(rows13);
    expect(findClearGroups(f)).toEqual([]);
    expect(resolveChains(f).chains).toBe(0);
  });

  it('下が消えて12段目以下に落ちれば、通常どおり消える', () => {
    // 列0 の 1〜4段目を D にして消えるようにする → 13段目の C が9段目に落ちて C が4個に
    const rows = [...rows13];
    for (let i = 9; i <= 12; i++) rows[i] = 'D.....';
    const r = resolveChains(fieldFromRows(rows));
    expect(r.chains).toBe(2);
    expect(r.points).toBe(360);
    expect(fieldToRows(r.final)).toEqual(['A.....', 'B.....', 'A.....', 'B.....', 'A.....']);
  });
});

describe('フィールドの文字列化（FR-06）', () => {
  it('78文字で行き来できる', () => {
    const f = fieldFromRows(['AB....', 'CD..A.']);
    const s = fieldToString(f);
    expect(s).toHaveLength(78);
    expect(s.startsWith('CD..A.AB....')).toBe(true);
    expect(fieldFromString(s)).toEqual(f);
  });
  it('おかしな文字列は null', () => {
    expect(fieldFromString('ABC')).toBeNull();
    expect(fieldFromString('E'.repeat(78))).toBeNull();
  });
});

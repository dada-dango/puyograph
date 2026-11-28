import { describe, expect, it } from 'vitest';
import {
  candidatePairs,
  generate,
  isNormalized,
  MAX_MOVES,
  normalize,
  normalizeNext,
  pairAt,
  randomColorMap,
} from './haipuyo';
import { seededRng } from './random';

describe('normalize（FR-07）', () => {
  it('要件の例', () => {
    expect(normalize('BB')).toBe('AA');
    expect(normalize('ACAB')).toBe('ABAC');
    expect(normalize('CA')).toBe('AB');
  });

  it('ツモの中の順番は区別しない（FR-02）', () => {
    expect(normalize('ABCA')).toBe('ABAC');
    expect(normalize('BA')).toBe('AB');
  });

  it('ABAC と ABBC は別の配ぷよのまま（FR-05）', () => {
    expect(normalize('ABAC')).toBe('ABAC');
    expect(normalize('ABBC')).toBe('ABBC');
  });

  it('小文字・空白を受け付ける', () => {
    expect(normalize('aa bc bd')).toBe('AABCBD');
  });

  it('ABCD 以外の文字や奇数の文字数は null', () => {
    expect(normalize('ABE')).toBeNull();
    expect(normalize('ABX1')).toBeNull();
    expect(normalize('AAB')).toBeNull();
  });

  it('直した結果は必ず正しい表記になる', () => {
    const rng = seededRng(1);
    for (let n = 0; n < 2000; n++) {
      let s = '';
      for (let i = 0; i < 8; i++) s += 'ABCD'[Math.floor(rng() * 4)];
      const t = normalize(s)!;
      expect(isNormalized(t)).toBe(true);
    }
  });
});

describe('candidatePairs（FR-03）', () => {
  it('1手目は AA か AB', () => {
    expect(candidatePairs('')).toEqual(['AA', 'AB']);
  });
  it('1手目が AA なら D は出ない（B より先に C も出ない）', () => {
    expect(candidatePairs('AA')).toEqual(['AA', 'AB', 'BB', 'BC']);
  });
  it('1手目が AB', () => {
    expect(candidatePairs('AB')).toEqual(['AA', 'AB', 'AC', 'BB', 'BC', 'CC', 'CD']);
  });
  it('4色すべて出たあとは10通り', () => {
    expect(candidatePairs('ABCD')).toHaveLength(10);
  });
});

describe('normalizeNext（FR-14 の2文字入力）', () => {
  it('それまでの配ぷよに合わせて直す', () => {
    expect(normalizeNext('AB', 'DC')).toBe('CD');
    expect(normalizeNext('AB', 'ba')).toBe('AB');
    expect(normalizeNext('AA', 'CA')).toBe('AB');
    expect(normalizeNext('AB', 'A')).toBeNull();
  });
});

describe('generate（FR-04）', () => {
  it('50手分を作り、正しい表記になっている', () => {
    const h = generate('', seededRng(42));
    expect(h).toHaveLength(MAX_MOVES * 2);
    expect(isNormalized(h)).toBe(true);
  });

  it('指定した最初の手はそのまま残す（FR-11）', () => {
    const h = generate('AABCBD', seededRng(7));
    expect(h.startsWith('AABCBD')).toBe(true);
    expect(isNormalized(h)).toBe(true);
  });

  it('正しくない prefix はエラー', () => {
    expect(() => generate('BB', seededRng(1))).toThrow();
  });

  it('1手目は AA が 1/4、AB が 3/4', () => {
    const rng = seededRng(3);
    const n = 40000;
    let aa = 0;
    for (let i = 0; i < n; i++) if (generate('', rng, 1) === 'AA') aa++;
    expect(aa / n).toBeCloseTo(1 / 4, 1);
  });

  it('1手目が AB のときの2手目の確率が、4色を完全ランダムに引いたときと同じ', () => {
    const rng = seededRng(5);
    const n = 80000;
    const count: Record<string, number> = {};
    for (let i = 0; i < n; i++) {
      const p = generate('AB', rng, 2).slice(2);
      count[p] = (count[p] ?? 0) + 1;
    }
    const expected: Record<string, number> = {
      AC: 4 / 16,
      BC: 4 / 16,
      AB: 2 / 16,
      CC: 2 / 16,
      CD: 2 / 16,
      AA: 1 / 16,
      BB: 1 / 16,
    };
    expect(Object.keys(count).sort()).toEqual(Object.keys(expected).sort());
    for (const [k, p] of Object.entries(expected)) {
      expect(Math.abs(count[k] / n - p)).toBeLessThan(0.01);
    }
  });
});

describe('generate（1手目が AA のとき）', () => {
  it('AB・BC が 6/16、BB が 3/16、AA が 1/16', () => {
    const rng = seededRng(11);
    const n = 80000;
    const count: Record<string, number> = {};
    for (let i = 0; i < n; i++) {
      const p = generate('AA', rng, 2).slice(2);
      count[p] = (count[p] ?? 0) + 1;
    }
    const expected: Record<string, number> = { AB: 6 / 16, BC: 6 / 16, BB: 3 / 16, AA: 1 / 16 };
    expect(Object.keys(count).sort()).toEqual(Object.keys(expected).sort());
    for (const [k, p] of Object.entries(expected)) {
      expect(Math.abs(count[k] / n - p)).toBeLessThan(0.01);
    }
  });
});

describe('pairAt', () => {
  it('奇数文字目が軸ぷよ、偶数文字目が子ぷよ', () => {
    expect(pairAt('AABC', 1)).toEqual([1, 2]);
    expect(pairAt('AABC', 2)).toBeNull();
  });
});

describe('randomColorMap（FR-01）', () => {
  it('4色を1つずつ割り当てる', () => {
    const m = randomColorMap(seededRng(9));
    expect([...m].sort()).toEqual([0, 1, 2, 3]);
  });
});

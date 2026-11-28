import { describe, expect, it } from 'vitest';
import {
  allowedColorPairs,
  COLOR_PAIRS,
  formatColors,
  formatHaipuyo,
  pairFromColors,
  pairToColors,
  parseColorHaipuyo,
  type ColorMap,
} from './colors';
import { normalize } from '../core/haipuyo';

// A:赤 B:緑 C:黄 D:紫
const map: ColorMap = [0, 1, 2, 3];

describe('pairFromColors（FR-14）', () => {
  it('出ている色はその記号になる', () => {
    expect(pairFromColors('AB', 'GR', map)).toEqual({ pair: 'AB', colorMap: map });
    expect(pairFromColors('AB', 'rr', map)?.pair).toBe('AA');
  });

  it('まだ出ていない色には、次の記号を付けて色の割り当てを入れ替える', () => {
    // A・B しか出ていないところで紫を指定 → C を紫にする
    const r = pairFromColors('AB', 'PP', map)!;
    expect(r.pair).toBe('CC');
    expect(r.colorMap).toEqual([0, 1, 3, 2]);
  });

  it('新しい色を2つ指定すると、入力の順に C, D', () => {
    const r = pairFromColors('AB', 'PY', map)!;
    expect(r.pair).toBe('CD');
    expect(r.colorMap).toEqual([0, 1, 3, 2]); // C:紫 D:黄
  });

  it('出ている色と新しい色', () => {
    const r = pairFromColors('AA', 'YR', map)!;
    expect(r.pair).toBe('AB');
    expect(r.colorMap).toEqual([0, 2, 1, 3]); // B:黄
  });

  it('RGYP 以外や2文字でなければ null', () => {
    expect(pairFromColors('AB', 'RB', map)).toBeNull();
    expect(pairFromColors('AB', 'R', map)).toBeNull();
  });
});

describe('ドロップダウンの色の組み合わせ', () => {
  it('10通り', () => {
    expect(COLOR_PAIRS).toEqual(['RR', 'RG', 'RY', 'RP', 'GG', 'GY', 'GP', 'YY', 'YP', 'PP']);
  });

  it('ABCD のツモを RGYP にする', () => {
    const m: ColorMap = [3, 0, 2, 1]; // A:紫 B:赤 C:黄 D:緑
    expect(pairToColors('AB', m)).toBe('RP');
    expect(pairToColors('CC', m)).toBe('YY');
  });

  it('どの組み合わせを選んでも、ルールに合うツモになり、選んだ色で表示される', () => {
    for (const prefix of ['AA', 'AB', 'ABAC', 'ABCD']) {
      for (const cp of COLOR_PAIRS) {
        const r = pairFromColors(prefix, cp, map)!;
        expect(normalize(prefix + r.pair)).toBe(prefix + r.pair);
        expect(pairToColors(r.pair, r.colorMap)).toBe(cp);
      }
    }
  });
});

describe('色の固定（FR-14a）', () => {
  it('固定のときは、割り当てを変えずに表せる組み合わせだけ選べる', () => {
    const a = allowedColorPairs('AB', map, true); // 赤・緑だけ出ている
    expect(a).toContain('RY');
    expect(a).toContain('YP'); // 黄が先に出るので紫も出せる
    expect(a).toContain('YY');
    expect(a).not.toContain('PP');
    expect(a).not.toContain('RP');
    expect(allowedColorPairs('AB', map, false)).toHaveLength(10);
  });
});

describe('RGYP 表記', () => {
  it('配ぷよを RGYP で表す', () => {
    expect(formatColors('AABCDD', map)).toBe('RR GY PP');
    expect(formatColors('AABCDD', [3, 0, 2, 1])).toBe('PP RY GG');
  });

  it('RGYP の配ぷよを読み、入力どおりの色になる割り当てを返す', () => {
    const r = parseColorHaipuyo('pp ry gg')!;
    expect(r.haipuyo).toBe('AABCDD');
    expect(formatColors(r.haipuyo, r.colorMap)).toBe('PP RY GG');
  });

  it('ツモの中の順番は ABCD 表記に合わせて並べ替える', () => {
    const r = parseColorHaipuyo('RG GR')!;
    expect(r.haipuyo).toBe('ABAB');
  });

  it('RGYP 以外や奇数の文字数は null', () => {
    expect(parseColorHaipuyo('RA')).toBeNull();
    expect(parseColorHaipuyo('RGY')).toBeNull();
  });
});

describe('formatHaipuyo', () => {
  it('1手ごとに半角スペースで区切る', () => {
    expect(formatHaipuyo('AABCBD')).toBe('AA BC BD');
    expect(formatHaipuyo('')).toBe('');
  });
});

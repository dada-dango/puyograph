/**
 * 配ぷよの ABCD 表記と生成（requirements.md 4.1, FR-01〜07）
 *
 * 配ぷよは "AABCBD" のような文字列で持つ。2文字で1手。
 * 各手の1文字目が軸ぷよ、2文字目が子ぷよ。
 */
import type { Pair, Puyo, Rng } from './types';
import { randInt } from './random';

export const MAX_MOVES = 50;
export const LETTERS = 'ABCD';

export function puyoToLetter(p: Puyo): string {
  return LETTERS[p];
}

export function letterToPuyo(ch: string): Puyo {
  const i = LETTERS.indexOf(ch);
  if (i < 0) throw new Error(`ABCD 以外の文字: ${ch}`);
  return i as Puyo;
}

/** 配ぷよの手数（文字数 ÷ 2） */
export function moveCount(haipuyo: string): number {
  return Math.floor(haipuyo.length / 2);
}

/** index 手目（0 始まり）のツモ。範囲外なら null */
export function pairAt(haipuyo: string, index: number): Pair | null {
  if (index < 0 || index * 2 + 1 >= haipuyo.length) return null;
  return [letterToPuyo(haipuyo[index * 2]), letterToPuyo(haipuyo[index * 2 + 1])];
}

/** 使われている記号の種類数 */
export function usedLetterCount(haipuyo: string): number {
  return new Set(haipuyo).size;
}

/** ツモの中をアルファベット順に並べる（FR-02） */
function sortPairs(s: string): string {
  let out = '';
  for (let i = 0; i < s.length; i += 2) {
    const a = s[i];
    const b = s[i + 1];
    out += a <= b ? a + b : b + a;
  }
  return out;
}

/**
 * FR-07：ルールに合わない表記を自動で直す。
 * 左から読んで、出てきた順に A, B, C, D を付け直し、ツモの中をアルファベット順に並べる。
 * 例：BB → AA、ACAB → ABAC、CA → AB
 *
 * 小文字・空白は受け付ける。ABCD 以外の文字が入っているか、文字数が奇数のときは null。
 */
export function normalize(input: string): string | null {
  const s = input.toUpperCase().replace(/\s+/g, '');
  if (!/^[A-D]*$/.test(s) || s.length % 2 !== 0) return null;
  const relabel = new Map<string, string>();
  let out = '';
  for (const ch of s) {
    if (!relabel.has(ch)) relabel.set(ch, LETTERS[relabel.size]);
    out += relabel.get(ch);
  }
  return sortPairs(out);
}

/**
 * 正しい表記になっているか（FR-03 と FR-02 を守っているか）。
 * 直す必要がなければ true。
 */
export function isNormalized(haipuyo: string): boolean {
  return normalize(haipuyo) === haipuyo;
}

/**
 * ネクストの2文字入力を、それまでの配ぷよに合わせて直す（FR-14）。
 * prefix は正しい表記であること。直せないときは null。
 */
export function normalizeNext(prefix: string, input: string): string | null {
  const s = input.toUpperCase().replace(/\s+/g, '');
  if (s.length !== 2) return null;
  const all = normalize(prefix + s);
  return all === null ? null : all.slice(prefix.length);
}

/**
 * prefix の次の手として選べるツモの一覧（FR-03, FR-14）。
 * 例：prefix が "" なら [AA, AB]、"AB" なら [AA, AB, AC, BB, BC, CC, CD]
 */
export function candidatePairs(prefix: string): string[] {
  const set = new Set<string>();
  for (const x of LETTERS) {
    for (const y of LETTERS) {
      const next = normalizeNext(prefix, x + y);
      if (next !== null) set.add(next);
    }
  }
  return [...set].sort();
}

/**
 * prefix のあとをランダムに生成して、moves 手分の配ぷよにする（FR-04, FR-10, FR-11）。
 *
 * 1ぷよずつ生成する。4色から1つを完全ランダムに選び、
 * まだ出ていない色なら登場順に次の記号を付ける。
 * こうすると、実際に4色を完全ランダムに引いたときと同じ確率になる。
 *
 * prefix は正しい表記であること。prefix が moves 手より長いときは切り詰める。
 */
export function generate(prefix: string, rng: Rng, moves: number = MAX_MOVES): string {
  if (!isNormalized(prefix)) throw new Error(`正しい表記ではない配ぷよ: ${prefix}`);
  let out = prefix.slice(0, moves * 2);
  let used = usedLetterCount(out);
  const draw = (): string => {
    const r = randInt(rng, 4);
    // 出ている色（used 種類）はそれぞれ 1/4、まだ出ていない色はまとめて次の記号
    if (r < used) return LETTERS[r];
    return LETTERS[used++];
  };
  while (out.length < moves * 2) {
    const a = draw();
    const b = draw();
    out += a <= b ? a + b : b + a;
  }
  return out;
}

/**
 * 表示用に、A〜D へ色をランダムに割り当てる（FR-01, FR-06）。
 * 戻り値の [i] が記号 i の色番号（0:赤 1:緑 2:黄 3:紫）。
 */
export function randomColorMap(rng: Rng): [number, number, number, number] {
  const m: [number, number, number, number] = [0, 1, 2, 3];
  for (let i = 3; i > 0; i--) {
    const j = randInt(rng, i + 1);
    [m[i], m[j]] = [m[j], m[i]];
  }
  return m;
}

/** 色番号 0:赤 1:緑 2:黄 3:紫（FR-01） */
export const PUYO_COLORS = ['#e53935', '#43a047', '#fdd835', '#8e24aa'] as const;
export const COLOR_NAMES = ['赤', '緑', '黄', '紫'] as const;
/** ネクストの編集で使う色の文字（FR-14） */
export const COLOR_KEYS = 'RGYP';

/** 記号 → 色。colorMap[記号] が色番号 */
export type ColorMap = readonly [number, number, number, number];

export function puyoColor(colorMap: ColorMap, puyo: number): string {
  return PUYO_COLORS[colorMap[puyo]];
}

/**
 * 色の文字2つ（R:赤 G:緑 Y:黄 P:紫）を、いまの色の割り当てに従って ABCD 表記のツモに直す（FR-14）。
 * prefix はネクストより前の配ぷよ。
 *
 * まだ出ていない色を指定したときは、その色に登場順で次の記号を付ける。
 * そのため、まだ使っていない記号どうしで色の割り当てを入れ替えることがある（画面に出ている色は変わらない）。
 * 入力がおかしいときは null。
 */
export function pairFromColors(
  prefix: string,
  input: string,
  colorMap: ColorMap,
): { pair: string; colorMap: ColorMap } | null {
  const s = input.toUpperCase().replace(/\s+/g, '');
  if (!/^[RGYP]{2}$/.test(s)) return null;
  const map = [...colorMap] as [number, number, number, number];
  let nextLetter = new Set(prefix).size;
  const letters: number[] = [];
  for (const ch of s) {
    const color = COLOR_KEYS.indexOf(ch);
    let l = map.indexOf(color);
    if (l >= nextLetter) {
      [map[l], map[nextLetter]] = [map[nextLetter], map[l]];
      l = nextLetter++;
    }
    letters.push(l);
  }
  letters.sort();
  return { pair: letters.map((l) => 'ABCD'[l]).join(''), colorMap: map };
}

/** 色の組み合わせ10通り（RR, RG, RY, RP, GG, …, PP） */
export const COLOR_PAIRS: string[] = [...COLOR_KEYS].flatMap((a, i) =>
  [...COLOR_KEYS].slice(i).map((b) => a + b),
);

/** ABCD 表記のツモを、いまの色の割り当てで RGYP の2文字にする（RGYP の順に並べる） */
export function pairToColors(pair: string, colorMap: ColorMap): string {
  const cs = [...pair].map((ch) => colorMap['ABCD'.indexOf(ch)]).sort();
  return cs.map((c) => COLOR_KEYS[c]).join('');
}

/** 色の割り当てを固定するときの初期値（A＝赤、B＝緑、C＝黄、D＝紫） */
export const DEFAULT_FIXED_MAP: ColorMap = [0, 1, 2, 3];

export function sameColorMap(a: ColorMap, b: ColorMap): boolean {
  return a.every((c, i) => c === b[i]);
}

/**
 * ネクスト・操作中のツモの編集で選べる色の組み合わせ（FR-14, FR-14a）。
 * 色の割り当てを固定しているときは、割り当てを変えずに表せる組み合わせだけ
 * （赤・緑しか出ていなければ、新しい色は黄だけ。PP は出せないが YP は出せる）。
 */
export function allowedColorPairs(prefix: string, colorMap: ColorMap, fixed: boolean): string[] {
  return COLOR_PAIRS.filter((cp) => {
    const r = pairFromColors(prefix, cp, colorMap);
    return r !== null && (!fixed || sameColorMap(r.colorMap, colorMap));
  });
}

/** 配ぷよを RGYP 表記にする（1手ごとに半角スペースで区切る。ツモの中の順番は ABCD 表記と同じ） */
export function formatColors(haipuyo: string, colorMap: ColorMap): string {
  const s = [...haipuyo].map((ch) => COLOR_KEYS[colorMap['ABCD'.indexOf(ch)]]).join('');
  return formatHaipuyo(s);
}

/**
 * RGYP 表記の配ぷよを読む（FR-11）。出てきた順に A, B, C, D を付け、
 * 入力したとおりの色で表示されるように色の割り当ても返す。RGYP 以外が入っていれば null
 */
export function parseColorHaipuyo(input: string): { haipuyo: string; colorMap: ColorMap } | null {
  const s = input.toUpperCase().replace(/\s+/g, '');
  if (s === '' || !/^[RGYP]*$/.test(s) || s.length % 2 !== 0) return null;
  const letterOfColor = new Map<number, number>();
  let letters = '';
  for (const ch of s) {
    const color = COLOR_KEYS.indexOf(ch);
    if (!letterOfColor.has(color)) letterOfColor.set(color, letterOfColor.size);
    letters += 'ABCD'[letterOfColor.get(color)!];
  }
  // まだ出ていない記号には、残りの色を順に割り当てる
  const map = [-1, -1, -1, -1];
  for (const [color, letter] of letterOfColor) map[letter] = color;
  const rest = [0, 1, 2, 3].filter((c) => !letterOfColor.has(c));
  for (let l = 0; l < 4; l++) if (map[l] < 0) map[l] = rest.shift()!;
  // ツモの中の並べ替え（FR-02）
  let haipuyo = '';
  for (let i = 0; i < letters.length; i += 2) {
    const a = letters[i];
    const b = letters[i + 1];
    haipuyo += a <= b ? a + b : b + a;
  }
  return { haipuyo, colorMap: map as unknown as ColorMap };
}

/** 配ぷよを1手ごとに半角スペースで区切る */
export function formatHaipuyo(haipuyo: string): string {
  return haipuyo.match(/../g)?.join(' ') ?? '';
}

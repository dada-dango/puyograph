/**
 * とこぷよの進行とプレイ履歴（requirements.md FR-10〜19, FR-24）
 *
 * 状態は書き換えず、操作のたびに新しい状態を返す。
 *
 * - プレイ履歴は1本道。戻ってから別の手を置くと、先の履歴は上書きされる（FR-15）
 * - 履歴をリセットするのは、新しく始めたときと局面を復元したときだけ（FR-18）
 * - ネクストを編集したときは、現在の手までの履歴を残し、先の履歴だけ消す（FR-19）
 */
import type { Pair, Rng } from './types';
import { candidatePairs, generate, isNormalized, MAX_MOVES, moveCount, normalize, pairAt } from './haipuyo';
import { emptyField, type Field } from './field';
import { place as placeTsumo, type TsumoPos } from './tsumo';
import { resolveChains, type ChainResult } from './chain';
import { ojamaFromPoints } from './score';

export interface MoveRecord {
  pos: TsumoPos;
  pair: Pair;
  /** 置いた直後の盤面（連鎖の前） */
  placed: Field;
  vanished: number;
  result: ChainResult;
}

export interface GameState {
  /** 50手分の配ぷよ（ABCD 表記） */
  readonly haipuyo: string;
  /** 履歴の始まり。新規なら 0 手目の空の盤面、復元ならその局面 */
  readonly base: { readonly move: number; readonly field: Field };
  /** base から先の手。cursor より先は「1手進む」で戻れる手 */
  readonly history: readonly MoveRecord[];
  /** history のうち、いま反映されている手の数 */
  readonly cursor: number;
}

/**
 * 新しくとこぷよを始める（FR-10, FR-11）。
 * prefix は指定した最初の n 手（正しい表記であること。normalize で直してから渡す）。
 */
export function newGame(rng: Rng, prefix = ''): GameState {
  return {
    haipuyo: generate(prefix, rng),
    base: { move: 0, field: emptyField() },
    history: [],
    cursor: 0,
  };
}

/** 保存した局面から始める（FR-24）。ネクスト以降はランダムに生成する */
export function restoreGame(haipuyo: string, field: Field, rng: Rng): GameState {
  if (!isNormalized(haipuyo)) throw new Error(`正しい表記ではない配ぷよ: ${haipuyo}`);
  const move = Math.min(moveCount(haipuyo), MAX_MOVES);
  return {
    haipuyo: generate(haipuyo.slice(0, move * 2), rng),
    base: { move, field: [...field] },
    history: [],
    cursor: 0,
  };
}

/** 置いた手の数 */
export function currentMove(s: GameState): number {
  return s.base.move + s.cursor;
}

export function currentField(s: GameState): Field {
  return s.cursor === 0 ? s.base.field : s.history[s.cursor - 1].result.final;
}

/** 現在までの配ぷよ（局面の P_k） */
export function currentHaipuyo(s: GameState): string {
  return s.haipuyo.slice(0, currentMove(s) * 2);
}

/** index 手目（0 始まり）のツモの表記。50手を超えるなら null */
function pairTextAt(s: GameState, index: number): string | null {
  return index >= MAX_MOVES ? null : s.haipuyo.slice(index * 2, index * 2 + 2);
}

/** 操作中のツモ（いま置くツモ）。50手目を置いたあとは null */
export function currentPair(s: GameState): Pair | null {
  const k = currentMove(s);
  return k >= MAX_MOVES ? null : pairAt(s.haipuyo, k);
}

export function currentPairText(s: GameState): string | null {
  return pairTextAt(s, currentMove(s));
}

/** ネクスト（操作中のツモの1つ先）。50手目を操作しているときと、そのあとは null */
export function nextPair(s: GameState): Pair | null {
  const k = currentMove(s) + 1;
  return k >= MAX_MOVES ? null : pairAt(s.haipuyo, k);
}

export function nextPairText(s: GameState): string | null {
  return pairTextAt(s, currentMove(s) + 1);
}

export function canPlace(s: GameState): boolean {
  return currentPair(s) !== null;
}

/** 操作中のツモを置いて連鎖を最後まで進める。置けないときは同じ状態を返す */
export function placeCurrent(s: GameState, pos: TsumoPos): GameState {
  const pair = currentPair(s);
  if (pair === null) return s;
  const { field: placed, vanished } = placeTsumo(currentField(s), pair, pos);
  const record: MoveRecord = { pos, pair, placed, vanished, result: resolveChains(placed) };
  return {
    ...s,
    history: [...s.history.slice(0, s.cursor), record],
    cursor: s.cursor + 1,
  };
}

/** プレイ履歴の1本道の上の局面 */
export interface LinePosition {
  /** この局面にいるときの cursor */
  cursor: number;
  move: number;
  haipuyo: string;
  field: Field;
  /** ひとつ前の局面からの手（履歴の始まりの局面にはない） */
  pos?: TsumoPos;
}

/** プレイ履歴の始まりから最後まで（1手進むで行ける先も含む）の局面 */
export function playLine(s: GameState): LinePosition[] {
  const line: LinePosition[] = [
    {
      cursor: 0,
      move: s.base.move,
      haipuyo: s.haipuyo.slice(0, s.base.move * 2),
      field: s.base.field,
    },
  ];
  s.history.forEach((rec, i) => {
    const move = s.base.move + i + 1;
    line.push({
      cursor: i + 1,
      move,
      haipuyo: s.haipuyo.slice(0, move * 2),
      field: rec.result.final,
      pos: rec.pos,
    });
  });
  return line;
}

/** プレイ履歴の中の局面へ移る（戻る・進むをまとめて行う） */
export function jumpTo(s: GameState, cursor: number): GameState {
  if (cursor < 0 || cursor > s.history.length) return s;
  return { ...s, cursor };
}

export function canUndo(s: GameState): boolean {
  return s.cursor > 0;
}

export function canRedo(s: GameState): boolean {
  return s.cursor < s.history.length;
}

/** 1手戻る */
export function undo(s: GameState): GameState {
  return canUndo(s) ? { ...s, cursor: s.cursor - 1 } : s;
}

/** 1手進む */
export function redo(s: GameState): GameState {
  return canRedo(s) ? { ...s, cursor: s.cursor + 1 } : s;
}

/** ネクストより前の配ぷよ（現在までの配ぷよ＋操作中のツモ）。ネクストがなければ null */
export function prefixBeforeNext(s: GameState): string | null {
  return nextPairText(s) === null ? null : s.haipuyo.slice(0, (currentMove(s) + 1) * 2);
}

/** ネクストとして選べる候補（FR-14） */
export function nextCandidates(s: GameState): string[] {
  const prefix = prefixBeforeNext(s);
  return prefix === null ? [] : candidatePairs(prefix);
}

/**
 * index 手目（0 始まり）から先のツモを pairs（2文字または4文字）に差し替える（FR-14, FR-14a, FR-19）。
 * 差し替えられるのは、操作中のツモ（index = 現在の手数）とネクスト（index = 現在の手数 + 1）。
 * 差し替えなかった先のツモ（ネクネク以降）は作り直さず、表記のルール（FR-03）に合うよう付け直すだけにする。
 * 1手進むで行ける先の履歴は消す。
 */
export function editPairsAt(s: GameState, index: number, pairs: string): GameState {
  const k = currentMove(s);
  if (index < k || index > k + 1 || pairs.length % 2 !== 0 || pairs.length === 0) {
    throw new Error(`編集できない位置: ${index}`);
  }
  if (index + pairs.length / 2 > MAX_MOVES) throw new Error('50手を超えている');
  const prefix = s.haipuyo.slice(0, index * 2);
  if (normalize(prefix + pairs) !== prefix + pairs) throw new Error(`ルールに合わないツモ: ${pairs}`);
  const rest = s.haipuyo.slice(index * 2 + pairs.length);
  return {
    ...s,
    haipuyo: normalize(prefix + pairs + rest)!,
    history: s.history.slice(0, s.cursor),
  };
}

/** ネクストを編集する（FR-14）。pair は候補（nextCandidates）のどれか */
export function editNext(s: GameState, pair: string): GameState {
  const prefix = prefixBeforeNext(s);
  if (prefix === null || !candidatePairs(prefix).includes(pair)) {
    throw new Error(`ネクストにできないツモ: ${pair}`);
  }
  return editPairsAt(s, currentMove(s) + 1, pair);
}

/**
 * 同じ配ぷよで最初からやり直す（Ctrl の設定。FR-12b）。
 * 0手目に戻る。新しく始めた配ぷよなら履歴は残し（N で進める）、
 * 保存した局面から始めていたなら、同じ配ぷよの0手目から始め直す（履歴はリセット）。
 */
export function restartSame(s: GameState): GameState {
  if (s.base.move === 0) return jumpTo(s, 0);
  return { haipuyo: s.haipuyo, base: { move: 0, field: emptyField() }, history: [], cursor: 0 };
}

export interface Stats {
  /** その手の連鎖数・点数・おじゃまぷよ数（まだ置いていなければ 0） */
  lastChains: number;
  lastPoints: number;
  lastOjama: number;
  /** 累計（履歴の始まりから） */
  totalPoints: number;
  totalOjama: number;
}

export interface FiredChain {
  /** 何手目に置いて発火したか */
  move: number;
  /** 連鎖1段ごとの点数と、その段で増えたおじゃまぷよ数（余りの持ち越しを含む） */
  steps: { chain: number; points: number; ojama: number }[];
  points: number;
  ojama: number;
}

/** 最後に発火した連鎖（FR-17）。まだ連鎖していなければ null */
export function lastFiredChain(s: GameState): FiredChain | null {
  let i = s.cursor - 1;
  while (i >= 0 && s.history[i].result.chains === 0) i--;
  if (i < 0) return null;
  let cum = 0;
  for (let j = 0; j < i; j++) cum += s.history[j].result.points;
  const start = cum;
  const steps = s.history[i].result.steps.map((st) => {
    const prev = cum;
    cum += st.points;
    return { chain: st.chain, points: st.points, ojama: ojamaFromPoints(cum) - ojamaFromPoints(prev) };
  });
  return {
    move: s.base.move + i + 1,
    steps,
    points: cum - start,
    ojama: ojamaFromPoints(cum) - ojamaFromPoints(start),
  };
}

/** 連鎖数・点数・おじゃまぷよ数（FR-17, 3.3） */
export function stats(s: GameState): Stats {
  let total = 0;
  for (let i = 0; i < s.cursor; i++) total += s.history[i].result.points;
  const last = s.cursor > 0 ? s.history[s.cursor - 1].result : null;
  const lastPoints = last?.points ?? 0;
  return {
    lastChains: last?.chains ?? 0,
    lastPoints,
    lastOjama: ojamaFromPoints(total) - ojamaFromPoints(total - lastPoints),
    totalPoints: total,
    totalOjama: ojamaFromPoints(total),
  };
}

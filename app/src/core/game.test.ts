import { describe, expect, it } from 'vitest';
import {
  canPlace,
  canRedo,
  canUndo,
  currentField,
  currentHaipuyo,
  currentMove,
  currentPairText,
  editNext,
  editPairsAt,
  restartSame,
  lastFiredChain,
  newGame,
  nextCandidates,
  nextPairText,
  placeCurrent,
  redo,
  restoreGame,
  stats,
  undo,
  type GameState,
} from './game';
import { fieldFromRows, fieldToRows, isEmptyField } from './field';
import { INITIAL_POS } from './tsumo';
import { generate, isNormalized, MAX_MOVES, normalize } from './haipuyo';
import { seededRng } from './random';

const rng = seededRng(2026);

describe('新しく始める（FR-10, FR-11）', () => {
  it('50手分の配ぷよで、0手目から始まる', () => {
    const s = newGame(rng);
    expect(s.haipuyo).toHaveLength(100);
    expect(currentMove(s)).toBe(0);
    expect(['AA', 'AB']).toContain(currentPairText(s));
    expect(nextPairText(s)).toBe(s.haipuyo.slice(2, 4));
    expect(isEmptyField(currentField(s))).toBe(true);
  });

  it('最初の手を指定できる', () => {
    const s = newGame(rng, 'AABCBD');
    expect(s.haipuyo.startsWith('AABCBD')).toBe(true);
    expect(currentPairText(s)).toBe('AA');
    expect(nextPairText(s)).toBe('BC');
  });
});

describe('置く・戻る・進む（FR-15）', () => {
  it('置くと手数が進み、戻ると前の盤面になる', () => {
    let s = newGame(rng);
    s = placeCurrent(s, INITIAL_POS);
    s = placeCurrent(s, { col: 0, rot: 1 });
    expect(currentMove(s)).toBe(2);
    expect(currentHaipuyo(s)).toBe(s.haipuyo.slice(0, 4));
    const after2 = currentField(s);

    s = undo(s);
    expect(currentMove(s)).toBe(1);
    expect(canRedo(s)).toBe(true);

    s = redo(s);
    expect(currentField(s)).toEqual(after2);
  });

  it('戻ってから別の手を置くと、先の履歴は上書きされる', () => {
    let s = newGame(rng);
    s = placeCurrent(s, INITIAL_POS);
    s = placeCurrent(s, INITIAL_POS);
    s = placeCurrent(s, INITIAL_POS);
    s = undo(undo(s));
    s = placeCurrent(s, { col: 5, rot: 0 });
    expect(currentMove(s)).toBe(2);
    expect(canRedo(s)).toBe(false);
    expect(s.history).toHaveLength(2);
  });

  it('0手目では戻れない', () => {
    const s = newGame(rng);
    expect(canUndo(s)).toBe(false);
    expect(undo(s)).toBe(s);
  });
});

describe('50手の上限（3.1）', () => {
  it('50手目を操作しているときはネクストがない', () => {
    let s = newGame(rng);
    for (let i = 0; i < MAX_MOVES - 1; i++) s = placeCurrent(s, { col: i % 6, rot: 0 });
    expect(currentMove(s)).toBe(49);
    expect(canPlace(s)).toBe(true);
    expect(nextPairText(s)).toBeNull();
    expect(nextCandidates(s)).toEqual([]);
    expect(() => editNext(s, 'AA')).toThrow();
  });

  it('50手目のあとはそれ以上置けない。戻ることはできる', () => {
    let s = newGame(rng);
    for (let i = 0; i < MAX_MOVES; i++) s = placeCurrent(s, { col: i % 6, rot: 0 });
    expect(currentMove(s)).toBe(50);
    expect(canPlace(s)).toBe(false);
    expect(currentPairText(s)).toBeNull();
    expect(placeCurrent(s, INITIAL_POS)).toBe(s);
    expect(currentMove(undo(s))).toBe(49);
  });
});

describe('ネクストの編集（FR-14, FR-19）', () => {
  it('ネクスト（1つ先）を変え、操作中のツモと履歴は残し、先の履歴だけ消す', () => {
    let s = newGame(rng, 'AB');
    s = placeCurrent(s, INITIAL_POS);
    s = placeCurrent(s, INITIAL_POS);
    s = undo(s);
    const before = currentHaipuyo(s);
    const current = currentPairText(s);
    const cands = nextCandidates(s);
    s = editNext(s, cands[cands.length - 1]);
    expect(nextPairText(s)).toBe(cands[cands.length - 1]);
    expect(currentHaipuyo(s)).toBe(before);
    expect(currentPairText(s)).toBe(current);
    expect(s.haipuyo).toHaveLength(100);
    expect(canRedo(s)).toBe(false);
    expect(canUndo(s)).toBe(true);
  });

  it('候補は操作中のツモまでに出た記号で決まる', () => {
    const s = newGame(rng, 'AAAA');
    expect(nextCandidates(s)).toEqual(['AA', 'AB', 'BB', 'BC']);
  });

  it('候補にないツモにはできない', () => {
    const s = newGame(rng, 'AAAA');
    expect(() => editNext(s, 'CD')).toThrow();
  });

  it('ネクネク以降は作り直さず、ルールに合うよう付け直すだけ', () => {
    // 0手目。操作中 AB、ネクスト CD、ネクネク以降 CC DD …
    const s = newGame(rng, 'ABCDCCDD');
    // ネクストを AA に → C・D はネクネクで初めて出るので、記号はそのまま
    const t = editNext(s, 'AA');
    expect(t.haipuyo.slice(0, 8)).toBe('ABAACCDD');
    expect(t.haipuyo.slice(8)).toBe(s.haipuyo.slice(8));
    // 操作中のツモを AA に → B がまだ出ていないので、ネクスト以降の記号を登場順に付け直す（C→B、D→C）
    const u = editPairsAt(s, 0, 'AA');
    expect(u.haipuyo.slice(0, 8)).toBe('AABCBBCC');
    expect(u.haipuyo).toHaveLength(100);
    expect(isNormalized(u.haipuyo)).toBe(true);
    expect(normalize(u.haipuyo)).toBe(u.haipuyo);
  });

  it('操作中のツモとネクストをまとめて差し替えられる', () => {
    let s = newGame(rng, 'ABAB');
    s = placeCurrent(s, INITIAL_POS);
    const t = editPairsAt(s, 1, 'CCAB');
    expect(currentPairText(t)).toBe('CC');
    expect(nextPairText(t)).toBe('AB');
    expect(() => editPairsAt(s, 0, 'AA')).toThrow(); // 置いた手は変えられない
    expect(() => editPairsAt(s, 1, 'DD')).toThrow(); // ルールに合わない
  });
});

describe('同じ配ぷよでやり直す（Ctrl の設定）', () => {
  it('新しく始めた配ぷよなら0手目に戻り、履歴は残る', () => {
    let s = newGame(rng);
    s = placeCurrent(s, INITIAL_POS);
    s = placeCurrent(s, INITIAL_POS);
    const t = restartSame(s);
    expect(currentMove(t)).toBe(0);
    expect(t.haipuyo).toBe(s.haipuyo);
    expect(canRedo(t)).toBe(true);
  });

  it('保存した局面から始めていても、同じ配ぷよの0手目に戻る', () => {
    const s = restoreGame('AAAB', fieldFromRows(['A.....', 'AB....']), rng);
    const t = restartSame(s);
    expect(currentMove(t)).toBe(0);
    expect(t.haipuyo).toBe(s.haipuyo);
    expect(isEmptyField(currentField(t))).toBe(true);
  });
});

describe('局面の復元（FR-24）', () => {
  it('その局面の手数・盤面から始まり、戻れない', () => {
    const field = fieldFromRows(['A.....', 'AB....']);
    const s = restoreGame('AAAB', field, rng);
    expect(currentMove(s)).toBe(2);
    expect(s.haipuyo.startsWith('AAAB')).toBe(true);
    expect(s.haipuyo).toHaveLength(100);
    expect(fieldToRows(currentField(s))).toEqual(['A.....', 'AB....']);
    expect(canUndo(s)).toBe(false);
  });
});

describe('点数とおじゃまぷよの表示（FR-17）', () => {
  it('その手の値と累計。おじゃまぷよの余りは持ち越す', () => {
    // 1手置いた局面。列0 と 列3 に A が2個ずつ。2・3手目を AA にして縦に置くと 40点ずつ
    let s: GameState = {
      haipuyo: generate('ABAAAA', rng),
      base: { move: 1, field: fieldFromRows(['A..A..', 'A..A..']) },
      history: [],
      cursor: 0,
    };
    s = placeCurrent(s, { col: 0, rot: 0 });
    expect(stats(s)).toEqual({
      lastChains: 1,
      lastPoints: 40,
      lastOjama: 0,
      totalPoints: 40,
      totalOjama: 0,
    });

    s = placeCurrent(s, { col: 3, rot: 0 });
    expect(stats(s)).toEqual({
      lastChains: 1,
      lastPoints: 40,
      lastOjama: 1, // 累計 80点 → 1個。前の手の余り 40点を持ち越した
      totalPoints: 80,
      totalOjama: 1,
    });

    // 連鎖しない手は 0
    s = placeCurrent(s, { col: 5, rot: 0 });
    expect(stats(s).lastPoints).toBe(0);
    expect(stats(s).lastOjama).toBe(0);
    expect(stats(s).totalPoints).toBe(80);

    // 最後に発火した連鎖は3手目（連鎖しなかった4手目は飛ばす）
    expect(lastFiredChain(s)).toEqual({
      move: 3,
      steps: [{ chain: 1, points: 40, ojama: 1 }],
      points: 40,
      ojama: 1,
    });
  });

  it('連鎖していなければ null', () => {
    expect(lastFiredChain(newGame(rng))).toBeNull();
  });

  it('連鎖ごとの点数とおじゃまぷよ', () => {
    // 2連鎖（40点 + 320点）。おじゃまは 0個 → 累計360点で5個
    let s: GameState = {
      haipuyo: generate('ABAB', rng),
      base: { move: 1, field: fieldFromRows(['A.....', 'A.....', 'ABBB..']) },
      history: [],
      cursor: 0,
    };
    s = placeCurrent(s, { col: 0, rot: 0 }); // A を下、B を上に置く → 2連鎖
    expect(lastFiredChain(s)).toEqual({
      move: 2,
      steps: [
        { chain: 1, points: 40, ojama: 0 },
        { chain: 2, points: 320, ojama: 5 },
      ],
      points: 360,
      ojama: 5,
    });
  });
});

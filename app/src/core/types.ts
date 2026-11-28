/** ぷよの記号。0〜3 が ABCD 表記の A〜D に対応する（requirements.md 2章） */
export type Puyo = 0 | 1 | 2 | 3;

/** 盤面の1マス。null は空き */
export type Cell = Puyo | null;

/** 乱数。0 以上 1 未満を返す（Math.random と同じ） */
export type Rng = () => number;

/** ツモの [軸ぷよ, 子ぷよ] */
export type Pair = readonly [Puyo, Puyo];

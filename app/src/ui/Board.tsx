/**
 * 盤面（SVG）。上の2段はツモを動かす場所、その下が 6列×13段 のフィールド。
 */
import type { Pair } from '../core/types';
import { COLS, ROWS, cellIndex, type Field } from '../core/field';
import { childCol, landing, type TsumoPos } from '../core/tsumo';
import { puyoColor, type ColorMap } from './colors';

const CELL = 34;
const GAP = 2;
const STEP = CELL + GAP;
const PAD = 2;
const OP_ROWS = 2;
const R = CELL / 2 - 1;

export const BOARD_WIDTH = PAD * 2 + COLS * STEP - GAP;
export const BOARD_HEIGHT = PAD * 2 + (OP_ROWS + ROWS) * STEP - GAP + 6;

/** フィールドの段（0 が1段目）の上端の y */
function fieldY(row: number): number {
  return PAD + OP_ROWS * STEP + 6 + (ROWS - 1 - row) * STEP;
}

/** ツモを動かす場所の段（0 が下、1 が上）の上端の y */
function opY(level: number): number {
  return PAD + (OP_ROWS - 1 - level) * STEP;
}

function colX(col: number): number {
  return PAD + col * STEP;
}

interface Props {
  field: Field;
  colorMap: ColorMap;
  /** 操作中のツモ。null なら出さない（連鎖中・50手目のあと） */
  tsumo: { pair: Pair; pos: TsumoPos } | null;
  /** 消えるところのマス番号（連鎖アニメーション中） */
  clearing?: readonly number[];
  /** 盤面の上に出す文字（「2連鎖」など） */
  banner?: string;
  /** 止めているか。消えるぷよの点滅も止める */
  paused?: boolean;
}

export function Board({ field, colorMap, tsumo, clearing, banner, paused }: Props) {
  const clearSet = new Set(clearing ?? []);
  const cells = [];
  for (let row = 0; row < ROWS; row++) {
    for (let col = 0; col < COLS; col++) {
      cells.push(
        <rect
          key={`bg${col}-${row}`}
          x={colX(col)}
          y={fieldY(row)}
          width={CELL}
          height={CELL}
          rx={3}
          fill={row === ROWS - 1 ? '#e1e4e8' : '#f7f8f9'}
        />,
      );
    }
  }

  const puyos = [];
  for (let row = 0; row < ROWS; row++) {
    for (let col = 0; col < COLS; col++) {
      const i = cellIndex(col, row);
      const p = field[i];
      if (p === null) continue;
      puyos.push(
        <circle
          key={`p${i}`}
          className={clearSet.has(i) ? 'clearing' : undefined}
          cx={colX(col) + CELL / 2}
          cy={fieldY(row) + CELL / 2}
          r={R}
          fill={puyoColor(colorMap, p)}
        />,
      );
    }
  }

  const tsumoParts = [];
  if (tsumo) {
    const { pair, pos } = tsumo;
    const [axis, child] = pair;
    const cc = childCol(pos);
    const axisLevel = pos.rot === 2 ? 1 : 0;
    const childLevel = pos.rot === 0 ? 1 : 0;
    // 置いたときに止まる位置（予告）
    landing(field, pair, pos).forEach((l, i) => {
      if (l.row >= ROWS) return;
      tsumoParts.push(
        <circle
          key={`ghost${i}`}
          cx={colX(l.col) + CELL / 2}
          cy={fieldY(l.row) + CELL / 2}
          r={7}
          fill={puyoColor(colorMap, l.puyo)}
          opacity={0.75}
        />,
      );
    });
    tsumoParts.push(
      <circle
        key="child"
        cx={colX(cc) + CELL / 2}
        cy={opY(childLevel) + CELL / 2}
        r={R}
        fill={puyoColor(colorMap, child)}
      />,
      <circle
        key="axis"
        cx={colX(pos.col) + CELL / 2}
        cy={opY(axisLevel) + CELL / 2}
        r={R}
        fill={puyoColor(colorMap, axis)}
        stroke="#fff"
        strokeWidth={3}
      />,
      <circle
        key="axis-ring"
        cx={colX(pos.col) + CELL / 2}
        cy={opY(axisLevel) + CELL / 2}
        r={R + 1}
        fill="none"
        stroke="#555"
        strokeWidth={1}
      />,
    );
  }

  return (
    <svg
      className={paused ? 'board paused' : 'board'}
      width={BOARD_WIDTH}
      height={BOARD_HEIGHT}
      viewBox={`0 0 ${BOARD_WIDTH} ${BOARD_HEIGHT}`}
      role="img"
      aria-label="盤面"
    >
      <rect
        x={0}
        y={fieldY(ROWS - 1) - PAD}
        width={BOARD_WIDTH}
        height={ROWS * STEP - GAP + PAD * 2}
        fill="#c9ced4"
        rx={3}
      />
      {cells}
      {puyos}
      {tsumoParts}
      {banner && (
        <text
          x={BOARD_WIDTH / 2}
          y={fieldY(7)}
          textAnchor="middle"
          fontSize={30}
          fontWeight="bold"
          fill="#2f3640"
          stroke="#fff"
          strokeWidth={5}
          paintOrder="stroke"
        >
          {banner}
        </text>
      )}
    </svg>
  );
}

/** ツモ1つを縦に表示する（上：子ぷよ、下：軸ぷよ） */
export function PairView({ pair, colorMap }: { pair: Pair | null; colorMap: ColorMap }) {
  const w = CELL + PAD * 2;
  const h = CELL * 2 + GAP + PAD * 2;
  return (
    <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} role="img" aria-label="ネクスト">
      <rect x={0} y={0} width={w} height={h} rx={3} fill="#c9ced4" />
      <rect x={PAD} y={PAD} width={CELL} height={CELL * 2 + GAP} fill="#f7f8f9" />
      {pair && (
        <>
          <circle cx={w / 2} cy={PAD + CELL / 2} r={R} fill={puyoColor(colorMap, pair[1])} />
          <circle cx={w / 2} cy={PAD + STEP + CELL / 2} r={R} fill={puyoColor(colorMap, pair[0])} />
        </>
      )}
    </svg>
  );
}

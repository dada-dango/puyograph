/** 小さな盤面（SVG の中に置く部品）。グラフのノードに使う */
import { COLS, ROWS, cellIndex, type Field } from '../core/field';
import { puyoColor, type ColorMap } from './colors';

export const MINI_CELL = 8;
export const MINI_WIDTH = COLS * MINI_CELL;
export const MINI_HEIGHT = ROWS * MINI_CELL;

export function MiniBoard({ x, y, field, colorMap }: { x: number; y: number; field: Field; colorMap: ColorMap }) {
  const puyos = [];
  for (let row = 0; row < ROWS; row++) {
    for (let col = 0; col < COLS; col++) {
      const p = field[cellIndex(col, row)];
      if (p === null) continue;
      puyos.push(
        <circle
          key={`${col}-${row}`}
          cx={x + col * MINI_CELL + MINI_CELL / 2}
          cy={y + (ROWS - 1 - row) * MINI_CELL + MINI_CELL / 2}
          r={3.5}
          fill={puyoColor(colorMap, p)}
        />,
      );
    }
  }
  return (
    <g>
      <rect x={x} y={y} width={MINI_WIDTH} height={MINI_HEIGHT} fill="#f7f8f9" stroke="#c9ced4" />
      <rect x={x} y={y} width={MINI_WIDTH} height={MINI_CELL} fill="#e1e4e8" />
      {puyos}
    </g>
  );
}

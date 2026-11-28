/**
 * 盤面を画像（PNG）にして保存する（FR-60）。
 * ブラウザの中で canvas に描いてダウンロードさせるだけなので、サーバーは要らない。
 */
import { COLS, ROWS, cellIndex, type Field } from '../core/field';
import { puyoColor, type ColorMap } from './colors';

const CELL = 32;
const GAP = 2;
const PAD = 4;

export function renderFieldPng(field: Field, colorMap: ColorMap): Promise<Blob> {
  const canvas = document.createElement('canvas');
  canvas.width = PAD * 2 + COLS * (CELL + GAP) - GAP;
  canvas.height = PAD * 2 + ROWS * (CELL + GAP) - GAP;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#c9ced4';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  for (let row = 0; row < ROWS; row++) {
    for (let col = 0; col < COLS; col++) {
      const x = PAD + col * (CELL + GAP);
      const y = PAD + (ROWS - 1 - row) * (CELL + GAP);
      // 13段目は色を変える（消えない段）
      ctx.fillStyle = row === ROWS - 1 ? '#e1e4e8' : '#f7f8f9';
      ctx.fillRect(x, y, CELL, CELL);
      const p = field[cellIndex(col, row)];
      if (p === null) continue;
      ctx.beginPath();
      ctx.arc(x + CELL / 2, y + CELL / 2, CELL / 2 - 1, 0, Math.PI * 2);
      ctx.fillStyle = puyoColor(colorMap, p);
      ctx.fill();
    }
  }
  return new Promise((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('画像を作れませんでした'))), 'image/png'),
  );
}

/** ファイルとしてダウンロードさせる */
export function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** ファイル名に使えない文字を除く */
function safeName(s: string): string {
  return s.replace(/[\\/:*?"<>|\s]+/g, '_').slice(0, 120) || 'board';
}

export async function saveFieldImage(field: Field, colorMap: ColorMap, name: string): Promise<void> {
  downloadBlob(await renderFieldPng(field, colorMap), `${safeName(name)}.png`);
}

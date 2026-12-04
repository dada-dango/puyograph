/**
 * 設定（FR-12a ほか）。ブラウザの localStorage に保存する（requirements.md 6.3）
 * 使えない環境（プライベートウィンドウなど）でも動くよう、失敗は無視する。
 */
import { DEFAULT_FIXED_MAP, type ColorMap } from './colors';

const PREFIX = 'puyo-kousatsu.';

function read(key: string): string | null {
  try {
    return localStorage.getItem(PREFIX + key);
  } catch {
    return null;
  }
}

function write(key: string, value: string): void {
  try {
    localStorage.setItem(PREFIX + key, value);
  } catch {
    // 保存できなくても、開いている間は設定が効く
  }
}

/** Ctrl を押したときの動き（FR-12b） */
export type CtrlAction = 'new' | 'restart';
/** 色の割り当て（FR-01a） */
export type ColorMode = 'random' | 'fixed';

/** グラフの向き（FR-40）。縦＝上から下、横＝左から右 */
export type GraphDirection = 'vertical' | 'horizontal';

/** グラフの背景色の初期値と、選びやすいように並べる色 */
export const DEFAULT_GRAPH_BG = '#ffffff';
/** 以前の初期値（白とほぼ同じなので選択肢から外した。保存されていたら白として扱う） */
const OLD_DEFAULT_GRAPH_BG = '#fbfcfd';
export const GRAPH_BG_PRESETS: { name: string; color: string }[] = [
  { name: '白（初期設定）', color: DEFAULT_GRAPH_BG },
  { name: 'グレー', color: '#e5e7eb' },
  { name: '薄い青', color: '#eaf2fb' },
  { name: '薄い緑', color: '#edf7ee' },
  { name: '薄い黄', color: '#fdf8e6' },
  { name: '黒', color: '#000000' },
];

export interface Settings {
  graphDirection: GraphDirection;
  /** グラフの背景色（#rrggbb。全体グラフ・局所グラフ共通） */
  graphBg: string;
  /** true なら Z・C = 右回転、X・V = 左回転 */
  rotationSwapped: boolean;
  ctrlAction: CtrlAction;
  colorMode: ColorMode;
  /** 固定するときの割り当て。[i] が記号 i の色番号 */
  fixedMap: ColorMap;
}

function readFixedMap(): ColorMap {
  const s = read('fixedMap');
  if (s && /^[0-3]{4}$/.test(s) && new Set(s).size === 4) {
    return [...s].map(Number) as unknown as ColorMap;
  }
  return DEFAULT_FIXED_MAP;
}

function readGraphBg(): string {
  const s = (read('graphBg') ?? '').toLowerCase();
  if (!/^#[0-9a-f]{6}$/.test(s) || s === OLD_DEFAULT_GRAPH_BG) return DEFAULT_GRAPH_BG;
  return s;
}

export function loadSettings(): Settings {
  return {
    rotationSwapped: read('rotationSwapped') === '1',
    ctrlAction: read('ctrlAction') === 'restart' ? 'restart' : 'new',
    // 初期値は固定（ツール全体で ABCD と色の対応がそろう）
    colorMode: read('colorMode') === 'random' ? 'random' : 'fixed',
    fixedMap: readFixedMap(),
    graphDirection: read('graphDirection') === 'horizontal' ? 'horizontal' : 'vertical',
    graphBg: readGraphBg(),
  };
}

/** 最後にバックアップをダウンロードした日時（NFR-06） */
export function loadLastBackupAt(): string | null {
  return read('lastBackupAt');
}

export function saveLastBackupAt(at: string): void {
  write('lastBackupAt', at);
}

export function saveSettings(s: Settings): void {
  write('rotationSwapped', s.rotationSwapped ? '1' : '0');
  write('ctrlAction', s.ctrlAction);
  write('colorMode', s.colorMode);
  write('fixedMap', s.fixedMap.join(''));
  write('graphDirection', s.graphDirection);
  write('graphBg', s.graphBg);
}

/** 局所グラフで、手が進んだときの動き方（FR-44）。局所グラフの見出しの横で切り替える */
export type LocalGraphMove = 'smooth' | 'instant';

export function loadLocalGraphMove(): LocalGraphMove {
  return read('localGraphMove') === 'instant' ? 'instant' : 'smooth';
}

export function saveLocalGraphMove(m: LocalGraphMove): void {
  write('localGraphMove', m);
}

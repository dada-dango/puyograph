/**
 * 局面グラフの並べ方（FR-40, FR-44, FR-45）。全体グラフと局所グラフで同じものを使う。
 * 局所グラフは全体グラフの切り抜きなので、並べ方を共有して位置関係をそろえる。
 */
import dagre from '@dagrejs/dagre';
import { MarkerType } from '@xyflow/react';
import { nodeMove, nodeName, type Graph } from '../core/graph';
import { computeVisibility, type Visibility } from '../core/graphView';
import { emptyField, fieldFromString, type Field } from '../core/field';
import { pairAt } from '../core/haipuyo';
import type { Rotation } from '../core/tsumo';
import type { ColorMap } from './colors';
import type { GraphDirection } from './settings';
import { NODE_H, NODE_W, type FlowMoveEdge, type FlowPosNode, type LayerNode } from './GraphParts';

/** 手数ごとの段の間隔（FR-40。間に線の上のツモが入る）。縦に並べるとき */
const ROW_STEP = NODE_H + 80;
/** 横に並べるとき */
const COL_STEP = NODE_W + 90;
/** 手数の見出しの幅 */
const LAYER_W = 48;
/** 0手の根（表示だけの局面。保存はしない） */
export const ROOT = '__root__';
const EMPTY = emptyField();

/** 保存していない局面（局所グラフで、プレイ履歴の上の局面を書き足す） */
export interface ExtraNode {
  id: string;
  haipuyo: string;
  field: Field;
}

/** 保存していない手。from は ROOT のこともある */
export interface ExtraEdge {
  from: string;
  to: string;
  col?: number;
  rot?: Rotation;
  /** 置いたツモ（ABCD 2文字） */
  pair: string;
}

export interface FlowLayout {
  vis: Visibility;
  pos: Map<string, { x: number; y: number }>;
  edges: FlowMoveEdge[];
  dir: GraphDirection;
  /** 手数の見出しを置く位置（縦なら左端の x、横なら上端の y） */
  edge: number;
  moves: number[];
  extra: Map<string, ExtraNode>;
}

const SOLID = { stroke: '#9aa3ad', strokeWidth: 1.5 };
const DASHED = { stroke: '#9aa3ad', strokeWidth: 1.5, strokeDasharray: '6 4' };
const MARKER = { type: MarkerType.ArrowClosed, color: '#9aa3ad' };

const REL_STYLE = { stroke: '#0e9f6e', strokeWidth: 3.5 };
const REL_MARKER = { type: MarkerType.ArrowClosed, color: '#0e9f6e' };

/** 選んだ局面の親と子（表示している線から求める。1手目なら0手の根も親） */
export function relatedOf(layout: FlowLayout, id: string | null): Map<string, 'parent' | 'child'> {
  const out = new Map<string, 'parent' | 'child'>();
  if (!id) return out;
  for (const e of layout.edges) {
    if (e.target === id && e.source !== id) out.set(e.source, 'parent');
    if (e.source === id && e.target !== id && !out.has(e.target)) out.set(e.target, 'child');
  }
  return out;
}

/** 選んだ局面につながる線を太く色付きにする（FR-41a） */
export function highlightEdges(edges: FlowMoveEdge[], id: string | null): FlowMoveEdge[] {
  if (!id) return edges;
  return edges.map((e) =>
    e.source === id || e.target === id
      ? { ...e, style: { ...e.style, ...REL_STYLE }, markerEnd: REL_MARKER, zIndex: 1 }
      : e,
  );
}

/** 表示する局面と、その位置・エッジを計算する */
export function layoutFlow(
  graph: Graph,
  collapsed: ReadonlySet<string>,
  colorMap: ColorMap,
  extraNodes: readonly ExtraNode[] = [],
  extraEdges: readonly ExtraEdge[] = [],
  dir: GraphDirection = 'vertical',
): FlowLayout {
  const vis = computeVisibility(graph, collapsed);
  const extra = new Map(extraNodes.filter((n) => !graph.nodes.has(n.id)).map((n) => [n.id, n]));
  const shown = (id: string) => id === ROOT || vis.visible.has(id) || extra.has(id);
  const vertical = dir === 'vertical';

  const g = new dagre.graphlib.Graph();
  g.setGraph(
    vertical
      ? { rankdir: 'TB', nodesep: 24, ranksep: ROW_STEP - NODE_H }
      : { rankdir: 'LR', nodesep: 20, ranksep: COL_STEP - NODE_W },
  );
  g.setDefaultEdgeLabel(() => ({}));
  g.setNode(ROOT, { width: NODE_W, height: NODE_H });
  for (const id of vis.visible) g.setNode(id, { width: NODE_W, height: NODE_H });
  for (const id of extra.keys()) g.setNode(id, { width: NODE_W, height: NODE_H });

  const edges: FlowMoveEdge[] = [];
  const seen = new Set<string>();
  const addEdge = (from: string, to: string, saved: boolean, pair: string, col?: number, rot?: Rotation) => {
    const id = `${from}>${to}`;
    if (seen.has(id) || from === to || !shown(from) || !shown(to)) return;
    seen.add(id);
    g.setEdge(from, to);
    edges.push({
      id,
      source: from,
      target: to,
      type: 'move',
      data: { pair: pairAt(pair, 0)!, rot, col, colorMap },
      markerEnd: MARKER,
      style: saved ? SOLID : DASHED,
    });
  };

  for (const e of graph.edges.values()) addEdge(e.from, e.to, true, e.pair, e.col, e.rot);
  // 0手から保存済みの1手目への線は、保存済みとして実線で出す
  for (const e of extraEdges) {
    addEdge(e.from, e.to, e.from === ROOT && graph.nodes.has(e.to), e.pair, e.col, e.rot);
  }
  // 0手から1手目の局面へ（置いた列は記録していないので、ツモの色だけ出す）
  for (const id of vis.visible) {
    const n = graph.nodes.get(id)!;
    const first = [n.haipuyo, ...n.routes].find((r) => r.length === 2);
    if (first) addEdge(ROOT, id, true, first);
  }
  for (const n of extra.values()) if (n.haipuyo.length === 2) addEdge(ROOT, n.id, false, n.haipuyo);

  dagre.layout(g);

  const pos = new Map<string, { x: number; y: number }>();
  let edge = Infinity;
  const moves = new Set<number>([0]);
  const place = (id: string, move: number) => {
    const p = g.node(id) as { x: number; y: number };
    // 手数の方向の位置は手数で決める（手数ごとに層を分ける。FR-40）
    const xy = vertical
      ? { x: p.x - NODE_W / 2, y: move * ROW_STEP }
      : { x: move * COL_STEP, y: p.y - NODE_H / 2 };
    pos.set(id, xy);
    moves.add(move);
    edge = Math.min(edge, vertical ? xy.x : xy.y);
  };
  place(ROOT, 0);
  for (const id of vis.visible) place(id, nodeMove(graph.nodes.get(id)!));
  for (const n of extra.values()) place(n.id, n.haipuyo.length / 2);
  // まれなループで同じ局面に戻る線は、逆向き（下から上・右から左）に戻る線になる
  return { vis, edges, pos, dir, edge, moves: [...moves].sort((a, b) => a - b), extra };
}

export interface NodeDecoration {
  colorMap: ColorMap;
  selectedId: string | null;
  hits: ReadonlySet<string>;
  /** 選んだ局面の親と子（強調する。FR-41a） */
  related?: ReadonlyMap<string, 'parent' | 'child'>;
  collapsed: ReadonlySet<string>;
  /** 部分木の折りたたみボタンを出すか（全体グラフだけ） */
  onToggle?: (id: string) => void;
}

/** React Flow に渡すノード（手数の見出しを含む） */
export function flowNodes(layout: FlowLayout, graph: Graph, d: NodeDecoration): (FlowPosNode | LayerNode)[] {
  const out: (FlowPosNode | LayerNode)[] = layout.moves.map((m) => ({
    id: `layer-${m}`,
    type: 'layer',
    // 手数の見出しは、縦なら各段の左、横なら各列の上に置く
    position:
      layout.dir === 'vertical'
        ? { x: layout.edge - LAYER_W - 16, y: m * ROW_STEP + NODE_H / 2 - 10 }
        : { x: m * COL_STEP, y: layout.edge - 36 },
    data: { label: `${m}手`, dir: layout.dir },
    selectable: false,
    draggable: false,
    width: layout.dir === 'vertical' ? LAYER_W : NODE_W,
  }));
  const searching = d.hits.size > 0;
  for (const [id, xy] of layout.pos) {
    const n = graph.nodes.get(id);
    const x = layout.extra.get(id);
    const root = id === ROOT;
    const hit = d.hits.has(id);
    const rel = d.related?.get(id);
    out.push({
      id,
      type: 'pos',
      position: xy,
      data: {
        label: n ? nodeName(n) : root ? '0手（初手の前）' : '未保存',
        field: n ? (fieldFromString(n.field) ?? EMPTY) : (x?.field ?? EMPTY),
        colorMap: d.colorMap,
        root,
        vertical: layout.dir === 'vertical',
        unsaved: !!x,
        selected: id === d.selectedId,
        hit,
        rel,
        // 選んだ局面とその親・子は、検索中でも薄くしない
        dim: searching && !hit && !root && !rel && id !== d.selectedId,
        hasChildren: !!d.onToggle && layout.vis.hasChildren.has(id),
        collapsed: d.collapsed.has(id),
        hiddenCount: layout.vis.hiddenCount.get(id) ?? 0,
        onToggle: () => d.onToggle?.(id),
      },
      width: NODE_W,
      height: NODE_H,
      draggable: false,
      // ノードが重なったときも、選んだ局面（局所グラフでは今の局面）は最前面に出す（暫定対応）
      zIndex: id === d.selectedId ? 1000 : 0,
    });
  }
  return out;
}

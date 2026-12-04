/**
 * 局所グラフ（FR-44）。全体グラフを、現在の局面のまわりで切り抜いたもの。
 *
 * 全体グラフと同じ並べ方を使うので、兄弟の局面（同じ親の別の子）や2手以上先も同じ位置関係で見える。
 * まだ保存していないプレイ履歴上の局面は点線で書き足す。
 * ノードをクリックすると、その局面に移る（FR-27）。ドラッグで周りも見られる。
 */
import { memo, useDeferredValue, useEffect, useMemo, useRef } from 'react';
import { Controls, ReactFlow, ReactFlowProvider, useReactFlow } from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import { fieldToString } from '../core/field';
import { playLine, type GameState } from '../core/game';
import { nodeId, type Graph, type PosNode } from '../core/graph';
import type { ColorMap } from './colors';
import type { GraphDirection } from './settings';
import { edgeTypes, NODE_H, NODE_W, nodeTypes } from './GraphParts';
import { flowNodes, layoutFlow, ROOT, type ExtraEdge, type ExtraNode } from './graphLayout';

/** 押したボタンからフォーカスを外す（キー操作は window で受けるため） */
const blurActive = () => {
  if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
};

/** 移り先。プレイ履歴の中なら cursor、外なら保存した局面 */
export type GraphTarget = { kind: 'line'; cursor: number } | { kind: 'node'; node: PosNode };

interface Props {
  game: GameState;
  graph: Graph;
  colorMap: ColorMap;
  /** とこぷよ画面が表示されているか（隠れている間は位置合わせをしない） */
  active: boolean;
  /** なめらかに動かすか、一瞬で切り替えるか */
  move: LocalGraphMove;
  /** グラフの向き（設定） */
  direction: GraphDirection;
  onSelect: (t: GraphTarget) => void;
}

const NONE: ReadonlySet<string> = new Set();
const FIRST_ZOOM = 0.75;
const MOVE_MS = 300;
const easeOutCubic = (t: number) => 1 - (1 - t) ** 3;

/** 手が進んだときの局所グラフの動き方 */
export type LocalGraphMove = 'smooth' | 'instant';

export const LocalGraph = memo(function LocalGraph(props: Props) {
  return (
    <ReactFlowProvider>
      <LocalGraphInner {...props} />
    </ReactFlowProvider>
  );
});

function LocalGraphInner(props: Props) {
  // 盤面の描き直しを先に済ませ、グラフの並べ直し（重い）はその後に回す。
  // これで ↓ で置いてから盤面に出るまでが、グラフの大きさで遅くならない
  const game = useDeferredValue(props.game);
  const graph = useDeferredValue(props.graph);
  const { colorMap, active, move, direction, onSelect } = props;
  const flow = useReactFlow();

  // プレイ履歴の局面（0手目は根）
  const line = useMemo(
    () =>
      playLine(game).map((p) => ({
        ...p,
        id: p.move === 0 ? ROOT : nodeId(fieldToString(p.field)),
      })),
    [game.haipuyo, game.base, game.history],
  );
  const lineKey = line.map((p) => p.id).join('\n');

  // 保存していない局面と手を書き足して並べる
  const layout = useMemo(() => {
    const extraNodes: ExtraNode[] = line
      .filter((p) => p.id !== ROOT)
      .map((p) => ({ id: p.id, haipuyo: p.haipuyo, field: p.field }));
    const extraEdges: ExtraEdge[] = [];
    for (let i = 1; i < line.length; i++) {
      extraEdges.push({
        from: line[i - 1].id,
        to: line[i].id,
        col: line[i].pos?.col,
        rot: line[i].pos?.rot,
        pair: line[i].haipuyo.slice(-2),
      });
    }
    return layoutFlow(graph, NONE, colorMap, extraNodes, extraEdges, direction);
    // line は lineKey が同じなら同じ内容
  }, [graph, colorMap, lineKey, direction]);

  const curId = line[game.cursor].id;
  const nodes = useMemo(
    () => flowNodes(layout, graph, { colorMap, selectedId: curId, hits: NONE, collapsed: NONE }),
    [layout, graph, colorMap, curId],
  );

  // 現在の局面を真ん中に持ってくる（拡大率は、ユーザーが変えたらそれを保つ）
  const first = useRef(true);
  useEffect(() => {
    if (!active) return;
    const xy = layout.pos.get(curId);
    if (!xy) return;
    const zoom = first.current ? FIRST_ZOOM : flow.getZoom();
    const t = requestAnimationFrame(() => {
      // 'smooth'（React Flow の初期値）は遠くへ動くときに一度縮小して拡大するので、
      // 拡大率を変えずに横へ滑らせる 'linear' を使う
      const duration = first.current || move === 'instant' ? 0 : MOVE_MS;
      void flow.setCenter(xy.x + NODE_W / 2, xy.y + NODE_H / 2, {
        zoom,
        duration,
        interpolate: 'linear',
        ease: easeOutCubic,
      });
      first.current = false;
    });
    return () => cancelAnimationFrame(t);
  }, [curId, layout, active, flow, move]);

  const lineIndex = useMemo(() => new Map(line.map((p) => [p.id, p.cursor])), [line]);

  return (
    <ReactFlow
      nodes={nodes}
      edges={layout.edges}
      nodeTypes={nodeTypes}
      edgeTypes={edgeTypes}
      nodesDraggable={false}
      nodesConnectable={false}
      elementsSelectable={false}
      onlyRenderVisibleElements
      minZoom={0.2}
      maxZoom={1.5}
      proOptions={{ hideAttribution: true }}
      onNodeClick={(_, n) => {
        if (n.type !== 'pos' || n.id === curId) return;
        const c = lineIndex.get(n.id);
        if (c !== undefined) onSelect({ kind: 'line', cursor: c });
        else {
          const node = graph.nodes.get(n.id);
          if (node) onSelect({ kind: 'node', node });
        }
      }}
    >
      {/* 拡大・縮小のボタン（全体表示はなし）。押したあとはフォーカスを外し、Space などのキーがボタンに取られないようにする */}
      <Controls showInteractive={false} showFitView={false} onZoomIn={blurActive} onZoomOut={blurActive} />
    </ReactFlow>
  );
}

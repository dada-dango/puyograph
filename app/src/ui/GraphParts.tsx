/**
 * 全体グラフ（React Flow）で使うノード・エッジの見た目
 */
import { memo } from 'react';
import {
  BaseEdge,
  EdgeLabelRenderer,
  getBezierPath,
  Handle,
  Position,
  type Edge,
  type EdgeProps,
  type Node,
  type NodeProps,
} from '@xyflow/react';
import type { Field } from '../core/field';
import type { Pair } from '../core/types';
import type { Rotation } from '../core/tsumo';
import { MiniBoard, MINI_HEIGHT, MINI_WIDTH } from './MiniBoard';
import { puyoColor, type ColorMap } from './colors';

export const NODE_W = 120;
export const NODE_H = 160;

export type PosNodeData = {
  label: string;
  field: Field;
  colorMap: ColorMap;
  selected: boolean;
  /** 検索に当てはまったか */
  hit?: boolean;
  /** 検索中で、当てはまらなかった局面（薄く出す） */
  dim?: boolean;
  /** 選んだ局面の親か子か（全体グラフで強調する。FR-41a） */
  rel?: 'parent' | 'child';
  /** まだ保存していない局面（局所グラフで点線で出す） */
  unsaved?: boolean;
  /** 0手の根（保存していない、表示だけの局面） */
  root?: boolean;
  /** 縦に並べているか（線のつなぎ目を上下にする）。false なら左右 */
  vertical: boolean;
  hasChildren: boolean;
  collapsed: boolean;
  hiddenCount: number;
  onToggle: () => void;
};
export type FlowPosNode = Node<PosNodeData, 'pos'>;
export type LayerNode = Node<{ label: string; dir: 'vertical' | 'horizontal' }, 'layer'>;

function shortName(s: string): string {
  return s.length > 15 ? '…' + s.slice(-14) : s;
}

const PosNodeView = memo(function PosNodeView({ data }: NodeProps<FlowPosNode>) {
  const cls = [
    'fnode',
    data.selected ? 'sel' : '',
    data.hit ? 'hit' : '',
    data.dim ? 'dim' : '',
    data.rel ? 'rel' : '',
    data.root ? 'root' : '',
    data.unsaved ? 'unsaved' : '',
  ].join(' ');
  return (
    <div className={cls} title={data.label}>
      <Handle type="target" position={data.vertical ? Position.Top : Position.Left} isConnectable={false} />
      <div className="fname">{shortName(data.label)}</div>
      <svg width={MINI_WIDTH} height={MINI_HEIGHT} viewBox={`0 0 ${MINI_WIDTH} ${MINI_HEIGHT}`}>
        <MiniBoard x={0} y={0} field={data.field} colorMap={data.colorMap} />
      </svg>
      {data.hasChildren && !data.root ? (
        <button
          className="ftoggle nodrag"
          title={data.collapsed ? '部分木を開く' : '部分木を折りたたむ'}
          onClick={(e) => {
            e.stopPropagation();
            data.onToggle();
          }}
        >
          {data.collapsed ? `＋ ${data.hiddenCount}盤面` : '－'}
        </button>
      ) : (
        <div className="ftoggle-space" />
      )}
      <Handle type="source" position={data.vertical ? Position.Bottom : Position.Right} isConnectable={false} />
    </div>
  );
});

function LayerView({ data }: NodeProps<LayerNode>) {
  return <div className={`flayer ${data.dir}`}>{data.label}</div>;
}

export const nodeTypes = { pos: PosNodeView, layer: LayerView };

export type MoveEdgeData = {
  pair: Pair;
  /** 置いた向きと列。0手からの手は記録していないので無い */
  rot?: Rotation;
  col?: number;
  colorMap: ColorMap;
};
export type FlowMoveEdge = Edge<MoveEdgeData, 'move'>;

const R = 5;
/** 子ぷよの位置（軸ぷよから見て）。0:上 1:右 2:下 3:左 */
const CHILD_OFFSET: [number, number][] = [
  [0, -1],
  [1, 0],
  [0, 1],
  [-1, 0],
];

/** 置いたツモを、置いた向きのまま描く */
function TsumoMark({ data }: { data: MoveEdgeData }) {
  const [dx, dy] = CHILD_OFFSET[data.rot ?? 0];
  const step = R * 2 + 1;
  // 2個が入る大きさの箱の中に、軸ぷよと子ぷよを置く
  const w = dx === 0 ? step : step * 2;
  const h = dy === 0 ? step : step * 2;
  const ax = dx < 0 ? step + R : R + 0.5;
  const ay = dy < 0 ? step + R : R + 0.5;
  return (
    <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`}>
      <circle cx={ax + dx * step} cy={ay + dy * step} r={R} fill={puyoColor(data.colorMap, data.pair[1])} />
      <circle cx={ax} cy={ay} r={R} fill={puyoColor(data.colorMap, data.pair[0])} stroke="#555" strokeWidth={0.8} />
    </svg>
  );
}

function MoveEdgeView({ id, sourceX, sourceY, targetX, targetY, sourcePosition, targetPosition, markerEnd, style, data }: EdgeProps<FlowMoveEdge>) {
  const [path, labelX, labelY] = getBezierPath({ sourceX, sourceY, sourcePosition, targetX, targetY, targetPosition });
  return (
    <>
      <BaseEdge id={id} path={path} markerEnd={markerEnd} style={style} />
      {data && (
        <EdgeLabelRenderer>
          <div
            className="ftsumo nodrag nopan"
            style={{ transform: `translate(-50%, -50%) translate(${labelX}px, ${labelY}px)` }}
            title={data.col !== undefined ? `${data.col + 1}列目` : undefined}
          >
            <TsumoMark data={data} />
            {data.col !== undefined && <span>{data.col + 1}</span>}
          </div>
        </EdgeLabelRenderer>
      )}
    </>
  );
}

export const edgeTypes = { move: MoveEdgeView };

/**
 * B. 全体グラフ画面（screens.md、mockup/graph.html）
 * 左：検索・結果・選択中の局面。右：局面グラフ全体（FR-30〜33, FR-40〜43）
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { Background, Controls, ReactFlow, ReactFlowProvider, useReactFlow } from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import { nodeMove, nodeName, type Graph, type PosNode } from '../core/graph';
import { ancestorsOf } from '../core/graphView';
import { search, type Query, type SearchResult } from '../core/search';
import { fieldFromString } from '../core/field';
import { MiniBoard, MINI_HEIGHT, MINI_WIDTH } from './MiniBoard';
import type { ColorMap } from './colors';
import { saveFieldImage } from './image';
import { RouteList } from './NodeInfo';
import { confirmNodeDeletion, confirmRouteRemoval } from './removal';
import type { RemovalPlan } from '../core/prune';
import type { GraphDirection } from './settings';
import { edgeTypes, NODE_H, NODE_W, nodeTypes } from './GraphParts';
import { flowNodes, highlightEdges, layoutFlow, relatedOf, ROOT } from './graphLayout';

/** 初めて開いたときの拡大率 */
const FIRST_ZOOM = 0.8;

interface Props {
  graph: Graph;
  colorMap: ColorMap;
  active: boolean;
  direction: GraphDirection;
  /** 見出し */
  title: string;
  /**
   * 自分のグラフのときだけ渡す。渡さなければ見るだけ（共有グラフ。FR-52）：
   * 始める・削除・一覧から消すは出さない
   */
  edit?: {
    onRestore: (node: PosNode) => void;
    /** 局面の削除・一覧からの配ぷよの削除を反映する（FR-26a, FR-28） */
    onApply: (plan: RemovalPlan) => void;
  };
  /** グラフが空のときの文 */
  emptyNote: string;
}

export function GraphScreen(props: Props) {
  return (
    <ReactFlowProvider>
      <GraphScreenInner {...props} />
    </ReactFlowProvider>
  );
}

function GraphScreenInner({ graph, colorMap, direction, active, title, edit, emptyNote }: Props) {
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());
  const [selectedId, setSelectedId] = useState<string | null>(null);
  /** 検索に当てはまった局面 */
  const [hits, setHits] = useState<Set<string>>(new Set());
  /** 次の描画のあとで画面の中心に持ってくる局面 */
  const [focusId, setFocusId] = useState<string | null>(null);
  const flow = useReactFlow();

  const toggle = (id: string) =>
    setCollapsed((c) => {
      const next = new Set(c);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  // 表示する局面と位置を計算する（並べ方は局所グラフと共有。FR-44）
  const layout = useMemo(
    () => layoutFlow(graph, collapsed, colorMap, [], [], direction),
    [graph, collapsed, colorMap, direction],
  );

  // 選んだ局面の親と子を強調する（FR-41a）
  const related = useMemo(() => relatedOf(layout, selectedId), [layout, selectedId]);
  const nodes = useMemo(
    () => flowNodes(layout, graph, { colorMap, selectedId, hits, related, collapsed, onToggle: toggle }),
    [layout, graph, selectedId, collapsed, colorMap, hits, related],
  );
  const edges = useMemo(() => highlightEdges(layout.edges, selectedId), [layout, selectedId]);

  // 検索結果などを選んだとき、その局面を画面の中心に持ってくる
  useEffect(() => {
    if (!focusId || !active) return;
    const xy = layout.pos.get(focusId);
    if (!xy) return;
    void flow.setCenter(xy.x + NODE_W / 2, xy.y + NODE_H / 2, { zoom: Math.max(flow.getZoom(), 1), duration: 400 });
    setFocusId(null);
  }, [focusId, layout, active, flow]);

  // 全体グラフを開くたびに、0手の根を画面の真ん中に置く（向きを変えたあとも同じ）。
  // 拡大率は、初めて開いたときだけ決め、あとはユーザーが変えたものを保つ
  // （画面は隠れた状態で作られるので、開いたときに行う）
  const centered = useRef<{ active: boolean; direction: GraphDirection | null; first: boolean }>({
    active: false,
    direction: null,
    first: true,
  });
  useEffect(() => {
    const c = centered.current;
    const opened = active && (!c.active || c.direction !== direction);
    c.active = active;
    if (!opened) return;
    const xy = layout.pos.get(ROOT);
    if (!xy) return;
    c.direction = direction;
    const zoom = c.first ? FIRST_ZOOM : flow.getZoom();
    c.first = false;
    // 取り消さない（StrictMode で effect が2回走っても、1回は必ず合わせるため）
    // 隠れていた画面の大きさを React Flow が測り直すのを待つため、2フレーム後に合わせる
    requestAnimationFrame(() =>
      requestAnimationFrame(() => void flow.setCenter(xy.x + NODE_W / 2, xy.y + NODE_H / 2, { zoom })),
    );
  }, [active, layout, flow, direction]);

  /** 検索に当てはまった局面をすべて強調し、隠れていれば折りたたみを開く（FR-33a） */
  const showHits = (ids: string[] | null) => {
    const set = new Set(ids ?? []);
    setHits(set);
    if (set.size === 0) return;
    const anc = new Set<string>();
    for (const id of set) for (const a of ancestorsOf(graph, id)) anc.add(a);
    setCollapsed((c) => {
      if (![...c].some((x) => anc.has(x))) return c;
      return new Set([...c].filter((x) => !anc.has(x)));
    });
  };

  /** 局面を選び、隠れていれば折りたたみを開いて、中心に持ってくる */
  const focusNode = (id: string) => {
    setSelectedId(id);
    const anc = ancestorsOf(graph, id);
    setCollapsed((c) => {
      if (![...c].some((x) => anc.has(x))) return c;
      return new Set([...c].filter((x) => !anc.has(x)));
    });
    setFocusId(id);
  };

  const selected = selectedId ? (graph.nodes.get(selectedId) ?? null) : null;

  return (
    <main className="graphmain">
      <section className="left">
        <SearchPanel graph={graph} selectedId={selectedId} onPick={focusNode} onResults={showHits} />
        <SelectedPanel
          key={selected?.id}
          node={selected}
          colorMap={colorMap}
          edit={
            edit && {
              onRemoveRoute: (n, h) => {
                // 消える線・配ぷよ・局面を数えて確認する。取り消しはできない（FR-26a）
                const r = confirmRouteRemoval(graph, n.id, h);
                if (typeof r === 'string') return r;
                if (r) {
                  edit.onApply(r);
                  if (r.deletedNodes.some((d) => d.id === n.id)) setSelectedId(null);
                }
                return null;
              },
              onRestore: edit.onRestore,
              onDelete: (n) => {
                // 消える局面の数を出して確認する。取り消しはできない（FR-28）
                const plan = confirmNodeDeletion(graph, n.id);
                if (!plan) return;
                edit.onApply(plan);
                setSelectedId(null);
              },
            }
          }
        />
      </section>

      <section className="panel graph">
        <h2>{title}</h2>
        <div className="canvas">
          {graph.nodes.size === 0 ? (
            <p className="note" style={{ padding: 16 }}>
              {emptyNote}
            </p>
          ) : (
            <ReactFlow
              nodes={nodes}
              edges={edges}
              nodeTypes={nodeTypes}
              edgeTypes={edgeTypes}
              nodesDraggable={false}
              nodesConnectable={false}
              elementsSelectable={false}
              onlyRenderVisibleElements
              minZoom={0.1}
              maxZoom={2}
              onNodeClick={(_, n) => n.type === 'pos' && n.id !== ROOT && setSelectedId(n.id)}
              proOptions={{ hideAttribution: true }}
            >
              <Background gap={18} color="#dfe3e8" />
              <Controls showInteractive={false} />
            </ReactFlow>
          )}
        </div>
      </section>
    </main>
  );
}

/** 検索（FR-30〜33）と結果 */
function SearchPanel({
  graph,
  selectedId,
  onPick,
  onResults,
}: {
  graph: Graph;
  selectedId: string | null;
  onPick: (id: string) => void;
  /** 当てはまった局面をグラフで強調するために渡す。検索していなければ null */
  onResults: (ids: string[] | null) => void;
}) {
  const empty: Query = { haipuyo: '', tag: '', memo: '', op: 'and' };
  const [q, setQ] = useState<Query>(empty);
  const [submitted, setSubmitted] = useState<Query | null>(null);
  // 保存・編集で局面が変わったら結果も新しくする
  const result: SearchResult | null = useMemo(() => (submitted ? search(graph, submitted) : null), [graph, submitted]);
  const resultKey = result?.ok ? result.nodes.map((n) => n.id).join('\n') : null;
  useEffect(() => {
    onResults(resultKey === null ? null : resultKey === '' ? [] : resultKey.split('\n'));
  }, [resultKey]);

  return (
    <>
      <div className="panel search">
        <h2>検索</h2>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            setSubmitted(q);
          }}
        >
          <table>
            <tbody>
              <tr>
                <td>配ぷよ</td>
                <td>
                  <input
                    type="text"
                    placeholder="例：AABCBD（完全一致）"
                    value={q.haipuyo}
                    onChange={(e) => setQ({ ...q, haipuyo: e.target.value })}
                  />
                </td>
              </tr>
              <tr>
                <td>タグ</td>
                <td>
                  <input type="text" value={q.tag} onChange={(e) => setQ({ ...q, tag: e.target.value })} />
                </td>
              </tr>
              <tr>
                <td>メモ</td>
                <td>
                  <input type="text" value={q.memo} onChange={(e) => setQ({ ...q, memo: e.target.value })} />
                </td>
              </tr>
              <tr>
                <td></td>
                <td>
                  <label>
                    <input type="radio" checked={q.op === 'and'} onChange={() => setQ({ ...q, op: 'and' })} /> AND
                  </label>{' '}
                  <label>
                    <input type="radio" checked={q.op === 'or'} onChange={() => setQ({ ...q, op: 'or' })} /> OR
                  </label>
                  <span style={{ float: 'right' }}>
                    <button
                      type="button"
                      onClick={() => {
                        setQ(empty);
                        setSubmitted(null);
                      }}
                    >
                      クリア
                    </button>{' '}
                    <button className="primary" type="submit">
                      検索
                    </button>
                  </span>
                </td>
              </tr>
            </tbody>
          </table>
        </form>
      </div>

      <div className="panel results">
        <h2>結果{result?.ok && `（${result.nodes.length}件）`}</h2>
        {!result && <p className="note">条件を入れて検索してください</p>}
        {result && !result.ok && <p className="error">{result.reason}</p>}
        {result?.ok && result.normalizedHaipuyo && (
          <p className="note">配ぷよは「{result.normalizedHaipuyo}」に直して探しました</p>
        )}
        {result?.ok && result.nodes.length === 0 && <p className="note">見つかりませんでした</p>}
        {result?.ok && result.nodes.length > 0 && (
          <table>
            <thead>
              <tr>
                <th>名前</th>
                <th>タグ</th>
              </tr>
            </thead>
            <tbody>
              {result.nodes.map((n) => (
                <tr key={n.id} className={n.id === selectedId ? 'sel' : undefined} onClick={() => onPick(n.id)}>
                  <td>
                    <code>{nodeName(n)}</code>
                  </td>
                  <td>
                    {n.tags.map((t) => (
                      <span key={t} className="tag">
                        {t}
                      </span>
                    ))}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        {result?.ok && result.nodes.length > 0 && <p className="note">クリックでグラフ上のその盤面へ移動</p>}
      </div>
    </>
  );
}

/** 選択中の局面（FR-41） */
function SelectedPanel({
  node,
  colorMap,
  edit,
}: {
  node: PosNode | null;
  colorMap: ColorMap;
  /** 渡さなければ見るだけ */
  edit?: {
    onRestore: (n: PosNode) => void;
    onDelete: (n: PosNode) => void;
    onRemoveRoute: (n: PosNode, haipuyo: string) => string | null;
  };
}) {
  if (!node) {
    return (
      <div className="panel">
        <h2>選択中の盤面</h2>
        <p className="note">グラフの盤面か、検索結果をクリックしてください</p>
      </div>
    );
  }
  const field = fieldFromString(node.field) ?? [];
  const scale = 2;
  return (
    <div className="panel">
      <h2>
        選択中：<code className="wrap">{nodeName(node)}</code>
      </h2>
      <div className="selected">
        <svg width={MINI_WIDTH * scale} height={MINI_HEIGHT * scale} viewBox={`0 0 ${MINI_WIDTH} ${MINI_HEIGHT}`}>
          <MiniBoard x={0} y={0} field={field} colorMap={colorMap} />
        </svg>
        <div className="selinfo">
          <p className="note" style={{ marginTop: 0 }}>
            {nodeMove(node)}手目
          </p>
          {node.tags.length > 0 && (
            <p>
              {node.tags.map((t) => (
                <span key={t} className="tag">
                  {t}
                </span>
              ))}
            </p>
          )}
          <p className="memo">{node.memo || <span className="note">メモなし</span>}</p>
          <RouteList node={node} onRemove={edit && ((h) => edit.onRemoveRoute(node, h))} />
          {edit && (
            <>
              <p className="note" style={{ margin: '6px 0 4px' }}>
                始めるときは、代表の配ぷよ <code>{node.haipuyo}</code> の続きを新しく作る
              </p>
              <button
                className="main"
                onClick={(e) => {
                  edit.onRestore(node);
                  e.currentTarget.blur();
                }}
              >
                この盤面から始める
              </button>
            </>
          )}
          <button
            className="small"
            style={{ marginTop: 6 }}
            onClick={(e) => {
              void saveFieldImage(field, colorMap, nodeName(node));
              e.currentTarget.blur();
            }}
          >
            盤面を画像で保存
          </button>{' '}
          {edit && (
            <button
              className="small danger"
              style={{ marginTop: 6 }}
              onClick={(e) => {
                e.currentTarget.blur();
                edit.onDelete(node);
              }}
            >
              削除
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

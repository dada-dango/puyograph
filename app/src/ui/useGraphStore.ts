/**
 * 局面グラフをメモリに持ち、変更をブラウザ内の保存先に書き込む
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { fixNames, type RemovalPlan } from '../core/prune';
import type { MergeResult } from '../core/backup';
import { propagateRoutes } from '../core/routes';
import {
  emptyGraph,
  renameNode,
  savePath,
  updateNode,
  type Graph,
  type PathStep,
  type PosNode,
  type SaveResult,
} from '../core/graph';
import { deleteAll, loadAll, putAll, requestPersist } from '../storage/db';

export type StoreStatus = 'loading' | 'ready' | 'error';

/** メモの入力など、続けて変わるものはまとめて書き込む */
const WRITE_DELAY_MS = 400;

export interface GraphStore {
  graph: Graph;
  status: StoreStatus;
  /** 書き込みに失敗したときの文言 */
  writeError: string | null;
  save: (path: readonly PathStep[], last?: { memo: string; tags: string[] }) => SaveResult;
  rename: (id: string, suffix: string) => string | null;
  update: (id: string, patch: Partial<Pick<PosNode, 'memo' | 'tags'>>) => void;
  /**
   * 局面の削除（FR-28）・一覧からの配ぷよの削除（FR-26a）を反映する。
   * 計算は core/prune.ts（確認のために、先に消える数を出してから呼ぶ）
   */
  applyPlan: (plan: RemovalPlan) => void;
  /** バックアップの読み込みを反映する（FR-50） */
  applyImport: (r: MergeResult) => void;
}

export function useGraphStore(): GraphStore {
  const [graph, setGraph] = useState<Graph>(emptyGraph);
  const [status, setStatus] = useState<StoreStatus>('loading');
  const [writeError, setWriteError] = useState<string | null>(null);
  // 続けて操作したときも最新のグラフを元にするため、ref にも持つ
  const ref = useRef<Graph>(graph);
  const pending = useRef(new Map<string, number>());

  useEffect(() => {
    let cancelled = false;
    loadAll()
      .then(({ nodes, edges }) => {
        if (cancelled) return;
        const loaded: Graph = {
          nodes: new Map(nodes.map((n) => [n.id, { ...n, routes: n.routes ?? [n.haipuyo] }])),
          edges: new Map(edges.map((e) => [e.id, e])),
        };
        // 合流の先の子孫に、まだ一覧に入っていない配ぷよがあれば足す（この仕組みより前に保存したデータのため）
        const now = new Date().toISOString();
        const p = propagateRoutes(loaded, loaded.nodes.keys(), now);
        // 名前は必ず一覧の配ぷよから取る（FR-22。前の仕組みで一覧から消した配ぷよが名前に残っていれば直す）
        const f = fixNames(p.graph, now);
        const g = f.graph;
        ref.current = g;
        setGraph(g);
        setStatus('ready');
        const changed = new Map([...p.updated, ...f.updated].map((n) => [n.id, g.nodes.get(n.id)!]));
        if (changed.size > 0) write([...changed.values()], []);
      })
      .catch((e) => {
        console.error(e);
        if (!cancelled) setStatus('error');
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const commit = (g: Graph) => {
    ref.current = g;
    setGraph(g);
  };

  const write = (nodes: PosNode[], edges: Parameters<typeof putAll>[1]) => {
    putAll(nodes, edges)
      .then(() => setWriteError(null))
      .catch((e) => {
        console.error(e);
        setWriteError('ブラウザ内への保存に失敗しました。「データ・設定」タブからバックアップをとってください');
      });
  };

  /** 待っている書き込みを取りやめる */
  const cancelPending = (id: string) => {
    const t = pending.current.get(id);
    if (t !== undefined) clearTimeout(t);
    pending.current.delete(id);
  };

  /** そのノードの書き込みを少し遅らせてまとめる */
  const writeNodeLater = (id: string) => {
    const timers = pending.current;
    cancelPending(id);
    timers.set(
      id,
      window.setTimeout(() => {
        timers.delete(id);
        const n = ref.current.nodes.get(id);
        if (n) write([n], []);
      }, WRITE_DELAY_MS),
    );
  };

  // 閉じる前に、待っている書き込みを済ませる
  useEffect(() => {
    const flush = () => {
      const ids = [...pending.current.keys()];
      for (const id of ids) clearTimeout(pending.current.get(id));
      pending.current.clear();
      const nodes = ids.map((id) => ref.current.nodes.get(id)).filter((n): n is PosNode => !!n);
      if (nodes.length > 0) void putAll(nodes, []);
    };
    window.addEventListener('pagehide', flush);
    return () => window.removeEventListener('pagehide', flush);
  }, []);

  const save = useCallback<GraphStore['save']>((path, last) => {
    const now = new Date().toISOString();
    let r = savePath(ref.current, path, now);
    // 保存前に書いておいたメモ・タグを、保存した局面に付ける
    if (last && r.lastId && (last.memo !== '' || last.tags.length > 0)) {
      const isNew = r.createdNodes.some((n) => n.id === r.lastId);
      if (isNew) {
        const u = updateNode(r.graph, r.lastId, last, now);
        if (u.ok) {
          r = {
            ...r,
            graph: u.graph,
            createdNodes: r.createdNodes.map((n) => (n.id === u.node.id ? u.node : n)),
          };
        }
      }
    }
    commit(r.graph);
    write([...r.createdNodes, ...r.updatedNodes], r.createdEdges);
    void requestPersist();
    return r;
  }, []);

  const applyPlan = useCallback<GraphStore['applyPlan']>((plan) => {
    const deletedIds = plan.deletedNodes.map((n) => n.id);
    // 消す局面の、待っている書き込みは取りやめる
    for (const id of deletedIds) cancelPending(id);
    commit(plan.graph);
    write(plan.updatedNodes, []);
    deleteAll(deletedIds, plan.deletedEdges)
      .then(() => setWriteError(null))
      .catch((e) => {
        console.error(e);
        setWriteError('ブラウザ内の保存先から削除できませんでした。再読み込みすると、消した盤面が戻ることがあります');
      });
  }, []);

  const rename = useCallback<GraphStore['rename']>((id, suffix) => {
    const r = renameNode(ref.current, id, suffix, new Date().toISOString());
    if (!r.ok) return r.reason;
    commit(r.graph);
    write([r.node], []);
    return null;
  }, []);

  const update = useCallback<GraphStore['update']>((id, patch) => {
    const r = updateNode(ref.current, id, patch, new Date().toISOString());
    if (!r.ok) return;
    commit(r.graph);
    writeNodeLater(id);
  }, []);

  const applyImport = useCallback<GraphStore['applyImport']>((r) => {
    commit(r.graph);
    write([...r.createdNodes, ...r.updatedNodes], r.createdEdges);
    void requestPersist();
  }, []);

  return { graph, status, writeError, save, rename, update, applyPlan, applyImport };
}

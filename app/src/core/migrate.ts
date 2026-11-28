/**
 * 保存データの形式を新しくする。
 *
 * v1：局面は「配ぷよ＋盤面」で決まっていた（id は「配ぷよ:盤面」）。
 * v2：局面は盤面だけで決まる（FR-26。id は盤面）。
 *
 * v1 のデータを v2 にするときは、盤面が同じ局面を1つにまとめる。
 * - 名前・代表の配ぷよは、いちばん先に保存した局面のものを使う
 * - この形になる配ぷよの一覧は、まとめた局面の配ぷよすべて（保存した順）
 * - タグは合わせる。メモは中身のあるものを保存した順につなげる
 */
import { edgeId, nodeId, type MoveEdge, type PosNode } from './graph';
import type { Rotation } from './tsumo';

export interface V1Node {
  id: string;
  haipuyo: string;
  field: string;
  suffix: string;
  memo: string;
  tags: string[];
  createdAt: string;
  updatedAt: string;
}

export interface V1Edge {
  id: string;
  from: string;
  to: string;
  col: number;
  rot: Rotation;
}

/** メモをつなげるときの区切り */
export const MEMO_SEPARATOR = '\n\n';

export function migrateV1(
  oldNodes: readonly V1Node[],
  oldEdges: readonly V1Edge[],
): { nodes: PosNode[]; edges: MoveEdge[] } {
  const sorted = [...oldNodes].sort(
    (a, b) => a.createdAt.localeCompare(b.createdAt) || a.haipuyo.length - b.haipuyo.length,
  );
  const byField = new Map<string, PosNode>();
  const newId = new Map<string, string>();
  const oldById = new Map(oldNodes.map((n) => [n.id, n]));
  for (const o of sorted) {
    const id = nodeId(o.field);
    newId.set(o.id, id);
    const cur = byField.get(id);
    if (!cur) {
      byField.set(id, {
        id,
        haipuyo: o.haipuyo,
        routes: [o.haipuyo],
        field: o.field,
        suffix: o.suffix,
        memo: o.memo,
        tags: [...o.tags],
        createdAt: o.createdAt,
        updatedAt: o.updatedAt,
      });
      continue;
    }
    if (!cur.routes.includes(o.haipuyo)) cur.routes.push(o.haipuyo);
    for (const t of o.tags) if (!cur.tags.includes(t)) cur.tags.push(t);
    const memo = o.memo.trim();
    if (memo !== '' && !cur.memo.includes(memo)) {
      cur.memo = cur.memo.trim() === '' ? o.memo : cur.memo + MEMO_SEPARATOR + o.memo;
    }
    if (o.updatedAt > cur.updatedAt) cur.updatedAt = o.updatedAt;
  }

  const edges = new Map<string, MoveEdge>();
  // 同じ手が重なったら、先に保存したものを残す
  const created = (id: string) => oldById.get(id)?.createdAt ?? '';
  const edgeOrder = [...oldEdges].sort((a, b) => created(a.to).localeCompare(created(b.to)));
  for (const e of edgeOrder) {
    const from = newId.get(e.from);
    const to = newId.get(e.to);
    const target = oldById.get(e.to);
    if (!from || !to || !target || from === to) continue;
    const id = edgeId(from, to);
    if (edges.has(id)) continue;
    edges.set(id, { id, from, to, col: e.col, rot: e.rot, pair: target.haipuyo.slice(-2) });
  }
  return { nodes: [...byField.values()], edges: [...edges.values()] };
}

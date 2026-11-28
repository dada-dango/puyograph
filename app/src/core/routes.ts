/**
 * 「この形になる配ぷよ」の一覧（FR-26a）を、グラフのつながりに合わせて広げる。
 *
 * ある局面に新しい配ぷよで着いたら（合流したら）、その先の子孫にも
 * 「その配ぷよ＋そこからの手」を足していく。足す前に、その手を置くと本当に子の盤面になるかを確かめる。
 */
import { fieldFromString, fieldToString } from './field';
import { candidatePairs, isNormalized, MAX_MOVES, pairAt } from './haipuyo';
import { place } from './tsumo';
import { resolveChains } from './chain';
import type { Graph, MoveEdge, PosNode } from './graph';

/** 1つの局面の一覧の上限（合流が多いと配ぷよの組み合わせが増えすぎるので、止める） */
export const MAX_ROUTES_PER_NODE = 500;

/** 線 e をたどって、parent の盤面にツモ pair を置くと child の盤面になるか */
export function reaches(parent: PosNode, child: PosNode, e: MoveEdge, pair: string): boolean {
  const f = fieldFromString(parent.field);
  const p = pairAt(pair, 0);
  if (!f || !p) return false;
  const { field } = place(f, p, { col: e.col, rot: e.rot });
  return fieldToString(resolveChains(field).final) === child.field;
}

/**
 * parent の配ぷよ q から、線 e で child に着く配ぷよ（q＋ツモ）。着けなければ null。
 * ふつうは線に記録したツモで着くので、それを先に試す
 */
export function extendRoute(parent: PosNode, child: PosNode, e: MoveEdge, q: string): string | null {
  if (q.length >= MAX_MOVES * 2) return null;
  const tried = new Set<string>();
  for (const pair of [e.pair, ...candidatePairs(q)]) {
    if (tried.has(pair)) continue;
    tried.add(pair);
    if (isNormalized(q + pair) && reaches(parent, child, e, pair)) return q + pair;
  }
  return null;
}

/**
 * start の局面から子孫へたどり、親の配ぷよの続きを子の一覧に足す（グラフは書き換えない）。
 * 足した局面の新しい中身を返す
 */
export function propagateRoutes(
  g: Graph,
  start: Iterable<string>,
  now: string,
): { graph: Graph; updated: PosNode[] } {
  const nodes = new Map(g.nodes);
  const out = new Map<string, MoveEdge[]>();
  for (const e of g.edges.values()) {
    if (!g.nodes.has(e.from) || !g.nodes.has(e.to) || e.from === e.to) continue;
    (out.get(e.from) ?? out.set(e.from, []).get(e.from)!).push(e);
  }
  const updated = new Map<string, PosNode>();
  const queue = [...start].filter((id) => nodes.has(id));
  const queued = new Set(queue);
  while (queue.length > 0) {
    const p = queue.shift()!;
    queued.delete(p);
    const parent = nodes.get(p)!;
    for (const e of out.get(p) ?? []) {
      const child = nodes.get(e.to)!;
      const routes = [...child.routes];
      let added = false;
      for (const q of parent.routes) {
        if (routes.length >= MAX_ROUTES_PER_NODE) break;
        // 線に記録したツモで着く配ぷよがもうあれば、計算しない
        if (routes.includes(q + e.pair)) continue;
        const h = extendRoute(parent, child, e, q);
        if (h && !routes.includes(h)) {
          routes.push(h);
          added = true;
        }
      }
      if (!added) continue;
      const n: PosNode = { ...child, routes, updatedAt: now };
      nodes.set(n.id, n);
      updated.set(n.id, n);
      if (!queued.has(n.id)) {
        queued.add(n.id);
        queue.push(n.id);
      }
    }
  }
  return { graph: { nodes, edges: g.edges }, updated: [...updated.values()] };
}

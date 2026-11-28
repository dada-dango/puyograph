/**
 * 局面・線を消したあとに、「この形になる配ぷよ」の一覧（FR-26a）をグラフのつながりに合わせる。
 *
 * 決まり：
 * - 一覧に残すのは、グラフ上で0手からたどれる配ぷよだけ
 *   （1手目の配ぷよはいつでもたどれる。それより後は、1手前の局面の一覧にその配ぷよの1手前までがあり、
 *    その局面からこの局面への線があればたどれる）
 * - 一覧が空になる局面は残さない（グラフから切り離された局面になるので消す）
 * - ただし子孫の局面は、1手前の局面がまだつながっていれば、そこからの線で置き直した配ぷよを一覧に入れて残す
 *   （置き直したら本当にこの盤面になるかを、ルール処理で確かめる）
 *
 * 見直すのは、消したところより先の局面だけ。ほかの局面の一覧には手を付けない。
 */
import { deletionSet, nextSuffix, type Graph, type MoveEdge, type PosNode } from './graph';
import { extendRoute } from './routes';

export interface RemovalPlan {
  graph: Graph;
  /** 消える局面 */
  deletedNodes: PosNode[];
  /** 消える線の id */
  deletedEdges: string[];
  /** 一覧が変わって残る局面（新しい中身） */
  updatedNodes: PosNode[];
  /** 一覧から消える配ぷよの数（消える局面の分は数えない） */
  removedRoutes: number;
}


/**
 * 線を切る・局面を消す・一覧から配ぷよを外したあとの状態を計算する（グラフは書き換えない）。
 * - cutEdges：切る線
 * - deleteIds：消す局面（つながる線も消える）
 * - dropRoutes：一覧から外す配ぷよ（局面 id → 配ぷよ）
 * - noRescue：一覧が空になっても、置き直して残すことをしない局面（ユーザーが直接消した局面）
 */
export function planRemoval(
  g: Graph,
  opts: {
    cutEdges?: readonly string[];
    deleteIds?: ReadonlySet<string>;
    dropRoutes?: ReadonlyMap<string, readonly string[]>;
    noRescue?: ReadonlySet<string>;
  },
  now: string,
): RemovalPlan {
  const deleted = new Set(opts.deleteIds ?? []);
  const cut = new Set(opts.cutEdges ?? []);
  const edgeAlive = (e: MoveEdge) => !cut.has(e.id) && !deleted.has(e.from) && !deleted.has(e.to);

  const parents = new Map<string, MoveEdge[]>();
  const children = new Map<string, string[]>();
  for (const e of g.edges.values()) {
    if (!edgeAlive(e) || !g.nodes.has(e.from) || !g.nodes.has(e.to)) continue;
    (parents.get(e.to) ?? parents.set(e.to, []).get(e.to)!).push(e);
    (children.get(e.from) ?? children.set(e.from, []).get(e.from)!).push(e.to);
  }

  // 見直す局面：変えたところ（切った線の先、消した局面の子、一覧から外した局面）とその先の子孫
  const start: string[] = [];
  for (const id of cut) {
    const e = g.edges.get(id);
    if (e) start.push(e.to);
  }
  for (const e of g.edges.values()) if (deleted.has(e.from) && !deleted.has(e.to)) start.push(e.to);
  for (const id of opts.dropRoutes?.keys() ?? []) start.push(id);
  const region = new Set<string>();
  const st = start.filter((id) => g.nodes.has(id) && !deleted.has(id));
  while (st.length > 0) {
    const id = st.pop()!;
    if (region.has(id)) continue;
    region.add(id);
    st.push(...(children.get(id) ?? []));
  }

  // 一覧のうち、まだたどれる配ぷよ。見直さない局面は今の一覧をそのまま使う
  const valid = new Map<string, string[]>();
  for (const n of g.nodes.values()) if (!deleted.has(n.id) && !region.has(n.id)) valid.set(n.id, [...n.routes]);
  const items: { id: string; r: string }[] = [];
  for (const id of region) {
    valid.set(id, []);
    const drop = opts.dropRoutes?.get(id) ?? [];
    for (const r of g.nodes.get(id)!.routes) if (!drop.includes(r)) items.push({ id, r });
  }
  // 1手前までの配ぷよは必ず短いので、短い順に見れば1回で決まる
  items.sort((a, b) => a.r.length - b.r.length);
  for (const { id, r } of items) {
    const ok = r.length === 2 || (parents.get(id) ?? []).some((e) => valid.get(e.from)?.includes(r.slice(0, -2)));
    if (ok) valid.get(id)!.push(r);
  }

  // 一覧が空になった子孫は、まだつながっている1手前の局面から置き直して残す
  const noRescue = opts.noRescue ?? new Set<string>();
  for (let changed = true; changed; ) {
    changed = false;
    for (const id of region) {
      if (valid.get(id)!.length > 0 || noRescue.has(id)) continue;
      const node = g.nodes.get(id)!;
      found: for (const e of parents.get(id) ?? []) {
        const parent = g.nodes.get(e.from)!;
        for (const q of [...(valid.get(e.from) ?? [])].sort((a, b) => a.length - b.length)) {
          const h = extendRoute(parent, node, e, q);
          if (h) {
            valid.get(id)!.push(h);
            changed = true;
            break found;
          }
        }
      }
    }
  }

  // 一覧が空のままの局面は消す
  for (const id of region) if (valid.get(id)!.length === 0) deleted.add(id);

  const nodes = new Map(g.nodes);
  const edges = new Map(g.edges);
  const deletedNodes: PosNode[] = [];
  for (const id of deleted) {
    const n = g.nodes.get(id);
    if (n) deletedNodes.push(n);
    nodes.delete(id);
  }
  const deletedEdges: string[] = [];
  for (const e of g.edges.values()) {
    if (cut.has(e.id) || deleted.has(e.from) || deleted.has(e.to)) {
      edges.delete(e.id);
      deletedEdges.push(e.id);
    }
  }
  const updatedNodes: PosNode[] = [];
  let removedRoutes = 0;
  for (const id of region) {
    if (deleted.has(id)) continue;
    const old = g.nodes.get(id)!;
    const routes = valid.get(id)!;
    const same = routes.length === old.routes.length && routes.every((r, i) => r === old.routes[i]);
    if (same) continue;
    // 元の並び（保存した順）を保ち、置き直したものは後ろに付ける
    const ordered = [...old.routes.filter((r) => routes.includes(r)), ...routes.filter((r) => !old.routes.includes(r))];
    removedRoutes += old.routes.filter((r) => !routes.includes(r)).length;
    let n: PosNode = { ...old, routes: ordered, updatedAt: now };
    n = nameFromRoutes(nodes, n);
    nodes.set(id, n);
    updatedNodes.push(n);
  }
  return { graph: { nodes, edges }, deletedNodes, deletedEdges, updatedNodes, removedRoutes };
}

/**
 * 名前は必ず一覧の配ぷよから取る（FR-22）。代表の配ぷよが一覧にないときは、一覧の最初の配ぷよにする。
 * 後ろの部分は、新しい配ぷよの中で重ならなければそのまま、重なれば空いている番号にする
 */
function nameFromRoutes(nodes: ReadonlyMap<string, PosNode>, n: PosNode): PosNode {
  if (n.routes.length === 0 || n.routes.includes(n.haipuyo)) return n;
  const haipuyo = n.routes[0];
  const taken = [...nodes.values()].some((m) => m.id !== n.id && m.haipuyo === haipuyo && m.suffix === n.suffix);
  const suffix = taken ? nextSuffix({ nodes, edges: new Map() }, haipuyo) : n.suffix;
  return { ...n, haipuyo, suffix };
}

/** 名前の配ぷよが一覧にない局面の名前を付け直す（前の仕組みで保存したデータのため） */
export function fixNames(g: Graph, now: string): { graph: Graph; updated: PosNode[] } {
  const nodes = new Map(g.nodes);
  const updated: PosNode[] = [];
  for (const n of g.nodes.values()) {
    const m = nameFromRoutes(nodes, n);
    if (m === n) continue;
    const u = { ...m, updatedAt: now };
    nodes.set(u.id, u);
    updated.push(u);
  }
  return { graph: { nodes, edges: g.edges }, updated };
}

/**
 * 「この形になる配ぷよ」の一覧から配ぷよを消す（FR-26a）。
 * その配ぷよで来た「1手前の局面 → この局面」の線を切る。同じ線を通るほかの配ぷよも一覧から消える。
 * 子孫の一覧からも、たどれなくなった配ぷよを消す。一覧が空になった局面は消す
 * （この局面の一覧が空になったときは、この局面と、その先でつながりがなくなる子孫を消す）。
 * 1手目の配ぷよは消せない。
 */
export function routeRemovalPlan(
  g: Graph,
  id: string,
  haipuyo: string,
  now: string,
): { ok: true; plan: RemovalPlan; cutFrom: PosNode[] } | { ok: false; reason: string } {
  const node = g.nodes.get(id);
  if (!node) return { ok: false, reason: '局面が見つかりません' };
  if (!node.routes.includes(haipuyo)) return { ok: false, reason: 'その配ぷよは一覧にありません' };
  if (haipuyo.length <= 2) return { ok: false, reason: '1手目の配ぷよは消せません' };
  const prefix = haipuyo.slice(0, -2);
  const cutEdges: string[] = [];
  const cutFrom: PosNode[] = [];
  for (const e of g.edges.values()) {
    if (e.to !== id) continue;
    const p = g.nodes.get(e.from);
    if (p && p.routes.includes(prefix)) {
      cutEdges.push(e.id);
      cutFrom.push(p);
    }
  }
  const plan = planRemoval(
    g,
    { cutEdges, dropRoutes: new Map([[id, [haipuyo]]]), noRescue: new Set([id]) },
    now,
  );
  return { ok: true, plan, cutFrom };
}

/** 局面の削除（FR-28）。選んだ局面と、つながりがなくなる子孫を消し、残る局面の一覧を合わせる */
export function nodeDeletionPlan(g: Graph, id: string, now: string): RemovalPlan {
  const del = deletionSet(g, id);
  return planRemoval(g, { deleteIds: del }, now);
}

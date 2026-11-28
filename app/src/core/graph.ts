/**
 * 局面グラフ（requirements.md FR-20〜27）
 *
 * ノード＝局面（盤面）、エッジ＝手（親局面から子局面へ、どの列にどの向きで置いたか）。
 * 局面は盤面（13段目を含むぷよの配置。ABCD の並びまで一致）だけで決まる（FR-26）。
 * 局面の id はフィールドの文字列そのものなので、配ぷよや手順が違っても、
 * 同じ盤面に着いたら自然に1つのノードにまとまる。
 *
 * 状態は書き換えず、操作のたびに新しい Graph を返す。
 */
import type { Rotation } from './tsumo';
import { propagateRoutes } from './routes';

export interface PosNode {
  id: string;
  /** 代表の配ぷよ（最初に保存したときの配ぷよ。ABCD 表記）。名前と、この局面から始めるときに使う */
  haipuyo: string;
  /** この盤面になる配ぷよの一覧（FR-26a）。保存した順 */
  routes: string[];
  /** フィールド（78文字。field.ts の fieldToString） */
  field: string;
  /** 名前の「配ぷよ_」より後ろ（FR-22） */
  suffix: string;
  memo: string;
  tags: string[];
  createdAt: string;
  updatedAt: string;
}

export interface MoveEdge {
  /** 「親 id>子 id」 */
  id: string;
  from: string;
  to: string;
  /** 軸ぷよの列（0〜5）と子ぷよの向き */
  col: number;
  rot: Rotation;
  /** 置いたツモ（ABCD 2文字）。最初に保存したときのもの */
  pair: string;
}

export interface Graph {
  readonly nodes: ReadonlyMap<string, PosNode>;
  readonly edges: ReadonlyMap<string, MoveEdge>;
}

export const MAX_SUFFIX_LENGTH = 30;
export const MAX_TAG_LENGTH = 30;

export function emptyGraph(): Graph {
  return { nodes: new Map(), edges: new Map() };
}

/** 局面の id（盤面だけで決まる） */
export function nodeId(field: string): string {
  return field;
}

export function edgeId(from: string, to: string): string {
  return `${from}>${to}`;
}

export function nodeName(n: Pick<PosNode, 'haipuyo' | 'suffix'>): string {
  return `${n.haipuyo}_${n.suffix}`;
}

/** 手数。その盤面にたどり着いた、いちばん少ない手数（グラフの列に使う） */
export function nodeMove(n: Pick<PosNode, 'haipuyo' | 'routes'>): number {
  let len = n.haipuyo.length;
  for (const r of n.routes) len = Math.min(len, r.length);
  return len / 2;
}

/** 配ぷよの最後のツモ（ABCD 2文字） */
function lastPair(haipuyo: string): string {
  return haipuyo.slice(-2);
}

function sameHaipuyo(g: Graph, haipuyo: string): PosNode[] {
  const out: PosNode[] = [];
  for (const n of g.nodes.values()) if (n.haipuyo === haipuyo) out.push(n);
  return out;
}

/** 新しく保存する局面の名前の番号（同じ配ぷよの中で使われていない、いちばん小さい番号） */
export function nextSuffix(g: Graph, haipuyo: string): string {
  const used = new Set(sameHaipuyo(g, haipuyo).map((n) => n.suffix));
  let n = 1;
  while (used.has(String(n))) n++;
  return String(n);
}

/** 保存する経路の1局面。via はひとつ前の局面からの手 */
export interface PathStep {
  haipuyo: string;
  field: string;
  via?: { col: number; rot: Rotation };
}

export interface SaveResult {
  graph: Graph;
  /** 新しく作ったノード */
  createdNodes: PosNode[];
  /** すでにあって、配ぷよの一覧に配ぷよを足したノード */
  updatedNodes: PosNode[];
  /** 新しく作ったエッジ */
  createdEdges: MoveEdge[];
  /** 経路の最後の局面の id */
  lastId: string | null;
}

/**
 * 経路をまとめて保存する（FR-21）。すでにある局面・手はそのまま使う（FR-26）。
 * すでにある局面に別の配ぷよで着いたときは、その配ぷよを一覧に足す（FR-26a）。
 * path の最初の局面には親をつながない。
 */
export function savePath(g: Graph, path: readonly PathStep[], now: string): SaveResult {
  const nodes = new Map(g.nodes);
  const edges = new Map(g.edges);
  const created = new Map<string, PosNode>();
  const updated = new Map<string, PosNode>();
  const createdEdges: MoveEdge[] = [];
  let prev: string | null = null;
  for (const step of path) {
    const id = nodeId(step.field);
    const old = nodes.get(id);
    if (!old) {
      const node: PosNode = {
        id,
        haipuyo: step.haipuyo,
        routes: [step.haipuyo],
        field: step.field,
        suffix: nextSuffix({ nodes, edges }, step.haipuyo),
        memo: '',
        tags: [],
        createdAt: now,
        updatedAt: now,
      };
      nodes.set(id, node);
      created.set(id, node);
    } else if (!old.routes.includes(step.haipuyo)) {
      const node: PosNode = { ...old, routes: [...old.routes, step.haipuyo], updatedAt: now };
      nodes.set(id, node);
      if (created.has(id)) created.set(id, node);
      else updated.set(id, node);
    }
    if (prev !== null && prev !== id && step.via) {
      const eid = edgeId(prev, id);
      if (!edges.has(eid)) {
        const edge: MoveEdge = {
          id: eid,
          from: prev,
          to: id,
          col: step.via.col,
          rot: step.via.rot,
          pair: lastPair(step.haipuyo),
        };
        edges.set(eid, edge);
        createdEdges.push(edge);
      }
    }
    prev = id;
  }
  // 合流したら、その先の子孫の一覧にも、新しい配ぷよの続きを足す（FR-26a）
  const p = propagateRoutes(
    { nodes, edges },
    path.map((s) => nodeId(s.field)),
    now,
  );
  for (const n of p.updated) {
    if (created.has(n.id)) created.set(n.id, n);
    else updated.set(n.id, n);
  }
  return {
    graph: p.graph,
    createdNodes: [...created.values()],
    updatedNodes: [...updated.values()],
    createdEdges,
    lastId: prev,
  };
}

// 「この形になる配ぷよ」の一覧から配ぷよを消す処理は prune.ts（線を切り、つながりに合わせて一覧を直す）

export type RenameResult =
  | { ok: true; graph: Graph; node: PosNode }
  | { ok: false; reason: string };

/**
 * 名前の後ろの部分を変える（FR-22）。同じ配ぷよの中で重なる名前にはできない。
 */
export function renameNode(g: Graph, id: string, suffix: string, now: string): RenameResult {
  const node = g.nodes.get(id);
  if (!node) return { ok: false, reason: '局面が見つかりません' };
  const s = suffix.trim();
  if (s === '') return { ok: false, reason: '名前の後ろの部分を入力してください' };
  if (s.length > MAX_SUFFIX_LENGTH) return { ok: false, reason: `${MAX_SUFFIX_LENGTH}文字以内にしてください` };
  if (s === node.suffix) return { ok: true, graph: g, node };
  if (sameHaipuyo(g, node.haipuyo).some((n) => n.id !== id && n.suffix === s)) {
    return { ok: false, reason: `「${node.haipuyo}_${s}」はすでにあります` };
  }
  return updateNode(g, id, { suffix: s }, now) as RenameResult;
}

/** メモ・タグなどを変える（FR-23） */
export function updateNode(
  g: Graph,
  id: string,
  patch: Partial<Pick<PosNode, 'memo' | 'tags' | 'suffix'>>,
  now: string,
): { ok: true; graph: Graph; node: PosNode } | { ok: false; reason: string } {
  const node = g.nodes.get(id);
  if (!node) return { ok: false, reason: '局面が見つかりません' };
  const next: PosNode = { ...node, ...patch, updatedAt: now };
  const nodes = new Map(g.nodes);
  nodes.set(id, next);
  return { ok: true, graph: { nodes, edges: g.edges }, node: next };
}

/** タグを整える：前後の空白を除き、空・重複を除く */
export function cleanTags(tags: readonly string[]): string[] {
  const out: string[] = [];
  for (const t of tags) {
    const s = t.trim().slice(0, MAX_TAG_LENGTH);
    if (s !== '' && !out.includes(s)) out.push(s);
  }
  return out;
}

/**
 * 局面を削除するときに消える局面（FR-28）。
 * 選んだ局面と、その先の子孫。ただし、消さない局面からもつながっている局面（合流点）は残し、そこから先も残す。
 * つまり「親がすべて消える局面」だけを消していく。
 */
export function deletionSet(g: Graph, id: string): Set<string> {
  if (!g.nodes.has(id)) return new Set();
  const parents = new Map<string, string[]>();
  const children = new Map<string, string[]>();
  for (const e of g.edges.values()) {
    if (!g.nodes.has(e.from) || !g.nodes.has(e.to)) continue;
    (parents.get(e.to) ?? parents.set(e.to, []).get(e.to)!).push(e.from);
    (children.get(e.from) ?? children.set(e.from, []).get(e.from)!).push(e.to);
  }
  const del = new Set([id]);
  // 親はほとんど手数が小さいので、手数の小さい順に見ていく。
  // 判定できる局面がなくなるまでくり返す（連鎖で手数が前後するときや、まれなループにも対応する）。
  // ループの中の局面は、ループの外の親がすべて消えても残ることがある（消しすぎるよりよい）
  const move = (x: string) => nodeMove(g.nodes.get(x)!);
  let changed = true;
  while (changed) {
    changed = false;
    const frontier = new Set<string>();
    for (const d of del) for (const c of children.get(d) ?? []) if (!del.has(c)) frontier.add(c);
    const list = [...frontier].sort((a, b) => move(a) - move(b));
    for (const c of list) {
      if ((parents.get(c) ?? []).every((p) => del.has(p))) {
        del.add(c);
        changed = true;
      }
    }
  }
  return del;
}

/** 局面と、それにつながる手をまとめて消す。消した手の id も返す */
export function deleteNodes(g: Graph, ids: ReadonlySet<string>): { graph: Graph; edgeIds: string[] } {
  const nodes = new Map(g.nodes);
  const edges = new Map(g.edges);
  const edgeIds: string[] = [];
  for (const id of ids) nodes.delete(id);
  for (const e of g.edges.values()) {
    if (ids.has(e.from) || ids.has(e.to)) {
      edges.delete(e.id);
      edgeIds.push(e.id);
    }
  }
  return { graph: { nodes, edges }, edgeIds };
}

/** 親局面（1手前）。FR-27 */
export function parentsOf(g: Graph, id: string): { edge: MoveEdge; node: PosNode }[] {
  const out: { edge: MoveEdge; node: PosNode }[] = [];
  for (const e of g.edges.values()) {
    if (e.to !== id) continue;
    const node = g.nodes.get(e.from);
    if (node) out.push({ edge: e, node });
  }
  return out.sort((a, b) => a.node.createdAt.localeCompare(b.node.createdAt));
}

/** 子局面（1手後）。FR-27 */
export function childrenOf(g: Graph, id: string): { edge: MoveEdge; node: PosNode }[] {
  const out: { edge: MoveEdge; node: PosNode }[] = [];
  for (const e of g.edges.values()) {
    if (e.from !== id) continue;
    const node = g.nodes.get(e.to);
    if (node) out.push({ edge: e, node });
  }
  return out.sort((a, b) => a.node.createdAt.localeCompare(b.node.createdAt));
}

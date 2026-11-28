/**
 * 全体グラフの表示（FR-40〜43）で使う計算。画面には関係しない
 */
import { nodeMove, type Graph } from './graph';

function childIndex(g: Graph): Map<string, string[]> {
  const out = new Map<string, string[]>();
  for (const e of g.edges.values()) {
    if (!g.nodes.has(e.from) || !g.nodes.has(e.to)) continue;
    const list = out.get(e.from);
    if (list) list.push(e.to);
    else out.set(e.from, [e.to]);
  }
  return out;
}

function parentIndex(g: Graph): Map<string, string[]> {
  const out = new Map<string, string[]>();
  for (const e of g.edges.values()) {
    if (!g.nodes.has(e.from) || !g.nodes.has(e.to)) continue;
    const list = out.get(e.to);
    if (list) list.push(e.from);
    else out.set(e.to, [e.from]);
  }
  return out;
}

/**
 * たどり始める局面。親のない局面に加えて、まれなループ（連鎖で前と同じ盤面に戻るなど）で
 * どこからもたどれない局面があれば、その中で手数のいちばん小さい局面も加える
 */
function rootsOf(g: Graph, parents: Map<string, string[]>, children: Map<string, string[]>): string[] {
  const roots = [...g.nodes.keys()].filter((id) => !parents.has(id));
  const reached = new Set<string>();
  const walk = (start: string) => {
    const st = [start];
    while (st.length > 0) {
      const id = st.pop()!;
      if (reached.has(id)) continue;
      reached.add(id);
      st.push(...(children.get(id) ?? []));
    }
  };
  roots.forEach(walk);
  if (reached.size < g.nodes.size) {
    const rest = [...g.nodes.values()].filter((n) => !reached.has(n.id)).sort((a, b) => nodeMove(a) - nodeMove(b));
    for (const n of rest) {
      if (reached.has(n.id)) continue;
      roots.push(n.id);
      walk(n.id);
    }
  }
  return roots;
}

export interface Visibility {
  /** 表示する局面 */
  visible: Set<string>;
  /** 折りたたんだ局面ごとの、隠れている局面の数 */
  hiddenCount: Map<string, number>;
  /** 子がある局面（折りたたみのボタンを出す） */
  hasChildren: Set<string>;
}

/**
 * 部分木の折りたたみ（FR-43）。
 * 親のない局面から子へたどり、折りたたんだ局面より先へは進まない。
 * 合流している局面は、折りたたんでいない別の親からたどれれば表示する。
 */
export function computeVisibility(g: Graph, collapsed: ReadonlySet<string>): Visibility {
  const children = childIndex(g);
  const parents = parentIndex(g);
  const roots = rootsOf(g, parents, children);
  const visible = new Set<string>(roots);
  const stack: string[] = [...roots];
  while (stack.length > 0) {
    const id = stack.pop()!;
    if (collapsed.has(id)) continue;
    for (const c of children.get(id) ?? []) {
      if (!visible.has(c)) {
        visible.add(c);
        stack.push(c);
      }
    }
  }

  const hiddenCount = new Map<string, number>();
  for (const id of collapsed) {
    if (!visible.has(id)) continue;
    const seen = new Set<string>();
    const st = [...(children.get(id) ?? [])];
    while (st.length > 0) {
      const c = st.pop()!;
      if (seen.has(c)) continue;
      seen.add(c);
      st.push(...(children.get(c) ?? []));
    }
    let n = 0;
    for (const c of seen) if (!visible.has(c)) n++;
    hiddenCount.set(id, n);
  }
  return { visible, hiddenCount, hasChildren: new Set(children.keys()) };
}

/** その局面のすべての祖先（検索結果を表示するために、折りたたみを開くのに使う） */
export function ancestorsOf(g: Graph, id: string): Set<string> {
  const parents = parentIndex(g);
  const out = new Set<string>();
  const st = [...(parents.get(id) ?? [])];
  while (st.length > 0) {
    const p = st.pop()!;
    if (out.has(p)) continue;
    out.add(p);
    st.push(...(parents.get(p) ?? []));
  }
  return out;
}

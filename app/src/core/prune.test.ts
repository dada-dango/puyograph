import { describe, expect, it } from 'vitest';
import { emptyGraph, nodeId, nodeName, savePath, type Graph, type PathStep } from './graph';
import { newGame, placeCurrent, playLine } from './game';
import { fieldToString } from './field';
import { seededRng } from './random';
import { nodeDeletionPlan, routeRemovalPlan } from './prune';
import type { TsumoPos } from './tsumo';

const T = '2026-11-28T00:00:00Z';

/** 配ぷよ prefix を、順に pos へ置いた経路 */
function path(prefix: string, ...pos: TsumoPos[]): PathStep[] {
  let s = newGame(seededRng(1), prefix);
  for (const p of pos) s = placeCurrent(s, p);
  return playLine(s)
    .filter((p) => p.move > 0)
    .map((p) => ({ haipuyo: p.haipuyo, field: fieldToString(p.field), via: p.pos }));
}
const idOf = (steps: PathStep[], i = steps.length - 1) => nodeId(steps[i].field);

// ABAA：AB を1列目に縦、AA を2列目に縦。AAAB：AA を2列目、AB を1列目。どちらも同じ盤面になる
const L0 = { col: 0, rot: 0 } as const;
const L1 = { col: 1, rot: 0 } as const;
const L3 = { col: 3, rot: 0 } as const;
const viaABAA = path('ABAACC', L0, L1, L3);
const viaAAAB = path('AAABCC', L1, L0, L3);

function build(...paths: PathStep[][]): Graph {
  let g = emptyGraph();
  for (const p of paths) g = savePath(g, p, T).graph;
  return g;
}

describe('合流したら子孫の一覧にも足す（FR-26a）', () => {
  it('あとから別の配ぷよで合流すると、その先の子孫にも続きの配ぷよが入る', () => {
    // 先に ABAA→CC まで保存し、あとから AAAB で X に合流する（Y までは打たない）
    const g = build(viaABAA, path('AAAB', L1, L0));
    expect(g.nodes.get(idOf(viaABAA, 2))!.routes).toEqual(['ABAACC', 'AAABCC']);
  });

  it('保存の結果にも、一覧が増えた局面として入る', () => {
    const g = build(viaABAA);
    const r = savePath(g, path('AAAB', L1, L0), T);
    expect(r.updatedNodes.map((n) => n.id).sort()).toEqual([idOf(viaABAA, 1), idOf(viaABAA, 2)].sort());
  });
});

describe('この形になる配ぷよを消す（FR-26a）', () => {
  it('前提：2つの配ぷよが同じ盤面に合流している', () => {
    expect(idOf(viaABAA, 1)).toBe(idOf(viaAAAB, 1));
    const g = build(viaABAA, path('AAAB', L1, L0));
    expect(g.nodes.get(idOf(viaABAA, 1))!.routes).toEqual(['ABAA', 'AAAB']);
  });

  it('配ぷよが複数あるときは、その配ぷよで来た線だけを切る。局面は残る', () => {
    const g = build(path('ABAA', L0, L1), path('AAAB', L1, L0));
    const x = idOf(viaABAA, 1);
    const r = routeRemovalPlan(g, x, 'ABAA', T);
    if (!r.ok) throw new Error(r.reason);
    expect(r.plan.deletedEdges).toEqual([`${idOf(viaABAA, 0)}>${x}`]);
    expect(r.plan.deletedNodes).toEqual([]);
    expect(r.plan.graph.nodes.get(x)!.routes).toEqual(['AAAB']);
  });

  it('名前の配ぷよが一覧から消えたら、名前を一覧の配ぷよに付け直す（FR-22）', () => {
    const g = build(path('ABAA', L0, L1), path('AAAB', L1, L0));
    const x = idOf(viaABAA, 1);
    expect(nodeName(g.nodes.get(x)!)).toBe('ABAA_1');
    const r = routeRemovalPlan(g, x, 'ABAA', T);
    if (!r.ok) throw new Error(r.reason);
    expect(nodeName(r.plan.graph.nodes.get(x)!)).toBe('AAAB_1');
  });

  it('付け直した名前が重なるときは、空いている番号にする', () => {
    // AAAB で別の盤面（AA を3列目）も保存して、AAAB_1 を先に使っておく
    const g = build(path('AAAB', L1, L3), path('ABAA', L0, L1), path('AAAB', L1, L0));
    const x = idOf(viaABAA, 1);
    const r = routeRemovalPlan(g, x, 'ABAA', T);
    if (!r.ok) throw new Error(r.reason);
    expect(nodeName(r.plan.graph.nodes.get(x)!)).toBe('AAAB_2');
  });

  it('子孫の一覧からもたどれなくなった配ぷよを消し、まだつながっていれば置き直した配ぷよを入れる', () => {
    // 子 Y は ABAA の続き（ABAACC）でしか保存していない
    const g = build(viaABAA, path('AAAB', L1, L0));
    const x = idOf(viaABAA, 1);
    const y = idOf(viaABAA, 2);
    const r = routeRemovalPlan(g, x, 'ABAA', T);
    if (!r.ok) throw new Error(r.reason);
    // Y は X からまだつながっているので残り、一覧は AAAB の続きになる
    expect(r.plan.graph.nodes.get(y)!.routes).toEqual(['AAABCC']);
    expect(r.plan.deletedNodes).toEqual([]);
  });

  it('同じ線を通るほかの配ぷよも一覧から消える。一覧が空になった局面は消す', () => {
    const g = build(viaABAA, viaAAAB);
    const y = idOf(viaABAA, 2);
    expect(g.nodes.get(y)!.routes).toEqual(['ABAACC', 'AAABCC']);
    const r = routeRemovalPlan(g, y, 'ABAACC', T);
    if (!r.ok) throw new Error(r.reason);
    // ABAACC と AAABCC は同じ線（X → Y）を通るので、どちらも消えて Y は消える
    expect(r.plan.deletedNodes.map((n) => n.id)).toEqual([y]);
  });

  it('配ぷよが1つしかないときは、その局面と、つながりがなくなる子孫を消す', () => {
    const g = build(viaABAA);
    const x = idOf(viaABAA, 1);
    const r = routeRemovalPlan(g, x, 'ABAA', T);
    if (!r.ok) throw new Error(r.reason);
    expect(new Set(r.plan.deletedNodes.map((n) => n.id))).toEqual(new Set([x, idOf(viaABAA, 2)]));
    // 1手目の局面は残る
    expect(r.plan.graph.nodes.has(idOf(viaABAA, 0))).toBe(true);
  });

  it('1手目の配ぷよは消せない', () => {
    const g = build(viaABAA);
    expect(routeRemovalPlan(g, idOf(viaABAA, 0), 'AB', T).ok).toBe(false);
  });
});

describe('局面の削除のあとも一覧を合わせる（FR-28）', () => {
  it('合流点は残り、消した局面を通る配ぷよは一覧から消える', () => {
    const g = build(viaABAA, viaAAAB);
    // ABAA 側の1手目（AB）を消す
    const plan = nodeDeletionPlan(g, idOf(viaABAA, 0), T);
    const x = idOf(viaABAA, 1);
    expect(plan.graph.nodes.get(x)!.routes).toEqual(['AAAB']);
    expect(plan.graph.nodes.get(idOf(viaABAA, 2))!.routes).toEqual(['AAABCC']);
  });
});

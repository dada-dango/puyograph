import { describe, expect, it } from 'vitest';
import {
  childrenOf,
  cleanTags,
  deleteNodes,
  deletionSet,
  emptyGraph,
  nodeId,
  nodeMove,
  nodeName,
  nextSuffix,
  parentsOf,
  renameNode,
  savePath,
  updateNode,
  type PathStep,
} from './graph';
import { jumpTo, newGame, placeCurrent, playLine, undo, currentMove } from './game';
import { seededRng } from './random';

const T = '2026-11-21T00:00:00Z';
const F = (c: string) => c.padEnd(78, '.');

// 1手目 AB を2通りに置き、どちらも2手目で同じ局面に着く（合流）
const pathA: PathStep[] = [
  { haipuyo: 'AB', field: F('AB') },
  { haipuyo: 'ABAB', field: F('ABAB'), via: { col: 2, rot: 1 } },
];
const pathB: PathStep[] = [
  { haipuyo: 'AB', field: F('..AB') },
  { haipuyo: 'ABAB', field: F('ABAB'), via: { col: 0, rot: 1 } },
];

describe('savePath（FR-21, FR-22, FR-26）', () => {
  it('経路の局面とその間の手をまとめて保存し、名前を付ける', () => {
    const r = savePath(emptyGraph(), pathA, T);
    expect(r.createdNodes.map(nodeName)).toEqual(['AB_1', 'ABAB_1']);
    expect(r.createdEdges).toHaveLength(1);
    expect(r.lastId).toBe(nodeId(F('ABAB')));
  });

  it('同じ局面は1つにまとめ、同じ配ぷよの別の局面には次の番号を付ける', () => {
    let g = savePath(emptyGraph(), pathA, T).graph;
    const r = savePath(g, pathB, T);
    g = r.graph;
    expect(r.createdNodes.map(nodeName)).toEqual(['AB_2']);
    expect(r.createdEdges).toHaveLength(1);
    expect(g.nodes.size).toBe(3);
    // 合流：ABAB_1 の親は2つ
    const merged = nodeId(F('ABAB'));
    expect(parentsOf(g, merged).map((p) => nodeName(p.node))).toEqual(['AB_1', 'AB_2']);
    expect(childrenOf(g, nodeId(F('AB'))).map((c) => nodeName(c.node))).toEqual(['ABAB_1']);
  });

  it('同じ経路をもう一度保存しても増えない', () => {
    const g = savePath(emptyGraph(), pathA, T).graph;
    const r = savePath(g, pathA, T);
    expect(r.createdNodes).toEqual([]);
    expect(r.createdEdges).toEqual([]);
  });

  it('番号は使われていないいちばん小さいもの', () => {
    let g = savePath(emptyGraph(), pathA, T).graph;
    const r = renameNode(g, nodeId(F('AB')), 'GTR', T);
    if (!r.ok) throw new Error(r.reason);
    g = r.graph;
    expect(nextSuffix(g, 'AB')).toBe('1');
  });
});

describe('盤面だけで合流する（FR-26, FR-26a）', () => {
  // ABCDACAD と ABCDADAC：3手目と4手目の順が違っても、最後の盤面が同じなら1つの局面
  const pathC: PathStep[] = [
    { haipuyo: 'AB', field: F('AB') },
    { haipuyo: 'ABCD', field: F('ABCD'), via: { col: 2, rot: 1 } },
    { haipuyo: 'ABCDAC', field: F('ABCDAC'), via: { col: 4, rot: 1 } },
    { haipuyo: 'ABCDACAD', field: F('ABCDACAD'), via: { col: 0, rot: 0 } },
  ];
  const pathD: PathStep[] = [
    { haipuyo: 'AB', field: F('AB') },
    { haipuyo: 'ABCD', field: F('ABCD'), via: { col: 2, rot: 1 } },
    { haipuyo: 'ABCDAD', field: F('ABCD....AD'), via: { col: 0, rot: 0 } },
    { haipuyo: 'ABCDADAC', field: F('ABCDACAD'), via: { col: 4, rot: 1 } },
  ];

  it('配ぷよが違っても、盤面が同じなら1つにまとめ、配ぷよを一覧に足す', () => {
    const g = savePath(emptyGraph(), pathC, T).graph;
    const r = savePath(g, pathD, T);
    expect(r.createdNodes.map(nodeName)).toEqual(['ABCDAD_1']);
    expect(r.updatedNodes.map(nodeName)).toEqual(['ABCDACAD_1']);
    const merged = r.graph.nodes.get(nodeId(F('ABCDACAD')))!;
    expect(merged.routes).toEqual(['ABCDACAD', 'ABCDADAC']);
    // 名前は最初に保存した配ぷよのまま
    expect(nodeName(merged)).toBe('ABCDACAD_1');
    expect(parentsOf(r.graph, merged.id)).toHaveLength(2);
  });

  it('手には置いたツモを記録する', () => {
    const r = savePath(savePath(emptyGraph(), pathC, T).graph, pathD, T);
    const e = r.graph.edges.get(`${nodeId(F('ABCD....AD'))}>${nodeId(F('ABCDACAD'))}`)!;
    expect(e.pair).toBe('AC');
  });

  it('同じ配ぷよでもう一度保存しても、一覧は増えない', () => {
    const g = savePath(emptyGraph(), pathC, T).graph;
    const r = savePath(g, pathC, T);
    expect(r.updatedNodes).toEqual([]);
  });

  it('列（手数）は、たどり着いたいちばん少ない手数', () => {
    expect(nodeMove({ haipuyo: 'ABABAB', routes: ['ABABAB', 'AB'] })).toBe(1);
  });
});

describe('renameNode（FR-22）', () => {
  const base = savePath(savePath(emptyGraph(), pathA, T).graph, pathB, T).graph;
  const id1 = nodeId(F('AB'));

  it('後ろの部分を変えられる', () => {
    const r = renameNode(base, id1, ' GTR右 ', T);
    expect(r.ok && nodeName(r.node)).toBe('AB_GTR右');
  });

  it('同じ配ぷよの中で重なる名前にはできない', () => {
    const r = renameNode(base, id1, '2', T);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.reason).toContain('AB_2');
  });

  it('別の配ぷよとなら重なってもよい', () => {
    expect(renameNode(base, nodeId(F('ABAB')), '2', T).ok).toBe(true);
  });

  it('空にはできない', () => {
    expect(renameNode(base, id1, '  ', T).ok).toBe(false);
  });
});

describe('updateNode・cleanTags（FR-23）', () => {
  it('メモとタグ', () => {
    const g = savePath(emptyGraph(), pathA, T).graph;
    const r = updateNode(g, nodeId(F('AB')), { memo: 'メモ', tags: cleanTags([' GTR ', 'GTR', '', '土台']) }, T);
    expect(r.ok && r.node.memo).toBe('メモ');
    expect(r.ok && r.node.tags).toEqual(['GTR', '土台']);
  });
});

describe('削除（FR-28）', () => {
  /**
   * X ─ A ─ C
   *   └ B ─┐
   * Y ─────┴ D ─ E
   */
  const P = (h: string, f: string, via?: boolean): PathStep => ({ haipuyo: h, field: F(f), via: via ? { col: 0, rot: 0 } : undefined });
  let g = savePath(emptyGraph(), [P('AB', 'X'), P('ABAB', 'A', true), P('ABABAB', 'C', true)], T).graph;
  g = savePath(g, [P('AB', 'X'), P('ABAB', 'B', true), P('ABABAB', 'D', true), P('ABABABAB', 'E', true)], T).graph;
  g = savePath(g, [P('AB', 'Y'), P('ABAB', 'Y2', true), P('ABABAB', 'D', true)], T).graph;
  const id = (_h: string, f: string) => nodeId(F(f));

  it('選んだ局面と子孫を消す。合流点から先は残す', () => {
    const del = deletionSet(g, id('AB', 'X'));
    expect(del).toEqual(new Set([id('AB', 'X'), id('ABAB', 'A'), id('ABABAB', 'C'), id('ABAB', 'B')]));
  });

  it('合流点の親がすべて消えるなら、合流点から先も消す', () => {
    // B と Y2 の両方が親の D は、B を消しても残る
    expect(deletionSet(g, id('ABAB', 'B'))).toEqual(new Set([id('ABAB', 'B')]));
    // Y を消すと Y2 は消えるが、D には B が残るので D は残る
    expect(deletionSet(g, id('AB', 'Y'))).toEqual(new Set([id('AB', 'Y'), id('ABAB', 'Y2')]));
  });

  it('局面とつながる手を消す', () => {
    const del = deletionSet(g, id('AB', 'X'));
    const r = deleteNodes(g, del);
    expect(r.graph.nodes.size).toBe(g.nodes.size - 4);
    for (const e of r.graph.edges.values()) {
      expect(del.has(e.from) || del.has(e.to)).toBe(false);
    }
    // D の親は Y2 だけになる
    expect(parentsOf(r.graph, id('ABABAB', 'D')).map((p) => p.node.field)).toEqual([F('Y2')]);
  });

  it('消した番号は次の保存で使い直す', () => {
    const r = deleteNodes(g, deletionSet(g, id('AB', 'X')));
    expect(nextSuffix(r.graph, 'AB')).toBe('1');
  });
});

describe('playLine・jumpTo', () => {
  it('履歴の局面を並べ、その中の局面へ移れる', () => {
    const rng = seededRng(1);
    let s = newGame(rng);
    s = placeCurrent(s, { col: 0, rot: 0 });
    s = placeCurrent(s, { col: 1, rot: 0 });
    s = placeCurrent(s, { col: 2, rot: 0 });
    s = undo(s);
    const line = playLine(s);
    expect(line.map((p) => p.move)).toEqual([0, 1, 2, 3]);
    expect(line[2].pos).toEqual({ col: 1, rot: 0 });
    expect(currentMove(jumpTo(s, 1))).toBe(1);
    expect(currentMove(jumpTo(s, 3))).toBe(3);
  });
});

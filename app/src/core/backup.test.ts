import { describe, expect, it } from 'vitest';
import { backupOverdue, exportGraph, exportV1, graphFromBackup, mergeInto, parseBackup } from './backup';
import { emptyGraph, nodeId, nodeName, savePath, updateNode, type Graph, type PathStep } from './graph';
import { newGame, placeCurrent, playLine } from './game';
import { fieldToString } from './field';
import { seededRng } from './random';
import type { TsumoPos } from './tsumo';
import type { V1Node } from './migrate';

const T = '2026-11-28T00:00:00.000Z';

function path(prefix: string, ...pos: TsumoPos[]): PathStep[] {
  let s = newGame(seededRng(1), prefix);
  for (const p of pos) s = placeCurrent(s, p);
  return playLine(s)
    .filter((p) => p.move > 0)
    .map((p) => ({ haipuyo: p.haipuyo, field: fieldToString(p.field), via: p.pos }));
}
const L0 = { col: 0, rot: 0 } as const;
const L1 = { col: 1, rot: 0 } as const;
const L3 = { col: 3, rot: 0 } as const;
const roundTrip = (g: Graph) => parseBackup(JSON.stringify(exportGraph(g, T)));

describe('書き出しと読み込み（FR-50）', () => {
  const g = savePath(emptyGraph(), path('ABAACC', L0, L1, L3), T).graph;

  it('書き出したファイルを読み込むと、同じ局面と線に戻る', () => {
    const r = roundTrip(g);
    if (!r.ok) throw new Error(r.reason);
    expect(r.nodes).toEqual([...g.nodes.values()]);
    expect(r.edges).toEqual([...g.edges.values()]);
  });

  it('空のデータに読み込むと、元どおりになる', () => {
    const r = roundTrip(g);
    if (!r.ok) throw new Error(r.reason);
    const m = mergeInto(emptyGraph(), r.nodes, r.edges, T);
    expect([...m.graph.nodes.values()]).toEqual([...g.nodes.values()]);
    expect(m.createdNodes).toHaveLength(3);
  });

  it('他人のデータは、自分のデータと別のグラフになる（FR-52）', () => {
    const r = roundTrip(g);
    if (!r.ok) throw new Error(r.reason);
    const shared = graphFromBackup(r.nodes, r.edges, T);
    expect([...shared.nodes.values()]).toEqual([...g.nodes.values()]);
    expect([...shared.edges.values()]).toEqual([...g.edges.values()]);
    expect(shared).not.toBe(g);
  });

  it('同じデータを読み込んでも何も増えない', () => {
    const r = roundTrip(g);
    if (!r.ok) throw new Error(r.reason);
    const m = mergeInto(g, r.nodes, r.edges, T);
    expect(m.createdNodes).toEqual([]);
    expect(m.updatedNodes).toEqual([]);
    expect(m.createdEdges).toEqual([]);
  });

  it('同じ盤面はまとめる。配ぷよの一覧・タグは合わせ、メモはつなげ、名前は今のデータのもの', () => {
    const x = nodeId(path('ABAA', L0, L1)[1].field);
    const mine = updateNode(g, x, { memo: '自分のメモ', tags: ['GTR'] }, T);
    if (!mine.ok) throw new Error('');
    // 友人のデータ：AAAB で同じ盤面に来て、別のメモとタグを付けた
    let other = savePath(emptyGraph(), path('AAAB', L1, L0), T).graph;
    const u = updateNode(other, x, { memo: '友人のメモ', tags: ['GTR', '土台'] }, T);
    if (!u.ok) throw new Error('');
    other = u.graph;
    const r = roundTrip(other);
    if (!r.ok) throw new Error(r.reason);
    const m = mergeInto(mine.graph, r.nodes, r.edges, T);
    const n = m.graph.nodes.get(x)!;
    expect(nodeName(n)).toBe('ABAA_1');
    expect(n.routes).toEqual(['ABAA', 'AAAB']);
    expect(n.tags).toEqual(['GTR', '土台']);
    expect(n.memo).toBe('自分のメモ\n\n友人のメモ');
    // 合流の先の子孫にも、友人の配ぷよの続きが入る
    const y = nodeId(path('ABAACC', L0, L1, L3)[2].field);
    expect(m.graph.nodes.get(y)!.routes).toEqual(['ABAACC', 'AAABCC']);
  });

  it('新しい局面の名前が重なるときは番号を付け直す', () => {
    // 今のデータ：AB を1列目に置いた AB_1。読み込むデータ：AB を3列目に置いた AB_1
    const a = savePath(emptyGraph(), path('AB', L0), T).graph;
    const b = savePath(emptyGraph(), path('AB', L3), T).graph;
    const r = roundTrip(b);
    if (!r.ok) throw new Error(r.reason);
    const m = mergeInto(a, r.nodes, r.edges, T);
    expect([...m.graph.nodes.values()].map(nodeName).sort()).toEqual(['AB_1', 'AB_2']);
    expect(m.renamed).toBe(1);
  });
});

describe('読み込むファイルの検査（NFR-08）', () => {
  const g = savePath(emptyGraph(), path('ABAA', L0, L1), T).graph;
  const file = () => JSON.parse(JSON.stringify(exportGraph(g, T)));
  const parse = (d: unknown) => parseBackup(JSON.stringify(d));

  it('JSON でないもの、このツールの形式でないものは弾く', () => {
    expect(parseBackup('not json').ok).toBe(false);
    expect(parse({ hello: 1 }).ok).toBe(false);
    expect(parse({ ...file(), version: 99 }).ok).toBe(false);
  });

  it('盤面・配ぷよ・線がおかしいものは弾く', () => {
    const f1 = file();
    f1.nodes[0].field = 'X'.repeat(78);
    expect(parse(f1).ok).toBe(false);
    const f2 = file();
    f2.nodes[0].routes = ['CC'];
    expect(parse(f2).ok).toBe(false);
    const f3 = file();
    f3.edges[0].to = 'どこにもない';
    expect(parse(f3).ok).toBe(false);
    const f4 = file();
    f4.edges[0].col = 9;
    expect(parse(f4).ok).toBe(false);
  });

  it('メモに HTML が入っていても文字としてそのまま読む（画面では文字として出す）', () => {
    const f = file();
    f.nodes[0].memo = '<img src=x onerror=alert(1)>';
    const r = parse(f);
    expect(r.ok && r.nodes[0].memo).toBe('<img src=x onerror=alert(1)>');
  });
});

describe('v1.3 までの控え', () => {
  it('書き出した控えを読み込むと、盤面でまとめて取り込める', () => {
    const F = (c: string) => c.padEnd(78, '.');
    const n = (h: string, f: string, at: string): V1Node => ({
      id: `${h}:${F(f)}`,
      haipuyo: h,
      field: F(f),
      suffix: '1',
      memo: '',
      tags: [],
      createdAt: at,
      updatedAt: at,
    });
    const r = parseBackup(JSON.stringify(exportV1([n('ABAA', 'AABA', '1'), n('AAAB', 'AABA', '2')], [], T)));
    if (!r.ok) throw new Error(r.reason);
    expect(r.nodes).toHaveLength(1);
    expect(r.nodes[0].routes).toEqual(['ABAA', 'AAAB']);
  });
});

describe('バックアップを促すか（NFR-06）', () => {
  const g = savePath(emptyGraph(), path('AB', L0), '2026-11-01T00:00:00.000Z').graph;
  const day = (d: number) => new Date(`2026-11-${String(d).padStart(2, '0')}T00:00:00.000Z`);

  it('局面がなければ促さない', () => {
    expect(backupOverdue(emptyGraph(), null, day(28))).toBe(false);
  });
  it('一度もしていなければ、最初の保存から7日で促す', () => {
    expect(backupOverdue(g, null, day(5))).toBe(false);
    expect(backupOverdue(g, null, day(8))).toBe(true);
  });
  it('バックアップのあとに変更がなければ促さない', () => {
    expect(backupOverdue(g, '2026-11-02T00:00:00.000Z', day(28))).toBe(false);
  });
  it('バックアップのあとに変更があり、7日たったら促す', () => {
    expect(backupOverdue(g, '2026-10-20T00:00:00.000Z', day(28))).toBe(true);
    expect(backupOverdue(g, '2026-10-30T00:00:00.000Z', day(2))).toBe(false);
  });
});

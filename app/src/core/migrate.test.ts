import { describe, expect, it } from 'vitest';
import { migrateV1, MEMO_SEPARATOR, type V1Edge, type V1Node } from './migrate';
import { nodeId, nodeName } from './graph';
import { computeVisibility } from './graphView';

const F = (c: string) => c.padEnd(78, '.');
const N = (haipuyo: string, field: string, suffix: string, createdAt: string, extra: Partial<V1Node> = {}): V1Node => ({
  id: `${haipuyo}:${F(field)}`,
  haipuyo,
  field: F(field),
  suffix,
  memo: '',
  tags: [],
  createdAt,
  updatedAt: createdAt,
  ...extra,
});
const E = (from: V1Node, to: V1Node): V1Edge => ({ id: `${from.id}>${to.id}`, from: from.id, to: to.id, col: 0, rot: 0 });

describe('migrateV1（v1 のデータを盤面でまとめる）', () => {
  const a1 = N('AB', 'AB', '1', '2026-11-01');
  const a2 = N('ABCD', 'ABCD', '1', '2026-11-01');
  const c = N('ABCDACAD', 'ABCDACAD', '1', '2026-11-02', { memo: '先のメモ', tags: ['GTR'] });
  const b3 = N('ABCDAD', 'ABCD....AD', '1', '2026-11-03');
  const d = N('ABCDADAC', 'ABCDACAD', '1', '2026-11-03', { memo: '後のメモ', tags: ['GTR', '土台'] });
  const oldNodes = [d, c, a1, a2, b3];
  const oldEdges = [E(a1, a2), E(a2, b3), E(b3, d), E(a2, N('ABCDAC', 'ABCDAC', '1', '2026-11-02')), E(N('ABCDAC', 'ABCDAC', '1', '2026-11-02'), c)];
  oldNodes.push(N('ABCDAC', 'ABCDAC', '1', '2026-11-02'));

  const r = migrateV1(oldNodes, oldEdges);
  const merged = r.nodes.find((n) => n.id === nodeId(F('ABCDACAD')))!;

  it('盤面が同じ局面を1つにする。名前は先に保存したもの', () => {
    expect(r.nodes).toHaveLength(5);
    expect(nodeName(merged)).toBe('ABCDACAD_1');
    expect(merged.routes).toEqual(['ABCDACAD', 'ABCDADAC']);
  });

  it('タグは合わせ、メモはつなげる', () => {
    expect(merged.tags).toEqual(['GTR', '土台']);
    expect(merged.memo).toBe('先のメモ' + MEMO_SEPARATOR + '後のメモ');
  });

  it('手は新しい id につなぎ直し、置いたツモを記録する', () => {
    expect(r.edges).toHaveLength(5);
    const into = r.edges.filter((e) => e.to === merged.id);
    expect(into.map((e) => e.pair).sort()).toEqual(['AC', 'AD']);
  });
});

describe('まれなループ', () => {
  it('どこからもたどれないループでも、局面は表示する', () => {
    const x = { id: 'x', haipuyo: 'AB', routes: ['AB'], field: 'x', suffix: '1', memo: '', tags: [], createdAt: '', updatedAt: '' };
    const y = { ...x, id: 'y', field: 'y', haipuyo: 'ABAB', routes: ['ABAB'] };
    const g = {
      nodes: new Map([
        ['x', x],
        ['y', y],
      ]),
      edges: new Map([
        ['x>y', { id: 'x>y', from: 'x', to: 'y', col: 0, rot: 0 as const, pair: 'AB' }],
        ['y>x', { id: 'y>x', from: 'y', to: 'x', col: 0, rot: 0 as const, pair: 'AB' }],
      ]),
    };
    expect(computeVisibility(g, new Set()).visible).toEqual(new Set(['x', 'y']));
  });
});

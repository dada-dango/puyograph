import { describe, expect, it } from 'vitest';
import { emptyGraph, nodeId, nodeName, savePath, updateNode, type Graph } from './graph';
import { search } from './search';
import { ancestorsOf, computeVisibility } from './graphView';

const T = '2026-11-22T00:00:00Z';
const F = (c: string) => c.padEnd(78, '.');

/**
 * AB_1 ─ ABAB_1 ─ ABABCD_1
 * AB_2 ─┘       └ ABABAA_1
 */
function sample(): Graph {
  let g = savePath(
    emptyGraph(),
    [
      { haipuyo: 'AB', field: F('AB') },
      { haipuyo: 'ABAB', field: F('ABAB'), via: { col: 2, rot: 1 } },
      { haipuyo: 'ABABCD', field: F('ABABCD'), via: { col: 4, rot: 1 } },
    ],
    T,
  ).graph;
  g = savePath(
    g,
    [
      { haipuyo: 'AB', field: F('..AB') },
      { haipuyo: 'ABAB', field: F('ABAB'), via: { col: 0, rot: 1 } },
      { haipuyo: 'ABABAA', field: F('ABABAA'), via: { col: 4, rot: 1 } },
    ],
    T,
  ).graph;
  const r1 = updateNode(g, nodeId(F('ABAB')), { tags: ['GTR', '土台'], memo: '右に置くと崩れにくい' }, T);
  if (!r1.ok) throw new Error();
  const r2 = updateNode(r1.graph, nodeId(F('ABABCD')), { tags: ['gtr右'] }, T);
  if (!r2.ok) throw new Error();
  return r2.graph;
}

const names = (r: ReturnType<typeof search>) => (r.ok ? r.nodes.map(nodeName) : r.reason);

describe('search（FR-30〜33）', () => {
  const g = sample();
  const q = { haipuyo: '', tag: '', memo: '', op: 'and' as const };

  it('配ぷよは完全一致', () => {
    expect(names(search(g, { ...q, haipuyo: 'AB' }))).toEqual(['AB_1', 'AB_2']);
    expect(names(search(g, { ...q, haipuyo: 'ABAB' }))).toEqual(['ABAB_1']);
  });

  it('配ぷよは FR-07 で直してから探す', () => {
    const r = search(g, { ...q, haipuyo: 'ba ba' });
    expect(names(r)).toEqual(['ABAB_1']);
    expect(r.ok && r.normalizedHaipuyo).toBe('ABAB');
  });

  it('タグは含んでいれば一致（大文字・小文字は区別しない）', () => {
    expect(names(search(g, { ...q, tag: 'GTR' }))).toEqual(['ABAB_1', 'ABABCD_1']);
  });

  it('メモは含んでいれば一致', () => {
    expect(names(search(g, { ...q, memo: '崩れ' }))).toEqual(['ABAB_1']);
  });

  it('AND と OR', () => {
    expect(names(search(g, { ...q, haipuyo: 'ABABCD', tag: '土台' }))).toEqual([]);
    expect(names(search(g, { ...q, haipuyo: 'ABABCD', tag: '土台', op: 'or' }))).toEqual(['ABAB_1', 'ABABCD_1']);
  });

  it('条件がない・配ぷよがおかしいときは理由を返す', () => {
    expect(search(g, q).ok).toBe(false);
    expect(search(g, { ...q, haipuyo: 'ABE' }).ok).toBe(false);
  });
});

describe('computeVisibility（FR-43）', () => {
  const g = sample();
  const ab1 = nodeId(F('AB'));
  const ab2 = nodeId(F('..AB'));
  const abab = nodeId(F('ABAB'));

  it('折りたたまなければ全部見える', () => {
    const v = computeVisibility(g, new Set());
    expect(v.visible.size).toBe(5);
    expect(v.hasChildren.has(abab)).toBe(true);
  });

  it('折りたたむと先が隠れ、隠れた数が分かる', () => {
    const v = computeVisibility(g, new Set([abab]));
    expect(v.visible.size).toBe(3);
    expect(v.hiddenCount.get(abab)).toBe(2);
  });

  it('合流先は、折りたたんでいない別の親からたどれれば見える', () => {
    const v = computeVisibility(g, new Set([ab1]));
    expect(v.visible.has(abab)).toBe(true);
    expect(v.hiddenCount.get(ab1)).toBe(0);
    const both = computeVisibility(g, new Set([ab1, ab2]));
    expect(both.visible.size).toBe(2);
  });

  it('祖先', () => {
    expect(ancestorsOf(g, nodeId(F('ABABCD')))).toEqual(new Set([abab, ab1, ab2]));
  });
});

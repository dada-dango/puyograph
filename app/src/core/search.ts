/**
 * 局面の検索（requirements.md FR-30〜33）
 *
 * - 配ぷよ：FR-07 で直してから、完全一致（FR-31）
 * - タグ：入力を含むタグがあれば一致（大文字・小文字は区別しない）
 * - メモ：入力を含めば一致（大文字・小文字は区別しない）
 * - 入力した条件どうしを AND か OR でつなぐ（FR-33）。空の欄は条件に入れない
 */
import { normalize } from './haipuyo';
import { nodeMove, nodeName, type Graph, type PosNode } from './graph';

export interface Query {
  haipuyo: string;
  tag: string;
  memo: string;
  op: 'and' | 'or';
}

export type SearchResult =
  | {
      ok: true;
      nodes: PosNode[];
      /** 配ぷよを FR-07 で直したときの、直した後の表記 */
      normalizedHaipuyo: string | null;
    }
  | { ok: false; reason: string };

export function search(g: Graph, q: Query): SearchResult {
  const conds: ((n: PosNode) => boolean)[] = [];
  let normalizedHaipuyo: string | null = null;

  const h = q.haipuyo.trim();
  if (h !== '') {
    const n = normalize(h);
    if (n === null || n === '') {
      return { ok: false, reason: '配ぷよは A〜D の文字を、2文字1組（偶数個）で入力してください' };
    }
    if (n !== h.toUpperCase().replace(/\s+/g, '')) normalizedHaipuyo = n;
    // この形になる配ぷよのどれかと一致すれば当たり（FR-26a）
    conds.push((node) => node.haipuyo === n || node.routes.includes(n));
  }
  const tag = q.tag.trim().toLowerCase();
  if (tag !== '') conds.push((node) => node.tags.some((t) => t.toLowerCase().includes(tag)));
  const memo = q.memo.trim().toLowerCase();
  if (memo !== '') conds.push((node) => node.memo.toLowerCase().includes(memo));

  if (conds.length === 0) return { ok: false, reason: '検索する条件を入力してください' };

  const match =
    q.op === 'and' ? (n: PosNode) => conds.every((c) => c(n)) : (n: PosNode) => conds.some((c) => c(n));
  const nodes = [...g.nodes.values()].filter(match);
  nodes.sort(
    (a, b) =>
      nodeMove(a) - nodeMove(b) ||
      nodeName(a).localeCompare(nodeName(b), 'ja', { numeric: true }),
  );
  return { ok: true, nodes, normalizedHaipuyo };
}

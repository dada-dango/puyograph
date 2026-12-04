/**
 * バックアップ（FR-50, NFR-04, NFR-06, NFR-08。requirements.md 6.3）
 *
 * - 全データを JSON ファイル1つにまとめる。形式にはバージョン番号を持たせる
 *   - version 2：局面は盤面だけで決まる（今の形式）
 *   - version 1：v1.3 までの形式（局面は配ぷよ＋盤面）。ブラウザ内に残した控えを書き出すときに使う
 * - 読み込むファイルは他人が作ったものかもしれないので、中身をすべて検査する。1つでもおかしければ取り込まない
 * - 読み込むときは、今のデータとまとめる（同じ盤面の局面は1つにする。FR-26）
 */
import { fieldFromString } from './field';
import { isNormalized, MAX_MOVES } from './haipuyo';
import {
  cleanTags,
  edgeId,
  emptyGraph,
  MAX_SUFFIX_LENGTH,
  nextSuffix,
  nodeId,
  type Graph,
  type MoveEdge,
  type PosNode,
} from './graph';
import { MEMO_SEPARATOR, migrateV1, type V1Edge, type V1Node } from './migrate';
import { propagateRoutes } from './routes';
import { fixNames } from './prune';

export const BACKUP_FORMAT = 'puyo-kousatsu';
export const BACKUP_VERSION = 2;
/** メモの長さの上限（読み込むときの検査） */
const MAX_MEMO_LENGTH = 20000;
const MAX_ITEMS = 200000;

export interface BackupFile {
  format: typeof BACKUP_FORMAT;
  version: number;
  exportedAt: string;
  nodes: unknown[];
  edges: unknown[];
}

/** 全データを書き出す */
export function exportGraph(g: Graph, now: string): BackupFile {
  return {
    format: BACKUP_FORMAT,
    version: BACKUP_VERSION,
    exportedAt: now,
    nodes: [...g.nodes.values()],
    edges: [...g.edges.values()],
  };
}

/** v1.3 までの控え（ブラウザ内に残したもの）を書き出す */
export function exportV1(nodes: readonly V1Node[], edges: readonly V1Edge[], now: string): BackupFile {
  return { format: BACKUP_FORMAT, version: 1, exportedAt: now, nodes: [...nodes], edges: [...edges] };
}

export type ParseResult =
  | { ok: true; nodes: PosNode[]; edges: MoveEdge[]; version: number; exportedAt: string }
  | { ok: false; reason: string };

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const isStr = (v: unknown, max = 1000): v is string => typeof v === 'string' && v.length <= max;
const isHaipuyo = (v: unknown): v is string =>
  isStr(v, MAX_MOVES * 2) && v.length >= 2 && v.length % 2 === 0 && isNormalized(v);
const isField = (v: unknown): v is string => typeof v === 'string' && fieldFromString(v) !== null;
const isInt = (v: unknown, min: number, max: number): v is number =>
  typeof v === 'number' && Number.isInteger(v) && v >= min && v <= max;
const isPair = (v: unknown): v is string => typeof v === 'string' && /^[A-D]{2}$/.test(v) && v[0] <= v[1];
const isTags = (v: unknown): v is string[] => Array.isArray(v) && v.length <= 100 && v.every((t) => isStr(t, 100));

/** 読み込んだファイルの中身を検査して、今の形式の局面と線にする */
export function parseBackup(text: string): ParseResult {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    return { ok: false, reason: 'JSON として読めませんでした' };
  }
  if (!isObj(data) || data.format !== BACKUP_FORMAT) {
    return { ok: false, reason: 'このツールのバックアップファイルではありません' };
  }
  const version = data.version;
  if (version !== 1 && version !== 2) {
    return { ok: false, reason: `対応していない形式です（version ${String(version)}）。ツールを新しくしてください` };
  }
  const { nodes, edges } = data;
  if (!Array.isArray(nodes) || !Array.isArray(edges) || nodes.length + edges.length > MAX_ITEMS) {
    return { ok: false, reason: '局面か線の一覧が正しくありません' };
  }
  const exportedAt = isStr(data.exportedAt, 100) ? data.exportedAt : '';
  const bad = (what: string, i: number) => ({ ok: false as const, reason: `${what}の ${i + 1} 番目が正しくありません` });

  const common = (n: Record<string, unknown>) =>
    isField(n.field) &&
    isHaipuyo(n.haipuyo) &&
    isStr(n.suffix, MAX_SUFFIX_LENGTH) &&
    n.suffix.trim() !== '' &&
    isStr(n.memo, MAX_MEMO_LENGTH) &&
    isTags(n.tags) &&
    isStr(n.createdAt, 100) &&
    isStr(n.updatedAt, 100);

  if (version === 1) {
    const v1nodes: V1Node[] = [];
    for (let i = 0; i < nodes.length; i++) {
      const n = nodes[i];
      if (!isObj(n) || !common(n) || n.id !== `${n.haipuyo}:${n.field}`) return bad('局面', i);
      v1nodes.push({
        id: n.id as string,
        haipuyo: n.haipuyo as string,
        field: n.field as string,
        suffix: (n.suffix as string).trim(),
        memo: n.memo as string,
        tags: cleanTags(n.tags as string[]),
        createdAt: n.createdAt as string,
        updatedAt: n.updatedAt as string,
      });
    }
    const ids = new Set(v1nodes.map((n) => n.id));
    const v1edges: V1Edge[] = [];
    for (let i = 0; i < edges.length; i++) {
      const e = edges[i];
      if (!isObj(e) || !isStr(e.from, 200) || !isStr(e.to, 200) || !ids.has(e.from) || !ids.has(e.to)) return bad('線', i);
      if (!isInt(e.col, 0, 5) || !isInt(e.rot, 0, 3)) return bad('線', i);
      v1edges.push({ id: `${e.from}>${e.to}`, from: e.from, to: e.to, col: e.col, rot: e.rot as V1Edge['rot'] });
    }
    const m = migrateV1(v1nodes, v1edges);
    return { ok: true, nodes: m.nodes, edges: m.edges, version, exportedAt };
  }

  const out: PosNode[] = [];
  const ids = new Set<string>();
  for (let i = 0; i < nodes.length; i++) {
    const n = nodes[i];
    if (!isObj(n) || !common(n) || n.id !== nodeId(n.field as string) || ids.has(n.id as string)) return bad('局面', i);
    const routes = n.routes;
    if (!Array.isArray(routes) || routes.length === 0 || routes.length > 10000 || !routes.every(isHaipuyo)) {
      return bad('局面', i);
    }
    ids.add(n.id as string);
    const uniq = [...new Set(routes as string[])];
    out.push({
      id: n.id as string,
      haipuyo: n.haipuyo as string,
      routes: uniq,
      field: n.field as string,
      suffix: (n.suffix as string).trim(),
      memo: n.memo as string,
      tags: cleanTags(n.tags as string[]),
      createdAt: n.createdAt as string,
      updatedAt: n.updatedAt as string,
    });
  }
  const outEdges: MoveEdge[] = [];
  const eids = new Set<string>();
  for (let i = 0; i < edges.length; i++) {
    const e = edges[i];
    if (!isObj(e) || !isStr(e.from, 200) || !isStr(e.to, 200) || !ids.has(e.from) || !ids.has(e.to) || e.from === e.to) {
      return bad('線', i);
    }
    if (!isInt(e.col, 0, 5) || !isInt(e.rot, 0, 3) || !isPair(e.pair)) return bad('線', i);
    const id = edgeId(e.from, e.to);
    if (eids.has(id)) continue;
    eids.add(id);
    outEdges.push({ id, from: e.from, to: e.to, col: e.col, rot: e.rot as MoveEdge['rot'], pair: e.pair });
  }
  return { ok: true, nodes: out, edges: outEdges, version, exportedAt };
}

export interface MergeResult {
  graph: Graph;
  /** 新しく増えた局面 */
  createdNodes: PosNode[];
  /** すでにあって、中身（配ぷよの一覧・タグ・メモ）が増えた局面 */
  updatedNodes: PosNode[];
  createdEdges: MoveEdge[];
  /** 名前が重なったので番号を付け直した局面の数 */
  renamed: number;
}

/**
 * 読み込んだ局面と線を、今のデータとまとめる（FR-50, FR-26）。
 * - 同じ盤面の局面は1つにする。名前は今のデータのものを残し、配ぷよの一覧とタグは合わせ、メモはつなげる
 * - 新しい局面の名前が今のデータと重なるときは、空いている番号にする
 * - まとめたあと、合流の先の子孫の一覧を広げ、名前を一覧の配ぷよに合わせる（FR-26a, FR-22）
 */
export function mergeInto(g: Graph, nodes: readonly PosNode[], edges: readonly MoveEdge[], now: string): MergeResult {
  const all = new Map(g.nodes);
  const created = new Map<string, PosNode>();
  const updated = new Map<string, PosNode>();
  let renamed = 0;
  for (const n of nodes) {
    const cur = all.get(n.id);
    if (!cur) {
      const taken = [...all.values()].some((m) => m.haipuyo === n.haipuyo && m.suffix === n.suffix);
      const node: PosNode = taken ? { ...n, suffix: nextSuffix({ nodes: all, edges: g.edges }, n.haipuyo) } : { ...n };
      if (taken) renamed++;
      all.set(node.id, node);
      created.set(node.id, node);
      continue;
    }
    const routes = [...cur.routes, ...n.routes.filter((r) => !cur.routes.includes(r))];
    const tags = cleanTags([...cur.tags, ...n.tags]);
    const memo = n.memo.trim();
    const newMemo =
      memo === '' || cur.memo.includes(memo) ? cur.memo : cur.memo.trim() === '' ? n.memo : cur.memo + MEMO_SEPARATOR + n.memo;
    if (routes.length === cur.routes.length && tags.length === cur.tags.length && newMemo === cur.memo) continue;
    const node: PosNode = { ...cur, routes, tags, memo: newMemo, updatedAt: now };
    all.set(node.id, node);
    updated.set(node.id, node);
  }
  const allEdges = new Map(g.edges);
  const createdEdges: MoveEdge[] = [];
  for (const e of edges) {
    if (allEdges.has(e.id) || !all.has(e.from) || !all.has(e.to)) continue;
    allEdges.set(e.id, e);
    createdEdges.push(e);
  }
  // 合流の先の子孫の一覧を広げ、名前を一覧の配ぷよに合わせる
  const touched = [...created.keys(), ...updated.keys(), ...createdEdges.map((e) => e.from)];
  const p = propagateRoutes({ nodes: all, edges: allEdges }, touched, now);
  const f = fixNames(p.graph, now);
  for (const n of [...p.updated, ...f.updated]) {
    const latest = f.graph.nodes.get(n.id)!;
    if (created.has(n.id)) created.set(n.id, latest);
    else updated.set(n.id, latest);
  }
  return {
    graph: f.graph,
    createdNodes: [...created.values()],
    updatedNodes: [...updated.values()],
    createdEdges,
    renamed,
  };
}

/**
 * 他人のファイルを、自分のデータとは別のグラフにする（FR-52。見るだけで、保存しない）。
 * 空のグラフに取り込むのと同じ手順なので、合流先の一覧の広げ方・名前の付け方も自分のデータと同じになる
 */
export function graphFromBackup(nodes: readonly PosNode[], edges: readonly MoveEdge[], now: string): Graph {
  return mergeInto(emptyGraph(), nodes, edges, now).graph;
}

/** 最後のバックアップからこの日数たったら、ダウンロードを促す（NFR-06） */
export const BACKUP_REMIND_DAYS = 7;

/**
 * ダウンロードを促すか。保存した局面があり、最後のバックアップより後に変更があって、
 * その変更（バックアップしていなければ最初の保存）から一定期間たったとき
 */
export function backupOverdue(g: Graph, lastBackupAt: string | null, now: Date): boolean {
  if (g.nodes.size === 0) return false;
  let latest = '';
  let earliest = '';
  for (const n of g.nodes.values()) {
    if (n.updatedAt > latest) latest = n.updatedAt;
    if (earliest === '' || n.createdAt < earliest) earliest = n.createdAt;
  }
  if (lastBackupAt && latest <= lastBackupAt) return false;
  const since = Date.parse(lastBackupAt ?? earliest);
  if (Number.isNaN(since)) return true;
  return now.getTime() - since >= BACKUP_REMIND_DAYS * 24 * 60 * 60 * 1000;
}

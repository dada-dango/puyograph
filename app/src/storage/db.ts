/**
 * ブラウザ内の保存先（IndexedDB。requirements.md 6.3）
 *
 * 起動時に全データを読み込み、以後はメモリ上で扱う。書き込むのは保存・編集したときだけ。
 *
 * 保存先の形式：
 * - v1（nodes・edges）：局面が「配ぷよ＋盤面」で決まっていたころのデータ。
 *   v2 に移したあとも消さずに控えとして残す（あとでバックアップ機能から取り出せるようにする）
 * - v2（nodes2・edges2）：局面が盤面だけで決まる（FR-26）。今使っているデータ
 */
import type { MoveEdge, PosNode } from '../core/graph';
import { migrateV1, type V1Edge, type V1Node } from '../core/migrate';

const DB_NAME = 'puyo-kousatsu';
const DB_VERSION = 2;
const V1_NODES = 'nodes';
const V1_EDGES = 'edges';
const NODES = 'nodes2';
const EDGES = 'edges2';
const META = 'meta';
const MIGRATED_KEY = 'migratedFromV1';

let dbPromise: Promise<IDBDatabase> | null = null;

function openDb(): Promise<IDBDatabase> {
  if (!dbPromise) {
    dbPromise = new Promise((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        for (const name of [NODES, EDGES]) {
          if (!db.objectStoreNames.contains(name)) db.createObjectStore(name, { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains(META)) db.createObjectStore(META);
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    dbPromise.catch(() => {
      dbPromise = null;
    });
  }
  return dbPromise;
}

function getAll<T>(db: IDBDatabase, store: string): Promise<T[]> {
  return new Promise((resolve, reject) => {
    const req = db.transaction(store, 'readonly').objectStore(store).getAll();
    req.onsuccess = () => resolve(req.result as T[]);
    req.onerror = () => reject(req.error);
  });
}

function getMeta(db: IDBDatabase, key: string): Promise<unknown> {
  return new Promise((resolve, reject) => {
    const req = db.transaction(META, 'readonly').objectStore(META).get(key);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

/** v1 のデータがあって、まだ移していなければ、盤面が同じ局面をまとめて v2 に移す（v1 は残す） */
async function migrateIfNeeded(db: IDBDatabase): Promise<void> {
  if (!db.objectStoreNames.contains(V1_NODES) || !db.objectStoreNames.contains(V1_EDGES)) return;
  if (await getMeta(db, MIGRATED_KEY)) return;
  const [oldNodes, oldEdges] = await Promise.all([getAll<V1Node>(db, V1_NODES), getAll<V1Edge>(db, V1_EDGES)]);
  const { nodes, edges } = migrateV1(oldNodes, oldEdges);
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction([NODES, EDGES, META], 'readwrite');
    const ns = tx.objectStore(NODES);
    const es = tx.objectStore(EDGES);
    for (const n of nodes) ns.put(n);
    for (const e of edges) es.put(e);
    tx.objectStore(META).put(new Date().toISOString(), MIGRATED_KEY);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });
}

export async function loadAll(): Promise<{ nodes: PosNode[]; edges: MoveEdge[] }> {
  const db = await openDb();
  await migrateIfNeeded(db);
  const [nodes, edges] = await Promise.all([getAll<PosNode>(db, NODES), getAll<MoveEdge>(db, EDGES)]);
  return { nodes, edges };
}

/** ノードとエッジをまとめて書き込む（1つのトランザクション） */
export async function putAll(nodes: readonly PosNode[], edges: readonly MoveEdge[]): Promise<void> {
  if (nodes.length === 0 && edges.length === 0) return;
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction([NODES, EDGES], 'readwrite');
    const ns = tx.objectStore(NODES);
    const es = tx.objectStore(EDGES);
    for (const n of nodes) ns.put(n);
    for (const e of edges) es.put(e);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });
}

/** ノードとエッジをまとめて消す（1つのトランザクション。FR-28） */
export async function deleteAll(nodeIds: readonly string[], edgeIds: readonly string[]): Promise<void> {
  if (nodeIds.length === 0 && edgeIds.length === 0) return;
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction([NODES, EDGES], 'readwrite');
    const ns = tx.objectStore(NODES);
    const es = tx.objectStore(EDGES);
    for (const id of nodeIds) ns.delete(id);
    for (const id of edgeIds) es.delete(id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });
}

/** v1.3 までのデータの控え（FR-26b）。なければ null */
export async function loadV1Backup(): Promise<{ nodes: V1Node[]; edges: V1Edge[] } | null> {
  const db = await openDb();
  if (!db.objectStoreNames.contains(V1_NODES) || !db.objectStoreNames.contains(V1_EDGES)) return null;
  const [nodes, edges] = await Promise.all([getAll<V1Node>(db, V1_NODES), getAll<V1Edge>(db, V1_EDGES)]);
  return nodes.length === 0 ? null : { nodes, edges };
}

/** 永続化が認められているか（データ画面に出す）。調べられないときは null */
export async function isPersisted(): Promise<boolean | null> {
  try {
    if (!navigator.storage?.persisted) return null;
    return await navigator.storage.persisted();
  } catch {
    return null;
  }
}

/**
 * データを自動で消さないよう、ブラウザに永続化を申請する（6.3）。
 * 結果（認められたか）を返す。使えないブラウザでは false
 */
export async function requestPersist(): Promise<boolean> {
  try {
    if (!navigator.storage?.persist) return false;
    if (await navigator.storage.persisted()) return true;
    return await navigator.storage.persist();
  } catch {
    return false;
  }
}

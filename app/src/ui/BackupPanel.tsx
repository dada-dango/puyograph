/**
 * バックアップ（FR-50, NFR-06。mockup/data.html）
 * - 全データを JSON ファイル1つでダウンロードする。読み込むと、今のデータとまとめて取り込む
 * - 最後にダウンロードした日時と、ブラウザの永続化が認められているかを出す
 * - しばらくダウンロードしていなければ、ダウンロードを促す
 * - v1.3 までのデータの控え（FR-26b）があれば、それもダウンロードできる
 */
import { useEffect, useRef, useState } from 'react';
import {
  backupOverdue,
  BACKUP_REMIND_DAYS,
  exportGraph,
  exportV1,
  graphFromBackup,
  mergeInto,
  parseBackup,
} from '../core/backup';
import type { Graph } from '../core/graph';
import { isPersisted, loadV1Backup } from '../storage/db';
import { downloadBlob } from './image';
import type { GraphStore } from './useGraphStore';

interface Props {
  store: GraphStore;
  lastBackupAt: string | null;
  onDownloaded: (at: string) => void;
  /** 他人のファイルを、共有グラフとして開く（FR-52） */
  onViewShared: (graph: Graph, fileName: string) => void;
}

/** ファイル名に使う日時（例：20261128-1530） */
function stamp(d: Date): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}`;
}

function downloadJson(data: unknown, filename: string): void {
  downloadBlob(new Blob([JSON.stringify(data, null, 1)], { type: 'application/json' }), filename);
}

function formatDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  const days = Math.floor((Date.now() - d.getTime()) / (24 * 60 * 60 * 1000));
  const p = (n: number) => String(n).padStart(2, '0');
  const s = `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
  return days <= 0 ? `${s}（今日）` : `${s}（${days}日前）`;
}

export function BackupPanel({ store, lastBackupAt, onDownloaded, onViewShared }: Props) {
  const [persisted, setPersisted] = useState<boolean | null>(null);
  const [v1, setV1] = useState<number>(0);
  const [message, setMessage] = useState<{ text: string; error?: boolean } | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  /** ファイルを選んだあとにすること：自分のデータに取り込むか、他人のデータとして見るか */
  const fileMode = useRef<'import' | 'view'>('import');

  useEffect(() => {
    void isPersisted().then(setPersisted);
    void loadV1Backup()
      .then((b) => setV1(b?.nodes.length ?? 0))
      .catch(() => setV1(0));
  }, [store.graph]);

  const overdue = backupOverdue(store.graph, lastBackupAt, new Date());
  const empty = store.graph.nodes.size === 0;

  const downloadAll = () => {
    const now = new Date();
    downloadJson(exportGraph(store.graph, now.toISOString()), `puyograph-backup-${stamp(now)}.json`);
    onDownloaded(now.toISOString());
    setMessage({ text: `${store.graph.nodes.size.toLocaleString()} 局面をダウンロードしました` });
  };

  const downloadV1 = async () => {
    const b = await loadV1Backup();
    if (!b) return;
    const now = new Date();
    downloadJson(exportV1(b.nodes, b.edges, now.toISOString()), `puyograph-v1-${stamp(now)}.json`);
  };

  /** 他人のファイルを共有グラフで開く。自分のデータは変えない（FR-52） */
  const viewFile = async (file: File) => {
    setMessage(null);
    const r = parseBackup(await file.text());
    if (!r.ok) {
      setMessage({ text: `読み込めませんでした：${r.reason}`, error: true });
      return;
    }
    if (r.nodes.length === 0) {
      setMessage({ text: 'ファイルに局面がありません', error: true });
      return;
    }
    onViewShared(graphFromBackup(r.nodes, r.edges, new Date().toISOString()), file.name);
  };

  const importFile = async (file: File) => {
    setMessage(null);
    const r = parseBackup(await file.text());
    if (!r.ok) {
      setMessage({ text: `読み込めませんでした：${r.reason}`, error: true });
      return;
    }
    const merged = mergeInto(store.graph, r.nodes, r.edges, new Date().toISOString());
    const nNew = merged.createdNodes.length;
    const nUpd = merged.updatedNodes.length;
    if (nNew === 0 && nUpd === 0 && merged.createdEdges.length === 0) {
      setMessage({ text: 'ファイルの中身は、すべて今のデータにありました（変更なし）' });
      return;
    }
    const lines = [
      `「${file.name}」（${r.nodes.length.toLocaleString()} 局面）を、今のデータとまとめて取り込みます。`,
      '',
      `・新しく増える局面：${nNew.toLocaleString()}`,
      `・今のデータとまとめる局面（配ぷよの一覧・タグ・メモが増える）：${nUpd.toLocaleString()}`,
      `・新しく増える線：${merged.createdEdges.length.toLocaleString()}`,
    ];
    if (merged.renamed > 0) lines.push(`・名前が重なるので番号を付け直す局面：${merged.renamed}`);
    if (r.version === 1) lines.push('', '古い形式（v1.3 まで）のファイルなので、盤面が同じ局面をまとめてから取り込みます。');
    lines.push('', '今のデータは消えません。取り込みますか？');
    if (!window.confirm(lines.join('\n'))) return;
    store.applyImport(merged);
    setMessage({ text: `取り込みました（新しい局面 ${nNew}、まとめた局面 ${nUpd}）` });
  };

  return (
    <section className="panel backup">
      <h2>バックアップ</h2>
      <dl>
        <dt>保存している局面</dt>
        <dd>
          <b>{store.graph.nodes.size.toLocaleString()}</b> 個
        </dd>
        <dt>最後のダウンロード</dt>
        <dd>{lastBackupAt ? formatDate(lastBackupAt) : 'まだありません'}</dd>
        <dt>永続化</dt>
        <dd>
          {persisted === true ? (
            <span className="ok">認められています</span>
          ) : persisted === false ? (
            <span className="unsaved">認められていません（ブラウザが空き容量不足のときに消すことがあります）</span>
          ) : (
            <span className="note">調べられません</span>
          )}
        </dd>
      </dl>
      {overdue && (
        <div className="warn">
          {lastBackupAt ? `最後のダウンロードから${BACKUP_REMIND_DAYS}日以上たっています` : 'まだ一度もダウンロードしていません'}
          。バックアップをおすすめします。
        </div>
      )}
      <div className="row" style={{ marginTop: 10 }}>
        <button className="primary" disabled={empty} onClick={downloadAll}>
          全データをダウンロード
        </button>
        <input
          ref={fileRef}
          type="file"
          accept=".json,application/json"
          hidden
          onChange={(e) => {
            const f = e.target.files?.[0];
            e.target.value = '';
            if (!f) return;
            if (fileMode.current === 'view') void viewFile(f);
            else void importFile(f);
          }}
        />
      </div>
      <h3>ファイルを読み込む</h3>
      <div className="row">
        <button
          onClick={() => {
            fileMode.current = 'import';
            fileRef.current?.click();
          }}
        >
          自分のデータとして取り込む
        </button>
        <button
          onClick={() => {
            fileMode.current = 'view';
            fileRef.current?.click();
          }}
        >
          他人のデータを見る
        </button>
      </div>
      <p className="note">他人のデータは「共有グラフ」タブで見るだけ。自分のデータには入らず、閉じると消える</p>
      {message && <p className={message.error ? 'error' : 'note'}>{message.text}</p>}
      {v1 > 0 && (
        <p className="note">
          v1.3 まで（盤面でまとめる前）のデータの控えが {v1.toLocaleString()} 局面あります。{' '}
          <button className="small" onClick={() => void downloadV1()}>
            控えをダウンロード
          </button>
        </p>
      )}
    </section>
  );
}

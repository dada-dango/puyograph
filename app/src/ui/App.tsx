import { useState } from 'react';
import { TokopuyoScreen } from './TokopuyoScreen';
import { GraphScreen } from './GraphScreen';
import { DataScreen } from './DataScreen';
import { loadLastBackupAt, loadSettings, saveLastBackupAt, saveSettings, type Settings } from './settings';
import { backupOverdue, BACKUP_REMIND_DAYS } from '../core/backup';
import { useGraphStore } from './useGraphStore';
import type { Graph, PosNode } from '../core/graph';
import { randomColorMap } from '../core/haipuyo';
import { sameColorMap, type ColorMap } from './colors';

type Tab = 'toko' | 'graph' | 'shared' | 'data';

const TABS: { id: Tab; label: string }[] = [
  { id: 'toko', label: 'とこぷよ' },
  { id: 'graph', label: '全体グラフ' },
  { id: 'data', label: 'データ' },
];

/** 他人のファイルから作った共有グラフ（FR-52）。保存しないので、再読み込みすると消える */
interface Shared {
  graph: Graph;
  fileName: string;
  /** 開き直すたびに増やして、画面の状態（選択・折りたたみ）を作り直す */
  seq: number;
}

/** 新しく始めるときの色の割り当て（FR-01, FR-01a） */
function freshColorMap(s: Settings): ColorMap {
  return s.colorMode === 'fixed' ? s.fixedMap : randomColorMap(Math.random);
}

export function App() {
  const [tab, setTab] = useState<Tab>('toko');
  const [settings, setSettings] = useState<Settings>(loadSettings);
  const store = useGraphStore();
  // 色の割り当て。とこぷよ画面と全体グラフで同じものを使う（FR-06）
  const [colorMap, setColorMap] = useState<ColorMap>(() => freshColorMap(settings));
  // 全体グラフ画面から「この局面から始める」を選んだとき
  const [restoreRequest, setRestoreRequest] = useState<{ node: PosNode; seq: number } | null>(null);
  // 最後にバックアップをダウンロードした日時（NFR-06）
  const [lastBackupAt, setLastBackupAt] = useState<string | null>(loadLastBackupAt);
  const [shared, setShared] = useState<Shared | null>(null);
  const closeShared = () => {
    if (tab === 'shared') setTab('data');
    setShared(null);
  };

  const changeSettings = (s: Settings) => {
    // 固定にしたとき・固定の対応を変えたときは、すぐに今の盤面にも反映する
    if (s.colorMode === 'fixed' && (settings.colorMode !== 'fixed' || !sameColorMap(s.fixedMap, settings.fixedMap))) {
      setColorMap(s.fixedMap);
    }
    setSettings(s);
    saveSettings(s);
  };

  return (
    <div className="app" style={{ '--graph-bg': settings.graphBg } as React.CSSProperties}>
      <nav className="tabs">
        {TABS.map((t) => (
          <button
            key={t.id}
            className={t.id === tab ? 'on' : undefined}
            onClick={(e) => {
              setTab(t.id);
              e.currentTarget.blur();
            }}
          >
            {t.label}
          </button>
        ))}
        {shared && (
          <span className={tab === 'shared' ? 'sharedtab on' : 'sharedtab'}>
            <button
              title={shared.fileName}
              onClick={(e) => {
                setTab('shared');
                e.currentTarget.blur();
              }}
            >
              共有グラフ
            </button>
            <button className="x" title="共有グラフを閉じる" aria-label="共有グラフを閉じる" onClick={closeShared}>
              ×
            </button>
          </span>
        )}
      </nav>
      {store.writeError && <div className="banner-error">{store.writeError}</div>}
      {tab !== 'data' && store.status === 'ready' && backupOverdue(store.graph, lastBackupAt, new Date()) && (
        <div className="banner-warn">
          {lastBackupAt
            ? `最後のバックアップから${BACKUP_REMIND_DAYS}日以上たっています。`
            : 'まだ一度もバックアップしていません。'}
          <button className="small" onClick={() => setTab('data')}>
            データ画面でダウンロード
          </button>
        </div>
      )}
      {store.status === 'error' && (
        <div className="banner-error">ブラウザ内の保存先を開けませんでした。保存はできません</div>
      )}

      {/* とこぷよ画面と全体グラフは、タブを切り替えても状態を残すため消さずに隠す */}
      <div className="screen" hidden={tab !== 'toko'}>
        <TokopuyoScreen
          settings={settings}
          active={tab === 'toko'}
          store={store}
          restoreRequest={restoreRequest}
          colorMap={colorMap}
          setColorMap={setColorMap}
          freshColorMap={() => freshColorMap(settings)}
        />
      </div>
      <div className="screen" hidden={tab !== 'graph'}>
        <GraphScreen
          graph={store.graph}
          direction={settings.graphDirection}
          colorMap={colorMap}
          active={tab === 'graph'}
          title="局面グラフ（全体）"
          emptyNote="まだ保存した局面がありません。とこぷよ画面で「保存」すると、ここに出ます"
          edit={{
            onRestore: (node) => {
              setRestoreRequest((r) => ({ node, seq: (r?.seq ?? 0) + 1 }));
              setTab('toko');
            },
            onApply: store.applyPlan,
          }}
        />
      </div>
      {shared && (
        <div className="screen" hidden={tab !== 'shared'}>
          <GraphScreen
            key={shared.seq}
            graph={shared.graph}
            direction={settings.graphDirection}
            colorMap={colorMap}
            active={tab === 'shared'}
            title={`共有グラフ：${shared.fileName}（見るだけ。自分のデータには入らない）`}
            emptyNote="局面がありません"
          />
        </div>
      )}
      {tab === 'data' && (
        <DataScreen
          settings={settings}
          onChange={changeSettings}
          store={store}
          lastBackupAt={lastBackupAt}
          onDownloaded={(at) => {
            setLastBackupAt(at);
            saveLastBackupAt(at);
          }}
          onViewShared={(graph, fileName) => {
            setShared((s) => ({ graph, fileName, seq: (s?.seq ?? 0) + 1 }));
            setTab('shared');
          }}
        />
      )}
    </div>
  );
}

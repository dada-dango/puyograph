/**
 * C. データ画面（mockup/data.html）。必要な項目だけを置き、画面いっぱいには広げない
 */
import { COLOR_NAMES, PUYO_COLORS, type ColorMap } from './colors';
import { GRAPH_BG_PRESETS, type Settings } from './settings';
import { BackupPanel } from './BackupPanel';
import type { GraphStore } from './useGraphStore';
import type { Graph } from '../core/graph';

interface Props {
  settings: Settings;
  onChange: (s: Settings) => void;
  store: GraphStore;
  lastBackupAt: string | null;
  onDownloaded: (at: string) => void;
  onViewShared: (graph: Graph, fileName: string) => void;
}

export function DataScreen({ settings, onChange, store, lastBackupAt, onDownloaded, onViewShared }: Props) {
  const set = (patch: Partial<Settings>) => onChange({ ...settings, ...patch });

  /** 記号 letter の色を color にする（ほかの記号と入れ替えて、4色が1つずつになるようにする） */
  const setFixedColor = (letter: number, color: number) => {
    const m = [...settings.fixedMap];
    const other = m.indexOf(color);
    [m[letter], m[other]] = [m[other], m[letter]];
    set({ fixedMap: m as unknown as ColorMap });
  };

  return (
    <main className="data">
      <BackupPanel
        store={store}
        lastBackupAt={lastBackupAt}
        onDownloaded={onDownloaded}
        onViewShared={onViewShared}
      />

      <section className="panel">
        <h2>設定</h2>

        <h3>回転キー</h3>
        <label className="opt">
          <input type="radio" checked={!settings.rotationSwapped} onChange={() => set({ rotationSwapped: false })} />{' '}
          <b>Z・C</b> = 左回転、<b>X・V</b> = 右回転
        </label>
        <label className="opt">
          <input type="radio" checked={settings.rotationSwapped} onChange={() => set({ rotationSwapped: true })} />{' '}
          <b>Z・C</b> = 右回転、<b>X・V</b> = 左回転
        </label>

        <h3>グラフの向き（全体グラフ・局所グラフ）</h3>
        <label className="opt">
          <input
            type="radio"
            checked={settings.graphDirection === 'vertical'}
            onChange={() => set({ graphDirection: 'vertical' })}
          />{' '}
          縦（上から下へ手が進む）
        </label>
        <label className="opt">
          <input
            type="radio"
            checked={settings.graphDirection === 'horizontal'}
            onChange={() => set({ graphDirection: 'horizontal' })}
          />{' '}
          横（左から右へ手が進む）
        </label>

        <h3>グラフの背景色（全体グラフ・局所グラフ）</h3>
        <div className="bgpick">
          {GRAPH_BG_PRESETS.map((p) => (
            <button
              key={p.color}
              className={`swatch${settings.graphBg.toLowerCase() === p.color ? ' on' : ''}`}
              style={{ background: p.color }}
              title={p.name}
              aria-label={p.name}
              onClick={() => set({ graphBg: p.color })}
            />
          ))}
          <label className="note">
            好きな色：
            <input
              type="color"
              value={settings.graphBg}
              onChange={(e) => set({ graphBg: e.target.value })}
            />
          </label>
        </div>

        <h3>Ctrl を押したとき</h3>
        <label className="opt">
          <input type="radio" checked={settings.ctrlAction === 'new'} onChange={() => set({ ctrlAction: 'new' })} />{' '}
          新しい配ぷよで始める
        </label>
        <label className="opt">
          <input
            type="radio"
            checked={settings.ctrlAction === 'restart'}
            onChange={() => set({ ctrlAction: 'restart' })}
          />{' '}
          同じ配ぷよで最初（0手目）からやり直す
        </label>

        <h3>色の割り当て（ABCD と色の対応）</h3>
        <label className="opt">
          <input type="radio" checked={settings.colorMode === 'fixed'} onChange={() => set({ colorMode: 'fixed' })} />{' '}
          固定する（初期設定）
        </label>
        <label className="opt">
          <input
            type="radio"
            checked={settings.colorMode === 'random'}
            onChange={() => set({ colorMode: 'random' })}
          />{' '}
          新しく始めるたびにランダム
        </label>
        <div className="fixedmap" aria-disabled={settings.colorMode !== 'fixed'}>
          {[0, 1, 2, 3].map((l) => (
            <label key={l}>
              <b>{'ABCD'[l]}</b> ＝{' '}
              <i className="dot" style={{ background: PUYO_COLORS[settings.fixedMap[l]] }} />
              <select
                value={settings.fixedMap[l]}
                disabled={settings.colorMode !== 'fixed'}
                onChange={(e) => setFixedColor(l, Number(e.target.value))}
              >
                {COLOR_NAMES.map((name, c) => (
                  <option key={c} value={c}>
                    {name}
                  </option>
                ))}
              </select>
            </label>
          ))}
        </div>
      </section>

      <p className="note disclaimer">
        本ツールは非公式のファンツールで、株式会社セガとは関係ありません。「ぷよぷよ」は株式会社セガの登録商標です。
        <br />
        <a href="./THIRD_PARTY_LICENSES.txt" target="_blank" rel="noreferrer">
          使用しているオープンソースソフトウェアのライセンス
        </a>
      </p>
    </main>
  );
}

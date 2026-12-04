/**
 * A. とこぷよ画面（screens.md、mockup/tokopuyo.html）
 * 左半分：盤面とネクストの列。右半分：局所グラフと局面情報
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  canPlace,
  currentField,
  currentHaipuyo,
  currentMove,
  currentPair,
  currentPairText,
  editPairsAt,
  lastFiredChain,
  newGame,
  nextPair,
  nextPairText,
  placeCurrent,
  redo,
  restartSame,
  stats,
  undo,
  jumpTo,
  playLine,
  restoreGame,
  type GameState,
  type MoveRecord,
} from '../core/game';
import { nextSuffix, nodeId, nodeName, type PathStep, type PosNode } from '../core/graph';
import { fieldFromString, fieldToString } from '../core/field';
import { LocalGraph, type GraphTarget, type LocalGraphMove } from './LocalGraph';
import { confirmRouteRemoval } from './removal';
import { NodeInfo, type Draft } from './NodeInfo';
import type { GraphStore } from './useGraphStore';
import { MAX_MOVES, normalize } from '../core/haipuyo';
import { INITIAL_POS, move, rotate, type TsumoPos } from '../core/tsumo';
import type { Field } from '../core/field';
import { Board, PairView } from './Board';
import {
  allowedColorPairs,
  COLOR_KEYS,
  COLOR_NAMES,
  formatColors,
  formatHaipuyo,
  pairFromColors,
  pairToColors,
  parseColorHaipuyo,
  sameColorMap,
  type ColorMap,
} from './colors';
import type { Settings } from './settings';
import { saveFieldImage } from './image';

/** ↑↑・SS を2回続けて押したとみなす間隔（FR-12。触りながら調整する） */
const DOUBLE_PRESS_MS = 350;
/** ←→ を押しっぱなしにしたとき、動き続けるまでの待ち時間と、動く間隔 */
const REPEAT_DELAY_MS = 150;
const REPEAT_INTERVAL_MS = 100;

/** 連鎖アニメーションの1コマ */
interface Frame {
  field: Field;
  clearing?: readonly number[];
  chain?: number;
  ms: number;
}

function chainFrames(rec: MoveRecord): Frame[] {
  const frames: Frame[] = [{ field: rec.placed, ms: 120 }];
  for (const step of rec.result.steps) {
    frames.push({
      field: step.before,
      clearing: step.groups.flatMap((g) => g.cells),
      chain: step.chain,
      ms: 450,
    });
    frames.push({ field: step.after, chain: step.chain, ms: 250 });
  }
  return frames;
}

function isTyping(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName) || target.isContentEditable;
}

interface Props {
  settings: Settings;
  /** この画面が表示されているか。隠れているときはキーを受け付けない */
  active: boolean;
  store: GraphStore;
  /** 全体グラフなどから「この局面から始める」を選んだとき（FR-24, FR-41）。seq が変わるたびに復元する */
  restoreRequest: { node: PosNode; seq: number } | null;
  /** 色の割り当て（全体グラフと共有する） */
  colorMap: ColorMap;
  setColorMap: (m: ColorMap) => void;
  /** 新しく始めるときの色の割り当て（設定のランダム・固定に従う） */
  freshColorMap: () => ColorMap;
}

export function TokopuyoScreen({ settings, active, store, restoreRequest, colorMap, setColorMap, freshColorMap }: Props) {
  const { rotationSwapped } = settings;
  const fixedColors = settings.colorMode === 'fixed';
  const [game, setGame] = useState<GameState>(() => newGame(Math.random));
  const [pos, setPos] = useState<TsumoPos>(INITIAL_POS);
  const [anim, setAnim] = useState<{ frames: Frame[]; index: number } | null>(null);
  /** Space で盤面を止めているか（連鎖中も止まる） */
  const [paused, setPaused] = useState(false);
  const lastUp = useRef(0);
  const lastS = useRef(0);
  /** Ctrl を押している間に、ほかのキーを押したか */
  const ctrlCombo = useRef<boolean | null>(null);
  /** ←→ の押しっぱなし */
  const held = useRef<{ dir: -1 | 1; timer: number } | null>(null);

  // 連鎖アニメーションを1コマずつ進める
  useEffect(() => {
    if (!anim || paused) return;
    const t = setTimeout(() => {
      setAnim((a) => (a && a.index + 1 < a.frames.length ? { ...a, index: a.index + 1 } : null));
    }, anim.frames[anim.index].ms);
    return () => clearTimeout(t);
  }, [anim, paused]);

  const stopHold = () => {
    if (held.current) clearTimeout(held.current.timer);
    held.current = null;
  };

  /**
   * 始め直す。colors を渡したときだけ色の割り当てを変える
   * （新しく始めたときだけ。復元・やり直しでは今の色のまま）
   */
  const resetTo = (g: GameState, colors: ColorMap | null) => {
    stopHold();
    setGame(g);
    if (colors) setColorMap(colors);
    setPos(INITIAL_POS);
    setAnim(null);
    setPaused(false);
    setSaveMessage('');
  };

  /** 新しく始める（FR-10, FR-11）。colors は RGYP 表記で指定したときの色の割り当て */
  const startNew = (prefix: string, colors?: ColorMap) =>
    resetTo(newGame(Math.random, prefix), colors ?? freshColorMap());

  /** 同じ配ぷよで0手目からやり直す（FR-12b） */
  const restart = () => resetTo(restartSame(game), null);

  /** 保存した局面から始める（FR-24） */
  const restoreNode = (node: PosNode) => {
    const field = fieldFromString(node.field);
    // 代表の配ぷよが一覧から消されていたら、一覧の最初の配ぷよを使う
    // （一覧にない配ぷよで続けて保存すると、グラフにつながらない配ぷよが一覧に入ってしまうため）
    const prefix = node.routes.includes(node.haipuyo) ? node.haipuyo : (node.routes[0] ?? node.haipuyo);
    if (field) resetTo(restoreGame(prefix, field, Math.random), null);
  };

  const lastRestore = useRef(0);
  useEffect(() => {
    if (restoreRequest && restoreRequest.seq !== lastRestore.current) {
      lastRestore.current = restoreRequest.seq;
      restoreNode(restoreRequest.node);
    }
  });

  // ---- 保存（FR-20〜23） ----
  const [drafts, setDrafts] = useState<Record<string, Draft>>({});
  const [saveMessage, setSaveMessage] = useState('');
  const curHaipuyo = currentHaipuyo(game);
  // 局面は盤面だけで決まる（FR-26）。0手目は保存しない
  const curId = curHaipuyo === '' ? null : nodeId(fieldToString(currentField(game)));
  const curNode = curId ? (store.graph.nodes.get(curId) ?? null) : null;
  const draft = (curId && drafts[curId]) || { memo: '', tags: [] };

  const doSave = () => {
    if (!curId) return;
    // 初手から現在までの経路をまとめて保存する（FR-21）
    const path: PathStep[] = playLine(game)
      .slice(0, game.cursor + 1)
      .filter((p) => p.move > 0)
      .map((p) => ({ haipuyo: p.haipuyo, field: fieldToString(p.field), via: p.pos }));
    const r = store.save(path, draft);
    setDrafts((d) => {
      const { [curId]: _, ...rest } = d;
      return rest;
    });
    const parts: string[] = [];
    if (r.createdNodes.length > 0) parts.push(`新しい盤面 ${r.createdNodes.length}`);
    if (r.updatedNodes.length > 0) parts.push(`配ぷよを追加した盤面 ${r.updatedNodes.length}`);
    setSaveMessage(parts.length > 0 ? `保存しました（${parts.join('、')}）` : 'すでに保存されている盤面です');
  };

  // 手数が変わったらツモは初期位置に戻す
  const changeGame = (next: GameState) => {
    setGame(next);
    setPos(INITIAL_POS);
    setSaveMessage('');
  };

  const doPlace = () => {
    if (!canPlace(game)) return;
    stopHold();
    const next = placeCurrent(game, pos);
    const rec = next.history[next.cursor - 1];
    changeGame(next);
    if (rec.result.chains > 0) setAnim({ frames: chainFrames(rec), index: 0 });
  };

  // 局所グラフのクリック。関数を毎回作り直すと、左右に動かすたびに局所グラフまで描き直すので、
  // 中身だけ最新にして関数そのものは変えない
  const graphSelect = useRef<(t: GraphTarget) => void>(() => {});
  graphSelect.current = (t) => {
    if (anim || paused) return;
    if (t.kind === 'line') changeGame(jumpTo(game, t.cursor));
    else restoreNode(t.node);
  };
  const onGraphSelect = useCallback((t: GraphTarget) => graphSelect.current(t), []);
  const [graphMove, setGraphMoveState] = useState<LocalGraphMove>(() => {
    try {
      return localStorage.getItem('puyo-kousatsu.localGraphMove') === 'instant' ? 'instant' : 'smooth';
    } catch {
      return 'smooth';
    }
  });
  const setGraphMove = (m: LocalGraphMove) => {
    setGraphMoveState(m);
    try {
      localStorage.setItem('puyo-kousatsu.localGraphMove', m);
    } catch {
      // 保存できなくても、開いている間は効く
    }
  };

  // ---- 操作中のツモ・ネクストの編集（FR-14, FR-14a） ----
  const k = currentMove(game);

  /**
   * 操作中のツモを色で編集する。ネクストは見えている色のまま残し、ネクネク以降は作り直さない。
   * 失敗したら理由を返す
   */
  const editCurrent = (colors: string): string | null => {
    const prefix = game.haipuyo.slice(0, k * 2);
    const r = pairFromColors(prefix, colors, colorMap);
    if (!r || (fixedColors && !sameColorMap(r.colorMap, colorMap))) return 'その色の組み合わせは選べません';
    let pairs = r.pair;
    let map = r.colorMap;
    const next = nextPairText(game);
    if (next) {
      const r2 = pairFromColors(prefix + r.pair, pairToColors(next, colorMap), map);
      // 色の割り当てを固定していて、ネクストの色のままでは表せないときは、記号のまま付け直す
      if (r2 && (!fixedColors || sameColorMap(r2.colorMap, map))) {
        pairs += r2.pair;
        map = r2.colorMap;
      }
    }
    setColorMap(map);
    changeGame(editPairsAt(game, k, pairs));
    return null;
  };

  /** ネクストを色で編集する。ネクネク以降は作り直さない */
  const editNextColors = (colors: string): string | null => {
    const prefix = game.haipuyo.slice(0, (k + 1) * 2);
    const r = pairFromColors(prefix, colors, colorMap);
    if (!r || (fixedColors && !sameColorMap(r.colorMap, colorMap))) return 'その色の組み合わせは選べません';
    setColorMap(r.colorMap);
    changeGame(editPairsAt(game, k + 1, r.pair));
    return null;
  };

  const startHold = (dir: -1 | 1) => {
    stopHold();
    setPos((p) => move(p, dir));
    const tick = () => {
      setPos((p) => move(p, dir));
      if (held.current) held.current.timer = window.setTimeout(tick, REPEAT_INTERVAL_MS);
    };
    held.current = { dir, timer: window.setTimeout(tick, REPEAT_DELAY_MS) };
  };

  // キー操作（FR-12）
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Control') {
        if (!e.repeat) ctrlCombo.current = false;
        return;
      }
      if (ctrlCombo.current !== null) ctrlCombo.current = true;
      if (!active || isTyping(e.target) || e.ctrlKey || e.metaKey || e.altKey) return;
      const key = e.key.length === 1 ? e.key.toLowerCase() : e.key;
      if (key === ' ') {
        // Space：盤面を止める・動かす（連鎖中も）
        e.preventDefault();
        if (!e.repeat) {
          stopHold();
          setPaused((p) => !p);
        }
        return;
      }
      // 1手戻る・進むは、連鎖中や止めている間も効く。アニメーションは打ち切る
      const jump = (next: GameState) => {
        stopHold();
        setAnim(null);
        setPaused(false);
        changeGame(next);
        e.preventDefault();
      };
      if (key === 'b' && !e.repeat) return jump(undo(game));
      if (key === 'n' && !e.repeat) return jump(redo(game));
      if (key === 'ArrowUp') {
        e.preventDefault();
        if (e.repeat) return;
        const now = performance.now();
        if (now - lastUp.current < DOUBLE_PRESS_MS) {
          lastUp.current = 0;
          jump(undo(game));
        } else {
          lastUp.current = now;
        }
        return;
      }
      if (key === 's') {
        // S を2回続けて押すと保存
        if (e.repeat) return;
        const now = performance.now();
        if (now - lastS.current < DOUBLE_PRESS_MS) {
          lastS.current = 0;
          if (store.status === 'ready') doSave();
        } else {
          lastS.current = now;
        }
        return;
      }
      if (paused) {
        // 止めている間は盤面が変わる操作を受け付けない
        if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(key)) e.preventDefault();
        return;
      }
      if (anim) {
        // 連鎖のアニメーション中は操作を受け付けない
        if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(key)) e.preventDefault();
        return;
      }
      const rotLeft: -1 | 1 = rotationSwapped ? 1 : -1;
      switch (key) {
        case 'ArrowLeft':
        case 'ArrowRight': {
          const dir = key === 'ArrowLeft' ? -1 : 1;
          if (!e.repeat || held.current?.dir !== dir) startHold(dir);
          break;
        }
        case 'z':
        case 'c':
          setPos((p) => rotate(p, rotLeft));
          break;
        case 'x':
        case 'v':
          setPos((p) => rotate(p, rotLeft === -1 ? 1 : -1));
          break;
        case 'ArrowDown':
          if (!e.repeat) doPlace();
          break;
        default:
          return;
      }
      e.preventDefault();
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.key === 'Control') {
        // Ctrl だけを押して離したとき（FR-12b：設定で動きを選ぶ）
        const alone = ctrlCombo.current === false;
        ctrlCombo.current = null;
        // 連鎖中や止めている間も効く（始め直すとアニメーションと停止は解ける）
        if (alone && active && !isTyping(e.target)) {
          if (settings.ctrlAction === 'restart') restart();
          else startNew('');
        }
        return;
      }
      if ((e.key === 'ArrowLeft' && held.current?.dir === -1) || (e.key === 'ArrowRight' && held.current?.dir === 1)) {
        stopHold();
      }
    };
    const onBlur = () => {
      stopHold();
      ctrlCombo.current = null;
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
    };
  });

  // 画面から離れたら押しっぱなしを止める
  useEffect(() => {
    if (!active) stopHold();
  }, [active]);
  useEffect(() => stopHold, []);

  const frame = anim ? anim.frames[anim.index] : null;
  const pair = currentPair(game);
  const shownField = frame ? frame.field : currentField(game);
  /** 1手目から操作中のツモまでの配ぷよ（FR-17a） */
  const shownHaipuyo = curHaipuyo + (currentPairText(game) ?? '');

  return (
    <main className="toko">
      <div className="half-left">
        <section className="panel boardpanel">
          <h2>
            {/* 場所はいつも取っておき、見せるかどうかだけ切り替える（盤面がずれないように） */}
            <span className="paused-label" style={{ visibility: paused ? 'visible' : 'hidden' }}>
              停止中（Space で再開）
            </span>
          </h2>
          <Board
            field={shownField}
            colorMap={colorMap}
            tsumo={!frame && pair ? { pair, pos } : null}
            clearing={frame?.clearing}
            banner={frame?.chain ? `${frame.chain}連鎖` : undefined}
            paused={paused}
          />
          <div className="haipuyo">
            <div>
              手数 <b>{k}</b>
              {!pair && <span className="note">　50手目まで置きました</span>}
            </div>
            <HaipuyoLine
              label="配ぷよ"
              placed={formatHaipuyo(curHaipuyo)}
              operating={currentPairText(game)}
              copyText={formatHaipuyo(shownHaipuyo)}
            />
            <HaipuyoLine
              label="色"
              placed={formatColors(curHaipuyo, colorMap)}
              operating={pair ? formatColors(currentPairText(game)!, colorMap) : null}
              copyText={formatColors(shownHaipuyo, colorMap)}
            />
          </div>
          <StartControls onStart={startNew} fixedMap={fixedColors ? settings.fixedMap : null} />
          <button
            className="small"
            style={{ marginTop: 8 }}
            onClick={(e) => {
              void saveFieldImage(shownField, colorMap, curNode ? nodeName(curNode) : curHaipuyo || 'board');
              e.currentTarget.blur();
            }}
          >
            盤面を画像で保存
          </button>
        </section>

        <section className="panel mid">
          <div>
            <h2>ネクスト</h2>
            <PairView pair={nextPair(game)} colorMap={colorMap} />
            {!nextPair(game) && <p className="note">なし</p>}
          </div>

          <PairEditor
            key={`cur-${k}-${game.haipuyo}`}
            title="操作中のツモを編集"
            emptyNote="50手目まで置いたので編集できません"
            prefix={pair ? game.haipuyo.slice(0, k * 2) : null}
            current={currentPairText(game)}
            colorMap={colorMap}
            fixed={fixedColors}
            onApply={editCurrent}
          />

          <PairEditor
            key={`next-${k}-${game.haipuyo}`}
            title="ネクストを編集"
            emptyNote="ネクストがないので編集できません"
            prefix={nextPairText(game) ? game.haipuyo.slice(0, (k + 1) * 2) : null}
            current={nextPairText(game)}
            colorMap={colorMap}
            fixed={fixedColors}
            onApply={editNextColors}
          />

          <ScoreTable game={game} />

          <div>
            <button
              className="main"
              disabled={!curId || store.status !== 'ready'}
              onClick={(e) => {
                doSave();
                e.currentTarget.blur();
              }}
            >
              保存
            </button>
            <p className="note">
              {store.status === 'loading'
                ? '保存先を読み込み中…'
                : store.status === 'error'
                  ? 'ブラウザ内の保存先を開けませんでした'
                  : saveMessage || '経路上の盤面もまとめて保存'}
            </p>
          </div>

          <div className="keys">
            <kbd>←</kbd>
            <kbd>→</kbd> 移動
            <br />
            <kbd>Z</kbd>
            <kbd>C</kbd> {rotationSwapped ? '右' : '左'}回転　<kbd>X</kbd>
            <kbd>V</kbd> {rotationSwapped ? '左' : '右'}回転
            <br />
            <kbd>↓</kbd> 設置
            <br />
            <kbd>B</kbd> または <kbd>↑</kbd>
            <kbd>↑</kbd> 1手戻る
            <br />
            <kbd>N</kbd> 1手進む
            <br />
            <kbd>S</kbd>
            <kbd>S</kbd> 保存
            <br />
            <kbd>Ctrl</kbd> {settings.ctrlAction === 'restart' ? '同じ配ぷよで最初からやり直す' : '新しい配ぷよで始める'}
            <br />
            <kbd>Space</kbd> 盤面を止める・動かす
          </div>
        </section>
      </div>

      <div className="half-right">
        <section className="panel graphpanel">
          <div className="row" style={{ justifyContent: 'space-between' }}>
            <h2>局所グラフ</h2>
            {/* 手が進んだときの動き方の設定（ここで切り替える。ブラウザに覚えておく） */}
            <span className="note" style={{ marginBottom: 8 }}>
              手が進んだとき：
              <label>
                <input
                  type="radio"
                  checked={graphMove === 'smooth'}
                  onChange={(e) => {
                    setGraphMove('smooth');
                    e.currentTarget.blur();
                  }}
                />
                なめらか
              </label>{' '}
              <label>
                <input
                  type="radio"
                  checked={graphMove === 'instant'}
                  onChange={(e) => {
                    setGraphMove('instant');
                    e.currentTarget.blur();
                  }}
                />
                一瞬
              </label>
            </span>
          </div>
          <div className="graphscroll">
            <LocalGraph
              game={game}
              graph={store.graph}
              colorMap={colorMap}
              active={active}
              move={graphMove}
              direction={settings.graphDirection}
              onSelect={onGraphSelect}
            />
          </div>
          <p className="note">ノードをクリックするとその盤面に移る。点線＝未保存。ドラッグで周りを見る、ホイールで拡大縮小</p>
        </section>
        <section className="panel">
          <h2>盤面情報</h2>
          <NodeInfo
            key={curId ?? ''}
            haipuyo={curHaipuyo}
            node={curNode}
            nextSuffix={nextSuffix(store.graph, curHaipuyo)}
            draft={draft}
            onDraftChange={(d) => curId && setDrafts((all) => ({ ...all, [curId]: d }))}
            onRename={(s) => (curId ? store.rename(curId, s) : null)}
            onUpdate={(patch) => curId && store.update(curId, patch)}
            onRemoveRoute={(h) => {
              if (!curId) return null;
              // 消える線・配ぷよ・局面を数えて確認する（FR-26a）。この局面が消えても、プレイは続けられる（未保存になる）
              const r = confirmRouteRemoval(store.graph, curId, h);
              if (typeof r === 'string') return r;
              if (r) store.applyPlan(r);
              return null;
            }}
          />
        </section>
      </div>
    </main>
  );
}

/** 配ぷよの1行（置いた手＋操作中のツモ）とコピーボタン（FR-17a） */
function HaipuyoLine({
  label,
  placed,
  operating,
  copyText,
}: {
  label: string;
  placed: string;
  operating: string | null;
  copyText: string;
}) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="hline">
      <span className="hlabel">{label}</span>
      <code>
        {placed}
        {operating && (
          <span className="operating" title="操作中のツモ">
            {placed ? ' ' : ''}
            {operating}
          </span>
        )}
      </code>
      <button
        className="copy"
        title="操作中のツモまでをコピー"
        onClick={(e) => {
          e.currentTarget.blur();
          navigator.clipboard
            .writeText(copyText)
            .then(() => {
              setCopied(true);
              setTimeout(() => setCopied(false), 1200);
            })
            .catch(() => setCopied(false));
        }}
      >
        {copied ? 'コピーしました' : 'コピー'}
      </button>
    </div>
  );
}

/** 点数（FR-17）。最後に発火した連鎖の内訳と、累計 */
function ScoreTable({ game }: { game: GameState }) {
  const fired = lastFiredChain(game);
  const s = stats(game);
  return (
    <div>
      <h2>点数{fired && <span className="note">（最後に発火した連鎖：{fired.move}手目）</span>}</h2>
      <table className="score">
        <thead>
          <tr>
            <th></th>
            <th>点数</th>
            <th>おじゃま</th>
          </tr>
        </thead>
        <tbody>
          {fired ? (
            <>
              {fired.steps.map((st) => (
                <tr key={st.chain}>
                  <td>{st.chain}連鎖目</td>
                  <td>{st.points.toLocaleString()}</td>
                  <td>{st.ojama}</td>
                </tr>
              ))}
            </>
          ) : (
            <tr>
              <td colSpan={3} className="note" style={{ textAlign: 'left' }}>
                まだ連鎖していません
              </td>
            </tr>
          )}
          <tr className="total">
            <td>累計</td>
            <td>{s.totalPoints.toLocaleString()}</td>
            <td>{s.totalOjama}</td>
          </tr>
        </tbody>
      </table>
    </div>
  );
}

/** 「新規」と「配ぷよ指定」（FR-10, FR-11）。配ぷよは ABCD 表記でも RGYP 表記でも入れられる */
function StartControls({
  onStart,
  fixedMap,
}: {
  onStart: (prefix: string, colors?: ColorMap) => void;
  /** 色の割り当てを固定しているときの割り当て。ランダムなら null */
  fixedMap: ColorMap | null;
}) {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState('');
  const [message, setMessage] = useState('');

  const submit = () => {
    const compact = text.toUpperCase().replace(/\s+/g, '');
    const notes: string[] = [];
    // RGYP 表記：ランダムのときは入力したとおりの色で表示する。
    // 固定のときは、出てくる色の順が設定の割り当てと合わないものは弾く（FR-11）
    const byColor = /[RGYP]/.test(compact) ? parseColorHaipuyo(text) : null;
    let prefix: string;
    if (byColor) {
      if (fixedMap) {
        const letters = new Set([...byColor.haipuyo].map((ch) => 'ABCD'.indexOf(ch)));
        if ([...letters].some((l) => byColor.colorMap[l] !== fixedMap[l])) {
          const order = [...letters]
            .sort()
            .map((l) => `${'ABCD'[l]}＝${COLOR_NAMES[fixedMap[l]]}`)
            .join('、');
          setMessage(`色の割り当てを固定しているので、色は出てくる順に ${order} にしてください`);
          return;
        }
      }
      prefix = byColor.haipuyo;
    } else {
      const n = normalize(text);
      if (n === null || /[RGYP]/.test(compact)) {
        setMessage('ABCD 表記か RGYP 表記のどちらかで、2文字1組（偶数個）で入力してください');
        return;
      }
      prefix = n;
      if (n !== compact) notes.push(`「${formatHaipuyo(n)}」に直して始めました`);
    }
    const used = prefix.slice(0, MAX_MOVES * 2);
    if (prefix.length > used.length) notes.push('50手を超えた分は使いません');
    onStart(used, byColor ? (fixedMap ?? byColor.colorMap) : undefined);
    setMessage(notes.join('。'));
    setOpen(false);
  };

  return (
    <div>
      <div className="row" style={{ justifyContent: 'center' }}>
        <button
          onClick={(e) => {
            onStart('');
            setMessage('');
            e.currentTarget.blur();
          }}
        >
          新規
        </button>
        <button
          onClick={(e) => {
            setOpen((o) => !o);
            e.currentTarget.blur();
          }}
        >
          配ぷよ指定
        </button>
      </div>
      {open && (
        <form
          className="row"
          style={{ marginTop: 8 }}
          onSubmit={(e) => {
            e.preventDefault();
            submit();
            (document.activeElement as HTMLElement | null)?.blur();
          }}
        >
          <input
            type="text"
            autoFocus
            placeholder="例：AA BC BD または RR GY PP"
            value={text}
            onChange={(e) => setText(e.target.value)}
            size={22}
          />
          <button type="submit">開始</button>
        </form>
      )}
      {message && <p className="note">{message}</p>}
    </div>
  );
}

/**
 * ツモの編集（FR-14, FR-14a）。いまの色の割り当てに従って、R・G・Y・P の2文字で指定する。
 * 色の割り当てを固定しているときは、選べる組み合わせだけを一覧に出す
 */
function PairEditor({
  title,
  emptyNote,
  prefix,
  current,
  colorMap,
  fixed,
  onApply,
}: {
  title: string;
  emptyNote: string;
  /** 編集するツモより前の配ぷよ。編集できないときは null */
  prefix: string | null;
  /** 編集するツモ（ABCD 表記） */
  current: string | null;
  colorMap: ColorMap;
  fixed: boolean;
  /** 色の文字2つで編集する。失敗したら理由を返す */
  onApply: (colors: string) => string | null;
}) {
  const [message, setMessage] = useState('');

  if (prefix === null || current === null) {
    return (
      <div>
        <h2>{title}</h2>
        <p className="note">{emptyNote}</p>
      </div>
    );
  }

  const options = allowedColorPairs(prefix, colorMap, fixed);
  const value = pairToColors(current, colorMap);

  return (
    <div>
      <h2>{title}</h2>
      <div className="row">
        <select
          value={value}
          onChange={(e) => {
            setMessage(onApply(e.target.value) ?? '');
            e.currentTarget.blur();
          }}
        >
          {options.map((cp) => (
            <option key={cp} value={cp}>
              {cp}（{[...cp].map((ch) => COLOR_NAMES[COLOR_KEYS.indexOf(ch)]).join('・')}）
            </option>
          ))}
        </select>
      </div>
      {message && (
        <p className="note" style={{ margin: '4px 0 0' }}>
          {message}
        </p>
      )}
    </div>
  );
}

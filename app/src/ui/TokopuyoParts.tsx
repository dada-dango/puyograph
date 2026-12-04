/**
 * とこぷよ画面の部品：配ぷよの行、点数、新規・配ぷよ指定、ツモの編集
 */
import { useState } from 'react';
import { lastFiredChain, stats, type GameState } from '../core/game';
import { LETTERS, MAX_MOVES, normalize } from '../core/haipuyo';
import {
  allowedColorPairs,
  COLOR_KEYS,
  COLOR_NAMES,
  formatHaipuyo,
  pairToColors,
  parseColorHaipuyo,
  type ColorMap,
} from './colors';

/** 配ぷよの1行（置いた手＋操作中のツモ）とコピーボタン（FR-17a） */
export function HaipuyoLine({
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
export function ScoreTable({ game }: { game: GameState }) {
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
            fired.steps.map((st) => (
              <tr key={st.chain}>
                <td>{st.chain}連鎖目</td>
                <td>{st.points.toLocaleString()}</td>
                <td>{st.ojama}</td>
              </tr>
            ))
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
export function StartControls({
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
        const letters = new Set([...byColor.haipuyo].map((ch) => LETTERS.indexOf(ch)));
        if ([...letters].some((l) => byColor.colorMap[l] !== fixedMap[l])) {
          const order = [...letters]
            .sort()
            .map((l) => `${LETTERS[l]}＝${COLOR_NAMES[fixedMap[l]]}`)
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
export function PairEditor({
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

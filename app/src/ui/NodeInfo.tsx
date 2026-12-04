/**
 * 局面情報（FR-22, FR-23）。名前・状態・タグ・メモ
 *
 * まだ保存していない局面でもタグ・メモは書いておける。保存したときに一緒に記録する（screens.md 4章の論点2）。
 * 画面に出す文字は React がそのまま文字として扱うので、HTML として解釈されることはない（NFR-08）。
 */
import { useState } from 'react';
import { cleanTags, MAX_SUFFIX_LENGTH, MAX_TAG_LENGTH, type PosNode } from '../core/graph';
import { formatHaipuyo } from './colors';

export interface Draft {
  memo: string;
  tags: string[];
}

interface Props {
  /** 現在の配ぷよ。0手目なら '' */
  haipuyo: string;
  node: PosNode | null;
  /** 保存したときに付く名前の番号 */
  nextSuffix: string;
  draft: Draft;
  onDraftChange: (d: Draft) => void;
  /** 名前の変更。失敗したら理由を返す */
  onRename: (suffix: string) => string | null;
  onUpdate: (patch: Partial<Draft>) => void;
  /** この形になる配ぷよの一覧から1つ消す。失敗したら理由を返す */
  onRemoveRoute: (haipuyo: string) => string | null;
}

export function NodeInfo({
  haipuyo,
  node,
  nextSuffix,
  draft,
  onDraftChange,
  onRename,
  onUpdate,
  onRemoveRoute,
}: Props) {
  if (haipuyo === '') {
    return <p className="note">1手目を置くと、盤面に名前・タグ・メモを付けられます</p>;
  }
  const memo = node ? node.memo : draft.memo;
  const tags = node ? node.tags : draft.tags;
  const setMemo = (m: string) => (node ? onUpdate({ memo: m }) : onDraftChange({ ...draft, memo: m }));
  const setTags = (t: string[]) => (node ? onUpdate({ tags: t }) : onDraftChange({ ...draft, tags: t }));

  return (
    <table className="info">
      <tbody>
        <tr>
          <td>名前</td>
          <td className="name">
            {node ? (
              <SuffixEditor key={node.id + node.suffix} node={node} onRename={onRename} />
            ) : (
              <>
                <code>
                  {haipuyo}_{nextSuffix}
                </code>{' '}
                <span className="note">（保存するとこの名前が付く）</span>
              </>
            )}
          </td>
        </tr>
        <tr>
          <td>状態</td>
          <td>{node ? '保存済み' : <span className="unsaved">未保存</span>}</td>
        </tr>
        {node && (
          <tr>
            <td>配ぷよ</td>
            <td>
              <RouteList node={node} current={haipuyo} onRemove={onRemoveRoute} />
            </td>
          </tr>
        )}
        <tr>
          <td>タグ</td>
          <td>
            <TagEditor tags={tags} onChange={setTags} />
          </td>
        </tr>
        <tr>
          <td>メモ</td>
          <td>
            <textarea value={memo} onChange={(e) => setMemo(e.target.value)} />
          </td>
        </tr>
      </tbody>
    </table>
  );
}

/**
 * この形になる配ぷよの一覧（FR-26a）。グラフ上でつながっている配ぷよだけが入る。
 * 行の × で消すと、その配ぷよで来た線を切る（何が消えるかは、消す前に確認する）。1手目の配ぷよは消せない
 */
export function RouteList({
  node,
  current,
  onRemove,
}: {
  node: PosNode;
  /** とこぷよ中の今の配ぷよ（一覧になければ、そう書き添える） */
  current?: string;
  /** 渡さなければ × を出さない（共有グラフは見るだけ） */
  onRemove?: (haipuyo: string) => string | null;
}) {
  const [error, setError] = useState('');
  return (
    <div className="routes">
      <p className="note" style={{ margin: '0 0 2px' }}>
        この形になる配ぷよ（{node.routes.length}）
      </p>
      <ul>
        {node.routes.map((r) => (
          <li key={r}>
            <code className={r === current ? 'cur' : undefined}>{formatHaipuyo(r)}</code>
            {onRemove && r.length > 2 && (
              <button
                className="x"
                title={
                  node.routes.length <= 1
                    ? 'この配ぷよで来た線を切る（ほかに配ぷよがないので、この盤面と、その先でつながりがなくなる盤面も消える）'
                    : 'この配ぷよで来た線を切って、一覧から消す'
                }
                onClick={() => setError(onRemove(r) ?? '')}
              >
                ×
              </button>
            )}
          </li>
        ))}
      </ul>
      {current && !node.routes.includes(current) && (
        <p className="note" style={{ margin: '2px 0 0' }}>
          今の配ぷよ <code>{formatHaipuyo(current)}</code> は一覧にない（保存すると追加される）
        </p>
      )}
      {error && <p className="error">{error}</p>}
    </div>
  );
}

function SuffixEditor({ node, onRename }: { node: PosNode; onRename: (s: string) => string | null }) {
  const [text, setText] = useState(node.suffix);
  const [error, setError] = useState('');
  const commit = () => {
    if (text === node.suffix) return;
    const reason = onRename(text);
    if (reason) {
      setError(reason);
      setText(node.suffix);
    } else {
      setError('');
    }
  };
  return (
    <>
      <code>{node.haipuyo}_</code>
      <input
        type="text"
        value={text}
        maxLength={MAX_SUFFIX_LENGTH}
        onChange={(e) => setText(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && !e.nativeEvent.isComposing) e.currentTarget.blur();
          if (e.key === 'Escape') {
            setText(node.suffix);
            setError('');
          }
        }}
      />
      <span className={error ? 'error' : 'note'}>{error || '「配ぷよ_」の後ろだけ変更できる'}</span>
    </>
  );
}

function TagEditor({ tags, onChange }: { tags: string[]; onChange: (t: string[]) => void }) {
  const [text, setText] = useState('');
  const add = () => {
    const next = cleanTags([...tags, text]);
    if (next.length !== tags.length) onChange(next);
    setText('');
  };
  return (
    <div className="tags">
      {tags.map((t) => (
        <span key={t} className="tag">
          {t}
          <button title="タグを外す" onClick={() => onChange(tags.filter((x) => x !== t))}>
            ×
          </button>
        </span>
      ))}
      <input
        type="text"
        size={10}
        maxLength={MAX_TAG_LENGTH}
        placeholder="タグを追加"
        value={text}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && !e.nativeEvent.isComposing) add();
        }}
        onBlur={() => text.trim() && add()}
      />
    </div>
  );
}

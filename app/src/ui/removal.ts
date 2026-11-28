/**
 * 消す前の確認（FR-26a, FR-28）。何が消えるかを数えて出し、OK なら計算した結果を返す。取り消しはできない
 */
import { nodeName, type Graph } from '../core/graph';
import { nodeDeletionPlan, routeRemovalPlan, type RemovalPlan } from '../core/prune';
import { formatHaipuyo } from './colors';

/** 「この形になる配ぷよ」から1つ消す。キャンセルなら null、できないときは理由 */
export function confirmRouteRemoval(g: Graph, id: string, haipuyo: string): RemovalPlan | string | null {
  const r = routeRemovalPlan(g, id, haipuyo, new Date().toISOString());
  if (!r.ok) return r.reason;
  const { plan, cutFrom } = r;
  // 局面が1つも消えない（一覧から配ぷよが消えるだけ）なら、確認しない
  if (plan.deletedNodes.length === 0) return plan;
  const node = g.nodes.get(id)!;
  const selfDeleted = plan.deletedNodes.some((n) => n.id === id);
  const lines = [`「${formatHaipuyo(haipuyo)}」を「この形になる配ぷよ」から消します。`, ''];
  for (const p of cutFrom) lines.push(`・${nodeName(p)} → ${nodeName(node)} の線を消します`);
  if (plan.removedRoutes > 0) {
    lines.push(`・つながりがなくなる配ぷよ ${plan.removedRoutes} 個を、一覧から消します（この局面と、その先の局面の分）`);
  }
  if (plan.deletedNodes.length > 0) {
    lines.push(
      selfDeleted
        ? `・この局面はつながりがなくなるので、その先も含めて ${plan.deletedNodes.length} 局面を削除します`
        : `・つながりがなくなる ${plan.deletedNodes.length} 局面を削除します`,
    );
  }
  lines.push('', '取り消しはできません。よろしいですか？');
  return window.confirm(lines.join('\n')) ? plan : null;
}

/** 局面を削除する（全体グラフの「削除」ボタン）。キャンセルなら null */
export function confirmNodeDeletion(g: Graph, id: string): RemovalPlan | null {
  const plan = nodeDeletionPlan(g, id, new Date().toISOString());
  const node = g.nodes.get(id)!;
  const rest = plan.deletedNodes.length - 1;
  const lines = [
    rest > 0
      ? `「${nodeName(node)}」と、その先の ${rest} 局面（合わせて ${plan.deletedNodes.length} 局面）を削除します。`
      : `「${nodeName(node)}」を削除します。`,
    'ほかの局面からもつながっている局面（合流点）と、そこから先は残します。',
  ];
  if (plan.removedRoutes > 0) {
    lines.push(`残る局面の「この形になる配ぷよ」からも、つながりがなくなる配ぷよ ${plan.removedRoutes} 個を消します。`);
  }
  lines.push('', '取り消しはできません。よろしいですか？');
  return window.confirm(lines.join('\n')) ? plan : null;
}

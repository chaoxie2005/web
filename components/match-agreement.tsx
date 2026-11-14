import { getAgreementOutcome, sideName } from "@/lib/scoring";
import type { BoardSnapshot, BoardState } from "@/lib/types";

export function MatchAgreement({
  board,
  state,
  compact = false,
}: {
  board: BoardSnapshot;
  state: BoardState;
  compact?: boolean;
}) {
  const reward = board.winnerReward ?? "";
  const penalty = board.loserPenalty ?? "";
  if (!reward && !penalty) return null;

  const outcome = getAgreementOutcome(state);
  const winner = outcome ? sideName(outcome.winner, state) : null;
  const loser = outcome ? sideName(outcome.loser, state) : null;

  return (
    <section
      aria-label="整场赛前约定"
      className={`min-w-0 rounded-2xl border border-line bg-court-900/70 ${compact ? "relative px-3" : "p-4 sm:p-5"}`}
    >
      <details open={!compact}>
        <summary className="min-h-11 cursor-pointer text-sm leading-relaxed text-chalk">
          <span className="font-semibold">{outcome ? "整场约定结果" : "整场赛前约定"}</span>
          <span className="ml-2 text-xs text-fog" aria-live="polite">
            {outcome
              ? [reward ? `${winner} 获得奖励` : "", penalty ? `${loser} 承担惩罚` : ""].filter(Boolean).join(" · ")
              : "按整场胜负计算"}
            {compact ? " · 展开/收起" : ""}
          </span>
        </summary>
        <div className={compact ? "mt-2 max-h-48 overflow-y-auto overscroll-contain pb-3" : ""}>
          <dl className="mt-3 grid gap-3 sm:grid-cols-2">
            {reward ? (
              <div className="min-w-0 rounded-xl border border-volt/20 bg-volt/5 p-3">
                <dt className="text-xs font-semibold text-volt">{winner ? `${winner} 的奖励` : "胜者奖励"}</dt>
                <dd className="mt-1 whitespace-pre-wrap break-words text-sm leading-relaxed text-chalk [overflow-wrap:anywhere]">{reward}</dd>
              </div>
            ) : null}
            {penalty ? (
              <div className="min-w-0 rounded-xl border border-sun/20 bg-sun/5 p-3">
                <dt className="text-xs font-semibold text-sun">{loser ? `${loser} 的惩罚` : "败者惩罚"}</dt>
                <dd className="mt-1 whitespace-pre-wrap break-words text-sm leading-relaxed text-chalk [overflow-wrap:anywhere]">{penalty}</dd>
              </div>
            ) : null}
          </dl>
          <p className="mt-3 text-xs leading-relaxed text-fog">
            {state.status === "finished" && !outcome
              ? "比赛提前结束或未分出胜负，本次不自动判定奖惩。"
              : "仅记录和展示赛前约定，实际履行由球友自行协商。"}
          </p>
        </div>
      </details>
    </section>
  );
}

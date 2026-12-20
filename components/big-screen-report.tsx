import { MatchPoster } from "./match-poster";
import { bestOfLabel, formatClock } from "@/lib/scoring";
import type { MatchSummary } from "@/lib/match-summary";
import type { BoardState, Side } from "@/lib/types";

export function BigScreenReport({
  state,
  summary,
  hidden = false,
}: {
  state: BoardState;
  summary: MatchSummary;
  hidden?: boolean;
}) {
  const nameOf = (side: Side | null) =>
    side === "A" ? state.playerA : side === "B" ? state.playerB : "—";

  const winnerName =
    state.winner === "A"
      ? state.playerA
      : state.winner === "B"
        ? state.playerB
        : null;

  const earlyFinish =
    state.gameScores.length < state.gamesToWin &&
    state.gamesA < state.gamesToWin &&
    state.gamesB < state.gamesToWin;

  const stats = [
    {
      label: "最长连得",
      value: summary.longestRun > 0 ? `${summary.longestRun} 分` : "—",
      hint: nameOf(summary.longestRunSide),
    },
    {
      label: "最大分差",
      value: summary.biggestLead > 0 ? `${summary.biggestLead} 分` : "—",
      hint: nameOf(summary.biggestLeadSide),
    },
    {
      label: "领先易手",
      value: `${summary.leadChanges} 次`,
      hint: "单局内",
    },
    {
      label: "总回合",
      value: `${summary.totalPoints}`,
      hint: "球",
    },
    {
      label: "比赛用时",
      value: summary.durationMs > 0 ? formatClock(summary.durationMs) : "—",
      hint: "分:秒",
    },
  ];

  return (
    <section
      className="big-screen-report"
      hidden={hidden}
      aria-label="比赛战报"
    >
      <div className="big-screen-report-head">
        <span className="chip border-volt/30 bg-volt/10 text-volt">
          比赛结束
        </span>
        <MatchPoster state={state} />

        <h2>
          {winnerName ? (
            <>
              <span className="text-volt">{winnerName}</span> 获胜
            </>
          ) : (
            "势均力敌，双方战平"
          )}
        </h2>

        <p className="big-screen-report-gamescore">
          {state.gamesA}
          <span className="mx-1.5 text-fog/40">:</span>
          {state.gamesB}
        </p>
        <p className="big-screen-report-meta">
          {state.playerA} vs {state.playerB} · {state.targetScore} 分制 ·{" "}
          {bestOfLabel(state.bestOf)}
          {summary.comeback && (
            <span className="ml-2 rounded-full bg-sun/15 px-2 py-0.5 text-[10px] font-bold text-sun">
              逆转取胜
            </span>
          )}
        </p>
      </div>

      <dl className="big-screen-report-stats">
        {stats.map((stat) => (
          <div key={stat.label} className="big-screen-report-stat">
            <dt>{stat.label}</dt>
            <dd>{stat.value}</dd>
            <p>{stat.hint}</p>
          </div>
        ))}
      </dl>

      <div className="big-screen-report-games">
        <span className="text-[10px] tracking-[0.2em] text-fog/60 uppercase">
          局分
        </span>
        {state.gameScores.length > 0 ? (
          state.gameScores.map((game, index) => (
            <span key={`${game.a}-${game.b}-${index}`} className="big-screen-report-game">
              第 {index + 1} 局 {game.a} : {game.b}
            </span>
          ))
        ) : (
          <span className="big-screen-report-game">
            当前局 {state.scoreA} : {state.scoreB}
          </span>
        )}
        {earlyFinish && (
          <span className="text-[10px] text-fog/60">比赛提前结束</span>
        )}
      </div>
    </section>
  );
}

import type { BoardState, Side } from "@/lib/types";

export type MatchSummary = {
  longestRun: number;
  longestRunSide: Side | null;
  biggestLead: number;
  biggestLeadSide: Side | null;
  leadChanges: number;
  comeback: boolean;
  totalPoints: number;
  durationMs: number;
};

/**
 * 从逐球走势里算一份「本场之最」，不额外存库。
 * 连得分数按局重置；最大分差、领先易手也只看单局，避免跨局比分干扰。
 */
export function summarizeMatch(state: BoardState): MatchSummary {
  const trend = state.trend ?? [];

  let longestRun = 0;
  let longestRunSide: Side | null = null;
  let run = 0;
  let runSide: Side | null = null;

  let biggestLead = 0;
  let biggestLeadSide: Side | null = null;
  let leadChanges = 0;
  let lastLead: Side | null = null;

  let currentGame = trend[0]?.game ?? 0;

  for (const point of trend) {
    if (point.game !== currentGame) {
      run = 0;
      runSide = null;
      lastLead = null;
      currentGame = point.game;
    }

    if (point.scorer === runSide) {
      run += 1;
    } else {
      run = 1;
      runSide = point.scorer;
    }
    if (run > longestRun) {
      longestRun = run;
      longestRunSide = runSide;
    }

    const lead = point.gameDiff;
    if (lead !== 0) {
      const side: Side = lead > 0 ? "A" : "B";
      if (lastLead !== null && side !== lastLead) leadChanges += 1;
      lastLead = side;
      const margin = Math.abs(lead);
      if (margin > biggestLead) {
        biggestLead = margin;
        biggestLeadSide = side;
      }
    }
  }

  let comeback = false;
  if (state.winner === "A") {
    comeback = trend.some((point) => point.gameDiff <= -4);
  } else if (state.winner === "B") {
    comeback = trend.some((point) => point.gameDiff >= 4);
  }

  const startedAt = state.startedAt ? new Date(state.startedAt).getTime() : NaN;
  const finishedAt = state.finishedAt
    ? new Date(state.finishedAt).getTime()
    : NaN;
  const durationMs =
    Number.isFinite(startedAt) && Number.isFinite(finishedAt)
      ? Math.max(0, finishedAt - startedAt)
      : 0;

  return {
    longestRun,
    longestRunSide,
    biggestLead,
    biggestLeadSide,
    leadChanges,
    comeback,
    totalPoints: trend.length,
    durationMs,
  };
}

import type { BoardState } from "@/lib/types";

export const TECHNICAL_TIMEOUT_MS = 60_000;

export type MatchIntervalKind = "technical" | "rest";

export type MatchInterval = {
  kind: MatchIntervalKind;
  key: string;
  remainingMs: number;
  totalMs: number;
  /** 这次提示是否同时需要交换场地 */
  changeEnds: boolean;
};

/**
 * 比赛节奏提示，全部由事件流推导：
 * - 21 分制先到 11 分：60 秒技术暂停；
 * - 一局结束：局间休息（默认 120 秒，可自定义）；
 * - 决胜局先到 11 分，以及每局结束时：交换场地。
 *
 * 不写库、不加设置；提醒只存在于大屏，刷新页面也能按剩余时间继续倒计时。
 */
export function getMatchRhythm({
  state,
  restSeconds,
  now,
  skipped = [],
}: {
  state: BoardState;
  restSeconds: number;
  now: number;
  skipped?: readonly string[];
}): MatchInterval | null {
  if (state.status !== "live") return null;

  // 技术暂停：先到 11 分后 60 秒。之后又得分说明比赛继续，提示自动消失。
  if (
    state.technicalTimeoutAt &&
    state.lastPointAt === state.technicalTimeoutAt
  ) {
    const start = new Date(state.technicalTimeoutAt).getTime();
    const elapsed = Math.max(0, now - start);
    const remainingMs = TECHNICAL_TIMEOUT_MS - elapsed;
    const decidingGame =
      state.gamesA === state.gamesToWin - 1 &&
      state.gamesB === state.gamesToWin - 1;
    const key = `technical:${state.gameNumber}:${state.technicalTimeoutAt}`;
    if (Number.isFinite(start) && remainingMs > 0 && !skipped.includes(key)) {
      return {
        kind: "technical",
        key,
        remainingMs,
        totalMs: TECHNICAL_TIMEOUT_MS,
        changeEnds: decidingGame,
      };
    }
  }

  // 局间休息：新一局还没有开球时显示；一旦得分就开始下一局，提示消失。
  if (state.gameEndedAt && state.gameScores.length > 0 && restSeconds > 0) {
    const start = new Date(state.gameEndedAt).getTime();
    const totalMs = restSeconds * 1000;
    const elapsed = Math.max(0, now - start);
    const remainingMs = totalMs - elapsed;
    const nextGameStarted =
      state.trend.length > 0 &&
      state.trend[state.trend.length - 1].game >= state.gameNumber;
    const key = `rest:${state.gameNumber}:${state.gameScores.length}:${state.gameEndedAt}`;
    if (
      Number.isFinite(start) &&
      remainingMs > 0 &&
      !nextGameStarted &&
      !skipped.includes(key)
    ) {
      return {
        kind: "rest",
        key,
        remainingMs,
        totalMs,
        // 每局结束都要交换场地。
        changeEnds: true,
      };
    }
  }

  return null;
}

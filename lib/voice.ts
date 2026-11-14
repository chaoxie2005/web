import type { BoardState, Side } from "./types";

function sideName(side: Side, state: BoardState): string {
  return side === "A" ? state.playerA : state.playerB;
}

function gamesLine(state: BoardState): string {
  return `局分 ${Math.max(state.gamesA, state.gamesB)} 比 ${Math.min(state.gamesA, state.gamesB)}`;
}

/**
 * 大屏语音播报的文案。
 *
 * 只依赖前后两份派生状态，不碰浏览器 API，方便单元测试。
 * 返回 null 表示这次变化不需要说话（例如加牌、改名、轮询到相同比分）。
 */
export function buildAnnouncement(
  previous: BoardState | null,
  next: BoardState,
): string | null {
  if (!previous) return null;

  if (next.eventCount < previous.eventCount) {
    return next.eventCount === 0
      ? "已撤回上一步，回到开球前"
      : `已撤回上一步，${next.scoreA} 比 ${next.scoreB}`;
  }

  if (next.status === "finished" && previous.status !== "finished") {
    if (next.winner === "draw") return "比赛结束，双方战平";
    if (next.winner) {
      const name = sideName(next.winner, next);
      // 手动结束时可能一局都没打完，此时报当前比分更清楚。
      return next.gamesA === next.gamesB
        ? `比赛结束，${name}获胜，当前比分 ${next.scoreA} 比 ${next.scoreB}`
        : `比赛结束，${name}获胜，${gamesLine(next)}`;
    }
    return "比赛结束";
  }

  if (next.pendingGame && !previous.pendingGame) {
    const { a, b, winner } = next.pendingGame;
    return `本局结束，${sideName(winner, next)}以 ${a} 比 ${b} 拿下`;
  }

  if (next.gameScores.length > previous.gameScores.length) {
    // 待确认的局在 pendingGame 出现时已经播过一次，确认时不再重复。
    if (previous.pendingGame) return null;
    const game = next.gameScores[next.gameScores.length - 1];
    return `第 ${next.gameScores.length} 局结束，${sideName(game.winner, next)}以 ${game.a} 比 ${game.b} 拿下`;
  }

  if (next.scoreA !== previous.scoreA || next.scoreB !== previous.scoreB) {
    const scorer: Side = next.scoreA > previous.scoreA ? "A" : "B";
    const prefix = `${sideName(scorer, next)}得分，${next.scoreA} 比 ${next.scoreB}`;
    if (next.matchPoint) {
      return `${prefix}，${sideName(next.matchPoint, next)}拿到赛点`;
    }
    if (next.gamePoint) {
      return `${prefix}，${sideName(next.gamePoint, next)}拿到局点`;
    }
    if (next.deuce) return `${prefix}，平分`;
    return prefix;
  }

  return null;
}

/**
 * 从浏览器给出的语音列表里挑一个中文音色。
 * 优先本机 zh-CN，其次任意 zh-CN，再退到任意中文；没有中文就返回 null。
 */
export function pickChineseVoice<T extends { lang: string; localService?: boolean }>(
  voices: readonly T[] | null | undefined,
): T | null {
  if (!voices?.length) return null;
  const chinese = voices.filter((voice) => /^zh(?:[-_]|$)/i.test(voice.lang));
  if (chinese.length === 0) return null;
  return (
    chinese.find((voice) => /^zh[-_]CN/i.test(voice.lang) && voice.localService) ??
    chinese.find((voice) => /^zh[-_]CN/i.test(voice.lang)) ??
    chinese.find((voice) => voice.localService) ??
    chinese[0] ??
    null
  );
}

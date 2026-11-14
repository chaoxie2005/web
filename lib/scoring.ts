import { AppError } from "./errors";
import type {
  BoardEvent,
  BoardMetaPatch,
  BoardSnapshot,
  BoardState,
  GameScore,
  NewBoardInput,
  ScoreTrendPoint,
  Side,
  TimelineItem,
} from "./types";

export const TARGET_SCORES = [11, 15, 21] as const;
export const BEST_OF_OPTIONS = [1, 3, 5, 7] as const;

export const MIN_TARGET_SCORE = 1;
export const MAX_TARGET_SCORE = 100;
export const MIN_BEST_OF = 1;
export const MAX_BEST_OF = 15;
export const MAX_AGREEMENT_LENGTH = 100;

/** 局间休息默认 120 秒；0 表示不显示休息倒计时。 */
export const DEFAULT_REST_SECONDS = 120;
export const MAX_REST_SECONDS = 600;

export function normalizeRestSeconds(value: unknown): number {
  if (value === undefined || value === null || value === "") {
    return DEFAULT_REST_SECONDS;
  }
  const seconds = Number(value);
  return Number.isInteger(seconds) &&
    seconds >= 0 &&
    seconds <= MAX_REST_SECONDS
    ? seconds
    : DEFAULT_REST_SECONDS;
}

// 论坛：标题最长 60 字，正文最长 2000 字，评论最长 500 字
export const FORUM_MAX_TITLE = 60;
export const FORUM_MAX_CONTENT = 2000;
export const FORUM_MAX_COMMENT = 500;

export function normalizeAgreementText(value: unknown, label: string): string {
  if (value === undefined || value === null) return "";
  if (typeof value !== "string") {
    throw new AppError("BAD_REQUEST", `${label}需要填写文字`);
  }
  const text = value.trim();
  if (Array.from(text).length > MAX_AGREEMENT_LENGTH) {
    throw new AppError("BAD_REQUEST", `${label}最多 ${MAX_AGREEMENT_LENGTH} 字`);
  }
  return text;
}

/** 仅自然完成整场才判定约定；手动提前结束、平局或撤回后均不分配。 */
export function getAgreementOutcome(state: BoardState): { winner: Side; loser: Side } | null {
  if (state.status !== "finished" || (state.winner !== "A" && state.winner !== "B")) return null;
  const wins = state.winner === "A" ? state.gamesA : state.gamesB;
  if (wins < state.gamesToWin) return null;
  return { winner: state.winner, loser: state.winner === "A" ? "B" : "A" };
}

export function gamesToWin(bestOf: number): number {
  return Math.floor(bestOf / 2) + 1;
}

export function bestOfLabel(bestOf: number): string {
  const presets: Record<number, string> = {
    1: "单局定胜负",
    3: "三局两胜",
    5: "五局三胜",
    7: "七局四胜",
  };
  return presets[bestOf] ?? `${bestOf} 局 ${gamesToWin(bestOf)} 胜`;
}

export function normalizeTargetScore(value: unknown): number {
  const score = Number(value);
  return Number.isInteger(score) &&
    score >= MIN_TARGET_SCORE &&
    score <= MAX_TARGET_SCORE
    ? score
    : 21;
}

export function normalizeBestOf(value: unknown): number {
  const bestOf = Number(value);
  return Number.isInteger(bestOf) &&
    bestOf >= MIN_BEST_OF &&
    bestOf <= MAX_BEST_OF &&
    bestOf % 2 === 1
    ? bestOf
    : 3;
}

/**
 * 21 分制封顶 30，15 分制封顶 21；
 * 其他自定义分数按「目标分 + 9」封顶，低于 12 分不封顶。
 */
export function pointCap(targetScore: number): number | null {
  if (targetScore === 21) return 30;
  if (targetScore === 15) return 21;
  if (targetScore >= 12) return targetScore + 9;
  return null;
}

export function isSide(value: unknown): value is Side {
  return value === "A" || value === "B";
}

export function sideName(
  side: Side,
  names: { playerA: string; playerB: string },
): string {
  return side === "A" ? names.playerA : names.playerB;
}

function clip(value: string, max: number): string {
  return Array.from(value.trim()).slice(0, max).join("");
}

export function normalizeNewBoard(
  input: Partial<NewBoardInput>,
): NewBoardInput {
  return {
    name: clip(input.name || "", 40) || "未命名比赛",
    playerA: clip(input.playerA || "", 20) || "A 方",
    playerB: clip(input.playerB || "", 20) || "B 方",
    targetScore: normalizeTargetScore(input.targetScore),
    bestOf: normalizeBestOf(input.bestOf),
    firstServer: input.firstServer === "B" ? "B" : "A",
    requireConfirm: input.requireConfirm !== false,
    restSeconds: normalizeRestSeconds(input.restSeconds),
    winnerReward: normalizeAgreementText(input.winnerReward, "胜者奖励"),
    loserPenalty: normalizeAgreementText(input.loserPenalty, "败者惩罚"),
  };
}

export function normalizePatch(
  input: Record<string, unknown>,
): Required<BoardMetaPatch> {
  return {
    name: clip(String(input.name ?? ""), 40) || "未命名比赛",
    playerA: clip(String(input.playerA ?? ""), 20) || "A 方",
    playerB: clip(String(input.playerB ?? ""), 20) || "B 方",
    requireConfirm: input.requireConfirm === true,
    restSeconds: normalizeRestSeconds(input.restSeconds),
    winnerReward: normalizeAgreementText(input.winnerReward, "胜者奖励"),
    loserPenalty: normalizeAgreementText(input.loserPenalty, "败者惩罚"),
  };
}

/**
 * 记分核心：全部状态都由 append-only 的事件流推导，
 * 撤回 = 丢掉最后一个事件后重放，天然不会算错。
 */
export function deriveState(board: BoardSnapshot): BoardState {
  const names = { playerA: board.playerA, playerB: board.playerB };
  const need = gamesToWin(board.bestOf);
  const cap = pointCap(board.targetScore);

  let scoreA = 0;
  let scoreB = 0;
  let gamesA = 0;
  let gamesB = 0;
  let yellowA = 0;
  let yellowB = 0;
  let redA = 0;
  let redB = 0;
  let pointsA = 0;
  let pointsB = 0;
  let serving: Side = board.firstServer;
  let status: BoardState["status"] = "live";
  let winner: BoardState["winner"] = null;
  let startedAt: string | null = null;
  let finishedAt: string | null = null;
  let gameNumber = 1;

  const gameScores: GameScore[] = [];
  const trend: ScoreTrendPoint[] = [];
  const gameBreaks: number[] = [];
  const timeline: TimelineItem[] = [];
  let pendingGame: GameScore | null = null;
  let technicalTimeoutAt: string | null = null;
  let gameEndedAt: string | null = null;
  let lastPointAt: string | null = null;

  const finishMatch = (w: Side, at: string) => {
    status = "finished";
    winner = w;
    finishedAt = at;
  };

  const commitGame = (result: GameScore, at: string) => {
    gameScores.push(result);
    if (result.winner === "A") gamesA += 1;
    else gamesB += 1;
    gameEndedAt = at;
    // 新一局开始，下一局重新判断 11 分技术暂停。
    technicalTimeoutAt = null;
    // 下一局的第一分从这里开始；比分走势图据此画一条局间分隔线。
    gameBreaks.push(trend.length);

    timeline.push({
      at,
      kind: "game",
      side: result.winner,
      title: `第 ${gameNumber} 局结束`,
      detail: `${result.a} : ${result.b} · ${sideName(result.winner, names)} 拿下`,
    });

    if (gamesA >= need || gamesB >= need) {
      finishMatch(result.winner, at);
      timeline.push({
        at,
        kind: "finish",
        side: result.winner,
        title: "比赛结束",
        detail: `${sideName(result.winner, names)} 以 ${Math.max(gamesA, gamesB)} : ${Math.min(gamesA, gamesB)} 获胜`,
      });
    } else {
      gameNumber += 1;
      scoreA = 0;
      scoreB = 0;
      serving = result.winner;
    }
  };

  for (const [eventIndex, event] of board.events.entries()) {
    if (status === "finished") break;
    if (!startedAt) startedAt = event.at;

    if (event.type === "confirm") {
      if (pendingGame) {
        const confirmed = pendingGame;
        pendingGame = null;
        commitGame(confirmed, event.at);
      }
      continue;
    }

    if (event.type === "finish") {
      // 手动结束时通常还没打完一局：
      // 先比已完成的局分，局分相同再比当前局比分。
      const w: Side | "draw" =
        gamesA !== gamesB
          ? gamesA > gamesB
            ? "A"
            : "B"
          : scoreA === scoreB
            ? "draw"
            : scoreA > scoreB
              ? "A"
              : "B";
      status = "finished";
      winner = w;
      finishedAt = event.at;
      pendingGame = null;
      timeline.push({
        at: event.at,
        kind: "finish",
        side: w === "draw" ? null : w,
        title: "比赛结束",
        detail:
          w === "draw"
            ? `局分 ${gamesA} : ${gamesB} · 当前比分 ${scoreA} : ${scoreB}，双方战平`
            : `${sideName(w, names)} 获胜 · 局分 ${Math.max(gamesA, gamesB)} : ${Math.min(gamesA, gamesB)}${
                gamesA === gamesB
                  ? ` · 当前比分 ${scoreA} : ${scoreB}`
                  : ""
              }`,
      });
      continue;
    }

    if (event.type === "card") {
      const count =
        event.color === "yellow"
          ? event.player === "A"
            ? ++yellowA
            : ++yellowB
          : event.player === "A"
            ? ++redA
            : ++redB;
      timeline.push({
        at: event.at,
        kind: "card",
        side: event.player,
        title: `${sideName(event.player, names)} ${event.color === "yellow" ? "黄牌" : "红牌"}`,
        detail: `累计 ${count} 张`,
      });
      continue;
    }

    // point
    if (pendingGame) continue;
    if (event.player === "A") {
      scoreA += 1;
      pointsA += 1;
    } else {
      scoreB += 1;
      pointsB += 1;
    }
    serving = event.player;
    lastPointAt = event.at;

    if (
      technicalTimeoutAt === null &&
      board.targetScore === 21 &&
      Math.max(scoreA, scoreB) === 11 &&
      status === "live"
    ) {
      technicalTimeoutAt = event.at;
    }

    trend.push({
      diff: pointsA - pointsB,
      gameDiff: scoreA - scoreB,
      game: gameNumber,
      scorer: event.player,
    });

    timeline.push({
      at: event.at,
      kind: "point",
      side: event.player,
      title: `${sideName(event.player, names)} 得分`,
      detail: `${scoreA} : ${scoreB}`,
    });

    const high = Math.max(scoreA, scoreB);
    const lead = Math.abs(scoreA - scoreB);
    const reachedCap = cap !== null && high >= cap;
    const gameOver = (high >= board.targetScore && lead >= 2) || reachedCap;

    if (gameOver) {
      const result: GameScore = {
        a: scoreA,
        b: scoreB,
        winner: scoreA > scoreB ? "A" : "B",
      };
      // 后一条不是 confirm 时，视为旧数据/开启确认前的历史比分，直接记局，
      // 避免中途开启「需确认」把已有后续得分吞掉。
      const nextEvent = board.events[eventIndex + 1];
      const needsConfirm =
        board.requireConfirm === true &&
        (nextEvent === undefined || nextEvent.type === "confirm");
      if (needsConfirm) {
        pendingGame = result;
      } else {
        commitGame(result, event.at);
      }
    }
  }

  let gamePoint: Side | null = null;
  let matchPoint: Side | null = null;
  let deuce = false;

  if (status === "live" && !pendingGame) {
    const isGamePoint = (mine: number, other: number) => {
      const next = mine + 1;
      if (next >= board.targetScore && next - other >= 2) return true;
      return cap !== null && next >= cap;
    };

    if (isGamePoint(scoreA, scoreB)) gamePoint = "A";
    else if (isGamePoint(scoreB, scoreA)) gamePoint = "B";

    if (
      gamePoint === "A" &&
      gamesA + 1 >= need
    ) {
      matchPoint = "A";
    } else if (
      gamePoint === "B" &&
      gamesB + 1 >= need
    ) {
      matchPoint = "B";
    }

    deuce =
      scoreA >= board.targetScore - 1 &&
      scoreA === scoreB;
  }

  return {
    id: board.id,
    name: board.name,
    playerA: board.playerA,
    playerB: board.playerB,
    targetScore: board.targetScore,
    bestOf: board.bestOf,
    scoreA,
    scoreB,
    gamesA,
    gamesB,
    yellowA,
    yellowB,
    redA,
    redB,
    status,
    winner,
    serving,
    gameNumber,
    gamesToWin: need,
    gameScores,
    trend,
    gameBreaks,
    technicalTimeoutAt,
    gameEndedAt,
    lastPointAt,
    timeline,
    startedAt,
    finishedAt,
    pointsA,
    pointsB,
    eventCount: board.events.length,
    gamePoint,
    matchPoint,
    deuce,
    pendingGame,
    updatedAt: board.updatedAt,
  };
}

export function eventFromPayload(payload: {
  type?: unknown;
  player?: unknown;
  color?: unknown;
}): BoardEvent | { type: "undo" } | null {
  const at = new Date().toISOString();
  if (payload.type === "undo") return { type: "undo" };
  if (payload.type === "confirm") return { type: "confirm", at };
  if (payload.type === "finish") return { type: "finish", at };
  if (payload.type === "point" && isSide(payload.player)) {
    return { type: "point", player: payload.player, at };
  }
  if (
    payload.type === "card" &&
    isSide(payload.player) &&
    (payload.color === "yellow" || payload.color === "red")
  ) {
    return {
      type: "card",
      player: payload.player,
      color: payload.color,
      at,
    };
  }
  return null;
}

export function formatClock(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const pad = (n: number) => String(n).padStart(2, "0");
  return h > 0 ? `${h}:${pad(m)}:${pad(s)}` : `${pad(m)}:${pad(s)}`;
}

export function formatRelative(iso: string | null): string {
  if (!iso) return "";
  const diff = Date.now() - new Date(iso).getTime();
  if (Number.isNaN(diff)) return "";
  const minutes = Math.floor(diff / 60000);
  if (minutes < 1) return "刚刚";
  if (minutes < 60) return `${minutes} 分钟前`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} 小时前`;
  const days = Math.floor(hours / 24);
  if (days < 30) return `${days} 天前`;
  return new Date(iso).toLocaleDateString("zh-CN");
}

export function formatTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleTimeString("zh-CN", {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  });
}

/** 例如：2026年10月19日 周一 14:32 */
export function formatCreatedAt(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const date = d.toLocaleDateString("zh-CN", {
    year: "numeric",
    month: "long",
    day: "numeric",
  });
  const weekday = d.toLocaleDateString("zh-CN", { weekday: "short" });
  const time = d.toLocaleTimeString("zh-CN", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
  return `${date} ${weekday} ${time}`;
}

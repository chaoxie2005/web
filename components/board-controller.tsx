"use client";

import { useScoreFeedback } from "@/lib/use-score-feedback";
import { useScoreShortcuts } from "@/lib/use-score-shortcuts";
import { ServiceCourt3D } from "./three/service-court-3d";
import { MatchPoster } from "./match-poster";
import { ScoreFlip } from "./score-flip";
import { Confetti } from "./confetti";
import { MatchTimer } from "./match-timer";
import { InstantReplay } from "./instant-replay";
import { ScoreSparkline } from "./score-sparkline";
import { useVisionSession } from "@/lib/use-vision-session";
import { useScreenWakeLock } from "@/lib/use-screen-wake-lock";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import {
  IconArrowLeft,
  IconCopy,
  IconExpand,
  IconFlag,
  IconShare,
  IconTrash,
  IconUndo,
} from "@/components/icons";
import { RestoreBoardButton } from "@/components/restore-board-button";
import { MatchAgreement } from "@/components/match-agreement";
import {
  bestOfLabel,
  DEFAULT_REST_SECONDS,
  deriveState,
  formatCreatedAt,
  formatTime,
  MAX_AGREEMENT_LENGTH,
  MAX_REST_SECONDS,
  normalizeAgreementText,
} from "@/lib/scoring";
import type {
  BoardEvent,
  BoardSnapshot,
  CardColor,
  Side,
} from "@/lib/types";
import { useBoardPoll } from "@/lib/use-board-poll";

type Mutation =
  | { type: "point"; player: Side }
  | { type: "card"; player: Side; color: CardColor }
  | { type: "confirm" }
  | { type: "finish" }
  | { type: "undo" };

function ScoreSide({
  side,
  state,
  disabled,
  onPoint,
  onCard,
}: {
  side: Side;
  state: ReturnType<typeof deriveState>;
  disabled: boolean;
  onPoint: () => void;
  onCard: (color: CardColor) => void;
}) {
  const isA = side === "A";
  const name = isA ? state.playerA : state.playerB;
  const score = isA ? state.scoreA : state.scoreB;
  const games = isA ? state.gamesA : state.gamesB;
  const yellow = isA ? state.yellowA : state.yellowB;
  const red = isA ? state.redA : state.redB;
  const serving = state.serving === side;
  const gamePoint = state.gamePoint === side;
  const matchPoint = state.matchPoint === side;

  return (
    <section
      data-side={side}
      data-serving={serving && state.status === "live" && !state.pendingGame}
      className={`score-side panel relative min-w-0 overflow-hidden p-3.5 sm:p-4 ${
        isA ? "ring-1 ring-volt/15" : "ring-1 ring-aqua/15"
      }`}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="text-[11px] tracking-wide text-fog/70">
            {isA ? "A 方" : "B 方"}
          </p>
          <h2 className="truncate text-base font-bold sm:text-lg">{name}</h2>
        </div>
        <div className="flex shrink-0 flex-col items-end gap-1">
          {serving && !state.pendingGame && state.status === "live" && (
            <span className="flex items-center gap-1 rounded-full bg-chalk/10 px-2 py-0.5 text-[10px] text-chalk">
              <span
                className={`h-1.5 w-1.5 rounded-full ${isA ? "bg-volt" : "bg-aqua"}`}
              />
              发球
            </span>
          )}
          {gamePoint && (
            <span className="rounded-full bg-sun/20 px-2 py-0.5 text-[10px] font-bold text-sun">
              {matchPoint ? "赛点" : "局点"}
            </span>
          )}
        </div>
      </div>

      <div className="score-digits mt-3 flex items-end justify-between" data-long={score >= 100}>
        <ScoreFlip score={score} className={isA ? "text-volt" : "text-aqua"} />
        <div className="mb-2 flex items-center gap-1">
          {Array.from({ length: state.gamesToWin }).map((_, index) => (
            <span
              key={index}
              className={`h-1.5 w-3.5 rounded-full sm:w-4 ${
                index < games ? (isA ? "bg-volt" : "bg-aqua") : "bg-chalk/15"
              }`}
            />
          ))}
        </div>
      </div>

      <button
        type="button"
        onClick={onPoint}
        aria-label={`给${name}加一分，当前 ${score} 分`}
        disabled={disabled || state.status === "finished" || !!state.pendingGame}
        className={`score-add mt-4 h-20 w-full cursor-pointer rounded-2xl text-lg font-extrabold transition motion-safe:active:scale-[0.98] motion-reduce:transform-none focus-visible:outline-2 focus-visible:outline-volt focus-visible:outline-offset-2 disabled:cursor-not-allowed disabled:opacity-40 ${
          isA
            ? "bg-volt text-ink shadow-md hover:bg-volt/95"
            : "bg-aqua text-ink shadow-md hover:bg-aqua/95"
        }`}
      >
        +1 分
      </button>

      <div className="mt-2 grid grid-cols-2 gap-2">
        <button
          type="button"
          onClick={() => onCard("yellow")}
          disabled={disabled || state.status === "finished" || state.pendingGame !== null}
          className="flex items-center justify-center gap-1.5 rounded-xl border border-sun/30 bg-sun/10 py-2 text-xs font-semibold text-sun transition hover:bg-sun/15 disabled:opacity-40"
        >
          黄牌
          <span className="stat-num rounded bg-sun/20 px-1.5 py-0.5 text-[10px]">
            {yellow}
          </span>
        </button>
        <button
          type="button"
          onClick={() => onCard("red")}
          disabled={disabled || state.status === "finished" || state.pendingGame !== null}
          className="flex items-center justify-center gap-1.5 rounded-xl border border-flame/30 bg-flame/10 py-2 text-xs font-semibold text-flame transition hover:bg-flame/15 disabled:opacity-40"
        >
          红牌
          <span className="stat-num rounded bg-flame/20 px-1.5 py-0.5 text-[10px]">
            {red}
          </span>
        </button>
      </div>
    </section>
  );
}

export function BoardController({
  initial,
  canEdit,
  archived = false,
  canRestore = false,
}: {
  initial: BoardSnapshot;
  canEdit: boolean;
  archived?: boolean;
  canRestore?: boolean;
}) {
  const { board, setBoard, pause, resume } = useBoardPoll(initial, 2500);
  const state = useMemo(() => deriveState(board), [board]);
  const agreementsLocked = state.eventCount > 0;

  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const vision = useVisionSession(board.id, canEdit);
  const [swapped, setSwapped] = useState(false);
  const [locked, setLocked] = useState(false);
  const [focus, setFocus] = useState(false);
  const awake = useScreenWakeLock(canEdit && state.status === "live");
  const feedback = useScoreFeedback(state, busy, canEdit);
  const { voice, vibration, motion } = feedback;
  const toggleFocus = async () => {
    setFocus(!focus);
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else if (!focus) await document.documentElement.requestFullscreen?.();
    } catch { /* CSS focus mode also works without native fullscreen. */ }
  };
  const [mounted, setMounted] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [meta, setMeta] = useState({
    name: initial.name,
    playerA: initial.playerA,
    playerB: initial.playerB,
    requireConfirm: initial.requireConfirm ?? false,
    restSeconds: initial.restSeconds ?? DEFAULT_REST_SECONDS,
    winnerReward: initial.winnerReward ?? "",
    loserPenalty: initial.loserPenalty ?? "",
  });
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [removed, setRemoved] = useState(false);
  const [rematching, setRematching] = useState(false);
  const scoringDisabled = busy || saving || deleting || rematching || !canEdit || vision.busy || vision.active || locked;

  const busyRef = useRef(false);
  const boardRef = useRef(board);
  const toastTimer = useRef<number | null>(null);

  useEffect(() => {
    boardRef.current = board;
  }, [board]);

  useEffect(() => {
    setMounted(true);
    const sync = () => setFocus(!!document.fullscreenElement);
    document.addEventListener("fullscreenchange", sync);
    return () => {
      document.removeEventListener("fullscreenchange", sync);
      if (toastTimer.current) window.clearTimeout(toastTimer.current);
    };
  }, []);

  useEffect(() => {
    // 面板展开时不要用轮询到的新数据覆盖用户正在输入的内容；
    // 收起或保存成功后（settingsOpen 变为 false）再从最新 board 同步。
    if (settingsOpen) return;
    setMeta({
      name: board.name,
      playerA: board.playerA,
      playerB: board.playerB,
      requireConfirm: board.requireConfirm ?? false,
      restSeconds: board.restSeconds ?? DEFAULT_REST_SECONDS,
      winnerReward: board.winnerReward ?? "",
      loserPenalty: board.loserPenalty ?? "",
    });
  }, [board.name, board.playerA, board.playerB, board.requireConfirm, board.restSeconds, board.winnerReward, board.loserPenalty, settingsOpen]);

  const notify = useCallback((message: string) => {
    setToast(message);
    if (toastTimer.current) window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToast(null), 2600);
  }, []);

  const mutate = useCallback(
    async (payload: Mutation) => {
      if (scoringDisabled || busyRef.current) return;
      const previous = boardRef.current;
      const optimistic: BoardSnapshot =
        payload.type === "undo"
          ? { ...previous, events: previous.events.slice(0, -1) }
          : {
              ...previous,
              events: [
                ...previous.events,
                { ...payload, at: new Date().toISOString() } as BoardEvent,
              ],
            };

      pause();
      busyRef.current = true;
      setBusy(true);
      setBoard(optimistic);

      try {
        const response = await fetch(`/api/boards/${previous.id}/events`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        });
        const data = (await response.json().catch(() => ({}))) as {
          board?: BoardSnapshot;
          error?: string;
        };
        if (!response.ok || !data.board) {
          throw new Error(data.error || "操作失败");
        }
        setBoard(data.board);
        if (payload.type === "point") feedback.vibrate();
      } catch (error) {
        setBoard(previous);
        notify(error instanceof Error ? error.message : "操作失败");
      } finally {
        busyRef.current = false;
        setBusy(false);
        resume();
      }
    },
    [scoringDisabled, notify, pause, resume, setBoard, feedback],
  );

  const screenUrl =
    typeof window === "undefined"
      ? ""
      : `${window.location.origin}/boards/${board.id}/screen`;

  const copyScreenLink = async () => {
    try {
      await navigator.clipboard.writeText(screenUrl);
      notify("大屏链接已复制，发到群里就行");
    } catch {
      window.prompt("复制大屏链接", screenUrl);
    }
  };

  const shareScreen = async () => {
    if (navigator.share) {
      try {
        await navigator.share({
          title: `${state.name} · 实时比分`,
          text: `${state.playerA} ${state.scoreA} : ${state.scoreB} ${state.playerB}`,
          url: screenUrl,
        });
        return;
      } catch {
        // 用户取消分享
      }
    }
    await copyScreenLink();
  };

  const saveMeta = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!canEdit || saving) return;
    setSaving(true);
    try {
      normalizeAgreementText(meta.winnerReward, "胜者奖励");
      normalizeAgreementText(meta.loserPenalty, "败者惩罚");
      const response = await fetch(`/api/boards/${board.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(meta),
      });
      const data = (await response.json().catch(() => ({}))) as {
        board?: BoardSnapshot;
        error?: string;
      };
      if (!response.ok || !data.board) {
        throw new Error(data.error || "保存失败");
      }
      setBoard(data.board);
      notify("已更新比赛信息");
      setSettingsOpen(false);
    } catch (error) {
      notify(error instanceof Error ? error.message : "保存失败");
    } finally {
      setSaving(false);
    }
  };

  const removeBoard = async () => {
    if (!canEdit || deleting) return;
    if (
      !window.confirm(
        "删除后将移入「已删除」，之后仍可恢复。确定删除吗？",
      )
    ) {
      return;
    }
    setDeleting(true);
    try {
      const response = await fetch(`/api/boards/${board.id}`, {
        method: "DELETE",
      });
      if (!response.ok) {
        const data = (await response.json().catch(() => ({}))) as {
          error?: string;
        };
        throw new Error(data.error || "删除失败");
      }
      setRemoved(true);
      // 带时间戳跳转，避免手机浏览器或路由缓存继续显示旧列表
      window.location.replace(`/boards?t=${Date.now()}`);
    } catch (error) {
      notify(error instanceof Error ? error.message : "删除失败");
      setDeleting(false);
    }
  };

  const finishGame = () => {
    if (state.status === "finished") return;
    if (window.confirm("确定结束比赛吗？结束后仍可撤回一步。")) {
      void mutate({ type: "finish" });
    }
  };

  const undo = () => {
    if (state.eventCount === 0) return;
    if (
      state.status === "finished" &&
      !window.confirm("比赛已结束，撤回将回到进行中，继续？")
    ) {
      return;
    }
    void mutate({ type: "undo" });
  };

  const live = state.status === "live";
  useScoreShortcuts({
    disabled: scoringDisabled || settingsOpen,
    swapped, undo, focus: toggleFocus,
    point: player => {
      if (live && !state.pendingGame) void mutate({ type: "point", player });
    },
  });

  const rematch = async () => {
    if (live || scoringDisabled || busyRef.current) return;
    busyRef.current = true;
    setRematching(true);
    try {
      const { name, playerA, playerB, targetScore, bestOf, firstServer, requireConfirm,
        restSeconds, winnerReward, loserPenalty } = board;
      const response = await fetch("/api/boards", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, playerA, playerB, targetScore, bestOf, firstServer,
          requireConfirm: requireConfirm ?? false, restSeconds, winnerReward, loserPenalty }),
      });
      const result = await response.json();
      if (!response.ok || !result.board?.id) throw new Error(result.error || "创建失败");
      window.location.assign(`/boards/${result.board.id}`);
    } catch (error) {
      notify(error instanceof Error ? error.message : "创建失败");
      setRematching(false);
      busyRef.current = false;
    }
  };
  const winnerName =
    state.winner === "A"
      ? state.playerA
      : state.winner === "B"
        ? state.playerB
        : null;

  return (
    <div data-motion={motion.enabled} className={`shell score-console ${focus ? "score-focus" : ""}`}>
      <div className="score-header flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
        <div className="min-w-0">
          <Link
            href="/boards"
            className="inline-flex items-center gap-1.5 text-xs text-fog transition hover:text-chalk"
          >
            <IconArrowLeft className="h-3.5 w-3.5" />
            全部记分牌
          </Link>
          <h1 className="mt-2 truncate text-2xl font-extrabold tracking-tight sm:text-3xl">
            {state.name}
          </h1>
          <div className="mt-2 flex flex-wrap items-center gap-2 text-[11px]">
            {archived ? (
              <span className="chip border-sun/30 bg-sun/10 text-sun">
                已删除
              </span>
            ) : live ? (
              state.eventCount === 0 ? (
                <span className="chip">等待开球</span>
              ) : (
                <span className="chip border-flame/30 bg-flame/10 text-flame">
                  进行中
                </span>
              )
            ) : (
              <span className="chip border-volt/30 bg-volt/10 text-volt">
                {winnerName ? `${winnerName} 获胜` : "比赛结束"}
              </span>
            )}
            <span className="chip">
              第 {Math.min(state.gameNumber, state.bestOf)} 局 ·{" "}
              {state.targetScore} 分制
            </span>
            <span className="chip">
              {bestOfLabel(state.bestOf)}
            </span>
            {mounted && (
              <span className="chip border-line/60 text-fog/70">
                <span className="h-1 w-1 rounded-full bg-fog/40" />
                创建于 {formatCreatedAt(board.createdAt)}
              </span>
            )}
            {state.startedAt && (
              <span className="chip">
                <span className="text-fog/60">
                  {state.status === "finished" ? "总用时" : "已进行"}
                </span>
                <MatchTimer start={state.startedAt} finish={state.finishedAt}/>
              </span>
            )}
          </div>
        </div>

        <div className="score-links flex flex-wrap gap-2">
          <button type="button" onClick={toggleFocus} aria-pressed={focus} className="btn btn-ghost btn-sm">{focus ? "退出全屏" : "全屏"}</button>
          <button type="button" onClick={shareScreen} className="btn btn-primary btn-sm">
            <IconShare className="h-4 w-4" />
            分享大屏
          </button>
          <Link
            href={`/boards/${board.id}/screen`}
            className="btn btn-ghost btn-sm"
          >
            <IconExpand className="h-4 w-4" />
            打开大屏
          </Link>
          <button
            type="button"
            onClick={copyScreenLink}
            className="btn btn-ghost btn-sm"
          >
            <IconCopy className="h-4 w-4" />
            复制链接
          </button>
        </div>
      </div>

      {archived && (
        <div className="mt-5 flex flex-col gap-2.5 rounded-2xl border border-sun/30 bg-sun/10 px-4 py-3 text-xs text-fog sm:flex-row sm:items-center sm:justify-between">
          <span>
            这场比赛已删除，当前仅供复盘查看。
            {canRestore ? "恢复后可以继续计分。" : ""}
          </span>
          <div className="flex items-center gap-2">
            <Link
              href="/boards/deleted"
              className="font-semibold whitespace-nowrap text-volt"
            >
              返回已删除列表
            </Link>
            {canRestore && (
              <RestoreBoardButton
                id={board.id}
                className="btn btn-primary btn-sm"
              />
            )}
          </div>
        </div>
      )}

      {!canEdit && !archived && (
        <div className="mt-5 flex flex-col gap-1.5 rounded-2xl border border-line bg-court-900/60 px-4 py-3 text-xs text-fog sm:flex-row sm:items-center">
          <span>你正在查看别人的记分牌，只能围观。</span>
          <Link
            href={`/login?next=/boards/${board.id}`}
            className="font-semibold whitespace-nowrap text-volt hover:underline focus-visible:outline-2 focus-visible:outline-volt"
          >
            登录开创自己的记分牌
          </Link>
        </div>
      )}

      {!live && !busy && (
        <section className="match-finish panel">
          {winnerName && motion.enabled && !archived && <Confetti />}
          <div className="min-w-0">
            <h2 className="truncate text-xl font-black">{winnerName ? winnerName + " 获胜" : "双方战平"}</h2>
            <p className="text-sm text-fog">局分 {state.gamesA} : {state.gamesB} · {state.playerA} vs {state.playerB}</p>
          </div>
          <div className="flex flex-wrap gap-2">
            {canEdit && <button type="button" className="btn btn-primary btn-sm" disabled={scoringDisabled} onClick={rematch}>
              {rematching ? "创建中…" : "再来一局"}
            </button>}
            <MatchPoster state={state} />
            <Link href="/" className="btn btn-ghost btn-sm">首页</Link>
          </div>
        </section>
      )}

      <div className={canEdit ? "score-layout" : "mt-4"}>
        <div className="min-w-0">
          <div className={`score-grid ${swapped ? "sides-swapped" : ""}`}>
            <div className="order-1 min-w-0">
              <ScoreSide
                side="A"
                state={state}
                disabled={scoringDisabled}
                onPoint={() => void mutate({ type: "point", player: "A" })}
                onCard={(color) => void mutate({ type: "card", player: "A", color })}
              />
            </div>

            <div className="score-tools">
              <div className="score-actions panel">
                <div className="score-summary flex items-center justify-between gap-2 text-fog">
                  {live && !state.pendingGame && <ServiceCourt3D state={state} swapped={swapped} />}
                  <span className="shrink-0">局分　{swapped ? state.gamesB : state.gamesA} : {swapped ? state.gamesA : state.gamesB}</span>
                </div>
                <div className="score-status text-center">
                  {state.deuce && live && (
                    <p className="mt-1 text-[11px] font-semibold text-sun">平分</p>
                  )}
                  {state.gamePoint && live && (
                    <p className="mt-1 text-[11px] font-semibold text-sun">
                      {state.matchPoint ? "赛点" : "局点"} ·{" "}
                      {state.gamePoint === "A" ? state.playerA : state.playerB}
                    </p>
                  )}
                  {state.pendingGame && (
                    <div className="mt-3 rounded-2xl border border-volt/40 bg-volt/10 px-3 py-3">
                      <p className="text-xs font-bold text-volt">
                        本局结束 待确认
                      </p>
                      <p className="mt-1 text-sm font-bold text-chalk">
                        {state.pendingGame.winner === "A"
                          ? state.playerA
                          : state.playerB}{" "}
                        <span className="stat-num">
                          {state.pendingGame.a} : {state.pendingGame.b}
                        </span>
                      </p>
                      <button
                        type="button"
                        onClick={() => void mutate({ type: "confirm" })}
                        disabled={scoringDisabled}
                        className="btn btn-primary btn-sm mt-2 w-full"
                      >
                        确认本局结果
                      </button>
                      <p className="mt-1.5 text-[10px] text-fog/70">
                        记错了？先点「撤销」
                      </p>
                    </div>
                  )}
                  {state.gameScores.length > 0 && (
                    <div className="mt-3 flex flex-wrap justify-center gap-1.5">
                      {state.gameScores.slice(-5).map((game, index) => (
                        <span
                          key={`game-${game.a}-${game.b}-${index}`}
                          className="stat-num rounded-full border border-line bg-court-950/60 px-2 py-0.5 text-[10px] text-fog"
                        >
                          第{" "}
                          {state.gameScores.length -
                            Math.min(state.gameScores.length, 5) +
                            index +
                            1}{" "}
                          局 {game.a} : {game.b}
                        </span>
                      ))}
                    </div>
                  )}
                </div>

                <button type="button" className="btn btn-ghost btn-sm" aria-pressed={swapped} onClick={() => setSwapped(!swapped)}>换边</button>
                <button type="button" className="btn btn-ghost btn-sm" aria-pressed={locked} onClick={() => setLocked(!locked)}>{locked ? "继续计分" : "锁定计分"}</button>

                <button
                  type="button"
                  onClick={undo}
                  disabled={scoringDisabled || state.eventCount === 0}
                  className="btn btn-ghost btn-sm w-full"
                >
                  <IconUndo className="h-4 w-4" />
                  撤销
                </button>
                <button
                  type="button"
                  onClick={finishGame}
                  disabled={
                    scoringDisabled || !live || state.pendingGame !== null
                  }
                  className="btn btn-ghost btn-sm w-full"
                >
                  <IconFlag className="h-4 w-4" />
                  结束比赛
                </button>

                {locked && <p className="col-span-full text-sm text-sun">已锁定本机计分，比赛计时继续。</p>}
              </div>
            </div>

            <div className="order-2 min-w-0 lg:order-3">
              <ScoreSide
                side="B"
                state={state}
                disabled={scoringDisabled}
                onPoint={() => void mutate({ type: "point", player: "B" })}
                onCard={(color) => void mutate({ type: "card", player: "B", color })}
              />
            </div>
          </div>

          {canEdit && <p className="screen-status mt-2 text-xs text-fog" role="status">
            {vision.active ? "正在复核，请在回放区确认本球" : live && awake ? "屏幕常亮" : ""}
          </p>}
        </div>
        {canEdit && <InstantReplay vision={vision} state={state} disabled={busy || saving || deleting || locked || rematching}
          onBoard={next => {
            setBoard(next);
            if (next.events.length > board.events.length && next.events.at(-1)?.type === "point") feedback.vibrate();
          }}/>}
      </div>
      {board.winnerReward || board.loserPenalty ? (
        <div className="mt-6">
          <MatchAgreement board={board} state={state} />
        </div>
      ) : null}

      <div className="mt-6 grid gap-4 lg:grid-cols-[1.4fr_1fr]">
        <section className="panel p-5">
          {state.trend.length > 1 && <div className="mb-5">
            <h2 className="mb-2 text-sm font-semibold">分差走势</h2>
            <ScoreSparkline id={state.id} trend={state.trend} gameBreaks={state.gameBreaks} playerA={state.playerA} playerB={state.playerB}/>
          </div>}
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold">操作记录</h2>
            <span className="text-[11px] text-fog/60">
              最近 {Math.min(state.timeline.length, 14)} 步
            </span>
          </div>

          {state.timeline.length === 0 ? (
            <p className="mt-6 text-center text-xs text-fog/60">
              还没有记录，点任意一方 +1 开球吧
            </p>
          ) : (
            <ol className="mt-4 space-y-3">
              {state.timeline
                .slice(-14)
                .reverse()
                .map((item, index) => (
                  <li
                    key={`${item.at}-${index}`}
                    className="flex items-start gap-3 text-xs"
                  >
                    <span
                      className={`mt-1 h-1.5 w-1.5 shrink-0 rounded-full ${
                        item.side === "A"
                          ? "bg-volt"
                          : item.side === "B"
                            ? "bg-aqua"
                            : "bg-fog/50"
                      }`}
                    />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-chalk">{item.title}</p>
                      <p className="text-[11px] text-fog/60">{item.detail}</p>
                    </div>
                    <span className="tabular-nums text-[11px] text-fog/40">
                      {mounted ? formatTime(item.at) : ""}
                    </span>
                  </li>
                ))}
            </ol>
          )}
        </section>

        <section className="panel p-5">
          {canEdit ? (
            <>
              <div className="score-preferences">
                <h2 className="font-bold text-sm">本机计分偏好</h2>
                <div className="replay-controls my-3">
                  {voice.supported && <button type="button" aria-pressed={voice.enabled} onClick={voice.toggle}>
                    语音{voice.enabled ? "开" : "关"}
                  </button>}
                  {mounted && typeof navigator.vibrate === "function" &&
                    <button type="button" aria-pressed={vibration.enabled} onClick={vibration.toggle}>
                      震动{vibration.enabled ? "开" : "关"}
                    </button>}
                  <button type="button" aria-pressed={motion.enabled} onClick={motion.toggle}>
                    动画{motion.enabled ? "开" : "关"}
                  </button>
                </div>
                <p className="shortcut-hint text-xs text-fog">A 左侧加分　D 右侧加分　Z 撤销　F 全屏</p>
              </div>
              <button
                type="button"
                onClick={() => setSettingsOpen((value) => !value)}
                className="flex w-full items-center justify-between text-sm font-semibold"
              >
                比赛设置
                <span className="text-[11px] font-normal text-fog">
                  {settingsOpen ? "收起" : "修改比赛信息"}
                </span>
              </button>

              {settingsOpen && (
                <form onSubmit={saveMeta} className="mt-4 space-y-3">
                  <div>
                    <label className="label" htmlFor="board-name">
                      比赛名称
                    </label>
                    <input
                      id="board-name"
                      className="field"
                      value={meta.name}
                      maxLength={40}
                      onChange={(event) =>
                        setMeta((prev) => ({
                          ...prev,
                          name: event.target.value,
                        }))
                      }
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="label" htmlFor="player-a">
                        A 方
                      </label>
                      <input
                        id="player-a"
                        className="field"
                        value={meta.playerA}
                        maxLength={20}
                        onChange={(event) =>
                          setMeta((prev) => ({
                            ...prev,
                            playerA: event.target.value,
                          }))
                        }
                      />
                    </div>
                    <div>
                      <label className="label" htmlFor="player-b">
                        B 方
                      </label>
                      <input
                        id="player-b"
                        className="field"
                        value={meta.playerB}
                        maxLength={20}
                        onChange={(event) =>
                          setMeta((prev) => ({
                            ...prev,
                            playerB: event.target.value,
                          }))
                        }
                      />
                    </div>
                  </div>
                  <fieldset className="min-w-0 space-y-3 rounded-2xl border border-line p-3">
                    <legend className="px-1 text-xs font-semibold">整场赛前约定（选填）</legend>
                    <p id="edit-agreement-help" className="text-xs leading-relaxed text-fog">
                      每项最多 {MAX_AGREEMENT_LENGTH} 字，会公开显示在分享大屏上。
                      {agreementsLocked ? "比赛已开始，约定已锁定。" : "开始计分后不可修改。"}
                    </p>
                    {([
                      { key: "winnerReward", label: "胜者奖励" },
                      { key: "loserPenalty", label: "败者惩罚" },
                    ] as const).map((field) => {
                      const length = Array.from(meta[field.key].trim()).length;
                      return (
                        <div key={field.key}>
                          <label className="label" htmlFor={`edit-${field.key}`}>{field.label}</label>
                          <textarea
                            id={`edit-${field.key}`}
                            rows={3}
                            className="field min-h-24 resize-y read-only:cursor-default read-only:opacity-70"
                            value={meta[field.key]}
                            readOnly={agreementsLocked || saving}
                            aria-describedby={`edit-agreement-help edit-${field.key}-count`}
                            aria-invalid={length > MAX_AGREEMENT_LENGTH}
                            onChange={(event) => setMeta((prev) => ({ ...prev, [field.key]: event.target.value }))}
                          />
                          <p id={`edit-${field.key}-count`} className={`mt-1 text-xs ${length > MAX_AGREEMENT_LENGTH ? "text-flame" : "text-fog"}`}>
                            {length} / {MAX_AGREEMENT_LENGTH} 字{length > MAX_AGREEMENT_LENGTH ? "，请缩短内容" : ""}
                          </p>
                        </div>
                      );
                    })}
                  </fieldset>
                  <label className="flex cursor-pointer items-center justify-between gap-3 rounded-2xl border border-line bg-court-950/50 px-3 py-2.5">
                    <span className="text-xs text-fog">
                      每局结束需裁判确认
                    </span>
                    <input
                      type="checkbox"
                      checked={meta.requireConfirm}
                      disabled={state.eventCount > 0}
                      onChange={(event) =>
                        setMeta((prev) => ({
                          ...prev,
                          requireConfirm: event.target.checked,
                        }))
                      }
                      className="h-5 w-5 accent-volt disabled:cursor-not-allowed disabled:opacity-40"
                    />
                  </label>
                  <div className="flex items-center justify-between gap-3 rounded-2xl border border-line bg-court-950/50 px-3 py-2.5">
                    <div>
                      <label htmlFor="rest-seconds" className="text-xs text-fog">
                        局间休息
                      </label>
                      <p className="mt-0.5 text-[10px] leading-relaxed text-fog/60">
                        一局结束后显示倒计时，0 表示关闭此项
                      </p>
                    </div>
                    <div className="flex shrink-0 items-center gap-1.5">
                      <input
                        id="rest-seconds"
                        type="number"
                        min={0}
                        max={MAX_REST_SECONDS}
                        step={10}
                        value={meta.restSeconds}
                        disabled={saving || vision.busy}
                        onChange={(event) =>
                          setMeta((prev) => ({
                            ...prev,
                            restSeconds: Math.max(
                              0,
                              Math.min(
                                MAX_REST_SECONDS,
                                Number(event.target.value) || 0,
                              ),
                            ),
                          }))
                        }
                        className="field w-20 px-2 py-1.5 text-right text-xs"
                      />
                      <span className="text-xs text-fog">秒</span>
                    </div>
                  </div>
                  {state.eventCount > 0 && (
                    <p className="text-[11px] text-fog/70">
                      比赛开始后，局末确认规则不可修改。
                    </p>
                  )}
                  <button
                    type="submit"
                    disabled={saving || vision.busy}
                    className="btn btn-primary btn-sm w-full"
                  >
                    {saving ? "保存中…" : "保存"}
                  </button>
                </form>
              )}

              <div className="mt-5 border-t border-line/60 pt-4">
                <button
                  type="button"
                  onClick={removeBoard}
                  disabled={deleting || vision.active || vision.busy}
                  className="flex items-center gap-1.5 text-xs text-flame/80 transition hover:text-flame"
                >
                  <IconTrash className="h-3.5 w-3.5" />
                  {deleting ? "删除中…" : "删除这场比赛"}
                </button>
              </div>
            </>
          ) : archived ? (
            <div className="text-xs leading-relaxed text-fog">
              <p className="font-semibold text-chalk">复盘模式</p>
              <p className="mt-2">
                已删除的比赛只能查看，恢复后可以继续计分。
              </p>
              {canRestore && (
                <RestoreBoardButton
                  id={board.id}
                  className="btn btn-primary btn-sm mt-4"
                />
              )}
            </div>
          ) : (
            <div className="text-xs leading-relaxed text-fog">
              <p className="font-semibold text-chalk">围观模式</p>
              <p className="mt-2">
                这块记分牌的比分会实时同步到大屏。想自己开一局？
              </p>
              <Link
                href="/login?next=/boards/new"
                className="btn btn-primary btn-sm mt-4"
              >
                登录并新建记分牌
              </Link>
            </div>
          )}
        </section>
      </div>

      {removed && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-ink/95 px-6">
          <div className="panel w-full max-w-sm p-6 text-center">
            <p className="text-lg font-extrabold tracking-tight">已删除</p>
            <p className="mt-2 text-xs text-fog">
              已移入「已删除」，正在返回我的记分牌…
            </p>
            <Link href="/boards" className="btn btn-primary btn-sm mt-5 w-full">
              返回我的记分牌
            </Link>
          </div>
        </div>
      )}

      {toast && (
        <div className="pointer-events-none fixed inset-x-0 bottom-24 z-50 flex justify-center px-4 md:bottom-8">
          <div className="animate-rise rounded-full border border-line bg-court-800 px-4 py-2 text-xs font-medium text-chalk shadow-md">
            {toast}
          </div>
        </div>
      )}
    </div>
  );
}

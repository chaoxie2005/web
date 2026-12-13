"use client";

import Link from "next/link";
import type { TouchEvent as ReactTouchEvent } from "react";
import { useEffect, useMemo, useRef, useState } from "react";

import { useScreenWakeLock } from "@/lib/use-screen-wake-lock";
import { BigScreenIdle } from "@/components/big-screen-idle";
import { BigScreenReport } from "@/components/big-screen-report";
import { Confetti } from "@/components/confetti";
import {
  IconArrowLeft,
  IconExpand,
  IconLive,
  IconSpeaker,
  IconSpeakerOff,
} from "@/components/icons";
import { MatchAgreement } from "@/components/match-agreement";
import { MatchRhythm } from "@/components/match-rhythm";
import { ServiceCourt } from "@/components/service-court";
import { summarizeMatch } from "@/lib/match-summary";
import { getMatchRhythm } from "@/lib/match-rhythm";
import { deriveState, DEFAULT_REST_SECONDS, formatClock, formatCreatedAt, formatTime } from "@/lib/scoring";
import type { BoardEvent, BoardSnapshot, Side } from "@/lib/types";
import { useBoardPoll } from "@/lib/use-board-poll";
import { useVoiceAnnouncement } from "@/lib/use-voice-announcement";

function SidePanel({
  side,
  name,
  score,
  games,
  gamesToWin,
  yellow,
  red,
  serving,
  gamePoint,
  matchPoint,
  finished,
  winner,
  interactive = false,
  pointDisabled = false,
  onPoint,
}: {
  side: Side;
  name: string;
  score: number;
  games: number;
  gamesToWin: number;
  yellow: number;
  red: number;
  serving: boolean;
  gamePoint: boolean;
  matchPoint: boolean;
  finished: boolean;
  winner: boolean;
  interactive?: boolean;
  pointDisabled?: boolean;
  onPoint?: () => void;
}) {
  const accent = side === "A" ? "text-volt" : "text-aqua";
  const dot = side === "A" ? "bg-volt" : "bg-aqua";
  const glow =
    side === "A"
      ? "from-volt/12 shadow-[inset_0_0_80px_-30px_rgba(201,246,90,0.55)]"
      : "from-aqua/12 shadow-[inset_0_0_80px_-30px_rgba(94,234,212,0.55)]";

  return (
    <div
      className={`big-screen-side relative flex min-w-0 flex-col items-center justify-center rounded-3xl bg-gradient-to-b ${glow} to-transparent px-2 py-6 sm:px-6`}
    >
      <div className="big-screen-player flex max-w-full items-center gap-2">
        <span
          className={`big-screen-player-name min-w-0 text-lg font-bold tracking-wide sm:text-3xl ${
            winner ? accent : "text-chalk"
          }`}
        >
          <span className="line-clamp-1">{name}</span>
        </span>
        {serving && !finished && (
          <>
            <span className="big-screen-serving flex shrink-0 items-center gap-1 rounded-full bg-chalk/10 px-2.5 py-1 text-[11px] text-chalk sm:text-sm">
              <span className={`h-1.5 w-1.5 rounded-full ${dot}`} />
              发球
            </span>
            <span className="flex shrink-0 items-center gap-1.5">
              <ServiceCourt
                serverScore={score}
                side={side}
                className="h-10 w-[30px] shrink-0 sm:h-12 sm:w-9"
              />
              <span className="hidden text-[10px] leading-none text-fog/70 sm:inline">
                {score % 2 === 0 ? "右区" : "左区"}
              </span>
            </span>
          </>
        )}
      </div>

      <div className="big-screen-game-dots mt-2 flex max-w-full items-center gap-1.5">
        {Array.from({ length: gamesToWin }).map((_, index) => (
          <span
            key={index}
            className={`h-2 w-6 rounded-full sm:h-2.5 sm:w-10 ${
              index < games ? dot : "bg-chalk/15"
            }`}
          />
        ))}
      </div>

      {interactive ? (
        <button
          type="button"
          key={`${side}-${score}`}
          onClick={onPoint}
          disabled={pointDisabled}
          aria-label={`${name} 加 1 分`}
          title="点击加分"
          className={`stat-num animate-pop score-display mt-1 cursor-pointer leading-none font-black transition active:scale-[0.97] disabled:cursor-not-allowed disabled:active:scale-100 ${
            finished && !winner ? "text-fog/60" : accent
          }`}
        >
          {score}
        </button>
      ) : (
        <div
          key={`${side}-${score}`}
          className={`stat-num animate-pop score-display mt-1 leading-none font-black ${
            finished && !winner ? "text-fog/60" : accent
          }`}
        >
          {score}
        </div>
      )}

      <div className="big-screen-side-status mt-2 flex min-h-5 items-center gap-2">
        {matchPoint ? (
          <span className="rounded-full bg-flame/20 px-3 py-1 text-xs font-bold text-flame sm:text-sm">
            赛点
          </span>
        ) : gamePoint ? (
          <span className="rounded-full bg-sun/20 px-3 py-1 text-xs font-bold text-sun sm:text-sm">
            局点
          </span>
        ) : null}
        {interactive && !pointDisabled && !matchPoint && !gamePoint && (
          <span className="big-screen-point-hint text-[10px] text-fog/45">点数字 +1</span>
        )}
        {yellow > 0 && (
          <span className="rounded bg-sun/90 px-2 py-0.5 text-xs font-bold text-ink">
            黄 {yellow}
          </span>
        )}
        {red > 0 && (
          <span className="rounded bg-flame px-2 py-0.5 text-xs font-bold text-ink">
            红 {red}
          </span>
        )}
      </div>
    </div>
  );
}

export function BigScreen({
  initial,
  canEdit = false,
}: {
  initial: BoardSnapshot;
  canEdit?: boolean;
}) {
  const { board, setBoard, pause, resume } = useBoardPoll(initial, 1000);
  const state = useMemo(() => deriveState(board), [board]);
  useScreenWakeLock(state.status === "live");
  const [now, setNow] = useState(() => Date.now());
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [mounted, setMounted] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isPortrait, setIsPortrait] = useState(false);
  const [showRotatePrompt, setShowRotatePrompt] = useState(false);
  const [forcedLandscape, setForcedLandscape] = useState(false);
  const [rotateTip, setRotateTip] = useState(false);
  const [swipeEnabled, setSwipeEnabled] = useState(false);
  const [swipeTip, setSwipeTip] = useState(false);
  const [agreementOpen, setAgreementOpen] = useState(false);
  const [skippedRhythm, setSkippedRhythm] = useState<string[]>([]);
  const hasAgreement = Boolean(board.winnerReward || board.loserPenalty);
  const agreementVisible = hasAgreement && agreementOpen;
  const agreementButtonRef = useRef<HTMLButtonElement>(null);
  const closeAgreementRef = useRef<HTMLButtonElement>(null);
  const touchStartRef = useRef<{ x: number; y: number; at: number } | null>(
    null,
  );
  const busyRef = useRef(false);
  const boardRef = useRef(board);
  const rotateTipTimer = useRef<number | null>(null);
  const swipeTipTimer = useRef<number | null>(null);

  useEffect(() => {
    boardRef.current = board;
  }, [board]);

  useEffect(() => {
    if (!agreementVisible) return;
    closeAgreementRef.current?.focus({ preventScroll: true });
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      setAgreementOpen(false);
      agreementButtonRef.current?.focus({ preventScroll: true });
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [agreementVisible]);

  const closeAgreement = () => {
    setAgreementOpen(false);
    agreementButtonRef.current?.focus({ preventScroll: true });
  };

  const mutate = async (
    payload:
      | { type: "point"; player: Side }
      | { type: "card"; player: Side; color: "yellow" | "red" }
      | { type: "undo" }
      | { type: "confirm" },
  ) => {
    if (!canEdit || busyRef.current) return;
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
    setError(null);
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
    } catch (mutationError) {
      setBoard(previous);
      setError(
        mutationError instanceof Error ? mutationError.message : "操作失败",
      );
    } finally {
      busyRef.current = false;
      resume();
    }
  };

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    if (!state.startedAt || state.finishedAt) return;
    const tick = () => { if (!document.hidden) setNow(Date.now()); };
    tick();
    const timer = window.setInterval(tick, 1000);
    document.addEventListener("visibilitychange", tick);
    return () => {
      document.removeEventListener("visibilitychange", tick);
      window.clearInterval(timer);
    };
  }, [state.startedAt, state.finishedAt]);

  useEffect(() => {
    return () => {
      // 卸载时一并清掉提示定时器，避免叠加与卸载后 setState。
      if (rotateTipTimer.current !== null) window.clearTimeout(rotateTipTimer.current);
      if (swipeTipTimer.current !== null) window.clearTimeout(swipeTipTimer.current);
    };
  }, []);

  useEffect(() => {
    document.title = `${state.playerA} ${state.scoreA} : ${state.scoreB} ${state.playerB} · ${state.name}`;
  }, [state.playerA, state.playerB, state.scoreA, state.scoreB, state.name]);

  useEffect(() => {
    const onChange = () =>
      setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener("fullscreenchange", onChange);
    return () => document.removeEventListener("fullscreenchange", onChange);
  }, []);

  useEffect(() => {
    const query = window.matchMedia(
      "(orientation: portrait) and (max-width: 1024px)",
    );
    const update = () => {
      const portrait = query.matches;
      setIsPortrait(portrait);
      if (portrait) {
        setShowRotatePrompt(true);
      } else {
        setShowRotatePrompt(false);
        setForcedLandscape(false);
      }
    };
    update();
    query.addEventListener("change", update);
    return () => query.removeEventListener("change", update);
  }, []);

  useEffect(() => {
    const query = window.matchMedia("(pointer: coarse)");
    const update = () => setSwipeEnabled(query.matches);
    update();
    query.addEventListener("change", update);
    return () => query.removeEventListener("change", update);
  }, []);

  const voice = useVoiceAnnouncement(state);

  const lockLandscape = async (): Promise<boolean> => {
    try {
      const orientation = screen.orientation as ScreenOrientation & {
        lock?: (value: string) => Promise<void>;
      };
      if (!orientation.lock) return false;
      await orientation.lock("landscape");
      return true;
    } catch {
      return false;
    }
  };

  const enterLandscape = async () => {
    try {
      if (!document.fullscreenElement) {
        await document.documentElement.requestFullscreen();
      }
    } catch {
      // 微信等内置浏览器可能不支持全屏
    }
    const locked = await lockLandscape();
    // 不论浏览器是否允许锁定方向，都先关掉提示，
    // 避免用户卡在弹窗里。浏览器不支持自动横屏时，
    // 直接把画面旋转 90°，保证手机能横屏观看。
    setShowRotatePrompt(false);
    if (!locked && window.matchMedia("(orientation: portrait)").matches) {
      setForcedLandscape(true);
      setRotateTip(true);
      if (rotateTipTimer.current !== null) window.clearTimeout(rotateTipTimer.current);
      rotateTipTimer.current = window.setTimeout(() => {
        rotateTipTimer.current = null;
        setRotateTip(false);
      }, 4000);
    }
  };

  const exitForcedLandscape = () => {
    if (rotateTipTimer.current !== null) {
      window.clearTimeout(rotateTipTimer.current);
      rotateTipTimer.current = null;
    }
    setRotateTip(false);
    setForcedLandscape(false);
    if (document.fullscreenElement) {
      void document.exitFullscreen().catch(() => undefined);
    }
    try {
      screen.orientation.unlock();
    } catch {
      // ignore
    }
  };

  const onTouchStart = (event: ReactTouchEvent<HTMLDivElement>) => {
    if (!swipeEnabled || !canEdit || showRotatePrompt || agreementVisible) return;
    if (
      (event.target as HTMLElement).closest(
        "button,a,input,select,textarea,details,summary",
      )
    ) {
      return;
    }
    const touch = event.touches[0];
    if (!touch || touch.clientX < 24) return;
    touchStartRef.current = {
      x: touch.clientX,
      y: touch.clientY,
      at: Date.now(),
    };
  };

  const onTouchEnd = (event: ReactTouchEvent<HTMLDivElement>) => {
    const start = touchStartRef.current;
    touchStartRef.current = null;
    if (!start || !swipeEnabled || !canEdit || showRotatePrompt || agreementVisible) return;
    const touch = event.changedTouches[0];
    if (!touch) return;

    const dx = touch.clientX - start.x;
    const dy = touch.clientY - start.y;
    if (Date.now() - start.at > 800) return;

    // 强制横屏时画面旋转了 90°，视觉上的「左滑」对应的是屏幕纵向滑动
    const swiped = forcedLandscape
      ? Math.abs(dy) > 70 && Math.abs(dx) < 60
      : dx < -70 && Math.abs(dy) < 60;
    if (!swiped || state.eventCount === 0) return;

    navigator.vibrate?.(10);
    setSwipeTip(true);
    // 连续横滑撤销时只保留最后一个定时器，避免旧 timer 提前收起提示。
    if (swipeTipTimer.current !== null) window.clearTimeout(swipeTipTimer.current);
    swipeTipTimer.current = window.setTimeout(() => {
      swipeTipTimer.current = null;
      setSwipeTip(false);
    }, 1600);
    void mutate({ type: "undo" });
  };

  const onTouchCancel = () => {
    touchStartRef.current = null;
  };

  const toggleFullscreen = async () => {
    if (document.fullscreenElement) {
      try {
        await document.exitFullscreen();
      } catch {
        // ignore
      }
      try {
        screen.orientation.unlock();
      } catch {
        // ignore
      }
    } else {
      try {
        await document.documentElement.requestFullscreen();
      } catch {
        // ignore
      }
      await lockLandscape();
    }
  };

  const elapsed = state.startedAt
    ? new Date(state.finishedAt ?? now).getTime() -
      new Date(state.startedAt).getTime()
    : 0;

  const winnerName =
    state.winner === "A"
      ? state.playerA
      : state.winner === "B"
        ? state.playerB
        : null;

  const isLive = state.status === "live";
  const pointDisabled = !isLive || Boolean(state.pendingGame);
  const latest = state.timeline[state.timeline.length - 1];
  const idle = isLive && state.eventCount === 0;
  const report = state.status === "finished";
  const summary = report ? summarizeMatch(state) : null;
  const restSeconds = board.restSeconds ?? DEFAULT_REST_SECONDS;
  const rhythm = getMatchRhythm({
    state,
    restSeconds,
    now,
    skipped: skippedRhythm,
  });
  const scoreMode = report ? "Match Report" : idle ? "Ready" : "Live Score";
  const controllerUrl = mounted
    ? `${window.location.origin}/boards/${state.id}`
    : "";

  return (
    <div
      className={`big-screen relative flex touch-pan-y flex-col overflow-hidden bg-ink ${
        forcedLandscape ? "force-landscape-cw" : ""
      }`}
      onTouchStart={onTouchStart}
      onTouchEnd={onTouchEnd}
      onTouchCancel={onTouchCancel}
    >
      <div className="court-lines pointer-events-none absolute inset-0 opacity-70" />

      <header className="big-screen-header relative z-10 flex shrink-0 items-center justify-between gap-3 px-4 pt-4 sm:px-8 sm:pt-6">
        <Link
          href={`/boards/${state.id}`}
          className="chip transition hover:text-chalk"
        >
          <IconArrowLeft className="h-3.5 w-3.5" />
          控制台
        </Link>

        <div className="min-w-0 text-center">
          <p className="text-[10px] tracking-[0.3em] text-fog/60 uppercase">
            Badminton · {scoreMode}
          </p>
          <h1 className="mt-0.5 truncate text-base font-bold sm:text-xl">
            {state.name}
          </h1>
          <p className="big-screen-created mt-0.5 text-[10px] text-fog/50">
            {mounted ? formatCreatedAt(board.createdAt) : ""}
            {board.creatorName ? ` · 创建者 ${board.creatorName}` : ""}
          </p>
        </div>

        <div className="big-screen-header-actions flex items-center justify-end gap-1">
          {(!mounted || voice.supported) && (
            <button
              type="button"
              onClick={() => void voice.toggle()}
              className={`chip transition hover:text-chalk ${
                voice.enabled
                  ? "border-volt/40 bg-volt/10 text-volt"
                  : ""
              }`}
              aria-pressed={voice.enabled}
              aria-label={
                voice.enabled ? "关闭语音播报" : "开启语音播报"
              }
              title={
                voice.enabled
                  ? "语音播报已开启，点击关闭"
                  : "点击开启中文语音播报"
              }
            >
              {voice.enabled ? (
                <IconSpeaker className="h-3.5 w-3.5" />
              ) : (
                <IconSpeakerOff className="h-3.5 w-3.5" />
              )}
              <span className="hidden sm:inline">
                {voice.enabled ? "语音开" : "语音关"}
              </span>
            </button>
          )}

          <button
            type="button"
            onClick={
              forcedLandscape
                ? exitForcedLandscape
                : () => void (isPortrait && !isFullscreen ? enterLandscape() : toggleFullscreen())
            }
            className="chip transition hover:text-chalk"
            aria-label={
              forcedLandscape
                ? "退出横屏"
                : isFullscreen
                  ? "退出全屏"
                  : "全屏横屏"
            }
          >
            <IconExpand className="h-3.5 w-3.5" />
            <span className={forcedLandscape ? "inline" : "hidden sm:inline"}>
              {forcedLandscape
                ? "退出横屏"
                : isFullscreen
                  ? "退出全屏"
                  : "全屏横屏"}
            </span>
          </button>
        </div>
      </header>

      {!report && (
        <div className="big-screen-match-status relative z-10 flex flex-wrap items-center justify-center gap-2 pt-3 text-[11px] text-fog">
        {state.pendingGame ? (
          <span className="rounded-full border border-sun/40 bg-sun/10 px-2.5 py-1 font-semibold text-sun">
            {state.pendingGame.a} : {state.pendingGame.b} · 待确认
          </span>
        ) : isLive ? (
          idle ? (
            <span className="rounded-full border border-line bg-court-800 px-2.5 py-1 font-semibold text-fog">
              等待开球
            </span>
          ) : (
            <span className="flex items-center gap-1.5 rounded-full border border-flame/30 bg-flame/10 px-2.5 py-1 font-semibold text-flame">
              <IconLive className="live-dot h-1.5 w-1.5" />
              进行中
            </span>
          )
        ) : (
          <span className="rounded-full border border-line bg-court-800 px-2.5 py-1 font-semibold text-fog">
            比赛结束
          </span>
        )}
        <span className="rounded-full border border-line/70 px-2.5 py-1">
          第 {Math.min(state.gameNumber, state.bestOf)} 局 ·{" "}
          {state.targetScore} 分制
        </span>
        <span className="tabular-nums">
          {state.startedAt && mounted
            ? `${state.status === "finished" ? "总用时" : "已进行"} ${formatClock(elapsed)}`
            : "--:--"}
        </span>
      </div>
      )}

      {!report && (
        <MatchRhythm
          interval={rhythm}
          onSkip={() => {
            if (rhythm) {
              setSkippedRhythm((previous) => [...previous, rhythm.key]);
            }
          }}
        />
      )}

      {!report && state.status === "finished" && winnerName && (
        <div className="big-screen-winner pointer-events-none relative z-10 flex justify-center px-4">
          <div className="animate-rise rounded-full border border-volt/40 bg-volt/15 px-6 py-2 text-center backdrop-blur-md">
            <p className="text-sm font-extrabold text-volt">
              🏆 {winnerName} 获胜
            </p>
            <p className="text-[11px] text-fog">
              局分 {state.gamesA} : {state.gamesB}
            </p>
          </div>
        </div>
      )}

      {state.deuce && isLive && (
        <div className="big-screen-deuce pointer-events-none relative z-10 text-center">
          <span className="rounded-full bg-sun/15 px-3 py-1 text-[11px] font-bold text-sun">
            平分 Deuce
          </span>
        </div>
      )}

      <main className="big-screen-main relative z-10 flex min-h-0 flex-1 items-center px-2 py-4 sm:px-6">
        <div className="big-screen-score-grid grid w-full grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-1 sm:gap-6" hidden={agreementVisible || idle || report}>
          <SidePanel
            side="A"
            name={state.playerA}
            score={state.scoreA}
            games={state.gamesA}
            gamesToWin={state.gamesToWin}
            yellow={state.yellowA}
            red={state.redA}
            serving={state.serving === "A" && !state.pendingGame}
            gamePoint={state.gamePoint === "A"}
            matchPoint={state.matchPoint === "A"}
            finished={!isLive}
            winner={state.status === "finished" && state.winner === "A"}
            interactive={canEdit}
            pointDisabled={pointDisabled}
            onPoint={() => void mutate({ type: "point", player: "A" })}
          />

          <div className="big-screen-game-summary flex min-w-0 flex-col items-center gap-2 px-1 text-center">
            <span className="text-xs tracking-[0.2em] text-fog/60 uppercase">
              局分
            </span>
            <span className="stat-num text-3xl font-black text-chalk sm:text-5xl">
              {state.gamesA}
              <span className="mx-1 text-fog/50">:</span>
              {state.gamesB}
            </span>
            <div className="big-screen-divider hidden items-center gap-1 sm:flex">
              <span className="h-8 w-px bg-line" />
            </div>
            <span className="text-xs text-fog/70">
              先到 {state.gamesToWin} 局
            </span>
            {state.gameScores.length > 0 && (
              <div className="big-screen-history mt-1 flex flex-wrap justify-center gap-1">
                {state.gameScores.slice(-5).map((game, index) => (
                  <span
                    key={`game-${game.a}-${game.b}-${index}`}
                    className="stat-num rounded-full border border-line/70 bg-court-950/40 px-2 py-0.5 text-[10px] text-fog"
                  >
                    第{" "}
                    {state.gameScores.length -
                      Math.min(state.gameScores.length, 5) +
                      index +
                      1}{" "}
                    局 {game.a}:{game.b}
                  </span>
                ))}
              </div>
            )}
          </div>

          <SidePanel
            side="B"
            name={state.playerB}
            score={state.scoreB}
            games={state.gamesB}
            gamesToWin={state.gamesToWin}
            yellow={state.yellowB}
            red={state.redB}
            serving={state.serving === "B" && !state.pendingGame}
            gamePoint={state.gamePoint === "B"}
            matchPoint={state.matchPoint === "B"}
            finished={!isLive}
            winner={state.status === "finished" && state.winner === "B"}
            interactive={canEdit}
            pointDisabled={pointDisabled}
            onPoint={() => void mutate({ type: "point", player: "B" })}
          />
        </div>

        {idle && (
          <BigScreenIdle
            state={state}
            canEdit={canEdit}
            controllerUrl={controllerUrl}
            hidden={agreementVisible}
            voiceEnabled={voice.enabled}
            voiceSupported={voice.supported}
            onEnableVoice={() => void voice.enable()}
            onPoint={(side) => void mutate({ type: "point", player: side })}
          />
        )}

        {report && summary && (
          <BigScreenReport
            state={state}
            summary={summary}
            hidden={agreementVisible}
          />
        )}

        {hasAgreement ? (
          <section id="screen-agreement" className="big-screen-agreement-view" aria-label="整场约定详情" hidden={!agreementVisible}>
            <div className="flex shrink-0 items-center justify-between gap-3 pb-2">
              <h2 className="text-sm font-bold">整场约定</h2>
              <button ref={closeAgreementRef} type="button" className="btn btn-ghost btn-sm" onClick={closeAgreement}>
                返回比分
              </button>
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
              <MatchAgreement board={board} state={state} />
            </div>
          </section>
        ) : null}
      </main>

      {report && state.winner !== "draw" && !agreementVisible && <Confetti />}

      {canEdit && !idle && (
        <div className="big-screen-controls relative z-10 mx-auto w-full max-w-3xl shrink-0 px-4 pb-3 sm:px-8">
          {error && (
            <p className="mb-2 rounded-xl border border-flame/30 bg-flame/10 px-3 py-2 text-center text-xs text-flame">
              {error}
            </p>
          )}
          <div className="flex flex-wrap items-center justify-center gap-2">
            <button
              type="button"
              onClick={() => void mutate({ type: "undo" })}
              disabled={state.eventCount === 0}
              className="btn btn-ghost btn-sm h-12"
            >
              撤回
            </button>
            {state.pendingGame && (
              <button
                type="button"
                onClick={() => void mutate({ type: "confirm" })}
                className="btn btn-primary btn-sm h-12"
              >
                确认本局
              </button>
            )}

            {!report && (
              <>
                <div className="big-screen-card-group flex h-12 items-center gap-2 rounded-full border border-line bg-court-900/60">
                  <span className="text-[10px] font-semibold text-sun">黄牌</span>
                  {(["A", "B"] as const).map((player) => (
                    <button
                      key={`yellow-${player}`}
                      type="button"
                      onClick={() =>
                        void mutate({ type: "card", player, color: "yellow" })
                      }
                      disabled={!isLive || Boolean(state.pendingGame)}
                      aria-label={`${player === "A" ? state.playerA : state.playerB} 黄牌`}
                      className="max-w-24 truncate rounded-full bg-sun/20 px-2.5 py-1.5 text-[11px] font-semibold text-sun transition hover:bg-sun/30 disabled:cursor-not-allowed disabled:opacity-35"
                    >
                      {player === "A" ? state.playerA : state.playerB}
                    </button>
                  ))}
                </div>

                <div className="big-screen-card-group flex h-12 items-center gap-2 rounded-full border border-line bg-court-900/60">
                  <span className="text-[10px] font-semibold text-flame">红牌</span>
                  {(["A", "B"] as const).map((player) => (
                    <button
                      key={`red-${player}`}
                      type="button"
                      onClick={() =>
                        void mutate({ type: "card", player, color: "red" })
                      }
                      disabled={!isLive || Boolean(state.pendingGame)}
                      aria-label={`${player === "A" ? state.playerA : state.playerB} 红牌`}
                      className="max-w-24 truncate rounded-full bg-flame/20 px-2.5 py-1.5 text-[11px] font-semibold text-flame transition hover:bg-flame/30 disabled:cursor-not-allowed disabled:opacity-35"
                    >
                      {player === "A" ? state.playerA : state.playerB}
                    </button>
                  ))}
                </div>

                {swipeEnabled && (
                  <span className="big-screen-swipe-hint text-[10px] text-fog/45">左滑撤回</span>
                )}
              </>
            )}
          </div>
        </div>
      )}

      <footer className={`big-screen-footer relative z-20 shrink-0 border-t border-line/50 px-4 sm:px-8 ${board.winnerReward || board.loserPenalty ? "py-0" : "py-3"}`}>
        <div className="flex items-center justify-between gap-4 text-[11px] text-fog sm:text-xs">
          <div className="flex min-w-0 items-center gap-2">
            {latest ? (
              <span className="truncate text-chalk">
                <span className="tabular-nums text-fog/40">
                  {mounted ? formatTime(latest.at) : ""}
                </span>{" "}
                {latest.title} · {latest.detail}
              </span>
            ) : (
              <span className="truncate">
                {canEdit
                  ? idle
                    ? "点「+1 开球」开始计分，比分和语音会实时同步"
                    : "还没有开始计分，点上方比分即可开球"
                  : idle
                    ? "等待场上开球"
                    : "还没有开始计分"}
              </span>
            )}
          </div>
          {hasAgreement ? (
            <button ref={agreementButtonRef} type="button" className="btn btn-ghost btn-sm shrink-0" aria-expanded={agreementVisible} aria-controls="screen-agreement" onClick={() => setAgreementOpen((open) => !open)}>
              {agreementVisible ? "返回比分" : state.status === "finished" ? "查看约定结果" : "查看整场约定"}
            </button>
          ) : <Link
            href={`/boards/${state.id}`}
            className="hidden shrink-0 items-center gap-1 text-fog/70 hover:text-chalk sm:flex"
          >
            手机控制台 →
          </Link>}
        </div>
      </footer>

      {mounted && rotateTip && (
        <div className="fixed top-4 left-1/2 z-[70] -translate-x-1/2 rounded-full border border-sun/30 bg-sun/15 px-4 py-2 text-xs font-semibold text-sun backdrop-blur-md">
          已切换横屏 · 方向相反请把手机转 180°
        </div>
      )}

      {mounted && swipeTip && (
        <div className="fixed bottom-24 left-1/2 z-[70] -translate-x-1/2 rounded-full border border-line bg-court-800 px-4 py-2 text-xs font-semibold text-chalk shadow-xl">
          已撤回上一步
        </div>
      )}

      {mounted && isPortrait && showRotatePrompt && (
        <div className="big-screen-rotate-prompt fixed inset-0 z-50 flex items-center justify-center bg-ink/95 px-6 backdrop-blur-md">
          <div className="panel w-full max-w-sm p-6 text-center">
            <p className="text-lg font-extrabold tracking-tight">
              请横屏观看
            </p>
            <p className="mt-2 text-xs leading-relaxed text-fog">
              大屏已适配手机、平板和电脑。横屏后比分和操作区域会更完整。
            </p>
            <p className="mt-1 text-[11px] leading-relaxed text-fog/60">
              如果进入全屏后仍是竖屏，请关闭手机的「方向锁定」再旋转手机。
            </p>
            <div className="mt-5 space-y-2">
              <button
                type="button"
                onClick={() => void enterLandscape()}
                className="btn btn-primary btn-sm w-full"
              >
                进入全屏横屏
              </button>
              <button
                type="button"
                onClick={() => setShowRotatePrompt(false)}
                className="btn btn-ghost btn-sm w-full"
              >
                继续竖屏
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

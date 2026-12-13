"use client";

import { useState } from "react";
import { IconLive, IconUndo } from "@/components/icons";

interface PointHistory {
  scoreA: number;
  scoreB: number;
  serving: "A" | "B";
}

export function HeroScorePreview() {
  const [scoreA, setScoreA] = useState(18);
  const [scoreB, setScoreB] = useState(16);
  const [serving, setServing] = useState<"A" | "B">("A");
  const [lastPoint, setLastPoint] = useState<"A" | "B" | null>(null);
  const [history, setHistory] = useState<PointHistory[]>([]);
  const [animatingA, setAnimatingA] = useState(false);
  const [animatingB, setAnimatingB] = useState(false);

  const addPoint = (player: "A" | "B") => {
    setHistory((prev) => [...prev.slice(-49), { scoreA, scoreB, serving }]);
    setLastPoint(player);
    if (player === "A") {
      setScoreA((prev) => prev + 1);
      setServing("A");
      setAnimatingA(true);
      setTimeout(() => setAnimatingA(false), 300);
    } else {
      setScoreB((prev) => prev + 1);
      setServing("B");
      setAnimatingB(true);
      setTimeout(() => setAnimatingB(false), 300);
    }
  };

  const undo = () => {
    if (history.length === 0) return;
    const previous = history[history.length - 1];
    setHistory((prev) => prev.slice(0, -1));
    setScoreA(previous.scoreA);
    setScoreB(previous.scoreB);
    setServing(previous.serving);
    setLastPoint(null);
  };

  return (
    <div className="panel relative overflow-hidden p-5 sm:p-6">
      <div className="relative flex flex-wrap items-center justify-between gap-2 text-xs">
        <span className="flex items-center gap-1.5 rounded-full border border-flame/40 bg-flame/15 px-2.5 py-0.5 text-[11px] font-semibold text-flame">
          <IconLive className="live-dot h-2 w-2" />
          点击分数试加分
        </span>
        <div className="flex items-center gap-1.5 text-[10px] text-fog">
          <span className="rounded-md border border-line bg-court-950/70 px-2 py-0.5">第 2 局</span>
          <span className="rounded-md border border-line bg-court-950/70 px-2 py-0.5">21分制</span>
          <span className="rounded-md border border-line bg-court-950/70 px-2 py-0.5">三局两胜</span>
        </div>
      </div>

      <div className="relative mt-5 grid grid-cols-[1fr_auto_1fr] items-center gap-2 sm:gap-3">
        {/* Player A (小林) */}
        <button
          type="button"
          onClick={() => addPoint("A")}
          className="group rounded-2xl p-2 text-left transition hover:bg-court-800/40 focus-visible:outline-2 focus-visible:outline-volt focus-visible:outline-offset-2 motion-safe:active:scale-[0.98] motion-reduce:transform-none"
          aria-label={`给小林加一分，当前 ${scoreA} 分`}
        >
          <p className="flex items-center gap-1.5 text-xs font-semibold text-fog">
            <span className="h-2 w-2 rounded-full bg-volt ring-2 ring-volt/20" />
            小林
            {serving === "A" && (
              <span className="rounded bg-volt/15 px-1.5 py-0.5 text-[9px] font-bold text-volt">
                发球
              </span>
            )}
          </p>
          <p
            className={`stat-num mt-2 text-5xl min-[380px]:text-6xl sm:text-7xl leading-none font-black text-volt transition-transform ${
              animatingA ? "animate-pop" : ""
            }`}
          >
            {scoreA}
          </p>
          <p className="mt-2 text-[11px] text-fog">已赢 1 局</p>
        </button>

        {/* Middle Games */}
        <div className="text-center">
          <div className="rounded-2xl border border-line/80 bg-court-950/80 px-2.5 py-1.5 sm:px-3.5 sm:py-2 shadow-xs">
            <p className="stat-num text-lg sm:text-xl font-black text-chalk">
              1<span className="mx-1 text-fog/50">:</span>0
            </p>
            <p className="text-[10px] font-medium text-fog">局分</p>
          </div>
          {lastPoint && (
            <p className="mt-1.5 text-[10px] font-medium text-volt animate-fade-in">
              {lastPoint === "A" ? "小林 得分" : "阿杰 得分"}
            </p>
          )}
        </div>

        {/* Player B (阿杰) */}
        <button
          type="button"
          onClick={() => addPoint("B")}
          className="group rounded-2xl p-2 text-right transition hover:bg-court-800/40 focus-visible:outline-2 focus-visible:outline-volt focus-visible:outline-offset-2 motion-safe:active:scale-[0.98] motion-reduce:transform-none"
          aria-label={`给阿杰加一分，当前 ${scoreB} 分`}
        >
          <p className="flex items-center justify-end gap-1.5 text-xs font-semibold text-fog">
            阿杰
            <span className="h-2 w-2 rounded-full bg-aqua ring-2 ring-aqua/20" />
            {serving === "B" && (
              <span className="rounded bg-aqua/15 px-1.5 py-0.5 text-[9px] font-bold text-aqua">
                发球
              </span>
            )}
          </p>
          <p
            className={`stat-num mt-2 text-5xl min-[380px]:text-6xl sm:text-7xl leading-none font-black text-aqua transition-transform ${
              animatingB ? "animate-pop" : ""
            }`}
          >
            {scoreB}
          </p>
          <p className="mt-2 text-[11px] text-fog">黄牌 1</p>
        </button>
      </div>

      <div className="relative mt-6 flex flex-wrap items-center gap-2 text-xs">
        <button
          type="button"
          onClick={() => addPoint("A")}
          className="min-h-11 cursor-pointer rounded-full border border-volt/40 bg-volt/15 px-3 py-1 font-bold text-volt transition hover:bg-volt/25 focus-visible:outline-2 focus-visible:outline-volt focus-visible:outline-offset-1 motion-safe:active:scale-95 disabled:opacity-40"
        >
          小林 +1 分
        </button>
        <button
          type="button"
          onClick={() => addPoint("B")}
          className="min-h-11 cursor-pointer rounded-full border border-aqua/40 bg-aqua/15 px-3 py-1 font-bold text-aqua transition hover:bg-aqua/25 focus-visible:outline-2 focus-visible:outline-volt focus-visible:outline-offset-1 motion-safe:active:scale-95 disabled:opacity-40"
        >
          阿杰 +1 分
        </button>
        <button
          type="button"
          onClick={undo}
          disabled={history.length === 0}
          className="min-h-11 inline-flex cursor-pointer items-center gap-1 rounded-full border border-line bg-court-800 px-3 py-1 text-fog transition hover:bg-court-700 hover:text-chalk focus-visible:outline-2 focus-visible:outline-volt focus-visible:outline-offset-1 motion-safe:active:scale-95 disabled:cursor-not-allowed disabled:opacity-40"
        >
          <IconUndo className="h-3 w-3" />
          撤回
        </button>
        <span className="ml-auto rounded-full border border-line bg-court-800 px-2.5 py-1 font-mono text-[11px] text-fog">
          {scoreA} : {scoreB}
        </span>
      </div>
    </div>
  );
}
